/* MUSiKO Spotify integration — Authorization Code + PKCE, Web Playback SDK.
 * Client ID is public in a browser SPA. Never put a Spotify Client Secret here.
 */
(() => {
  'use strict';

  const CONFIG_KEY = 'musiko-spotify-config-v2';
  const TOKEN_KEY = 'musiko-spotify-token-v2';
  const PLAYLIST_KEY = 'musiko-spotify-winners-playlist-v1';
  const SAVED_WINNERS_KEY = 'musiko-spotify-saved-winners-v1';
  const SDK_URL = 'https://sdk.scdn.co/spotify-player.js';
  const SCOPES = [
    'streaming',
    'user-read-email',
    'user-read-private',
    'user-read-playback-state',
    'user-modify-playback-state',
    'playlist-modify-private'
  ].join(' ');

  let player = null;
  let deviceId = null;
  let tokenData = null;
  let tokenRefreshTimer = null;
  let sdkPromise = null;
  let connectPromise = null;
  let refreshPromise = null;
  let progressTimer = null;
  let playbackLimitMs = 15000;
  let playbackStartMs = 0;
  let lastState = null;
  let currentSong = null;
  let sdkReady = false;

  const $ = (selector) => document.querySelector(selector);
  const now = () => Date.now();
  const readJSON = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; }
    catch { return fallback; }
  };
  const writeJSON = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const normalise = (value) => String(value || '').toLocaleLowerCase('pt')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  function config() {
    const stored = readJSON(CONFIG_KEY, {});
    const publicConfig = window.MUSIKO_CONFIG || {};
    return {
      // Deployment config is authoritative; browser overrides are a fallback for local setup.
      clientId: String(publicConfig.spotifyClientId || stored.clientId || '').trim(),
      redirectUri: String(publicConfig.spotifyRedirectUri || stored.redirectUri || '').trim()
    };
  }

  function redirectUri() {
    const cfg = config();
    if (cfg.redirectUri) return cfg.redirectUri;
    // Spotify permits a dynamically assigned port only for explicit loopback IPs.
    return `${location.origin}/`;
  }

  function scheduleTokenRefresh() {
    clearTimeout(tokenRefreshTimer);
    if (!tokenData?.refresh_token || !tokenData.expires_at) return;
    const delay = Math.max(5000, tokenData.expires_at - now() - 120000);
    tokenRefreshTimer = setTimeout(async () => {
      try { await accessToken(true); }
      catch (error) {
        if (tokenData?.expires_at > now()) {
          tokenRefreshTimer = setTimeout(() => accessToken(true).catch((retryError) => setStatus(retryError.message)), 30000);
        } else setStatus(error.message || 'A sessão Spotify expirou.');
      }
    }, delay);
  }

  function saveToken(payload) {
    const refresh = payload.refresh_token || tokenData?.refresh_token || '';
    tokenData = {
      access_token: payload.access_token || tokenData?.access_token || '',
      token_type: payload.token_type || tokenData?.token_type || 'Bearer',
      scope: payload.scope || tokenData?.scope || SCOPES,
      expires_in: Number(payload.expires_in || 3600),
      expires_at: now() + Number(payload.expires_in || 3600) * 1000,
      refresh_token: refresh
    };
    writeJSON(TOKEN_KEY, tokenData);
    scheduleTokenRefresh();
  }

  function loadToken() {
    tokenData = readJSON(TOKEN_KEY, null);
    scheduleTokenRefresh();
    return tokenData;
  }

  async function requestToken(body) {
    const cfg = config();
    if (!cfg.clientId) throw new Error('Configura o Spotify Client ID nas definições.');
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: cfg.clientId, ...body })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const description = payload.error_description || payload.error || `HTTP ${response.status}`;
      const error = new Error(`Spotify OAuth: ${description}`); error.code = payload.error || response.status; throw error;
    }
    return payload;
  }

  async function accessToken(forceRefresh = false) {
    if (!tokenData) loadToken();
    if (!forceRefresh && tokenData?.access_token && tokenData.expires_at > now() + 90000) {
      return tokenData.access_token;
    }
    if (!tokenData?.refresh_token) {
      throw new Error('A sessão Spotify expirou. Volta a ligar a tua conta.');
    }
    if (!refreshPromise) {
      refreshPromise = requestToken({
        grant_type: 'refresh_token',
        refresh_token: tokenData.refresh_token
      }).then((payload) => {
        saveToken({ ...payload, refresh_token: payload.refresh_token || tokenData.refresh_token });
        return tokenData.access_token;
      }).catch((error) => {
        // A revoked refresh token requires a fresh consent flow; transient failures keep the session.
        if (error.code === 'invalid_grant') { localStorage.removeItem(TOKEN_KEY); tokenData = null; throw new Error('A autorização Spotify expirou ou foi revogada. Liga novamente a tua conta.'); }
        if (forceRefresh || tokenData?.expires_at <= now()) throw error;
        return tokenData.access_token;
      }).finally(() => { refreshPromise = null; });
    }
    return refreshPromise;
  }

  async function login() {
    const cfg = config();
    if (!cfg.clientId) throw new Error('Introduz o Client ID Spotify e guarda-o primeiro.');
    const verifierBytes = crypto.getRandomValues(new Uint8Array(64));
    const verifier = base64url(verifierBytes);
    const challenge = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const state = base64url(crypto.getRandomValues(new Uint8Array(24)));
    sessionStorage.setItem('musiko_spotify_verifier', verifier);
    sessionStorage.setItem('musiko_spotify_state', state);
    sessionStorage.setItem('musiko_spotify_redirect', redirectUri());

    const query = new URLSearchParams({
      client_id: cfg.clientId,
      response_type: 'code',
      redirect_uri: redirectUri(),
      scope: SCOPES,
      code_challenge_method: 'S256',
      code_challenge: challenge,
      state
    });
    location.assign(`https://accounts.spotify.com/authorize?${query.toString()}`);
  }

  async function handleCallback() {
    const params = new URLSearchParams(location.search);
    const code = params.get('code');
    const returnedState = params.get('state');
    const oauthError = params.get('error');
    if (!code && !oauthError) return false;
    if (oauthError) {
      history.replaceState({}, '', location.pathname + location.hash);
      throw new Error(`Autorização Spotify recusada: ${oauthError}`);
    }

    const expectedState = sessionStorage.getItem('musiko_spotify_state');
    const verifier = sessionStorage.getItem('musiko_spotify_verifier');
    const originalRedirect = sessionStorage.getItem('musiko_spotify_redirect');
    if (!expectedState || returnedState !== expectedState || !verifier || !originalRedirect) {
      throw new Error('Falha de segurança no retorno OAuth (state/verifier inválido). Volta a ligar a conta.');
    }
    if (originalRedirect !== redirectUri()) {
      throw new Error('O Redirect URI mudou durante o login. Confirma o endereço configurado no Dashboard.');
    }

    const payload = await requestToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: originalRedirect,
      code_verifier: verifier
    });
    saveToken(payload);
    sessionStorage.removeItem('musiko_spotify_verifier');
    sessionStorage.removeItem('musiko_spotify_state');
    sessionStorage.removeItem('musiko_spotify_redirect');
    history.replaceState({}, '', location.pathname + location.hash);
    setStatus('Spotify autenticado · pronto a ligar o leitor');
    return true;
  }

  async function api(path, options = {}) {
    const makeRequest = async (token) => fetch(`https://api.spotify.com/v1${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      }
    });
    let response = await makeRequest(await accessToken());
    if (response.status === 401) response = await makeRequest(await accessToken(true));
    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      throw new Error(`Limite de pedidos Spotify atingido${retryAfter ? `; tenta novamente dentro de ${retryAfter}s` : ''}.`);
    }
    if (!response.ok && response.status !== 204) {
      const payload = await response.json().catch(() => ({}));
      const reason = payload.error?.message || payload.error_description || `HTTP ${response.status}`;
      const error = new Error(`Spotify API: ${reason}`); error.status = response.status; throw error;
    }
    return response.status === 204 ? null : response.json();
  }

  function loadSdk() {
    if (window.Spotify?.Player) return Promise.resolve();
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('O Spotify Web Playback SDK não respondeu. Verifica bloqueadores e rede.')), 20000);
      window.onSpotifyWebPlaybackSDKReady = () => {
        sdkReady = true;
        clearTimeout(timeout);
        resolve();
      };
      const existing = document.querySelector(`script[src="${SDK_URL}"]`);
      if (!existing) {
        const script = document.createElement('script');
        script.src = SDK_URL;
        script.async = true;
        script.onerror = () => { clearTimeout(timeout); reject(new Error('Não foi possível descarregar o Spotify SDK.')); };
        document.head.appendChild(script);
      }
    }).catch((error) => { sdkPromise = null; throw error; });
    return sdkPromise;
  }

  function emitState(state) {
    lastState = state || null;
    const track = state?.track_window?.current_track || null;
    if (track) {
      const metadata = {
        id: track.id,
        uri: track.uri,
        name: track.name,
        artists: (track.artists || []).map((artist) => artist.name).join(', '),
        album: track.album?.name || '',
        image: [...(track.album?.images || [])].sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url || '',
        durationMs: state.duration || track.duration_ms || 0,
        positionMs: state.position || 0,
        paused: Boolean(state.paused)
      };
      window.dispatchEvent(new CustomEvent('musiko-spotify-state', { detail: metadata }));
    }
    if (!state || state.paused) {
      setStatus(state ? 'Spotify em pausa' : 'Spotify desligado');
    } else {
      setStatus('A reproduzir no Spotify');
    }
  }

  function createPlayer() {
    if (player || !window.Spotify?.Player) return player;
    player = new window.Spotify.Player({
      name: 'MUSiKO Player',
      volume: 0.78,
      getOAuthToken: (callback) => accessToken().then(callback).catch((error) => {
        console.error('Spotify token callback:', error);
        setStatus(error.message);
      })
    });
    player.addListener('ready', ({ device_id: id }) => {
      deviceId = id;
      setStatus('Leitor MUSiKO ligado · Premium ativo');
    });
    player.addListener('not_ready', () => {
      deviceId = null;
      setStatus('Leitor Spotify temporariamente indisponível');
    });
    player.addListener('player_state_changed', emitState);
    player.addListener('initialization_error', ({ message }) => setStatus(`Erro do leitor: ${message}`));
    player.addListener('authentication_error', ({ message }) => setStatus(`Erro de autenticação: ${message}`));
    player.addListener('account_error', ({ message }) => setStatus(`É necessário Spotify Premium: ${message}`));
    player.addListener('playback_error', ({ message }) => setStatus(`Falha de reprodução: ${message}`));
    player.addListener('autoplay_failed', () => setStatus('Clica novamente em Reproduzir para autorizar áudio neste browser.'));
    return player;
  }

  async function connect() {
    if (connectPromise) return connectPromise;
    connectPromise = (async () => {
      await loadSdk();
      createPlayer();
      await accessToken();
      if (!deviceId) {
        const connected = await player.connect();
        if (!connected) throw new Error('O navegador não conseguiu criar o dispositivo MUSiKO.');
        await new Promise((resolve, reject) => {
          if (deviceId) return resolve();
          const deadline = now() + 18000;
          const poll = setInterval(() => {
            if (deviceId) { clearInterval(poll); resolve(); }
            else if (now() >= deadline) { clearInterval(poll); reject(new Error('O leitor Spotify não ficou pronto a tempo.')); }
          }, 120);
        });
      }
      return player;
    })().finally(() => { connectPromise = null; });
    return connectPromise;
  }

  async function searchTracks(query) {
    const value = String(query || '').trim();
    if (!value || value.length > 180) throw new Error('Escreve um título ou artista para pesquisar.');
    const data = await api(`/search?type=track&limit=10&q=${encodeURIComponent(value)}`);
    return (data.tracks?.items || []).map((track) => ({
      id: track.id,
      uri: track.uri,
      title: track.name,
      artist: (track.artists || []).map((artist) => artist.name).join(', '),
      spotifyUrl: track.external_urls?.spotify || `https://open.spotify.com/track/${track.id}`,
      albumImage: [...(track.album?.images || [])].sort((a,b)=>(b.width||0)-(a.width||0))[0]?.url || '',
      album: track.album?.name || '',
      durationSeconds: Math.max(0, Math.round((track.duration_ms || 0) / 1000)),
      durationMs: track.duration_ms || 0
    }));
  }

  async function search(song) {
    if (!song.spotifyTrackId) {
      const linkedId = String(song.spotifyUrl || '').match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/i)?.[1];
      if (linkedId) song.spotifyTrackId = linkedId;
    }
    if (song.spotifyTrackId) {
      try { return await api(`/tracks/${encodeURIComponent(song.spotifyTrackId)}`); }
      catch (error) { console.warn('O Track ID guardado deixou de estar disponível; vou pesquisar novamente.', error); }
    }
    const query = `track:${song.title} artist:${song.artist}`;
    // Spotify's February 2026 developer-mode limit caps search limit at 10.
    const data = await api(`/search?type=track&limit=10&q=${encodeURIComponent(query)}`);
    const tracks = data.tracks?.items || [];
    if (!tracks.length) throw new Error('Não encontrei esta faixa no catálogo Spotify.');
    const wantedTitle = normalise(song.title);
    const wantedArtist = normalise(song.artist);
    const scored = tracks.map((track) => {
      const title = normalise(track.name);
      const artists = (track.artists || []).map((artist) => normalise(artist.name));
      const titleScore = title === wantedTitle ? 3 : (title.includes(wantedTitle) || wantedTitle.includes(title) ? 1.5 : 0);
      const artistScore = artists.some((artist) => artist === wantedArtist) ? 3 :
        (artists.some((artist) => artist.includes(wantedArtist) || wantedArtist.includes(artist)) ? 1.5 : 0);
      return { track, score: titleScore + artistScore, titleScore, artistScore };
    }).filter((candidate) => candidate.titleScore >= 1.5 && candidate.artistScore >= 1.5).sort((a, b) => b.score - a.score);
    if (!scored.length || scored[0].score < 3) {
      throw new Error('A pesquisa Spotify encontrou correspondências pouco seguras. Associa um link Spotify à música para evitar versões erradas.');
    }
    return scored[0].track;
  }

  function rememberTrack(song, track) {
    song.spotifyTrackId = track.id;
    song.spotifyUrl = track.external_urls?.spotify || `https://open.spotify.com/track/${track.id}`;
    const images = track.album?.images || [];
    song.albumImage = [...images].sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url || song.albumImage || '';
    song.spotifyName = track.name;
    song.spotifyArtist = (track.artists || []).map((artist) => artist.name).join(', ');
    return track;
  }

  async function play(song, options = {}) {
    // Call activateElement synchronously where possible, before any network/auth awaits.
    const activation = player?.activateElement?.().catch(() => null);
    const startMs = Math.max(0, Math.floor(Number(options.startMs ?? (Number(song.startAtSeconds) || 0) * 1000)));
    const durationMs = options.durationMs === null ? null : Math.max(100, Math.floor(Number(options.durationMs ?? 15000)));
    await connect();
    if (activation) await activation; else await player.activateElement().catch(() => {});
    setStatus('A pesquisar faixa no Spotify…');
    const track = rememberTrack(song, await search(song));
    if (track.duration_ms && startMs >= track.duration_ms) {
      throw new Error('O ponto de início definido fica depois da duração da faixa Spotify. Ajusta os segundos na Biblioteca.');
    }
    if (!deviceId) throw new Error('O leitor Spotify perdeu a ligação. Tenta novamente.');
    playbackLimitMs = durationMs;
    playbackStartMs = startMs;
    currentSong = song;

    // Ensure the SDK device is selected before issuing the play command.
    const transfer = await api('/me/player', {
      method: 'PUT', body: JSON.stringify({ device_ids: [deviceId], play: false })
    });
    void transfer;
    await api(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`, {
      method: 'PUT',
      body: JSON.stringify({ uris: [track.uri], position_ms: startMs })
    });

    clearInterval(progressTimer);
    progressTimer = setInterval(async () => {
      if (!player || !currentSong) return;
      try {
        const state = await player.getCurrentState();
        if (!state) return;
        emitState(state);
        if (!state.paused && playbackLimitMs !== null && state.position >= playbackStartMs + playbackLimitMs) {
          await pause();
          window.dispatchEvent(new CustomEvent('musiko-spotify-ended'));
        }
      } catch (error) { console.debug('Spotify progress tick:', error); }
    }, 250);
    setStatus(`A reproduzir ${track.name}`);
    return track;
  }

  async function pause() {
    clearInterval(progressTimer);
    progressTimer = null;
    if (player) await player.pause().catch(() => {});
    emitState(lastState ? { ...lastState, paused: true } : null);
  }

  async function resume() {
    if (!player) throw new Error('O leitor Spotify ainda não está ligado.');
    await player.resume();
    if (!progressTimer && playbackLimitMs !== null) {
      progressTimer = setInterval(async () => {
        const state = await player.getCurrentState().catch(() => null);
        if (state) {
          emitState(state);
          if (!state.paused && state.position >= playbackStartMs + playbackLimitMs) {
            await pause();
            window.dispatchEvent(new CustomEvent('musiko-spotify-ended'));
          }
        }
      }, 250);
    }
  }

  async function seek(positionMs) {
    if (!player) return;
    const value = Math.max(0, Math.floor(Number(positionMs) || 0));
    await player.seek(value);
    const state = await player.getCurrentState().catch(() => null);
    if (state) emitState(state);
    if (playbackLimitMs !== null && value >= playbackStartMs + playbackLimitMs) {
      await pause();
      window.dispatchEvent(new CustomEvent('musiko-spotify-ended'));
    }
  }

  async function setVolume(value) {
    if (!player) return;
    await player.setVolume(Math.max(0, Math.min(1, Number(value) / 100)));
  }

  async function setDuration(durationMs) {
    playbackLimitMs = durationMs === null ? null : Math.max(100, Number(durationMs) || 15000);
    if (playbackLimitMs !== null && lastState && lastState.position >= playbackStartMs + playbackLimitMs && !lastState.paused) {
      await pause();
      window.dispatchEvent(new CustomEvent('musiko-spotify-ended'));
    }
  }

  async function saveWinnerToPlaylist(song) {
    if (!song?.spotifyTrackId) rememberTrack(song, await search(song));
    const uri = `spotify:track:${song.spotifyTrackId}`;
    let playlistId = localStorage.getItem(PLAYLIST_KEY) || '';
    const saved = readJSON(SAVED_WINNERS_KEY, []);
    const savedUris = Array.isArray(saved) ? saved : [];
    if (savedUris.includes(uri) && playlistId) return { alreadySaved: true, playlistUrl: `https://open.spotify.com/playlist/${playlistId}` };

    if (!playlistId) {
      const playlist = await api('/me/playlists', {
        method: 'POST',
        body: JSON.stringify({
          name: 'MUSiKO — Vencedoras',
          description: 'Músicas vencedoras dos torneios MUSiKO.',
          public: false
        })
      });
      playlistId = playlist.id;
      localStorage.setItem(PLAYLIST_KEY, playlistId);
    }

    try {
      await api(`/playlists/${encodeURIComponent(playlistId)}/items`, {
        method: 'POST',
        body: JSON.stringify({ uris: [uri] })
      });
    } catch (error) {
      if (error.status !== 404) throw error;
      localStorage.removeItem(PLAYLIST_KEY);
      const playlist = await api('/me/playlists', {
        method: 'POST',
        body: JSON.stringify({ name: 'MUSiKO — Vencedoras', description: 'Músicas vencedoras dos torneios MUSiKO.', public: false })
      });
      localStorage.setItem(PLAYLIST_KEY, playlist.id);
      await api(`/playlists/${encodeURIComponent(playlist.id)}/items`, { method: 'POST', body: JSON.stringify({ uris: [uri] }) });
      playlistId = playlist.id;
    }
    writeJSON(SAVED_WINNERS_KEY, [...savedUris, uri]);
    return { alreadySaved: false, playlistUrl: `https://open.spotify.com/playlist/${playlistId}` };
  }

  function setStatus(message) {
    const node = $('#dock-status');
    if (node) node.textContent = String(message || '');
  }

  function saveConfig(clientId, redirect) {
    const current = readJSON(CONFIG_KEY, {});
    const next = { ...current };
    if (typeof clientId === 'string') next.clientId = clientId.trim();
    if (typeof redirect === 'string') next.redirectUri = redirect.trim();
    writeJSON(CONFIG_KEY, next);
  }

  function setup() {
    const cfg = config();
    const clientInput = $('#spotify-client-id');
    const redirectInput = $('#spotify-redirect-uri');
    const redirectInfo = $('#spotify-redirect-info');
    if (clientInput) clientInput.value = cfg.clientId;
    if (redirectInput) redirectInput.value = cfg.redirectUri;
    if (redirectInfo) redirectInfo.textContent = `URI de retorno usada: ${redirectUri()}`;

    $('#spotify-save-config')?.addEventListener('click', () => {
      const clientId = $('#spotify-client-id')?.value.trim() || '';
      const redirect = $('#spotify-redirect-uri')?.value.trim() || '';
      if (!/^[A-Za-z0-9]+$/.test(clientId)) return alert('Introduz um Spotify Client ID válido.');
      if (redirect && !/^https:\/\//i.test(redirect) && !/^http:\/\/127\.0\.0\.1(?::\d+)?\//i.test(redirect)) {
        return alert('O Redirect URI deve ser HTTPS (produção) ou usar 127.0.0.1 (local).');
      }
      saveConfig(clientId, redirect);
      if (redirectInfo) redirectInfo.textContent = `URI de retorno usada: ${redirectUri()}`;
      alert('Configuração guardada neste navegador.');
    });
    $('#spotify-connect')?.addEventListener('click', () => login().catch((error) => alert(error.message)));
    $('#spotify-disconnect')?.addEventListener('click', async () => {
      await pause();
      if (player) player.disconnect();
      player = null; deviceId = null; currentSong = null;
      clearInterval(progressTimer); progressTimer = null;
      localStorage.removeItem(TOKEN_KEY); tokenData = null; clearTimeout(tokenRefreshTimer); tokenRefreshTimer = null;
      setStatus('Spotify desligado neste navegador');
    });
  }

  window.MusikoSpotify = {
    play, search, searchTracks, connect, login, pause, resume, seek, setVolume, setDuration,
    saveWinnerToPlaylist, setup, handleCallback, setStatus,
    getRedirectUri: redirectUri,
    get connected() { if (!tokenData) loadToken(); return Boolean(tokenData?.access_token || tokenData?.refresh_token); },
    get state() { return lastState; }
  };

  document.addEventListener('DOMContentLoaded', async () => {
    setup();
    // Preload the SDK before the first audio click so browsers can honour the gesture.
    loadSdk().then(createPlayer).catch((error) => { setStatus(error.message); });
    try {
      await handleCallback();
      loadToken();
      if (tokenData?.refresh_token || (tokenData?.access_token && tokenData.expires_at > now())) {
        setStatus('Sessão Spotify disponível · liga o leitor quando quiseres');
      }
    } catch (error) {
      console.error(error);
      setStatus(error.message);
    }
  });
})();
