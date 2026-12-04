import { getStore } from "@netlify/blobs";
import { createHmac, timingSafeEqual } from "node:crypto";
import { catalogSeed } from "./catalog-seed.mjs";

const store = () => getStore({ name: process.env.CONTEXT === "production" ? "musiko-library" : "musiko-library-preview", consistency: "strong" });
const KEY = "catalog-v1.json";
const SESSION_SECONDS = 8 * 60 * 60;
const loginAttempts = new Map();
const jsonHeaders = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export const config = { path: "/api/*" };

function reply(status, payload, extra = {}) {
  return new Response(JSON.stringify(payload), { status, headers: { ...jsonHeaders, ...extra } });
}
function clampNumber(value, max = 3600) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(0, number)) : null;
}
function safeUrl(value, allowed = null) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return "";
    if (allowed && !allowed.includes(url.hostname.toLowerCase())) return "";
    return url.href;
  } catch { return ""; }
}
function cleanSong(raw, index = 0) {
  const title = String(raw?.title || "").trim().slice(0, 240);
  const artist = String(raw?.artist || "").trim().slice(0, 240);
  if (!title || !artist) return null;
  const id = String(raw.id || `song-${index + 1}`).replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 100) || `song-${index + 1}`;
  const customStart = clampNumber(raw.customStart);
  const customEnd = clampNumber(raw.customEnd);
  const hasValidRange = customStart !== null && customEnd !== null && customEnd > customStart;
  return {
    ...raw,
    id,
    title,
    artist,
    genre: String(raw.genre || "Sem género").trim().slice(0, 100) || "Sem género",
    spotifyUrl: safeUrl(raw.spotifyUrl, ["open.spotify.com"]),
    spotifyTrackId: String(raw.spotifyTrackId || (safeUrl(raw.spotifyUrl, ["open.spotify.com"]).match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/i)?.[1] || "")).slice(0, 100),
    youtubeUrl: safeUrl(raw.youtubeUrl, ["youtube.com", "www.youtube.com", "youtu.be", "m.youtube.com"]),
    albumImage: safeUrl(raw.albumImage || raw.coverUrl || ""),
    previewUrl: safeUrl(raw.previewUrl || ""),
    durationSeconds: Math.max(0, Math.floor(Number(raw.durationSeconds) || 0)),
    customStart: hasValidRange ? customStart : null,
    customEnd: hasValidRange ? customEnd : null,
    isActive: raw.isActive !== false,
    wins: Math.max(0, Math.floor(Number(raw.wins) || 0)),
    updatedAt: raw.updatedAt || null
  };
}
function normalizeList(list) {
  if (!Array.isArray(list) || list.length > 10000) throw new Error("A biblioteca tem de ser uma lista com até 10.000 músicas.");
  const ids = new Set();
  const result = [];
  for (let i = 0; i < list.length; i++) {
    const song = cleanSong(list[i], i);
    if (!song) continue;
    let id = song.id, suffix = 2;
    while (ids.has(id)) id = `${song.id}-${suffix++}`;
    song.id = id;
    ids.add(id);
    result.push(song);
  }
  return result;
}
async function readLibrary() {
  const existing = await store().getWithMetadata(KEY, { type: "json" });
  if (existing?.data && Array.isArray(existing.data.songs)) return existing;
  const initial = { schemaVersion: 1, updatedAt: new Date().toISOString(), songs: normalizeList(catalogSeed) };
  const created = await store().setJSON(KEY, initial, { onlyIfNew: true });
  if (created.modified) return { data: initial, etag: created.etag };
  const raced = await store().getWithMetadata(KEY, { type: "json" });
  if (raced?.data) return raced;
  throw new Error("Não foi possível inicializar a biblioteca persistente.");
}
async function updateLibrary(mutator) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await readLibrary();
    const next = structuredClone(current.data);
    const result = await mutator(next);
    next.updatedAt = new Date().toISOString();
    const saved = await store().setJSON(KEY, next, { onlyIfMatch: current.etag });
    if (saved.modified) return { data: next, result };
  }
  throw new Error("A biblioteca foi alterada em simultâneo. Atualiza a página e tenta novamente.");
}
function expectedOrigin(request) {
  const origin = request.headers.get("origin");
  return !origin || new URL(origin).origin === new URL(request.url).origin;
}
function sessionSignature(expiry, password) {
  return createHmac("sha256", password).update(`MUSiKO-admin:${expiry}`).digest("base64url");
}
function sessionCookie(request) {
  const password = process.env.ADMIN_PASSWORD || "";
  if (!password) return false;
  const cookie = request.headers.get("cookie") || "";
  const token = cookie.split(";").map(v => v.trim()).find(v => v.startsWith("musiko_admin="))?.slice("musiko_admin=".length) || "";
  const [expiryText, signature] = token.split(".");
  const expiry = Number(expiryText);
  if (!Number.isSafeInteger(expiry) || expiry < Math.floor(Date.now() / 1000) || !signature) return false;
  const expected = sessionSignature(expiry, password);
  const a = Buffer.from(signature), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
function cookieHeader(request, token, maxAge) {
  const secure = new URL(request.url).protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  return `musiko_admin=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}
async function readBody(request, maxBytes = 8_000_000) {
  const raw = await request.text();
  if (raw.length > maxBytes) throw new Error("O pedido excede o limite de tamanho.");
  try { return JSON.parse(raw || "{}"); } catch { throw new Error("O corpo do pedido não contém JSON válido."); }
}
function adminStats(songs) {
  const active = songs.filter(song => song.isActive !== false).length;
  const withRange = songs.filter(song => song.customStart !== null && song.customEnd !== null && song.customEnd > song.customStart).length;
  const topWinners = [...songs].filter(song => song.wins > 0).sort((a,b) => b.wins-a.wins).slice(0, 10);
  return { total: songs.length, active, inactive: songs.length - active, withRange, withoutRange: songs.length - withRange, wins: songs.reduce((sum,song)=>sum+song.wins,0), topWinners };
}

export default async (request) => {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();
  try {
    if (method === "GET" && path === "/api/health") return reply(200, { ok: true, service: "MUSiKO Netlify API", version: "0.8.1" });
    if (method === "GET" && path === "/api/songs") {
      const { data } = await readLibrary();
      return reply(200, { songs: data.songs, updatedAt: data.updatedAt, source: "netlify-blobs" });
    }
    if (path === "/api/admin/login" && method === "POST") {
      if (!expectedOrigin(request)) return reply(403, { error: "Origem não autorizada." });
      const password = process.env.ADMIN_PASSWORD || "";
      if (password.length < 16) return reply(503, { error: "O administrador ainda não configurou ADMIN_PASSWORD (mínimo 16 caracteres)." });
      const ip = request.headers.get("x-nf-client-connection-ip") || "unknown";
      const now = Date.now();
      const attempts = loginAttempts.get(ip) || { count: 0, reset: now + 15 * 60_000 };
      if (attempts.reset < now) { attempts.count = 0; attempts.reset = now + 15 * 60_000; }
      if (attempts.count >= 8) return reply(429, { error: "Demasiadas tentativas. Aguarda 15 minutos." });
      const body = await readBody(request, 4096);
      const supplied = Buffer.from(String(body.password || ""));
      const expected = Buffer.from(password);
      const valid = supplied.length === expected.length && timingSafeEqual(supplied, expected);
      if (!valid) {
        attempts.count++;
        loginAttempts.set(ip, attempts);
        return reply(401, { error: "Palavra-passe incorreta." });
      }
      loginAttempts.delete(ip);
      const expiry = Math.floor(now / 1000) + SESSION_SECONDS;
      const token = `${expiry}.${sessionSignature(expiry, password)}`;
      return reply(200, { ok: true, expiresAt: expiry }, { "Set-Cookie": cookieHeader(request, token, SESSION_SECONDS) });
    }
    if (path === "/api/admin/logout" && method === "POST") {
      if (!expectedOrigin(request)) return reply(403, { error: "Origem não autorizada." });
      return reply(200, { ok: true }, { "Set-Cookie": cookieHeader(request, "", 0) });
    }
    if (path === "/api/admin/session" && method === "GET") return reply(200, { authenticated: sessionCookie(request) });
    if (path.startsWith("/api/admin/")) {
      if (!sessionCookie(request)) return reply(401, { error: "Sessão administrativa expirada. Inicia sessão novamente." });
      if (!expectedOrigin(request)) return reply(403, { error: "Origem não autorizada." });
      if (path === "/api/admin/songs" && method === "GET") {
        const { data } = await readLibrary();
        return reply(200, { songs: data.songs, stats: adminStats(data.songs), updatedAt: data.updatedAt });
      }
      if (path === "/api/admin/songs" && method === "POST") {
        const body = await readBody(request);
        const song = cleanSong(body, Date.now());
        if (!song) return reply(400, { error: "Título e artista são obrigatórios." });
        const { data, result } = await updateLibrary(doc => {
          if (doc.songs.some(existing => existing.id === song.id || (song.spotifyTrackId && existing.spotifyTrackId === song.spotifyTrackId))) throw new Error("Esta música já existe na biblioteca.");
          song.updatedAt = new Date().toISOString();
          doc.songs.push(song);
          return song;
        });
        return reply(201, { song: result, stats: adminStats(data.songs) });
      }
      if (path === "/api/admin/import" && method === "POST") {
        const body = await readBody(request);
        const imported = normalizeList(Array.isArray(body) ? body : body.songs);
        const mode = Array.isArray(body) ? "replace" : (body.mode === "replace" ? "replace" : "merge");
        const { data } = await updateLibrary(doc => {
          if (mode === "replace") doc.songs = imported;
          else {
            const map = new Map(doc.songs.map(song => [song.id, song]));
            for (const song of imported) map.set(song.id, { ...(map.get(song.id) || {}), ...song });
            doc.songs = [...map.values()];
          }
          return true;
        });
        return reply(200, { ok: true, imported: imported.length, total: data.songs.length, stats: adminStats(data.songs) });
      }
      const match = path.match(/^\/api\/admin\/songs\/([^/]+)$/);
      if (match && (method === "PUT" || method === "DELETE")) {
        const id = decodeURIComponent(match[1]);
        const body = method === "PUT" ? await readBody(request, 32_000) : null;
        const { data, result } = await updateLibrary(doc => {
          const index = doc.songs.findIndex(song => song.id === id);
          if (index < 0) throw new Error("Música não encontrada.");
          if (method === "DELETE") return doc.songs.splice(index, 1)[0];
          const allowed = ["title", "artist", "genre", "spotifyUrl", "spotifyTrackId", "youtubeUrl", "albumImage", "previewUrl", "durationSeconds", "customStart", "customEnd", "isActive"];
          const patch = Object.fromEntries(allowed.filter(key => Object.hasOwn(body, key)).map(key => [key, body[key]]));
          if (Object.hasOwn(patch, "customStart") || Object.hasOwn(patch, "customEnd")) {
            const start = Object.hasOwn(patch, "customStart") ? clampNumber(patch.customStart) : clampNumber(doc.songs[index].customStart);
            const end = Object.hasOwn(patch, "customEnd") ? clampNumber(patch.customEnd) : clampNumber(doc.songs[index].customEnd);
            if ((start === null) !== (end === null) || (start !== null && end <= start)) throw new Error("O fim do intervalo tem de ser superior ao início.");
          }
          const updated = cleanSong({ ...doc.songs[index], ...patch, id }, index);
          if (!updated) throw new Error("Título e artista são obrigatórios.");
          if (updated.customStart !== null && updated.customEnd !== null && updated.customEnd <= updated.customStart) throw new Error("O segundo final tem de ser superior ao segundo inicial.");
          updated.wins = doc.songs[index].wins;
          updated.updatedAt = new Date().toISOString();
          doc.songs[index] = updated;
          return updated;
        });
        return reply(200, { ok: true, song: result, stats: adminStats(data.songs) });
      }
      return reply(404, { error: "Rota administrativa não encontrada." });
    }
    if (path === "/api/win" && method === "POST") {
      if (!expectedOrigin(request)) return reply(403, { error: "Origem não autorizada." });
      const body = await readBody(request, 4096);
      const id = String(body.songId || "").slice(0, 100);
      if (!id) return reply(400, { error: "songId obrigatório." });
      const { result } = await updateLibrary(doc => {
        const song = doc.songs.find(item => item.id === id && item.isActive !== false);
        if (!song) return null;
        song.wins = Math.max(0, Number(song.wins) || 0) + 1;
        song.updatedAt = new Date().toISOString();
        return song.wins;
      });
      return result === null ? reply(404, { error: "Música não encontrada ou inativa." }) : reply(200, { ok: true, wins: result });
    }
    return reply(404, { error: "Rota não encontrada." });
  } catch (error) {
    const message = String(error?.message || "Erro interno.");
    const status = /não encontrada/i.test(message) ? 404 : /já existe|tem de ser|obrigatórios|até 10.000|JSON válido|tamanho/i.test(message) ? 400 : 500;
    console.error("MUSiKO API:", message);
    return reply(status, { error: status === 500 ? "O servidor não conseguiu concluir a operação. Tenta novamente." : message });
  }
};
