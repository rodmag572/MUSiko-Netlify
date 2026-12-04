(() => {
  'use strict';

  const STORE_KEY = 'musiko-library-v2';
  const LEGACY_STORE_KEY = 'musiko-library-v1';
  const CATALOG_VERSION_KEY = 'musiko-catalog-version';
  const CATALOG_VERSION = '6';
  const RETIRED_DEFAULT_TRACKS = new Set([
    'meme songs|the hamster dance|hampton the hamster',
    'meme songs|trololo song (i am very glad)|eduard khil',
    'meme songs|frolic|luciano michelini',
    'meme songs|the time is now|john cena',
    'meme songs|never gonna give you up (rickroll)|rick astley',
    'meme songs|mii shop channel theme|nintendo',
    'indie rock português|a minha casinha|xutos & pontapés',
    'indie rock português|amanhã é sempre longe demais|rui veloso',
    'indie rock português|o elevador da glória|rui veloso',
    'indie rock português|nasce selvagem|delfins',
    'indie rock português|1 lugar ao sol|delfins',
    'indie rock português|o vento mudou|josé cid',
    'indie rock português|deixem o pimba em paz|bruno nogueira & manuela azevedo'
  ]);
  const STATS_KEY = 'musiko-stats-v1';
  const TOURNAMENT_KEY = 'musiko-tournament-v1';
  const GENRE_COLORS = ['#a3e635','#8b5cf6','#c4b5fd','#84cc16','#7c3aed','#bef264','#a78bfa','#d9f99d','#6d28d9','#d8b4fe','#65a30d','#ede9fe','#4d7c0f'];
  const GENRE_EMOJI = {
    'K-pop':'✦','Rap':'◉','Hip hop':'⌁','90s hits':'▧','Indie rock':'✳','Indie rock português':'✦',
    'Boom bap':'▤','Boom bap brasileiro':'⌁','Metal':'⚡','Rock':'◈','Rap pop':'◉','Meme songs':'☺','EDM':'⟡'
  };
  const $ = (selector, root=document) => root.querySelector(selector);
  const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
  const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const shuffle = list => {
    const result = [...list];
    for (let i=result.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1)); [result[i],result[j]]=[result[j],result[i]]; }
    return result;
  };
  const pickPair = (pool, previousKey='') => {
    if (pool.length < 2) return null;
    const bag = shuffle(pool);
    let pair = [bag[0], bag[1]];
    if (previousKey && pairKey(pair) === previousKey && pool.length > 2) pair = [bag[0], bag[2]];
    return pair;
  };

  let songs = [];
  let defaults = [];
  let selectedSize = 16;
  let selectedGenres = new Set();
  let currentView = 'home';
  let duelPair = null;
  let duelNumber = 0;
  let lastPairKey = '';
  let survival = { lives:3, score:0, best:0, defender:null, pair:null, over:false };
  let tournament = null;
  let localAudio = null;
  let activePreviewTrack = null;
  let previewStopTimer = null;
  let previewIsPlaying = false;
  let previewMode = 'spotify';
  let previewDurationMs = 15000;
  let previewStartAtSeconds = 0;
  let playbackTrackDurationMs = 0;
  let spotifyPositionMs = 0;
  let spotifyPaused = true;
  let previewRequestToken = 0;
  let previewAbortController = null;
  let previewRequestTimeout = null;
  let previewLoading = false;
  let storageWarningShown = false;
  let toastTimer = null;
  let editingSongId = null;
  let libraryPage = 0;
  const LIBRARY_PAGE_SIZE = 50;
  let stats = { duels:0, wins:Object.create(null) };

  function storageGet(key, fallback=null) {
    try { return localStorage.getItem(key) ?? fallback; }
    catch (error) {
      if (!storageWarningShown) { storageWarningShown=true; showToast('O navegador bloqueou o armazenamento local. Algumas alterações podem não ficar guardadas.'); }
      console.warn('Local storage indisponível:', error);
      return fallback;
    }
  }

  function storageSet(key, value, quiet=false) {
    try { localStorage.setItem(key, value); return true; }
    catch (error) {
      console.warn('Não foi possível guardar dados locais:', error);
      if (!quiet && !storageWarningShown) {
        storageWarningShown = true;
        showToast('Não foi possível guardar. O armazenamento do navegador pode estar cheio ou bloqueado. Exporta uma cópia da biblioteca.');
      }
      return false;
    }
  }

  function saveTournamentState() {
    if (!tournament) { try { localStorage.removeItem(TOURNAMENT_KEY); } catch {} return true; }
    return storageSet(TOURNAMENT_KEY, JSON.stringify(tournament), true);
  }
  function restoreTournamentState() {
    const raw=storageGet(TOURNAMENT_KEY);
    if(!raw)return;
    try {
      const stored=JSON.parse(raw);
      if(!stored||!Number.isInteger(stored.size)||stored.size<2||stored.size>128||!Array.isArray(stored.rounds))return;
      const resolveSong=value=>value&&songs.find(song=>song.id===value.id)||null;
      const rounds=stored.rounds.map(round=>({
        name:String(round.name||'Ronda'),
        matches:(round.matches||[]).map(match=>{
          const a=resolveSong(match.a),b=resolveSong(match.b),winner=resolveSong(match.winner);
          if(!a||!b||(winner&&winner.id!==a.id&&winner.id!==b.id))throw new Error('Bracket inválida');
          return {a,b,winner};
        })
      }));
      if(!rounds.length||rounds.some(round=>!round.matches.length))return;
      const champion=resolveSong(stored.champion),runnerUp=resolveSong(stored.runnerUp);
      if(stored.champion&&!champion)return;
      tournament={size:stored.size,rounds,champion,runnerUp};
    } catch(error) {
      console.warn('O estado do torneio guardado não pôde ser recuperado:',error);
      try{localStorage.removeItem(TOURNAMENT_KEY);}catch{}
    }
  }

  async function loadInitialData() {
    try {
      const response = await fetch('./data/songs.json', {cache:'no-store'});
      if (!response.ok) throw new Error('HTTP '+response.status);
      defaults = await response.json();
    } catch (error) {
      console.warn('Não foi possível carregar data/songs.json. Executa o site através de um servidor local (ver README).', error);
      defaults = [];
      showToast('Não foi possível ler songs.json. Abre o projeto através de um servidor local.');
    }
    const saved = storageGet(STORE_KEY);
    if (saved) {
      try {
        songs = normalizeSongs(JSON.parse(saved));
        // Upgrade older local libraries with newly curated defaults while preserving
        // user-added tracks, edits and existing platform/preview links.
        if (storageGet(CATALOG_VERSION_KEY) !== CATALOG_VERSION) {
          // Remove only untouched entries superseded by this editorial revision.
          // User-enriched versions (direct links or authorized previews) are retained.
          songs = songs.filter(song => !(RETIRED_DEFAULT_TRACKS.has(trackKey(song)) && !song.spotifyUrl && !song.youtubeUrl && !song.previewUrl));
          const keys = new Set(songs.map(song => trackKey(song)));
          const ids = new Set(songs.map(song => song.id));
          normalizeSongs(defaults).forEach(defaultSong => {
            const key = trackKey(defaultSong);
            const existing = songs.find(song => song.id === defaultSong.id) || songs.find(song => trackKey(song) === key);
            if (existing) {
              if (!existing.youtubeUrl) existing.youtubeUrl = defaultSong.youtubeUrl || '';
              if (!existing.previewUrl) existing.previewUrl = defaultSong.previewUrl || '';
              if (!existing.spotifyUrl) existing.spotifyUrl = defaultSong.spotifyUrl || '';
              return;
            }
            let candidate = {...defaultSong};
            if (ids.has(candidate.id)) {
              const base = candidate.id;
              let suffix = 2;
              while (ids.has(`${base}-${suffix}`)) suffix++;
              candidate.id = `${base}-${suffix}`;
            }
            songs.push(candidate);
            ids.add(candidate.id);
            keys.add(key);
          });
        }
      } catch (error) {
        storageSet('musiko-corrupt-library-backup', saved, true);
        console.warn('Biblioteca local inválida; foi criada uma cópia de recuperação.', error);
        songs = normalizeSongs(defaults);
        showToast('A biblioteca local estava danificada. Foi criada uma cópia de recuperação e carregada a coleção base.');
      }
    } else {
      songs = normalizeSongs(defaults);
      // Migrate old browser data: keep user-added songs and existing external links.
      const legacy = storageGet(LEGACY_STORE_KEY);
      if (legacy) {
        try {
          const oldSongs = normalizeSongs(JSON.parse(legacy));
          const keys = new Set(songs.map(song => trackKey(song)));
          oldSongs.forEach(oldSong => {
            const match = songs.find(song => song.id === oldSong.id) || songs.find(song => trackKey(song) === trackKey(oldSong));
            if (match) {
              if (oldSong.spotifyUrl) match.spotifyUrl = oldSong.spotifyUrl;
              if (oldSong.youtubeUrl) match.youtubeUrl = oldSong.youtubeUrl;
              if (oldSong.previewUrl) match.previewUrl = oldSong.previewUrl;
            } else {
              songs.push(oldSong);
              keys.add(trackKey(oldSong));
            }
          });
        } catch { /* ignore an invalid legacy snapshot */ }
      }
    }
    // Netlify Blobs is the shared source of truth when the cloud API is available.
    // Keep the browser copy as an offline fallback, not as the multi-device database.
    try {
      const cloudResponse = await fetch('/api/songs', {cache:'no-store'});
      if (cloudResponse.ok) {
        const cloudPayload = await cloudResponse.json();
        if (Array.isArray(cloudPayload.songs)) songs = normalizeSongs(cloudPayload.songs);
      }
    } catch (cloudError) { console.warn('Catálogo cloud indisponível; a usar cópia local.', cloudError); }
    storageSet(STORE_KEY, JSON.stringify(songs), true);
    storageSet(CATALOG_VERSION_KEY, CATALOG_VERSION, true);
    try {
      const storedStats=JSON.parse(storageGet(STATS_KEY, '{}') || '{}');
      stats={duels:Math.max(0,Number(storedStats.duels)||0),wins:Object.create(null)};
      if (storedStats.wins && typeof storedStats.wins==='object' && !Array.isArray(storedStats.wins)) {
        Object.entries(storedStats.wins).forEach(([id,count])=>{const n=Math.floor(Number(count));if(id && Number.isFinite(n) && n>0)stats.wins[id]=n;});
      }
    } catch { stats={duels:0,wins:Object.create(null)}; }
    restoreTournamentState();
    selectedGenres = new Set(getGenres());
    renderAll();
  }

  function trackKey(song) {
    return `${String(song.genre||'').trim().toLocaleLowerCase('pt')}|${String(song.title||'').trim().toLocaleLowerCase('pt')}|${String(song.artist||'').trim().toLocaleLowerCase('pt')}`;
  }

  function safeHttpUrl(value, allowedHosts=null) {
    const raw=String(value||'').trim();
    if(!raw) return '';
    try {
      const url=new URL(raw);
      if(!['https:','http:'].includes(url.protocol) || url.username || url.password) return '';
      if(allowedHosts && (url.protocol!=='https:' || !allowedHosts.includes(url.hostname.toLowerCase()))) return '';
      return url.href;
    } catch { return ''; }
  }

  function safeAudioUrl(value) {
    const normalized=safeHttpUrl(value);
    if(!normalized)return '';
    try {
      const url=new URL(normalized);
      if(url.protocol==='https:' || ['localhost','127.0.0.1','::1'].includes(url.hostname))return url.href;
      return '';
    } catch { return ''; }
  }

  function normalizeSongs(items) {
    if (!Array.isArray(items)) throw new Error('A biblioteca deve ser uma lista de músicas (JSON array ou CSV).');
    if(items.length>10000) throw new Error('O ficheiro contém mais de 10.000 músicas. Divide-o em ficheiros mais pequenos.');
    const seen = new Set();
    return items.map((item, index) => {
      if(!item || typeof item!=='object') return null;
      const title = String(item.title || item.trackName || '').trim().slice(0,240);
      const artist = String(item.artist || item.artistName || '').trim().slice(0,240);
      const genre = String(item.genre || item.primaryGenreName || 'Sem género').trim().slice(0,100);
      if (!title || !artist || !genre) return null;
      let base = String(item.id || `song-${index+1}`).replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,100) || `song-${index+1}`;
      if(['__proto__','prototype','constructor'].includes(base.toLowerCase()))base=`song-${base}`;
      let id = base, n=2;
      while (seen.has(id)) id = `${base}-${n++}`;
      seen.add(id);
      let spotify=String(item.spotifyUrl || item.spotify || item.url || '').trim();
      const spotifyUri=spotify.match(/^spotify:track:([A-Za-z0-9]+)$/i);
      if(spotifyUri) spotify=`https://open.spotify.com/track/${spotifyUri[1]}`;
      return {
        id,title,artist,genre,
        spotifyUrl:safeHttpUrl(spotify,['open.spotify.com']),
        youtubeUrl:safeHttpUrl(item.youtubeUrl || item.youtube || '', ['youtube.com','www.youtube.com','youtu.be','m.youtube.com']),
        previewUrl:safeAudioUrl(item.previewUrl || item.audioPreviewUrl || ''),
        spotifyTrackId:String(item.spotifyTrackId||'').trim(), albumImage:safeHttpUrl(item.albumImage||item.coverUrl||''), customImage:String(item.customImage||'').startsWith('data:image/')?String(item.customImage):'', startAtSeconds:Math.max(0,Math.min(3600,Number(item.startAtSeconds)||0)),
        customStart:item.customStart===null||item.customStart===undefined||item.customStart===''?null:Math.max(0,Math.min(3600,Number(item.customStart)||0)),
        customEnd:item.customEnd===null||item.customEnd===undefined||item.customEnd===''?null:Math.max(0,Math.min(3600,Number(item.customEnd)||0)),
        isActive:item.isActive!==false, wins:Math.max(0,Math.floor(Number(item.wins)||0)), durationSeconds:Math.max(0,Math.floor(Number(item.durationSeconds)||0))
      };
    }).filter(Boolean);
  }

  function saveLibrary() {
    const saved=storageSet(STORE_KEY, JSON.stringify(songs));
    renderCounts();
    renderGenreSelects();
    return saved;
  }
  function saveStats() { return storageSet(STATS_KEY, JSON.stringify(stats)); }
  function getGenres() { return [...new Set(songs.map(s=>s.genre))].sort((a,b)=>a.localeCompare(b,'pt')); }
  function getPool(genres='all') {
    // Multi-genre selections can contain the same recording more than once.
    // Keep only the first occurrence of each title/artist pair in actual duels.
    const candidates=songs.filter(song => song.isActive!==false && (genres === 'all' || genres.includes(song.genre)));
    const seen=new Set();
    return candidates.filter(song=>{
      const key=`${String(song.title).trim().toLocaleLowerCase('pt')}|${String(song.artist).trim().toLocaleLowerCase('pt')}`;
      if(seen.has(key)) return false;
      seen.add(key); return true;
    });
  }
  function pairKey(pair) { return pair.map(song=>song.id).sort().join('|'); }
  function renderAll() {
    renderCounts(); renderGenreSelects(); renderTournamentGenres(); renderLibrary(); renderRanking(); renderSurvivalHud();
    $('#side-song-count').textContent = songs.length;
    $('#stat-genres').textContent = getGenres().length;
    $('#stat-duels').textContent = stats.duels || 0;
    $('#stat-songs').textContent = songs.length;
  }
  function renderCounts() {
    $('#side-song-count').textContent = songs.length;
    $('#stat-songs').textContent = songs.length;
    $('#stat-genres').textContent = getGenres().length;
    $('#stat-duels').textContent = stats.duels || 0;
    if ($('#eligible-count')) updateEligibleCount();
    renderCatalogSummary();
  }
  function renderCatalogSummary() {
    const genres=getGenres();
    const totals=new Map(genres.map(genre=>[genre,0]));
    songs.forEach(song=>totals.set(song.genre,(totals.get(song.genre)||0)+1));
    const counts=genres.map(genre=>totals.get(genre)||0);
    const note=$('#catalog-summary');
    if(note) {
      const balanced=counts.length && counts.every(n=>n===130);
      note.textContent=balanced
        ? `A biblioteca contém ${songs.length} músicas: 130 faixas em cada um dos ${genres.length} géneros. Podes continuar a editar ou importar faixas.`
        : `A biblioteca contém ${songs.length} músicas distribuídas por ${genres.length} géneros. A coleção é editável e pode continuar a crescer.`;
    }
    const countsNode=$('#genre-counts');
    if(countsNode) countsNode.innerHTML=genres.map(genre=>`<span><b>${safe(genre)}</b> ${totals.get(genre)||0}</span>`).join('');
  }
  function renderGenreSelects() {
    const genreOptions = getGenres().map(g=>`<option value="${safe(g)}">${safe(g)}</option>`).join('') || '<option value="Sem género">Sem género</option>';
    const duel = $('#duel-genre-filter');
    const lib = $('#library-filter');
    const newGenre = $('#new-song-genre');
    if (duel) { const val=duel.value || 'all'; duel.innerHTML=`<option value="all">Todos os géneros</option>${genreOptions}`; duel.value=[...duel.options].some(o=>o.value===val)?val:'all'; }
    if (lib) { const val=lib.value || 'all'; lib.innerHTML=`<option value="all">Todos os géneros</option>${genreOptions}`; lib.value=[...lib.options].some(o=>o.value===val)?val:'all'; }
    if (newGenre) newGenre.innerHTML=genreOptions;
  }
  function renderTournamentGenres() {
    const root = $('#tournament-genres');
    if (!root) return;
    const genres=getGenres();
    root.innerHTML=genres.map((genre,i)=>`<label class="genre-check"><input type="checkbox" value="${safe(genre)}" aria-label="Incluir género ${safe(genre)}" ${selectedGenres.has(genre)?'checked':''}><span class="genre-dot" style="--genre-color:${GENRE_COLORS[i%GENRE_COLORS.length]}"></span><span>${safe(genre)}</span></label>`).join('');
    $('#genre-selected-count').textContent=`${selectedGenres.size} selecionados`;
    const selectAll=$('#select-all-genres');
    if(selectAll)selectAll.textContent=selectedGenres.size===genres.length?'Desselecionar todos':'Selecionar todos';
    updateEligibleCount();
  }
  function updateEligibleCount() {
    const count=getPool([...selectedGenres]).length;
    const node=$('#eligible-count');
    if(node) node.textContent=count;
    $('#genre-selected-count').textContent=`${selectedGenres.size} selecionados`;
    const create=$('#create-tournament');
    create.disabled=count<selectedSize;
    create.setAttribute('aria-disabled',String(count<selectedSize));
    create.title=count<selectedSize?`São necessárias ${selectedSize} músicas; existem ${count} disponíveis.`:'Criar torneio com a seleção atual.';
  }
  function switchView(view) {
    if (currentView !== view) stopLocalPreview();
    currentView=view;
    $$('.view').forEach(section=>section.classList.toggle('active',section.id===`view-${view}`));
    $$('.nav-item[data-view]').forEach(button=>{const active=button.dataset.view===view;button.classList.toggle('active',active);button.setAttribute('aria-current',active?'page':'false');});
    if (location.hash !== `#${view}`) history.replaceState(null,'',`#${view}`);
    const labels={home:'INÍCIO',tournament:'TORNEIO',duel:'DUELO RÁPIDO',survival:'SOBREVIVÊNCIA',ranking:'RANKING PESSOAL',library:'BIBLIOTECA',settings:'DADOS & DEFINIÇÕES'};
    $('#top-context').textContent=labels[view] || 'INÍCIO';
    if(view==='ranking') renderRanking();
    if(view==='library') renderLibrary();
    if(view==='tournament'){renderTournamentGenres();if(tournament)renderBracket();}
    if(view==='duel') startQuickDuel();
    window.scrollTo({top:0,behavior:'smooth'});
  }
  function showToast(message) {
    const node=$('#toast');
    node.textContent=message;
    node.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>node.classList.remove('show'),3000);
  }
  function spotifyUrlFor(song) {
    const value=String(song.spotifyUrl||'').trim();
    const uri=value.match(/^spotify:track:([A-Za-z0-9]+)$/i);
    if(uri) return `https://open.spotify.com/track/${uri[1]}`;
    if(/^https:\/\/open\.spotify\.com\//i.test(value)) return value;
    return `https://open.spotify.com/search/${encodeURIComponent(song.title+' '+song.artist)}`;
  }
  function youtubeUrlFor(song) {
    const value=String(song.youtubeUrl||'').trim();
    if(/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(value)) return value;
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(song.title+' '+song.artist)}`;
  }
  function selectedDurationMs() {
    const value=$('#dock-duration')?.value || '15';
    return value==='full'?null:Math.max(1,Number(value)||15)*1000;
  }
  function formatTime(ms) {
    const seconds=Math.max(0,Math.floor((Number(ms)||0)/1000));
    return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
  }
  function updateDockProgress(positionMs, durationMs) {
    const position=Math.max(0,Number(positionMs)||0), duration=Math.max(1,Number(durationMs)||0);
    const progress=$('#dock-progress');
    if(progress){progress.max=String(Math.max(1000,duration));progress.value=String(Math.min(position,duration));}
    const time=$('#dock-time');if(time)time.textContent=`${formatTime(position)} / ${formatTime(duration)}`;
  }
  function updateDockArtwork(url) {
    const image=$('#dock-art');
    if(!image)return;
    if(url){image.src=url;image.classList.remove('hidden');}else{image.removeAttribute('src');image.classList.add('hidden');}
  }
  async function playLocalPreview(song) {
    if (!song) return;
    if (activePreviewTrack?.id===song.id && previewIsPlaying) { await stopLocalPreview(false); window.MusikoSpotify?.setStatus('Pausado'); return; }
    await stopLocalPreview(false);
    activePreviewTrack=song; previewLoading=true;
    const hasCustomRange=song.customStart!==null&&song.customStart!==undefined&&song.customEnd!==null&&song.customEnd!==undefined&&Number(song.customEnd)>Number(song.customStart);
    previewStartAtSeconds=hasCustomRange?Math.max(0,Number(song.customStart)):Math.max(0,Number(song.startAtSeconds)||0);
    previewDurationMs=hasCustomRange?Math.max(100,(Number(song.customEnd)-Number(song.customStart))*1000):selectedDurationMs();
    playbackTrackDurationMs=0;
    $('#audio-dock')?.classList.remove('hidden'); $('#dock-title').textContent=song.title;
    $('#dock-subtitle').textContent=song.artist; updateDockArtwork(song.customImage||song.albumImage||'');
    $('#dock-status').textContent='A ligar ao Spotify…'; $('#dock-toggle').textContent='Ⅱ'; updatePreviewButtons();
    try {
      if (!window.MusikoSpotify) throw new Error('Integração Spotify não carregada. Atualiza a página.');
      try {
        previewMode='spotify';
        const track=await window.MusikoSpotify.play(song,{startMs:previewStartAtSeconds*1000,durationMs:previewDurationMs});
        song.spotifyTrackId=track.id; song.spotifyUrl=track.external_urls?.spotify||`https://open.spotify.com/track/${track.id}`;
        song.albumImage=track.album?.images?.slice().sort((a,b)=>(b.width||0)-(a.width||0))[0]?.url||song.albumImage||'';
        $('#dock-title').textContent=track.name||song.title;
        $('#dock-subtitle').textContent=(track.artists||[]).map(a=>a.name).join(', ')||song.artist;
        updateDockArtwork(song.customImage||song.albumImage||'');
        const card=$(`[data-song-card="${CSS.escape(song.id)}"]`);
        if(card && song.albumImage){let img=card.querySelector('.album-art');if(!img){img=document.createElement('img');img.className='album-art';img.alt=`Capa de ${song.title}`;card.querySelector('.song-cover')?.append(img);}img.src=song.customImage||song.albumImage;}
        saveLibrary();
        $('#dock-status').textContent=previewDurationMs===null?'A REPRODUZIR · FAIXA COMPLETA':`A REPRODUZIR · ${Math.round(previewDurationMs/1000)} SEGUNDOS`;
        previewIsPlaying=true;
      } catch(spotifyError) {
        // A preview URL é apenas fallback quando existe uma fonte de áudio autorizada.
        if(!song.previewUrl) throw spotifyError;
        previewMode='preview';
        if (!localAudio) localAudio=$('#local-preview-audio');
        localAudio.src=song.previewUrl;
        await new Promise((resolve,reject)=>{
          if(localAudio.readyState>=1)return resolve();
          const onReady=()=>{cleanup();resolve();},onError=()=>{cleanup();reject(new Error('O preview autorizado não pôde ser carregado.'));};
          const cleanup=()=>{localAudio.removeEventListener('loadedmetadata',onReady);localAudio.removeEventListener('error',onError);};
          localAudio.addEventListener('loadedmetadata',onReady,{once:true});localAudio.addEventListener('error',onError,{once:true});
          localAudio.load();
        });
        if(previewStartAtSeconds>=localAudio.duration)throw new Error('O ponto de início definido fica depois do preview disponível.');
        localAudio.currentTime=previewStartAtSeconds;
        localAudio.volume=(Number($('#dock-volume')?.value)||78)/100;
        await localAudio.play();
        $('#dock-status').textContent='PREVIEW AUTORIZADO · MODO ALTERNATIVO';
        previewIsPlaying=true;
      }
      previewLoading=false; updatePreviewButtons();
    } catch(error) {
      previewLoading=false; previewIsPlaying=false; activePreviewTrack=null;
      $('#dock-status').textContent='REPRODUÇÃO INDISPONÍVEL';
      showToast(error.message||'Não foi possível iniciar a reprodução.');
      updatePreviewButtons();
    }
  }
  function startPreviewSafetyStop() {
    if (previewStopTimer) clearTimeout(previewStopTimer);
    if(previewDurationMs===null)return;
    const elapsed=Math.max(0,(Number(localAudio?.currentTime)||0)-previewStartAtSeconds);
    const remaining=Math.max(0,previewDurationMs/1000-elapsed);
    previewStopTimer=setTimeout(()=>stopLocalPreview(true),Math.max(100,remaining*1000));
  }
  async function stopLocalPreview(showEnded=false) {
    previewRequestToken++;
    if(previewRequestTimeout){window.clearTimeout(previewRequestTimeout);previewRequestTimeout=null;}
    if(previewAbortController){previewAbortController.abort();previewAbortController=null;}
    previewLoading=false;
    if(previewStopTimer)clearTimeout(previewStopTimer);
    previewStopTimer=null;
    try { await window.MusikoSpotify?.pause(); } catch(error) { console.debug('Falha ao pausar Spotify:',error); }
    if(!localAudio)localAudio=$('#local-preview-audio');
    if(localAudio){try{localAudio.pause();localAudio.currentTime=0;}catch(e){/* source may not be ready */}}
    previewIsPlaying=false;spotifyPaused=true;activePreviewTrack=null;
    if($('#dock-status'))$('#dock-status').textContent=showEnded?'EXCERTO TERMINADO':'PRONTO PARA OUVIR';
    if($('#dock-toggle'))$('#dock-toggle').textContent='▶';
    updatePreviewButtons();
  }
  async function toggleDockPlayback() {
    if(previewMode==='preview' && localAudio){
      if(localAudio.paused){await localAudio.play();}else{localAudio.pause();}
      return;
    }
    if(!activePreviewTrack)return;
    try {
      if(spotifyPaused){await window.MusikoSpotify?.resume();spotifyPaused=false;previewIsPlaying=true;$('#dock-toggle').textContent='Ⅱ';}
      else{await window.MusikoSpotify?.pause();spotifyPaused=true;previewIsPlaying=false;$('#dock-toggle').textContent='▶';}
      updatePreviewButtons();
    }catch(error){showToast(error.message||'Não foi possível alterar a reprodução.');}
  }
  function updatePreviewButtons() {
    $$('[data-preview-song]').forEach(btn=>{
      const same=activePreviewTrack?.id===btn.dataset.previewSong;
      btn.disabled=previewLoading && !same;
      btn.textContent=same?(previewLoading?'◌ A procurar…':previewIsPlaying?'Ⅱ Pausar':'▶ Reproduzir'):'▶ Ouvir aqui · 15s';
      btn.classList.toggle('playing',same && previewIsPlaying);
      btn.classList.toggle('loading',same && previewLoading);
      btn.setAttribute('aria-pressed',String(same && previewIsPlaying));
      const track=songs.find(song=>song.id===btn.dataset.previewSong);
      const label=track?`${track.title} — ${track.artist}`:'esta música';
      btn.setAttribute('aria-label',same?(previewLoading?`A procurar preview de ${label}`:previewIsPlaying?`Pausar preview de ${label}`:`Reproduzir preview de ${label}`):`Ouvir ${label} durante 15 segundos`);
    });
  }
  function songCard(song, side, onChoose) {
    const genreIndex=Math.max(0,getGenres().indexOf(song.genre));
    const glyph=GENRE_EMOJI[song.genre] || song.title.slice(0,1).toUpperCase();
    return `<article class="song-card" data-song-card="${safe(song.id)}" aria-label="Música em duelo: ${safe(song.title)} por ${safe(song.artist)}">
      <div class="song-cover" style="--cover-hue:${genreIndex*27}">
        <span class="cover-stamp">${side==='A'?'CONTENDER 01':'CONTENDER 02'}</span>
        ${song.customImage||song.albumImage?`<img class="album-art" src="${safe(song.customImage||song.albumImage)}" alt="Capa de ${safe(song.title)}" loading="lazy">`: `<span class="cover-glyph">${safe(glyph)}</span>`}<span class="cover-number">MK / ${side}</span>
      </div>
      <div class="song-info"><div class="song-genre">${safe(song.genre)}</div><h3>${safe(song.title)}</h3><p>${safe(song.artist)}</p>
        <div class="song-meta"><a class="listen-btn" href="${safe(spotifyUrlFor(song))}" target="_blank" rel="noopener noreferrer">SPOTIFY ↗</a><a class="spotify-link" href="${safe(youtubeUrlFor(song))}" target="_blank" rel="noopener noreferrer">YOUTUBE ↗</a></div>
        <button type="button" class="local-preview-btn" data-preview-song="${safe(song.id)}" aria-pressed="false">▶ Ouvir aqui · 15s</button><div class="listen-note">Spotify Premium · duração ajustável no leitor</div>
        <button type="button" class="song-select" data-choose-song="${safe(song.id)}">ESCOLHER ESTA MÚSICA <span aria-hidden="true">→</span></button>
      </div>
    </article>`;
  }
  function renderDuelBoard(root, pair, onChoose, label='ESCOLHE A TUA FAVORITA') {
    if(!pair) { root.innerHTML=`<div class="duel-instruction">Não existem músicas suficientes neste filtro. Adiciona mais músicas à biblioteca.</div>`; return; }
    root.innerHTML=`${songCard(pair[0],'A',onChoose)}<div class="vs-column"><span class="vs-line"></span><span class="vs-circle">VS</span><span class="vs-line"></span></div>${songCard(pair[1],'B',onChoose)}<div class="duel-instruction">${safe(label)} · OUVE 15 SEGUNDOS DE CADA MÚSICA AQUI ANTES DE DECIDIR</div>`;
    root.querySelectorAll('[data-preview-song]').forEach(btn=>btn.addEventListener('click',()=>{const s=songs.find(x=>x.id===btn.dataset.previewSong);if(s)playLocalPreview(s);}));
    root.querySelectorAll('[data-choose-song]').forEach(btn=>btn.addEventListener('click',async()=>{const chosen=songs.find(x=>x.id===btn.dataset.chooseSong); if(chosen){await stopLocalPreview();onChoose(chosen,pair);}}));
  }

  function startQuickDuel() {
    const genre=$('#duel-genre-filter')?.value || 'all';
    const pool=getPool(genre==='all'?'all':[genre]);
    duelPair=pickPair(pool,lastPairKey);
    if(!duelPair){renderDuelBoard($('#duel-board'),null,()=>{});showToast('Precisas de pelo menos duas músicas neste género.');return;}
    duelNumber++;
    $('#duel-round').textContent=`DUELO #${String(duelNumber).padStart(2,'0')}`;
    $('#duel-streak').textContent=`${duelNumber-1} escolhas`;
    renderDuelBoard($('#duel-board'),duelPair,(chosen,pair)=>{
      recordWin(chosen); stats.duels=(stats.duels||0)+1;saveStats();
      lastPairKey=pairKey(pair);
      $('#stat-duels').textContent=stats.duels;
      showToast(`Escolheste “${chosen.title}”. Próximo duelo!`);
      startQuickDuel();
    });
  }

  function startSurvival(reset=false) {
    if(reset) survival={lives:3,score:0,best:Number(storageGet('musiko-survival-best','0')||0),defender:null,pair:null,over:false};
    if(survival.over) return;
    const pool=getPool('all');
    if(pool.length<2){showToast('Adiciona pelo menos duas músicas à biblioteca.');return;}
    if(!survival.defender) survival.defender=shuffle(pool)[0];
    const challenger=shuffle(pool.filter(song=>song.id!==survival.defender.id))[0];
    survival.pair=[survival.defender,challenger];
    renderSurvivalHud();
    renderDuelBoard($('#survival-board'),survival.pair,(chosen,pair)=>{
      stats.duels=(stats.duels||0)+1;recordWin(chosen);saveStats();
      $('#stat-duels').textContent=stats.duels;
      if(chosen.id===survival.defender.id){
        survival.score++;
        survival.best=Math.max(survival.best,survival.score);
        storageSet('musiko-survival-best',String(survival.best));
        showToast('Defendeste o título. A sequência continua!');
      } else {
        survival.lives--;
        survival.score=0;
        survival.defender=chosen;
        if(survival.lives<=0){survival.over=true;renderSurvivalHud();$('#survival-board').innerHTML=`<div class="duel-instruction">FIM DO JOGO · A TUA MELHOR SEQUÊNCIA FOI ${survival.best}. <button class="btn btn-primary" id="survival-play-again">Tentar novamente →</button></div>`;$('#survival-play-again').addEventListener('click',()=>startSurvival(true));return;}
        showToast('Mudaste de favorita. Perdeste uma vida, mas continuas em jogo.');
      }
      renderSurvivalHud();startSurvival();
    },'MANTÉM A MÚSICA CAMPEÃ PARA CONTINUAR A SEQUÊNCIA');
  }
  function renderSurvivalHud() {
    if(!$('#survival-lives')) return;
    $('#survival-lives').innerHTML=Array.from({length:3},(_,i)=>`<span class="${i>=survival.lives?'off':''}">♥</span>`).join('');
    $('#survival-score').textContent=survival.score;
    $('#survival-best').textContent=Math.max(survival.best,Number(storageGet('musiko-survival-best','0')||0));
  }

  function recordWin(song) {
    stats.wins=stats.wins||Object.create(null);
    stats.wins[song.id]=(stats.wins[song.id]||0)+1;
    song.wins=Math.max(0,Number(song.wins)||0)+1;
    saveStats();
    fetch('/api/win',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({songId:song.id})}).catch(error=>console.debug('Vitória não sincronizada:',error));
    if(currentView==='ranking')renderRanking();
  }
  function renderRanking() {
    const node=$('#ranking-list');if(!node)return;
    const ranking=Object.entries(stats.wins||{}).map(([id,wins])=>({song:songs.find(s=>s.id===id),wins})).filter(x=>x.song).sort((a,b)=>b.wins-a.wins).slice(0,50);
    if(!ranking.length){node.innerHTML='<div class="table-empty">Ainda não tens escolhas registadas. Joga alguns duelos para começar o ranking.</div>';}
    else node.innerHTML=ranking.map((item,i)=>`<div class="ranking-row"><span class="rank-num">${String(i+1).padStart(2,'0')}</span><div><div class="rank-title">${safe(item.song.title)}</div><div class="rank-artist">${safe(item.song.artist)}</div></div><span class="rank-genre">${safe(item.song.genre)}</span><span class="rank-points">${item.wins} ${item.wins===1?'VITÓRIA':'VITÓRIAS'}</span></div>`).join('');
  }

  function renderLibrary() {
    const tbody=$('#library-table-body');if(!tbody)return;
    const search=($('#library-search')?.value||'').trim().toLocaleLowerCase('pt');
    const genre=$('#library-filter')?.value||'all';
    const filtered=songs.filter(song=>(genre==='all'||song.genre===genre)&&`${song.title} ${song.artist}`.toLocaleLowerCase('pt').includes(search));
    const pageCount=Math.max(1,Math.ceil(filtered.length/LIBRARY_PAGE_SIZE));
    libraryPage=Math.min(Math.max(0,libraryPage),pageCount-1);
    const start=libraryPage*LIBRARY_PAGE_SIZE;
    const pageSongs=filtered.slice(start,start+LIBRARY_PAGE_SIZE);
    const countLabel=$('#library-count');
    if(countLabel)countLabel.textContent=filtered.length?`${start+1}–${Math.min(start+LIBRARY_PAGE_SIZE,filtered.length)} de ${filtered.length} músicas`:`0 músicas`;
    const pageInfo=$('#library-page-info');
    if(pageInfo)pageInfo.textContent=`Página ${libraryPage+1} de ${pageCount}`;
    const previous=$('#library-prev'),next=$('#library-next');
    if(previous)previous.disabled=libraryPage===0;
    if(next)next.disabled=libraryPage>=pageCount-1;
    if(!filtered.length){tbody.innerHTML='<tr><td colspan="6" class="table-empty">Não foram encontradas músicas. Experimenta alterar a pesquisa ou o género.</td></tr>';return;}
    tbody.innerHTML=pageSongs.map((song,i)=>`<tr><td>${String(start+i+1).padStart(2,'0')}</td><td><div class="library-track-cell">${song.customImage||song.albumImage?`<img src="${safe(song.customImage||song.albumImage)}" alt="" loading="lazy">`:``}<span class="track-title">${safe(song.title)}</span></div></td><td class="track-artist">${safe(song.artist)}</td><td><span class="genre-pill">${safe(song.genre)}</span></td><td><a class="table-spotify" href="${safe(spotifyUrlFor(song))}" target="_blank" rel="noopener noreferrer">Spotify ↗</a> <a class="table-spotify" href="${safe(youtubeUrlFor(song))}" target="_blank" rel="noopener noreferrer">YouTube ↗</a></td><td><button type="button" class="table-action" data-edit-song="${safe(song.id)}" title="Editar música" aria-label="Editar ${safe(song.title)}">✎</button> <button type="button" class="table-action" data-delete-song="${safe(song.id)}" title="Remover música" aria-label="Remover ${safe(song.title)}">×</button></td></tr>`).join('');
    tbody.querySelectorAll('[data-edit-song]').forEach(btn=>btn.addEventListener('click',()=>{
      const song=songs.find(s=>s.id===btn.dataset.editSong);if(!song)return;
      editingSongId=song.id;
      const form=$('#song-form');form.elements.title.value=song.title;form.elements.artist.value=song.artist;form.elements.genre.value=song.genre;form.elements.spotifyUrl.value=song.spotifyUrl||'';form.elements.youtubeUrl.value=song.youtubeUrl||'';form.elements.previewUrl.value=song.previewUrl||'';form.elements.albumImage.value=song.albumImage||'';form.elements.startAtSeconds.value=Number(song.startAtSeconds)||0;form.elements.customImage.value=song.customImage||'';$('#song-image-preview').src=song.customImage||song.albumImage||'';$('#song-image-preview').dataset.imageData=song.customImage||'';
      $('#modal-heading').innerHTML='Editar <em>música.</em>';
      $('#song-modal').classList.remove('hidden');
      window.setTimeout(()=>form.elements.title.focus(),50);
    }));
    tbody.querySelectorAll('[data-delete-song]').forEach(btn=>btn.addEventListener('click',()=>{
      const song=songs.find(s=>s.id===btn.dataset.deleteSong);if(!song)return;
      if(!confirm(`Remover “${song.title}” da biblioteca?`))return;
      if(activePreviewTrack?.id===song.id) stopLocalPreview();
      songs=songs.filter(s=>s.id!==song.id);delete stats.wins[song.id];const saved=saveLibrary();saveStats();renderAll();showToast(saved?`“${song.title}” foi removida.`:'A música foi removida nesta sessão, mas a alteração não ficou guardada. Exporta a biblioteca.');
    }));
  }

  function roundNameForCount(participants) {
    if (participants === 2) return 'Final';
    if (participants === 4) return 'Meias-finais';
    if (participants === 8) return 'Quartos-de-final';
    if (participants === 16) return 'Oitavos-de-final';
    if (participants === 32) return '16 avos-de-final';
    if (participants === 64) return '32 avos-de-final';
    if (participants === 128) return '64 avos-de-final';
    return `Ronda de ${participants}`;
  }

  function renderBracket() {
    if(!tournament)return;
    const area=$('#tournament-area');
    const currentRound=tournament.rounds[tournament.rounds.length-1];
    const currentIndex=currentRound.matches.findIndex(match=>!match.winner);
    const currentMatch=currentIndex>=0?currentRound.matches[currentIndex]:null;
    const totalMatches=tournament.size-1;
    const played=tournament.rounds.reduce((sum,r)=>sum+r.matches.filter(m=>m.winner).length,0);
    const champion=tournament.champion;
    const progress=Math.round(played/totalMatches*100);
    const roundHtml=tournament.rounds.map((round,ri)=>{
      const active=ri===tournament.rounds.length-1;
      const done=round.matches.filter(m=>m.winner).length;
      return `<div class="round-col ${active?'round-active':''}"><h4>${safe(round.name)} <small>${done}/${round.matches.length}</small></h4><div class="round-slots">${round.matches.map((match,mi)=>{
        if(match.winner) return `<div class="bracket-match revealed"><span class="winner">✓ ${safe(match.winner.title)}</span><small>AVANÇA</small></div>`;
        if(active && mi===currentIndex) return `<div class="bracket-match match-current"><span>CONFRONTO ATUAL</span><small>EM JOGO</small></div>`;
        return `<div class="bracket-match match-hidden"><span>?</span><small>${active?'POR REVELAR':'AGUARDA'}</small></div>`;
      }).join('')}</div></div>`;
    }).join('');
    area.innerHTML=`<div class="tournament-head"><div><div class="mode-kicker">${champion?'CAMPEONATO CONCLUÍDO':'PROGRESSO DO CAMPEONATO'}</div><h2>${champion?'Temos uma campeã!':'Um confronto de cada vez.'}</h2><p>${played} de ${totalMatches} confrontos concluídos · ${tournament.size} músicas inscritas</p><div class="tournament-progress" role="progressbar" aria-label="Progresso do torneio" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><span style="width:${progress}%"></span></div></div><button class="btn btn-outline" id="new-tournament">Novo torneio</button></div>
      ${champion?`<div class="champion-banner"><span class="mode-kicker">VENCEDORA DO TORNEIO</span><h2>${safe(champion.title)}</h2><p>${safe(champion.artist)} · ${safe(champion.genre)}</p><div class="podium-second"><strong>2.º lugar</strong><span>${safe(tournament.runnerUp?.title||'Finalista')}</span><small>${safe(tournament.runnerUp?.artist||'')}</small></div><button type="button" class="btn btn-primary" id="save-champion-spotify">Guardar vencedora na playlist Spotify</button></div>`:''}
      <div class="bracket-rounds" aria-label="Fases do torneio">${roundHtml}</div>
      ${!champion?`<div class="match-reveal-hud"><div><span class="mode-kicker">RONDA ${tournament.rounds.length} · CONFRONTO ${currentIndex+1} DE ${currentRound.matches.length}</span><strong>O próximo duelo só é revelado quando chega a tua vez.</strong></div><span class="reveal-counter">${played+1}<small> / ${totalMatches}</small></span></div><div id="tournament-current"></div>`:''}`;
    $('#new-tournament').addEventListener('click',()=>{stopLocalPreview();tournament=null;saveTournamentState();area.classList.add('hidden');$('#size-options').scrollIntoView({behavior:'smooth',block:'center'});});
    $('#save-champion-spotify')?.addEventListener('click',async()=>{const button=$('#save-champion-spotify');button.disabled=true;button.textContent='A guardar na Spotify…';try{const result=await window.MusikoSpotify.saveWinnerToPlaylist(champion);button.textContent=result.alreadySaved?'Já estava guardada ✓':'Guardada na playlist ✓';showToast(result.alreadySaved?'A vencedora já estava na playlist MUSiKO.':'Música adicionada à playlist privada MUSiKO — Vencedoras.');}catch(error){button.disabled=false;button.textContent='Guardar vencedora na playlist Spotify';showToast(error.message||'Não foi possível guardar a música.');}});
    if(currentMatch&&!champion){
      renderDuelBoard($('#tournament-current'),[currentMatch.a,currentMatch.b],chosen=>{
        currentMatch.winner=chosen;
        recordWin(chosen);stats.duels=(stats.duels||0)+1;saveStats();$('#stat-duels').textContent=stats.duels;
        const finished=currentRound.matches.every(m=>m.winner);
        if(finished){
          const winners=currentRound.matches.map(m=>m.winner);
          if(winners.length===1){tournament.champion=winners[0];tournament.runnerUp=currentRound.matches[0].a.id===winners[0].id?currentRound.matches[0].b:currentRound.matches[0].a;}
          else {const name=roundNameForCount(winners.length);tournament.rounds.push({name,matches:Array.from({length:winners.length/2},(_,i)=>({a:winners[i*2],b:winners[i*2+1],winner:null}))});}
        }
        saveTournamentState();
        renderBracket();
        if(!tournament.champion) $('#tournament-current')?.scrollIntoView({behavior:'smooth',block:'center'});
      },`ESCOLHE A MÚSICA QUE AVANÇA · ${currentRound.name.toUpperCase()}`);
    }
    area.classList.remove('hidden');
  }
  function createTournament() {
    const pool=getPool([...selectedGenres]);
    if(!selectedGenres.size){showToast('Seleciona pelo menos um género para criar o torneio.');return;}
    if(pool.length<selectedSize){showToast(`São necessárias ${selectedSize} músicas; a seleção atual contém ${pool.length}.`);return;}
    const entrants=shuffle(pool).slice(0,selectedSize);
    tournament={size:selectedSize,rounds:[{name:roundNameForCount(selectedSize),matches:Array.from({length:selectedSize/2},(_,i)=>({a:entrants[i*2],b:entrants[i*2+1],winner:null}))}],champion:null,runnerUp:null};
    saveTournamentState();$('#tournament-area').classList.remove('hidden');renderBracket();$('#tournament-area').scrollIntoView({behavior:'smooth',block:'start'});
  }

  function startRankingDuel() {
    const pair=pickPair(getPool('all'),lastPairKey);if(!pair){showToast('Precisas de mais músicas na biblioteca.');return;}
    const container=$('#ranking-duel');
    renderDuelBoard(container,pair,chosen=>{recordWin(chosen);lastPairKey=pairKey(pair);stats.duels=(stats.duels||0)+1;saveStats();$('#stat-duels').textContent=stats.duels;showToast(`Mais um voto para “${chosen.title}”.`);renderRanking();startRankingDuel();},'COMPARA DUAS MÚSICAS PARA ATUALIZAR O TEU TOP');
  }

  function addSong(song) {
    const normalized=normalizeSongs([{...song,id:`song-${Date.now()}`}])[0];
    if(!normalized)throw new Error('Preenche o título, artista e género da música.');
    const duplicate=songs.some(existing=>trackKey(existing)===trackKey(normalized));
    if(duplicate)throw new Error('Esta música já existe na biblioteca com o mesmo artista e género.');
    songs.push(normalized);const saved=saveLibrary();renderAll();showToast(saved?`“${normalized.title}” foi adicionada.`:`“${normalized.title}” foi adicionada apenas nesta sessão; exporta a biblioteca para não perder a alteração.`);
  }
  function downloadFile(filename, content, type='application/json') {
    const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');
    a.href=url;a.download=filename;a.hidden=true;document.body.appendChild(a);a.click();a.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function parseCSV(text) {
    const source=String(text||'').replace(/^\uFEFF/,'');
    const firstLine=(source.split(/\r?\n/,1)[0]||'');
    const candidates=[',',';','\t'];
    const delimiterCounts=Object.fromEntries(candidates.map(delimiter=>[delimiter,0]));
    let inQuotes=false;
    for(let i=0;i<firstLine.length;i++){
      const ch=firstLine[i];
      if(ch==='\"'&&inQuotes&&firstLine[i+1]==='\"'){i++;continue;}
      if(ch==='\"'){inQuotes=!inQuotes;continue;}
      if(!inQuotes&&Object.hasOwn(delimiterCounts,ch))delimiterCounts[ch]++;
    }
    const delimiter=candidates.sort((a,b)=>delimiterCounts[b]-delimiterCounts[a])[0];
    const rows=[];let row=[],cell='',quoted=false;
    for(let i=0;i<source.length;i++){
      const ch=source[i],next=source[i+1];
      if(ch==='"'&&quoted&&next==='"'){cell+='"';i++;}
      else if(ch==='"')quoted=!quoted;
      else if(ch===delimiter&&!quoted){row.push(cell);cell='';}
      else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&next==='\n')i++;row.push(cell);if(row.some(v=>v.trim()))rows.push(row);row=[];cell='';}
      else cell+=ch;
    }
    if(quoted) throw new Error('O CSV tem aspas por fechar. Verifica o ficheiro exportado.');
    row.push(cell);if(row.some(v=>v.trim()))rows.push(row);
    if(!rows.length)return [];
    const headers=rows.shift().map(h=>h.replace(/^\uFEFF/,'').trim().toLowerCase());
    if(!headers.includes('title')&&!headers.includes('trackname')) throw new Error('O CSV precisa de uma coluna "title" ou "trackName".');
    if(!headers.includes('artist')&&!headers.includes('artistname')) throw new Error('O CSV precisa de uma coluna "artist" ou "artistName".');
    return rows.map(values=>Object.fromEntries(headers.map((h,i)=>[h,values[i]||'']))).map(r=>({id:r.id,title:r.title||r.trackname,artist:r.artist||r.artistname,genre:r.genre||'Sem género',spotifyUrl:r.spotifyurl||r.spotify||'',youtubeUrl:r.youtubeurl||r.youtube||'',previewUrl:r.previewurl||r.audiopreviewurl||''}));
  }


  const audioElement=$('#local-preview-audio');
  if(audioElement){
    audioElement.addEventListener('play',()=>{previewLoading=false;previewIsPlaying=!!activePreviewTrack;spotifyPaused=false;$('#dock-toggle').textContent='Ⅱ';startPreviewSafetyStop();updatePreviewButtons();});
    audioElement.addEventListener('pause',()=>{previewIsPlaying=false;if(previewStopTimer)clearTimeout(previewStopTimer);previewStopTimer=null;spotifyPaused=true;$('#dock-toggle').textContent='▶';updatePreviewButtons();if(activePreviewTrack&&!previewLoading)$('#dock-status').textContent='PAUSADO';});
    audioElement.addEventListener('timeupdate',()=>{updateDockProgress(audioElement.currentTime*1000,(audioElement.duration||0)*1000);if(previewDurationMs!==null&&audioElement.currentTime>=previewStartAtSeconds+previewDurationMs/1000)stopLocalPreview(true);});
    audioElement.addEventListener('ended',()=>stopLocalPreview(true));
    audioElement.addEventListener('error',()=>{if(activePreviewTrack){$('#dock-status').textContent='NÃO FOI POSSÍVEL CARREGAR';showToast('Não foi possível carregar o preview autorizado.');}});
  }
  $('#dock-toggle')?.addEventListener('click',toggleDockPlayback);
  $('#dock-progress')?.addEventListener('change',async event=>{const target=event.currentTarget,position=Number(target.value)||0;try{if(previewMode==='preview'&&localAudio){localAudio.currentTime=position/1000;}else{await window.MusikoSpotify?.seek(position);}}catch(error){showToast(error.message||'Não foi possível alterar a posição.');}});
  $('#dock-volume')?.addEventListener('input',event=>{const value=Number(event.currentTarget.value)||0;if(previewMode==='preview'&&localAudio){localAudio.volume=value/100;}else{window.MusikoSpotify?.setVolume(value).catch(error=>console.debug(error));}});
  $('#dock-duration')?.addEventListener('change',event=>{const song=activePreviewTrack;const custom=song&&song.customStart!==null&&song.customStart!==undefined&&song.customEnd!==null&&song.customEnd!==undefined&&Number(song.customEnd)>Number(song.customStart);previewDurationMs=custom?Math.max(100,(Number(song.customEnd)-Number(song.customStart))*1000):(event.currentTarget.value==='full'?null:Number(event.currentTarget.value)*1000);window.MusikoSpotify?.setDuration(previewDurationMs).catch(error=>console.debug(error));if(previewMode==='preview'&&localAudio&& !localAudio.paused)startPreviewSafetyStop();});
  window.addEventListener('musiko-spotify-state',event=>{
    const state=event.detail||{};spotifyPositionMs=state.positionMs||0;playbackTrackDurationMs=state.durationMs||0;spotifyPaused=!!state.paused;
    if(state.name)$('#dock-title').textContent=state.name;
    if(state.artists)$('#dock-subtitle').textContent=`${state.artists}${state.album?` · ${state.album}`:''}`;
    if(state.image)updateDockArtwork(activePreviewTrack?.customImage||activePreviewTrack?.albumImage||state.image);
    updateDockProgress(state.positionMs,state.durationMs);
    if($('#dock-toggle'))$('#dock-toggle').textContent=state.paused?'▶':'Ⅱ';
    if(activePreviewTrack){previewIsPlaying=!state.paused;updatePreviewButtons();}
  });

  // Navigation and page entry points
  $$('.nav-item[data-view]').forEach(button=>button.addEventListener('click',()=>switchView(button.dataset.view)));
  $$('[data-open-mode]').forEach(button=>button.addEventListener('click',()=>switchView(button.dataset.openMode)));
  $('#hero-start').addEventListener('click',()=>switchView('tournament'));
  $('#profile-shortcut')?.addEventListener('click',()=>switchView('settings'));
  $('#size-options').addEventListener('click',event=>{
    const button=event.target.closest('[data-size]');if(!button)return;
    selectedSize=Number(button.dataset.size);$$('#size-options button').forEach(b=>b.classList.toggle('selected',b===button));updateEligibleCount();
  });
  $('#tournament-genres').addEventListener('change',event=>{
    if(event.target.matches('input[type="checkbox"]')){if(event.target.checked)selectedGenres.add(event.target.value);else selectedGenres.delete(event.target.value);updateEligibleCount();}
  });
  $('#select-all-genres').addEventListener('click',()=>{selectedGenres=selectedGenres.size===getGenres().length?new Set():new Set(getGenres());renderTournamentGenres();$('#select-all-genres').textContent=selectedGenres.size===getGenres().length?'Desselecionar todos':'Selecionar todos';});
  $('#create-tournament').addEventListener('click',createTournament);
  $('#duel-genre-filter').addEventListener('change',()=>{duelNumber=0;startQuickDuel();});
  $('#survival-reset').addEventListener('click',()=>startSurvival(true));
  $('#library-search').addEventListener('input',()=>{libraryPage=0;renderLibrary();});
  $('#library-filter').addEventListener('change',()=>{libraryPage=0;renderLibrary();});
  $('#library-prev').addEventListener('click',()=>{libraryPage=Math.max(0,libraryPage-1);renderLibrary();});
  $('#library-next').addEventListener('click',()=>{libraryPage++;renderLibrary();});
  $('#library-add').addEventListener('click',()=>{editingSongId=null;$('#song-form').reset();$('#song-image-preview').src='';$('#song-image-preview').dataset.imageData='';$('#modal-heading').innerHTML='Nova <em>música.</em>';$('#song-modal').classList.remove('hidden');window.setTimeout(()=>$('#song-form [name="title"]')?.focus(),50);});
  $('#modal-close').addEventListener('click',()=>{$('#song-modal').classList.add('hidden');editingSongId=null;$('#library-add').focus();});
  $('#song-modal').addEventListener('click',e=>{if(e.target.id==='song-modal'){$('#song-modal').classList.add('hidden');editingSongId=null;$('#library-add').focus();}});
  $('#song-form').addEventListener('submit',event=>{
    event.preventDefault();
    const form=event.currentTarget;
    const data=Object.fromEntries(new FormData(form).entries()); data.customImage=$('#song-image-preview').dataset.imageData||'';
    try {
      const normalized=normalizeSongs([{...data,id:editingSongId || `song-${Date.now()}`}])[0];
      if(!normalized) throw new Error('Preenche o título, artista e género da música.');
      const invalidFields=[];
      if(data.spotifyUrl.trim()&&!normalized.spotifyUrl)invalidFields.push('Spotify');
      if(data.youtubeUrl.trim()&&!normalized.youtubeUrl)invalidFields.push('YouTube');
      if(data.previewUrl.trim()&&!normalized.previewUrl)invalidFields.push('preview');
      normalized.albumImage=safeHttpUrl(data.albumImage||''); normalized.customImage=data.customImage||''; const prior=editingSongId?songs.find(x=>x.id===editingSongId):null; if(prior){normalized.spotifyTrackId=prior.spotifyTrackId||'';if(!normalized.albumImage)normalized.albumImage=prior.albumImage||'';if(!normalized.customImage)normalized.customImage=prior.customImage||'';}
      if(invalidFields.length)throw new Error(`Verifica os endereços de ${invalidFields.join(', ')}. Usa URLs HTTPS válidos e domínios reconhecidos.`);
      const duplicate=songs.some(song=>trackKey(song)===trackKey(normalized)&&song.id!==editingSongId);
      if(duplicate)throw new Error('Já existe uma música com o mesmo título, artista e género.');

      const wasEditing=Boolean(editingSongId);
      if(wasEditing){
        const index=songs.findIndex(song=>song.id===editingSongId);
        if(index<0)throw new Error('Esta música já não existe na biblioteca.');
        songs[index]=normalized;
      } else { songs.push(normalized); }
      const saved=saveLibrary();renderAll();
      showToast(saved?`“${normalized.title}” foi ${wasEditing?'atualizada':'adicionada'}.`:`“${normalized.title}” foi alterada nesta sessão, mas não ficou guardada no navegador. Exporta a biblioteca.`);
      editingSongId=null;form.reset();$('#song-modal').classList.add('hidden');$('#modal-heading').innerHTML='Nova <em>música.</em>';
    } catch(error) {
      showToast(error.message || 'Não foi possível guardar a música.');
    }
  });
  $('#export-library').addEventListener('click',()=>{downloadFile('musiko-songs.json',JSON.stringify(songs,null,2));showToast('Exportação preparada. Guarda o ficheiro num local seguro.');});
  $('#import-file').addEventListener('change',async event=>{
    const file=event.target.files?.[0];if(!file)return;
    const importLabel=$('.file-label');if(importLabel){importLabel.setAttribute('aria-busy','true');importLabel.classList.add('is-loading');}
    showToast('A validar o ficheiro de biblioteca…');
    try{
      if(file.size>5*1024*1024)throw new Error('O ficheiro excede 5 MB. Divide a biblioteca em ficheiros mais pequenos.');
      const text=await file.text();let data;
      if(file.name.toLowerCase().endsWith('.csv'))data=parseCSV(text);else data=JSON.parse(text.replace(/^\uFEFF/,''));
      const normalized=normalizeSongs(data);
      if(!normalized.length)throw new Error('Não encontrei músicas válidas.');
      const duplicateKeys=new Set();
      const unique=normalized.filter(song=>{const key=`${song.title.toLocaleLowerCase('pt')}|${song.artist.toLocaleLowerCase('pt')}|${song.genre.toLocaleLowerCase('pt')}`;if(duplicateKeys.has(key))return false;duplicateKeys.add(key);return true;});
      const duplicateNote=unique.length!==normalized.length?`\nForam removidas ${normalized.length-unique.length} entradas repetidas.`:'';
      const invalidNote=(Array.isArray(data)&&data.length>normalized.length)?`\nForam ignoradas ${data.length-normalized.length} linhas sem título/artista válidos.`:'';
      if(!confirm(`Importar ${unique.length} músicas? A biblioteca atual será substituída.${duplicateNote}${invalidNote}`))return;
      const oldSongs=songs;
      const oldWins=stats.wins||Object.create(null);
      const winsByTrack=new Map(oldSongs.map(song=>[trackKey(song),Number(oldWins[song.id])||0]));
      const winsById=new Map(oldSongs.map(song=>[song.id,Number(oldWins[song.id])||0]));
      const nextWins=Object.create(null);
      unique.forEach(song=>{const wins=winsById.get(song.id)||winsByTrack.get(trackKey(song))||0;if(wins>0)nextWins[song.id]=wins;});
      songs=unique;stats.wins=nextWins;selectedGenres=new Set(getGenres());const saved=saveLibrary();saveStats();renderAll();showToast(saved?`${songs.length} músicas importadas. O ranking das faixas mantidas foi preservado.`:'A biblioteca foi importada nesta sessão, mas não ficou guardada no navegador. Exporta uma cópia.');
    }catch(error){showToast(`Erro na importação: ${error.message}`);}
    finally{event.target.value='';if(importLabel){importLabel.removeAttribute('aria-busy');importLabel.classList.remove('is-loading');}}
  });
  $('#restore-library').addEventListener('click',()=>{
    if(!defaults.length){showToast('A biblioteca original não está disponível. Confirma que data/songs.json existe.');return;}
    if(!confirm('Repor a biblioteca de demonstração e perder as alterações locais?'))return;
    songs=normalizeSongs(defaults);stats={duels:0,wins:Object.create(null)};const saved=saveLibrary();saveStats();storageSet(CATALOG_VERSION_KEY,CATALOG_VERSION);renderAll();showToast(saved?'Biblioteca reposta.':'Biblioteca reposta nesta sessão, mas não foi possível guardar a alteração.');
  });
  $('#reset-ranking').addEventListener('click',()=>{
    if(!confirm('Queres limpar as vitórias registadas? A contagem total de duelos será mantida.'))return;
    stats.wins=Object.create(null);saveStats();renderRanking();showToast('Ranking limpo.');
  });
  // Add a comparison station to the ranking page.
  const rankingHeader=$('.ranking-header');
  if(rankingHeader){const compare=document.createElement('button');compare.className='btn btn-primary';compare.id='ranking-compare';compare.textContent='Comparar músicas →';rankingHeader.appendChild(compare);compare.addEventListener('click',()=>{$('#ranking-duel').classList.remove('hidden');startRankingDuel();});}
  const rankingPanel=$('.ranking-panel');
  if(rankingPanel){const station=document.createElement('div');station.id='ranking-duel';station.className='duel-board hidden';station.style.margin='20px 0';rankingPanel.insertBefore(station,$('#ranking-list'));}

  // Per-song cover editor: URL or local image (resized before storing).
  $('#song-image-file')?.addEventListener('change', async e=>{const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith('image/')){showToast('Escolhe um ficheiro de imagem.');return;}try{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file)});const img=new Image();img.onload=()=>{const canvas=document.createElement('canvas'),scale=Math.min(1,700/Math.max(img.width,img.height));canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);const url=canvas.toDataURL('image/jpeg',.82);$('#song-image-preview').src=url;$('#song-image-preview').dataset.imageData=url;};img.src=data;}catch{showToast('Não foi possível carregar esta imagem.');}});
  $('#song-image-url')?.addEventListener('click',()=>{const url=$('#song-form').elements.albumImage.value.trim();if(/^https:\/\//i.test(url)){ $('#song-image-preview').src=url; $('#song-image-preview').dataset.imageData=''; }else showToast('Introduz primeiro um URL HTTPS de imagem.');});
  window.addEventListener('musiko-spotify-ended',()=>{previewIsPlaying=false;previewLoading=false;activePreviewTrack=null;spotifyPaused=true;$('#dock-status').textContent='EXCERTO TERMINADO';$('#dock-toggle').textContent='▶';updatePreviewButtons();});
  // Navigation and keyboard accessibility.
  $$('a.brand, .footer a[href="#home"]').forEach(link=>link.addEventListener('click',event=>{event.preventDefault();switchView('home');}));
  $('#modal-close').setAttribute('aria-label','Fechar formulário');
  $('#dock-close')?.addEventListener('click',()=>{stopLocalPreview();$('#audio-dock').classList.add('hidden');});
  $('#song-modal').setAttribute('role','dialog');
  $('#song-modal').setAttribute('aria-modal','true');
  $('#song-modal').setAttribute('aria-labelledby','modal-heading');
  $('#song-modal').addEventListener('keydown',event=>{
    if(event.key==='Escape'){$('#song-modal').classList.add('hidden');editingSongId=null;$('#library-add').focus();return;}
    if(event.key==='Tab'){
      const focusable=$$('#song-modal button:not([disabled]),#song-modal input:not([disabled]),#song-modal select:not([disabled]),#song-modal a[href]');
      if(!focusable.length)return;
      const first=focusable[0],last=focusable[focusable.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }
  });
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('#song-modal').classList.contains('hidden')){$('#song-modal').classList.add('hidden');editingSongId=null;}});
  window.addEventListener('beforeunload',()=>{if(localAudio){localAudio.pause();localAudio.removeAttribute('src');}});

  // Only user-authorized/local preview URLs are played in-app. Commercial catalogue links open on their source platform.

  loadInitialData().then(()=>{
    renderGenreSelects();renderTournamentGenres();
    const initialPair=pickPair(songs);
    if(initialPair) renderDuelBoard($('#duel-board'),initialPair,(chosen,pair)=>{recordWin(chosen);stats.duels=(stats.duels||0)+1;saveStats();startQuickDuel();},'ESCOLHE A TUA FAVORITA');
    startSurvival(true);
    const hash=location.hash.replace(/^#/, '');
    if(['home','tournament','duel','survival','ranking','library','settings'].includes(hash) && hash!=='home')switchView(hash);
  }).catch(error=>{console.error('Falha ao iniciar MUSiKO:',error);showToast('O MUSiKO não conseguiu iniciar corretamente. Atualiza a página ou repõe a biblioteca.');});
})();
