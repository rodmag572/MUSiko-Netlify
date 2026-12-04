(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  let songs = [];
  let selectedId = null;
  let selected = null;
  const api = async (path, options = {}) => {
    const response = await fetch(path, { credentials: 'same-origin', ...options, headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) } });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `Erro HTTP ${response.status}`);
    return payload;
  };
  function toast(message) { const node=$('#toast');node.textContent=message;node.classList.add('show');setTimeout(()=>node.classList.remove('show'),2800); }
  function message(node, text, error=false) { node.textContent=text;node.classList.toggle('error',error); }
  function duration(song) { return Math.max(0, Number(song?.durationSeconds) || 0); }
  function hasRange(song) { return song?.customStart !== null && song?.customStart !== undefined && song?.customEnd !== null && song?.customEnd !== undefined && Number(song.customEnd)>Number(song.customStart); }
  function fmt(seconds) { const s=Math.max(0,Math.floor(Number(seconds)||0));return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`; }
  function safe(value) { return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function showApp() { $('#login-view').hidden=true;$('#admin-view').hidden=false; }
  function showLogin() { $('#login-view').hidden=false;$('#admin-view').hidden=true; }
  async function checkSession() { try { const result=await api('/api/admin/session');if(result.authenticated){showApp();await refresh();}else showLogin(); } catch { showLogin(); } }
  async function refresh(keepSelection=true) {
    const old=keepSelection?selectedId:null;
    const data=await api('/api/admin/songs');songs=data.songs||[];renderStats(data.stats||{});renderList();
    if(old&&songs.some(song=>song.id===old))selectSong(old);else if(!old)clearEditor();
  }
  function renderStats(stats) { $('#stat-total').textContent=stats.total??songs.length;$('#stat-active').textContent=stats.active??0;$('#stat-ranges').textContent=stats.withRange??0;$('#stat-wins').textContent=stats.wins??0;$('#top-winners').innerHTML=(stats.topWinners||[]).length?stats.topWinners.map(song=>`<span class="winner-chip">${safe(song.title)} <b>${song.wins}</b></span>`).join(''):'<span class="hint">Ainda não existem vitórias registadas.</span>'; }
  function renderList() {
    const q=$('#library-search').value.trim().toLocaleLowerCase('pt');const range=$('#range-filter').value;const active=$('#active-filter').value;
    const filtered=songs.filter(song=>`${song.title} ${song.artist}`.toLocaleLowerCase('pt').includes(q)&&(range==='all'||(range==='defined'?hasRange(song):!hasRange(song)))&&(active==='all'||(active==='active'?song.isActive!==false:song.isActive===false)));
    $('#song-list').innerHTML=filtered.map(song=>`<button class="song-item ${song.id===selectedId?'active':''}" data-id="${safe(song.id)}"><img src="${safe(song.albumImage||'')}" alt="" onerror="this.style.visibility='hidden'"><span><strong>${safe(song.title)}</strong><small>${safe(song.artist)} · ${safe(song.genre||'Sem género')}</small></span><small class="state">${hasRange(song)?'CORTE ✓':song.isActive===false?'INATIVA':'ATIVA'}</small></button>`).join('')||'<div class="empty-state">Não foram encontradas músicas.</div>';
    $('#list-count').textContent=`${filtered.length} de ${songs.length} músicas`;
    $('#song-list').querySelectorAll('[data-id]').forEach(button=>button.addEventListener('click',()=>selectSong(button.dataset.id)));
  }
  function clearEditor() { selectedId=null;selected=null;$('#song-editor').hidden=true;$('#empty-editor').hidden=false;renderList(); }
  function selectSong(id) {
    selected=songs.find(song=>song.id===id);if(!selected)return;selectedId=id;$('#empty-editor').hidden=true;$('#song-editor').hidden=false;
    $('#song-cover').src=selected.albumImage||'';$('#song-name').textContent=selected.title;$('#song-artist-label').textContent=selected.artist;$('#song-duration-label').textContent=duration(selected)?`Duração: ${fmt(duration(selected))}`:'Duração: desconhecida';
    $('#edit-title').value=selected.title;$('#edit-artist').value=selected.artist;$('#edit-genre').value=selected.genre||'Sem género';$('#edit-duration').value=duration(selected)||'';$('#edit-spotify').value=selected.spotifyUrl||'';$('#edit-active').checked=selected.isActive!==false;
    const d=duration(selected)||300;['start-slider','end-slider'].forEach(id=>{$(`#${id}`).max=d;});
    $('#custom-start').value=hasRange(selected)?selected.customStart:'';$('#custom-end').value=hasRange(selected)?selected.customEnd:'';
    $('#start-slider').value=hasRange(selected)?selected.customStart:0;$('#end-slider').value=hasRange(selected)?selected.customEnd:d;
    $('#timeline-duration').textContent=fmt(d);syncRange();message($('#editor-message'),'');renderList();
  }
  function syncRange(source) {
    const d=Math.max(1,Number($('#edit-duration').value)||duration(selected)||300);
    if(source==='start-slider' && $('#custom-end').value==='') $('#custom-end').value=d;
    if(source==='end-slider' && $('#custom-start').value==='') $('#custom-start').value=0;
    const bothSet=$('#custom-start').value!==''&&$('#custom-end').value!=='';
    let start=$('#custom-start').value===''?0:Number($('#custom-start').value);let end=$('#custom-end').value===''?d:Number($('#custom-end').value);
    start=Math.max(0,Math.min(d,start));end=Math.max(0,Math.min(d,end));
    if(source==='start-slider')$('#custom-start').value=start.toFixed(1).replace(/\.0$/,'');
    if(source==='end-slider')$('#custom-end').value=end.toFixed(1).replace(/\.0$/,'');
    if(source==='custom-start')$('#start-slider').value=start;
    if(source==='custom-end')$('#end-slider').value=end;
    $('#start-slider').max=d;$('#end-slider').max=d;$('#timeline-duration').textContent=fmt(d);
    const valid=bothSet&&end>start;const left=(start/d)*100;const width=valid?((end-start)/d)*100:0;
    $('#timeline-fill').style.left=`${left}%`;$('#timeline-fill').style.width=`${width}%`;$('#timeline-start').style.left=`${left}%`;$('#timeline-end').style.left=`${(end/d)*100}%`;
    $('#range-summary').textContent=!bothSet?'Sem intervalo definido':valid?`${fmt(start)} → ${fmt(end)} · ${Math.round((end-start)*10)/10}s`:'Sem intervalo válido';
  }
  function editorPayload() {
    const start=$('#custom-start').value===''?null:Number($('#custom-start').value);const end=$('#custom-end').value===''?null:Number($('#custom-end').value);
    if((start===null)!==(end===null))throw new Error('Preenche os dois segundos ou limpa ambos.');
    if(start!==null&&(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start))throw new Error('O segundo final tem de ser superior ao segundo inicial.');
    const d=Number($('#edit-duration').value)||0;if(end!==null&&d>0&&end>d)throw new Error('O fim do intervalo ultrapassa a duração da música.');
    const spotifyUrl=$('#edit-spotify').value.trim();const trackId=spotifyUrl.match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/i)?.[1]||selected?.spotifyTrackId||'';return {title:$('#edit-title').value.trim(),artist:$('#edit-artist').value.trim(),genre:$('#edit-genre').value.trim()||'Sem género',spotifyUrl,spotifyTrackId:trackId,durationSeconds:d,customStart:start,customEnd:end,isActive:$('#edit-active').checked};
  }
  async function saveSong(event) { event.preventDefault();try{const payload=editorPayload();const data=await api(`/api/admin/songs/${encodeURIComponent(selectedId)}`,{method:'PUT',body:JSON.stringify(payload)});Object.assign(selected,data.song);await refresh();selectSong(selectedId);message($('#editor-message'),'Alterações guardadas na cloud.');toast('Música atualizada.');}catch(error){message($('#editor-message'),error.message,true);} }
  async function testRange() {
    try { if(!selected) return;const payload=editorPayload();if(payload.customStart===null)throw new Error('Define primeiro um intervalo de início e fim.');if(!window.MusikoSpotify)throw new Error('O módulo Spotify não está disponível.');
      const song={...selected,...payload};message($('#editor-message'),'A iniciar o leitor Spotify…');
      await window.MusikoSpotify.play(song,{startMs:payload.customStart*1000,durationMs:(payload.customEnd-payload.customStart)*1000});message($('#editor-message'),'A reproduzir o intervalo selecionado.');
    } catch(error) { message($('#editor-message'),error.message,true); }
  }
  async function resolveDuration() {
    try {
      if(!selected) return;
      if(!window.MusikoSpotify) throw new Error('O módulo Spotify não está disponível.');
      const button=$('#resolve-duration');button.disabled=true;button.textContent='A consultar Spotify…';
      const track=await window.MusikoSpotify.search(selected);
      const seconds=Math.max(1,Math.round((track.duration_ms||0)/1000));
      if(!seconds) throw new Error('O Spotify não devolveu a duração desta faixa.');
      $('#edit-duration').value=seconds;
      $('#edit-spotify').value=track.external_urls?.spotify||`https://open.spotify.com/track/${track.id}`;
      selected.spotifyTrackId=track.id;
      const images=track.album?.images||[];selected.albumImage=[...images].sort((a,b)=>(b.width||0)-(a.width||0))[0]?.url||selected.albumImage||'';
      $('#song-cover').src=selected.albumImage||'';$('#song-duration-label').textContent=`Duração: ${fmt(seconds)}`;
      $('#start-slider').max=seconds;$('#end-slider').max=seconds;$('#end-slider').value=seconds;
      syncRange();message($('#editor-message'),'Duração e ligação Spotify obtidas. Guarda para persistir os dados.');
    } catch(error) { message($('#editor-message'),error.message,true); }
    finally { const button=$('#resolve-duration');button.disabled=false;button.textContent='↻ Obter duração e dados do Spotify'; }
  }
  async function deleteSong() { if(!selected||!confirm(`Eliminar “${selected.title}” da biblioteca partilhada?`))return;try{await api(`/api/admin/songs/${encodeURIComponent(selectedId)}`,{method:'DELETE'});songs=songs.filter(song=>song.id!==selectedId);clearEditor();await refresh(false);toast('Música eliminada.');}catch(error){message($('#editor-message'),error.message,true);} }
  async function spotifySearch(event) {
    event.preventDefault();const query=$('#spotify-query').value.trim();const root=$('#spotify-results');root.innerHTML='<p class="hint">A pesquisar no Spotify…</p>';
    try { if(!window.MusikoSpotify)throw new Error('A integração Spotify não carregou.');const results=await window.MusikoSpotify.searchTracks(query);root.innerHTML=results.map((track,index)=>`<article class="spotify-result"><img src="${safe(track.albumImage)}" alt=""><div><strong>${safe(track.title)}</strong><small>${safe(track.artist)} · ${fmt(track.durationSeconds)}</small></div><button class="button primary small" data-add-track="${index}">+ Adicionar</button></article>`).join('')||'<p class="hint">Sem resultados.</p>';
      root.querySelectorAll('[data-add-track]').forEach(button=>button.addEventListener('click',async()=>{const track=results[Number(button.dataset.addTrack)];button.disabled=true;try{const song={id:`sp-${track.id}`,title:track.title,artist:track.artist,genre:'Sem género',spotifyUrl:track.spotifyUrl,spotifyTrackId:track.id,albumImage:track.albumImage,durationSeconds:track.durationSeconds,customStart:null,customEnd:null,isActive:true,wins:0};await api('/api/admin/songs',{method:'POST',body:JSON.stringify(song)});await refresh(false);toast(`“${track.title}” adicionada.`);button.textContent='Adicionada ✓';}catch(error){button.disabled=false;toast(error.message);}}));
    } catch(error) {root.innerHTML=`<p class="message error">${safe(error.message)} <a href="/#settings">Abrir definições Spotify ↗</a></p>`;}
  }
  function downloadJson() { const blob=new Blob([JSON.stringify({schemaVersion:1,exportedAt:new Date().toISOString(),songs},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`musiko-backup-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500); }
  async function importJson(file) { if(!file)return;try{const data=JSON.parse(await file.text());const songsArray=Array.isArray(data)?data:data.songs;if(!Array.isArray(songsArray))throw new Error('O JSON não contém uma lista de músicas.');if(!confirm(`Importar ${songsArray.length} músicas?`))return;const result=await api('/api/admin/import',{method:'POST',body:JSON.stringify({mode:$('#import-mode').value,songs:songsArray})});await refresh(false);toast(`${result.imported} músicas importadas.`);}catch(error){toast(error.message);}finally{$('#import-json').value='';} }
  $('#login-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.currentTarget.querySelector('button');button.disabled=true;message($('#login-message'),'A validar…');try{await api('/api/admin/login',{method:'POST',body:JSON.stringify({password:$('#admin-password').value})});$('#admin-password').value='';showApp();await refresh(false);message($('#login-message'),'');}catch(error){message($('#login-message'),error.message,true);}finally{button.disabled=false;}});
  $('#logout').addEventListener('click',async()=>{await api('/api/admin/logout',{method:'POST'}).catch(()=>{});showLogin();});
  $('#refresh').addEventListener('click',()=>refresh().then(()=>toast('Biblioteca atualizada.')).catch(error=>toast(error.message)));
  $('#library-search').addEventListener('input',renderList);$('#range-filter').addEventListener('change',renderList);$('#active-filter').addEventListener('change',renderList);
  $('#song-editor').addEventListener('submit',saveSong);$('#delete-song').addEventListener('click',deleteSong);$('#test-range').addEventListener('click',testRange);$('#resolve-duration').addEventListener('click',resolveDuration);
  ['start-slider','end-slider'].forEach(id=>$('#'+id).addEventListener('input',()=>syncRange(id)));
  ['custom-start','custom-end','edit-duration'].forEach(id=>$('#'+id).addEventListener('input',()=>syncRange(id)));
  $('#spotify-search-form').addEventListener('submit',spotifySearch);$('#export-json').addEventListener('click',downloadJson);$('#import-json').addEventListener('change',event=>importJson(event.target.files?.[0]));
  checkSession();
})();
