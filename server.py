#!/usr/bin/env python3
"""MUSiKO local web server and on-demand music-preview lookup.

The app only receives a short-lived preview URL from the public Deezer catalogue.
MUSiKO does not download, proxy, cache or store audio bytes.
"""
from __future__ import annotations

from collections import OrderedDict
from difflib import SequenceMatcher
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from socket import timeout as SocketTimeout
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlparse
from urllib.request import Request, urlopen
import json
import re
import threading
import time
import unicodedata
import webbrowser

ROOT = Path(__file__).resolve().parent
APP_VERSION = "0.8.0"
REQUEST_TIMEOUT = 10
MAX_RESPONSE_BYTES = 2_000_000
CACHE_TTL_SECONDS = 15 * 60
CACHE_MAX_ITEMS = 256

_cache: OrderedDict[tuple[str, str], tuple[float, dict]] = OrderedDict()
_cache_lock = threading.Lock()


def normalize(value: object) -> str:
    text = unicodedata.normalize("NFKD", str(value or "").casefold())
    text = "".join(char for char in text if not unicodedata.combining(char))
    return " ".join(re.findall(r"[a-z0-9]+", text))


def similarity(first: str, second: str) -> float:
    a, b = normalize(first), normalize(second)
    if not a or not b:
        return 0.0
    sequence = SequenceMatcher(None, a, b).ratio()
    tokens_a, tokens_b = set(a.split()), set(b.split())
    token_score = len(tokens_a & tokens_b) / max(1, len(tokens_a | tokens_b))
    return 0.68 * sequence + 0.32 * token_score


def score_components(track: dict, title: str, artist: str) -> tuple[float, float]:
    track_artist = (track.get("artist") or {}).get("name", "")
    return similarity(track.get("title", ""), title), similarity(track_artist, artist)


def score_match(track: dict, title: str, artist: str) -> float:
    title_score, artist_score = score_components(track, title, artist)
    # Title is the strongest signal, but a very weak artist match is never enough.
    return 0.64 * title_score + 0.36 * artist_score


def cached_get(key: tuple[str, str]) -> dict | None:
    now = time.monotonic()
    with _cache_lock:
        item = _cache.get(key)
        if not item:
            return None
        expires, payload = item
        if expires <= now:
            _cache.pop(key, None)
            return None
        _cache.move_to_end(key)
        return dict(payload)


def cached_put(key: tuple[str, str], payload: dict) -> None:
    with _cache_lock:
        _cache[key] = (time.monotonic() + CACHE_TTL_SECONDS, dict(payload))
        _cache.move_to_end(key)
        while len(_cache) > CACHE_MAX_ITEMS:
            _cache.popitem(last=False)


def is_deezer_preview_url(value: object) -> bool:
    try:
        parsed = urlparse(str(value or ""))
        host = (parsed.hostname or "").lower()
        return parsed.scheme == "https" and (host == "dzcdn.net" or host.endswith(".dzcdn.net"))
    except ValueError:
        return False


def lookup_preview(title: str, artist: str) -> tuple[int, dict]:
    key = (normalize(title), normalize(artist))
    cached = cached_get(key)
    if cached:
        return int(cached.pop("_status", 200)), cached

    query = f"{title} {artist}"
    endpoint = "https://api.deezer.com/search?" + urlencode({"q": query, "limit": 50})
    request = Request(
        endpoint,
        headers={
            "User-Agent": "MUSiKO-Personal/0.6 (local music comparison game)",
            "Accept": "application/json",
        },
    )

    try:
        with urlopen(request, timeout=REQUEST_TIMEOUT) as response:
            raw = response.read(MAX_RESPONSE_BYTES + 1)
        if len(raw) > MAX_RESPONSE_BYTES:
            return 502, {"ok": False, "error": "A resposta do catálogo excedeu o limite de segurança."}
        payload = json.loads(raw.decode("utf-8"))
    except HTTPError as error:
        message = "O acesso ao catálogo de previews está temporariamente indisponível." if error.code == 403 else f"O catálogo respondeu com erro ({error.code})."
        return 502, {"ok": False, "error": message}
    except (URLError, SocketTimeout, TimeoutError, json.JSONDecodeError, UnicodeDecodeError):
        return 502, {"ok": False, "error": "Não foi possível contactar o catálogo musical. Verifica a ligação à Internet e tenta novamente."}

    if payload.get("error"):
        return 502, {"ok": False, "error": "O catálogo recusou a pesquisa. Tenta novamente mais tarde."}

    tracks = [track for track in payload.get("data", []) if track.get("preview") and is_deezer_preview_url(track.get("preview"))]
    if not tracks:
        result = {"ok": False, "error": "Não foi encontrado um excerto disponível para esta música."}
        cached_put(key, {**result, "_status": 404})
        return 404, result

    scored = []
    for track in tracks:
        title_score, artist_score = score_components(track, title, artist)
        confidence = 0.64 * title_score + 0.36 * artist_score
        # Reject same-title/different-artist collisions instead of silently playing
        # an unrelated recording. Artist credits can differ slightly (e.g. features),
        # so the artist threshold is deliberately lower than the title threshold.
        if title_score >= 0.50 and artist_score >= 0.28 and confidence >= 0.52:
            scored.append((confidence, track))
    if not scored:
        result = {"ok": False, "error": "Não encontrei uma correspondência suficientemente fiável. Abre a pesquisa manual para confirmar a versão."}
        cached_put(key, {**result, "_status": 404})
        return 404, result
    confidence, best = max(scored, key=lambda item: item[0])

    album = best.get("album") or {}
    result = {
        "ok": True,
        "title": best.get("title", title),
        "artist": (best.get("artist") or {}).get("name", artist),
        "album": album.get("title", ""),
        "cover": album.get("cover_medium", ""),
        "previewUrl": best.get("preview"),
        "deezerUrl": best.get("link", ""),
        "duration": best.get("duration"),
        "match": round(confidence, 3),
        "provider": "Deezer",
    }
    cached_put(key, {**result, "_status": 200})
    return 200, result


class LocalServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class Handler(SimpleHTTPRequestHandler):
    server_version = f"MUSiKO/{APP_VERSION}"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://sdk.scdn.co; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https: blob:; media-src 'self' blob: https:; frame-src https://sdk.scdn.co https://*.spotify.com; connect-src 'self' https://accounts.spotify.com https://api.spotify.com https://*.spotify.com wss://*.spotify.com")
        super().end_headers()

    def send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        # Protect the loopback-only personal server from cross-origin DNS rebinding.
        host_header = self.headers.get("Host", "")
        try:
            request_host = urlparse("http://" + host_header).hostname
        except ValueError:
            request_host = None
        if request_host not in {"127.0.0.1", "localhost"}:
            return self.send_json(403, {"ok": False, "error": "Acesso permitido apenas a partir deste computador."})
        parsed = urlparse(self.path)
        if parsed.path == "/api/health":
            return self.send_json(200, {"ok": True, "service": "MUSiKO", "version": APP_VERSION})
        if parsed.path == "/api/deezer-preview":
            params = parse_qs(parsed.query, keep_blank_values=True)
            title = (params.get("title") or [""])[0].strip()
            artist = (params.get("artist") or [""])[0].strip()
            if not title or not artist or len(title) > 180 or len(artist) > 180:
                return self.send_json(400, {"ok": False, "error": "Título e artista são obrigatórios (máximo de 180 caracteres cada)."})
            status, result = lookup_preview(title, artist)
            return self.send_json(status, result)
        return super().do_GET()

    def log_message(self, fmt: str, *args) -> None:
        # Do not log track titles/artists from the search query.
        if self.path.startswith("/api/"):
            print(f"[MUSiKO API] {self.command} {urlparse(self.path).path}")


def main() -> None:
    server = None
    for port in range(8000, 8011):
        try:
            server = LocalServer(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    if server is None:
        raise SystemExit("Não foi possível encontrar uma porta livre entre 8000 e 8010.")

    address = f"http://127.0.0.1:{server.server_port}"
    print(f"\nMUSiKO v{APP_VERSION} disponível em {address}")
    print("Servidor limitado a este computador. Mantém esta janela aberta enquanto jogas.")
    print("Fecha esta janela ou carrega em Ctrl+C para terminar.\n")

    opener = threading.Timer(0.8, lambda: webbrowser.open(address))
    opener.daemon = True
    opener.start()
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        print("\nA terminar o MUSiKO…")
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
