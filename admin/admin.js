/* =========================================================
   Panel administracyjny CMS - Gmina Siodlo
   ========================================================= */
const $  = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const BUCKET = 'media';

let ME = null;        // {user, profile, role}
let POSTS = [], BANNERS = [], TICKER = [], MEDIA = [];
let editPost = null, editBanner = null, editTicker = null;
let pickCb = null;   // callback galerii mediów

/* ---------- pomocnicze ---------- */
function toast(msg, err){
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(t._h); t._h = setTimeout(()=>t.className='toast', 2600);
}
function fmt(d){ return new Date(d).toLocaleString('pl-PL',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}); }
function slugify(s){ return String(s).toLowerCase().trim()
  .replace(/[ąàáâä]/g,'a').replace(/[ćç]/g,'c').replace(/[ęèéêë]/g,'e')
  .replace(/[łĺ]/g,'l').replace(/[ńñ]/g,'n').replace(/[óòôö]/g,'o')
  .replace(/[śš]/g,'s').replace(/[źż]/g,'z').replace(/[üùúû]/g,'u')
  .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,''); }
function esc(t){ return String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* ---------- start ---------- */
(async function start(){
  if(!sb){ $('#g-err').textContent='Brak konfiguracji Supabase (config.js).'; return; }
  const {data:{session}} = await sb.auth.getSession();

  bindNav(); bindEditor(); bindButtons(); bindRealtime(); bindLogin();
  if(session) await enter(session);
})();

function bindLogin(){
  $('#g-btn').onclick = async () => {
    const b = $('#g-btn'); b.disabled = true; $('#g-err').textContent='';
    const {data,error} = await sb.auth.signInWithPassword({
      email: $('#g-email').value.trim(), password: $('#g-pass').value });
    b.disabled = false;
    if(error){ $('#g-err').textContent = 'Nieprawidłowy e-mail lub hasło.'; return; }
    await enter(data.session);
  };
  $('#g-pass').addEventListener('keydown', e=>{ if(e.key==='Enter') $('#g-btn').click(); });
}

async function enter(session){
  let prof = null;
  try{
    const r = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    if(r.error) console.warn('profiles error:', r.error);
    prof = r.data;
  }catch(e){ console.warn('profiles catch:', e); }
  const role = (prof && prof.role) || 'user';
  if(!prof || role === 'user'){
    $('#g-err').textContent = 'Twoje konto nie ma uprawnień do panelu (rola: ' + role + '). Skontaktuj się z administratorem.';
    $('#gate').style.display='flex'; $('#app').style.display='none';
    return;
  }
  ME = {user:session.user, profile:prof, role};
  $('#gate').style.display='none'; $('#app').style.display='block';
  $('#who-name').textContent = prof.display_name || prof.email;
  $('#who-role').textContent = 'Rola: ' + role;
  $('#logout').onclick = async ()=>{ await sb.auth.signOut(); location.reload(); };
  try{ await loadAll(); }catch(e){ console.error(e); toast('Część danych nie wczytała się: '+e.message, true); }
}

async function loadAll(){
  await Promise.all([loadPosts(), loadBanners(), loadTicker(), loadMessages(), loadMedia(), loadUsers(), loadSettings()]);
  renderStats();
}

/* ---------- nawigacja ---------- */
function bindNav(){
  $('#nav').onclick = e => {
    const b = e.target.closest('[data-v]'); if(!b) return;
    $$('#nav button').forEach(x=>x.classList.toggle('on', x===b));
    $$('.view').forEach(v=>v.classList.remove('on'));
    $('#v-'+b.dataset.v).classList.add('on');
    if(b.dataset.v==='posts') closePostEditor();
    if(b.dataset.v==='banners') $('#banner-form').hidden = true;
    if(b.dataset.v==='ticker') $('#ticker-form').hidden = true;
  };
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-goto]'); if(!g) return;
    $('#nav [data-v="'+g.dataset.goto+'"]').click();
  });
}
const go = v => $('#nav [data-v="'+v+'"]').click();

/* =========================================================
   OGŁOSZENIA
   ========================================================= */
async function loadPosts(){
  const {data} = await sb.from('posts').select('*').order('pinned',{ascending:false}).order('pos').order('created_at',{ascending:false});
  POSTS = data||[]; renderPosts();
}
function renderPosts(){
  const box = $('#posts-list');
  box.innerHTML = POSTS.length ? POSTS.map(p=>`
    <div class="row" draggable="true" data-id="${p.id}">
      <span class="grip">⋮⋮</span>
      <img class="thumb" src="${p.cover?pub(p.cover):''}" alt="" onerror="this.style.visibility='hidden'">
      <div class="meta"><b>${esc(p.title)}</b>
        <small>${esc(p.category||'—')} · ${fmt(p.created_at)}</small></div>
      <span class="pill ${p.published?'on':'off'}">${p.published?'Opublikowane':'Szkic'}</span>
      ${p.pinned?'<span class="pill">📌</span>':''}
      <div class="acts">
        <button class="btn ghost sm" data-edit="${p.id}">Edytuj</button>
        <button class="btn danger sm" data-del="${p.id}">Usuń</button>
      </div>
    </div>`).join('') : '<p class="empty">Brak ogłoszeń. Kliknij „Nowe ogłoszenie”.</p>';

  box.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openPost(b.dataset.edit));
  box.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>deletePost(b.dataset.del));
  enableSort(box, POSTS, 'pos');
}

function openPost(id){
  editPost = POSTS.find(p=>p.id===id);
  $('#p-title').value = editPost.title;
  $('#p-excerpt').value = editPost.excerpt||'';
  $('#p-category').value = editPost.category||'';
  $('#p-slug').value = editPost.slug||'';
  $('#p-published').checked = !!editPost.published;
  $('#p-pinned').checked = !!editPost.pinned;
  $('#p-body').innerHTML = editPost.body||'';
  const img = $('#p-cover-prev');
  if(editPost.cover){ img.src = pub(editPost.cover); img.style.display='block'; } else { img.style.display='none'; }
  $('#posts-list-view').hidden = true;
  $('#post-edit-view').hidden = false;
  $('#new-post').hidden = true; $('#back-posts').hidden = false;
  window.scrollTo(0,0);
}
function closePostEditor(){
  editPost = null;
  $('#posts-list-view').hidden = false; $('#post-edit-view').hidden = true;
  $('#new-post').hidden = false; $('#back-posts').hidden = true;
}
async function deletePost(id){
  if(!confirm('Na pewno usunąć to ogłoszenie?')) return;
  const {error} = await sb.from('posts').delete().eq('id', id);
  if(error) return toast(error.message, true);
  toast('Usunięto ogłoszenie.'); loadPosts();
}

/* ---------- edytor WYSIWYG ---------- */
function exec(cmd, val){ document.execCommand(cmd, false, val); $('#p-body').focus(); }
function block(tag){ exec('formatBlock', '<'+tag+'>'); }

function bindEditor(){
  $('#tb').onclick = e => {
    const b = e.target.closest('button'); if(!b) return;
    if(b.dataset.cmd) return exec(b.dataset.cmd);
    if(b.dataset.block) return block(b.dataset.block);
    if(b.id === 'tb-link'){
      const url = prompt('Adres linku (https://…)'); if(!url) return;
      exec('createLink', url);
      return;
    }
    if(b.id === 'tb-img'){ pickMedia(path => {
      exec('insertHTML', '<img src="'+esc(pub(path))+'" alt="">');
    }); return; }
    if(b.id === 'tb-btn'){
      const text = prompt('Tekst przycisku:', 'Kliknij tutaj'); if(!text) return;
      const url  = prompt('Adres linku przycisku (https://…):', 'https://');
      const style= prompt('Styl: 1 = niebieski, 2 = złoty, 3 = obramowany', '1');
      const cls  = style==='2' ? 'wpbtn gold' : style==='3' ? 'wpbtn ghost' : 'wpbtn';
      exec('insertHTML', '<a class="'+cls+'" href="'+esc(url||'#')+'" target="_blank">'+esc(text)+'</a>');
      return; }
  };
  $('#p-body').addEventListener('keydown', e => {
    if(!(e.ctrlKey||e.metaKey)) return;
    const k = e.key.toLowerCase();
    if(k==='b'){ e.preventDefault(); exec('bold'); }
    if(k==='i'){ e.preventDefault(); exec('italic'); }
    if(k==='u'){ e.preventDefault(); exec('underline'); }
    if(k==='k'){ e.preventDefault(); const u = prompt('Adres linku:'); if(u) exec('createLink', u); }
  });
  document.addEventListener('paste', e => {
    if(document.activeElement !== $('#p-body')) return;
    e.preventDefault();
    const t = (e.clipboardData||window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, t);
  });
}

async function savePost(){
  const body = $('#p-body').innerHTML;
  const payload = {
    title: $('#p-title').value.trim(),
    excerpt: $('#p-excerpt').value.trim(),
    category: $('#p-category').value.trim() || 'Informacje',
    body: body,
    published: $('#p-published').checked,
    pinned: $('#p-pinned').checked,
    slug: $('#p-slug').value.trim() || slugify($('#p-title').value)
  };
  if(!payload.title) return toast('Tytuł jest wymagany.', true);
  const {error} = editPost
    ? await sb.from('posts').update(payload).eq('id', editPost.id)
    : await sb.from('posts').insert({...payload, pos: POSTS.length, author: ME.user.id});
  if(error) return toast(error.message, true);
  toast(editPost ? 'Zapisano zmiany.' : 'Dodano ogłoszenie.');
  closePostEditor(); loadPosts();
}

/* =========================================================
   BANERY
   ========================================================= */
async function loadBanners(){
  const {data} = await sb.from('banners').select('*').order('pos');
  BANNERS = data||[]; renderBanners();
}
function renderBanners(){
  const box = $('#banners-list');
  box.innerHTML = BANNERS.length ? BANNERS.map(b=>`
    <div class="row" draggable="true" data-id="${b.id}">
      <span class="grip">⋮⋮</span>
      <img class="thumb" src="${esc(pub(b.path))}" alt="">
      <div class="meta"><b>${esc(b.title||b.alt||'Baner')}</b><small>${esc(b.path)}</small></div>
      <span class="pill ${b.active?'on':'off'}">${b.active?'Aktywny':'Ukryty'}</span>
      <div class="acts">
        <button class="btn ghost sm" data-editb="${b.id}">Edytuj</button>
        <button class="btn danger sm" data-delb="${b.id}">Usuń</button>
      </div>
    </div>`).join('') : '<p class="empty">Brak banerów.</p>';
  box.querySelectorAll('[data-editb]').forEach(x=>x.onclick=()=>openBanner(x.dataset.editb));
  box.querySelectorAll('[data-delb]').forEach(x=>x.onclick=async()=>{
    if(!confirm('Usunąć baner?')) return;
    await sb.from('banners').delete().eq('id', x.dataset.delb);
    toast('Usunięto baner.'); loadBanners();
  });
  enableSort(box, BANNERS, 'pos');
}
function openBanner(id){
  editBanner = BANNERS.find(b=>b.id===id);
  $('#b-title').value = editBanner.title||'';
  $('#b-alt').value = editBanner.alt||'';
  $('#b-link').value = editBanner.link||'';
  $('#b-active').checked = !!editBanner.active;
  const im = $('#b-prev');
  if(editBanner.path){ im.src = pub(editBanner.path); im.style.display='block'; } else im.style.display='none';
  $('#banner-form').hidden = false; $('#banner-form-title').textContent='Edytuj baner';
  window.scrollTo(0,0);
}
function newBanner(){
  editBanner = {path:''};
  $('#b-title').value=''; $('#b-alt').value=''; $('#b-link').value='';
  $('#b-active').checked = true; $('#b-prev').style.display='none';
  $('#banner-form').hidden = false; $('#banner-form-title').textContent='Nowy baner';
}
async function saveBanner(){
  if(!editBanner || !editBanner.path) return toast('Najpierw wybierz lub wgraj zdjęcie.', true);
  const payload = { title:$('#b-title').value.trim(), alt:$('#b-alt').value.trim(),
                    link:$('#b-link').value.trim(), active:$('#b-active').checked, path:editBanner.path };
  const {error} = editBanner.id
    ? await sb.from('banners').update(payload).eq('id', editBanner.id)
    : await sb.from('banners').insert({...payload, pos: BANNERS.length});
  if(error) return toast(error.message, true);
  toast('Zapisano baner.'); $('#banner-form').hidden=true; loadBanners();
}

/* =========================================================
   PASEK OGŁOSZEŃ (ticker)
   ========================================================= */
async function loadTicker(){
  const {data} = await sb.from('ticker').select('*').order('pos');
  TICKER = data||[]; renderTicker();
}
function renderTicker(){
  const box = $('#ticker-list');
  box.innerHTML = TICKER.length ? TICKER.map(t=>`
    <div class="row" draggable="true" data-id="${t.id}">
      <span class="grip">⋮⋮</span>
      <div class="meta"><b>${esc(t.text)}</b><small>${esc(t.link||'bez linku')}</small></div>
      <span class="pill ${t.active?'on':'off'}">${t.active?'Aktywny':'Ukryty'}</span>
      <div class="acts">
        <button class="btn ghost sm" data-editt="${t.id}">Edytuj</button>
        <button class="btn danger sm" data-delt="${t.id}">Usuń</button>
      </div>
    </div>`).join('') : '<p class="empty">Pasek jest pusty.</p>';
  box.querySelectorAll('[data-editt]').forEach(x=>x.onclick=()=>{
    editTicker = TICKER.find(t=>t.id===x.dataset.editt);
    $('#t-text').value = editTicker.text; $('#t-link').value = editTicker.link||'';
    $('#t-active').checked = !!editTicker.active;
    $('#ticker-form').hidden=false; $('#ticker-form-title').textContent='Edytuj wpis';
  });
  box.querySelectorAll('[data-delt]').forEach(x=>x.onclick=async()=>{
    if(!confirm('Usunąć wpis?')) return;
    await sb.from('ticker').delete().eq('id', x.dataset.delt);
    toast('Usunięto wpis.'); loadTicker();
  });
  enableSort(box, TICKER, 'pos');
}
async function saveTicker(){
  const text = $('#t-text').value.trim();
  if(!text) return toast('Treść jest wymagana.', true);
  const payload = { text, link:$('#t-link').value.trim(), active:$('#t-active').checked };
  const {error} = editTicker && editTicker.id
    ? await sb.from('ticker').update(payload).eq('id', editTicker.id)
    : await sb.from('ticker').insert({...payload, pos: TICKER.length});
  if(error) return toast(error.message, true);
  toast('Zapisano wpis.'); $('#ticker-form').hidden=true; loadTicker();
}

/* =========================================================
   WIADOMOŚCI (live)
   ========================================================= */
let MSGS = [];
async function loadMessages(){
  const {data} = await sb.from('messages').select('*').order('created_at',{ascending:false});
  MSGS = data||[]; renderMessages(); renderStats();
}
function renderMessages(){
  const box = $('#messages-list');
  box.innerHTML = MSGS.length ? MSGS.map(m=>`
    <div class="msg ${m.read?'':'unread'}">
      <div class="top"><b>${esc(m.name)}</b> <span class="pill">${esc(m.topic||'Inne')}</span>
        <small>${fmt(m.created_at)} · ${esc(m.email)}</small></div>
      <p>${esc(m.message)}</p>
      <div class="acts">
        <a class="btn ghost sm" href="mailto:${esc(m.email)}?subject=Re: %20zapytanie%20ze%20strony">Odpowiedz</a>
        <button class="btn ghost sm" data-read="${m.id}">${m.read?'Oznacz jako nieprzeczytane':'Oznacz jako przeczytane'}</button>
        <button class="btn danger sm" data-delm="${m.id}">Usuń</button>
      </div>
    </div>`).join('') : '<p class="empty">Brak wiadomości.</p>';
  box.querySelectorAll('[data-read]').forEach(x=>x.onclick=async()=>{
    const m = MSGS.find(v=>v.id===x.dataset.read);
    await sb.from('messages').update({read:!m.read}).eq('id', m.id);
    loadMessages();
  });
  box.querySelectorAll('[data-delm]').forEach(x=>x.onclick=async()=>{
    if(!confirm('Usunąć wiadomość?')) return;
    await sb.from('messages').delete().eq('id', x.dataset.delm);
    loadMessages();
  });
  const unread = MSGS.filter(m=>!m.read).length;
  const b = $('#badge-msg');
  b.hidden = !unread; b.textContent = unread;
  $('#dash-msg').innerHTML = MSGS.slice(0,4).map(m=>`
    <div style="padding:8px 0;border-bottom:1px solid #eee">
      <b>${esc(m.name)}</b> <small style="color:#63758A">· ${fmt(m.created_at)}</small><br>
      <span style="font-size:13px;color:#3A4750">${esc(String(m.message||'').slice(0,110))}${String(m.message||'').length>110?'…':''}</span>
    </div>`).join('') || '<p class="empty">Brak danych.</p>';
}
function bindRealtime(){
  try{
    sb.channel('messages-live')
      .on('postgres_changes', {event:'INSERT', schema:'public', table:'messages'}, ()=>{ loadMessages(); toast('Nowa wiadomość!'); })
      .on('postgres_changes', {event:'UPDATE', schema:'public', table:'messages'}, ()=>loadMessages())
      .subscribe();
  }catch(e){ console.warn('realtime', e); }
}

/* =========================================================
   MEDIA (Supabase Storage)
   ========================================================= */
async function loadMedia(){
  const {data} = await sb.storage.from(BUCKET).list('', {limit:200});
  const files = (data||[]).filter(f=>f.name && f.id);
  MEDIA = files.map(f=>({path:f.name, url:sb.storage.from(BUCKET).getPublicUrl(f.name).data.publicUrl}));
  renderMedia();
}
function renderMedia(){
  $('#media-grid').innerHTML = MEDIA.length ? MEDIA.map(m=>`
    <div class="media-item" data-path="${esc(m.path)}">
      <img src="${esc(m.url)}" alt="" loading="lazy">
      <span>${esc(m.path)}</span>
    </div>`).join('') : '<p class="empty">Brak plików.</p>';
  $$('#media-grid .media-item').forEach(it=>{
    it.onclick = () => {
      if(pickCb){ const cb = pickCb; pickCb = null; closeModal(); cb(it.dataset.path); }
      else { navigator.clipboard.writeText(pub(it.dataset.path)); toast('Skopiowano link do zdjęcia.'); }
    };
  });
}
async function uploadFiles(files){
  if(!files || !files.length) return null;
  const out = [];
  for(const f of files){
    const safeName = Date.now()+'-'+f.name.replace(/[^\w.-]+/g,'_');
    const {error} = await sb.storage.from(BUCKET).upload(safeName, f, {cacheControl:'3600', upsert:false});
    if(error){ toast('Błąd wgrywania: '+error.message, true); continue; }
    out.push(safeName);
  }
  await loadMedia();
  return out;
}

/* modal galerii */
function openModal(){
  if($('#modal')) return;
  const d = document.createElement('div');
  d.id='modal';
  d.style.cssText='position:fixed;inset:0;background:rgba(15,47,71,.55);z-index:150;display:flex;align-items:center;justify-content:center;padding:30px';
  d.innerHTML='<div style="background:#fff;border-radius:12px;max-width:900px;width:100%;max-height:85vh;overflow:auto;padding:22px">'+
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">'+
    '<b style="font-size:17px">Wybierz zdjęcie</b>'+
    '<div><button class="btn ghost sm" id="m-up">Wgraj nowe</button> <button class="btn ghost sm" id="m-close">Zamknij</button></div></div>'+
    '<div class="media-grid" id="m-grid"></div></div>';
  document.body.appendChild(d);
  const grid = d.querySelector('#m-grid');
  grid.innerHTML = MEDIA.map(m=>'<div class="media-item" data-path="'+esc(m.path)+'"><img src="'+esc(m.url)+'" alt=""><span>'+esc(m.path)+'</span></div>').join('');
  grid.querySelectorAll('.media-item').forEach(it=>it.onclick=()=>{
    if(pickCb){ const cb=pickCb; pickCb=null; closeModal(); cb(it.dataset.path); }
  });
  d.querySelector('#m-close').onclick = closeModal;
  d.querySelector('#m-up').onclick = ()=>{
    $('#file-input').dataset.target='modal';
    $('#file-input').click();
  };
  d.onclick = e => { if(e.target===d) closeModal(); };
}
function closeModal(){ const m=$('#modal'); if(m) m.remove(); }
function pickMedia(cb){ pickCb = cb; openModal(); }

/* =========================================================
   UŻYTKOWNICY
   ========================================================= */
async function loadUsers(){
  const {data} = await sb.from('profiles').select('*').order('created_at',{ascending:false});
  const box = $('#users-list');
  box.innerHTML = (data||[]).length ? data.map(p=>`
    <div class="row">
      <div class="meta"><b>${esc(p.display_name||p.email||'Użytkownik')}</b><small>${esc(p.email||'')}</small></div>
      <select data-role="${p.id}" style="width:auto">
        <option value="user"    ${p.role==='user'?'selected':''}>Użytkownik</option>
        <option value="editor"  ${p.role==='editor'?'selected':''}>Redaktor</option>
        <option value="admin"   ${p.role==='admin'?'selected':''}>Administrator</option>
      </select>
    </div>`).join('') : '<p class="empty">Brak kont.</p>';
  box.querySelectorAll('[data-role]').forEach(s=>s.onchange=async()=>{
    const {error} = await sb.from('profiles').update({role:s.value}).eq('id', s.dataset.role);
    toast(error ? error.message : 'Rola zaktualizowana.', !!error);
  });
}

/* =========================================================
   USTAWIENIA
   ========================================================= */
async function loadSettings(){
  const {data} = await sb.from('site_settings').select('*');
  const o = {}; (data||[]).forEach(r=>o[r.key]=r.value);
  $('#st-name').value = o.site_name||'';
  $('#st-email').value = o.site_email||'';
  $('#st-phone').value = o.site_phone||'';
  $('#st-footer').value = o.footer_text||'';
}
async function saveSettings(){
  const rows = [
    {key:'site_name',   value:$('#st-name').value},
    {key:'site_email',  value:$('#st-email').value},
    {key:'site_phone',  value:$('#st-phone').value},
    {key:'footer_text', value:$('#st-footer').value}
  ];
  const {error} = await sb.from('site_settings').upsert(rows);
  toast(error ? error.message : 'Zapisano ustawienia.', !!error);
}

/* =========================================================
   SORTOWANIE PRZECIĄGANIEM
   ========================================================= */
function enableSort(box, arr, field){
  let dragEl = null;
  box.querySelectorAll('.row[draggable]').forEach(row=>{
    row.addEventListener('dragstart', e=>{
      dragEl = row; row.classList.add('dragging');
      e.dataTransfer.effectAllowed='move';
      try{ e.dataTransfer.setData('text/plain', row.dataset.id); }catch(e){}
    });
    row.addEventListener('dragend', async ()=>{
      row.classList.remove('dragging'); box.querySelectorAll('.row').forEach(r=>r.classList.remove('over'));
      dragEl = null;
      // nowa kolejność
      const ids = [...box.querySelectorAll('.row[draggable]')].map(r=>r.dataset.id);
      for(let i=0;i<ids.length;i++){
        const item = arr.find(x=>x.id===ids[i]); if(!item) continue;
        item[field] = i;
        await sb.from(box.dataset.table || tableOf(arr)).update({[field]: i}).eq('id', ids[i]);
      }
      toast('Kolejność zapisana.');
    });
    row.addEventListener('dragover', e=>{ e.preventDefault(); row.classList.add('over'); });
    row.addEventListener('dragleave', ()=>row.classList.remove('over'));
    row.addEventListener('drop', e=>{
      e.preventDefault(); row.classList.remove('over');
      if(!dragEl || dragEl===row) return;
      const rows = [...box.querySelectorAll('.row[draggable]')];
      const from = rows.indexOf(dragEl), to = rows.indexOf(row);
      if(from < to) row.after(dragEl); else row.before(dragEl);
    });
  });
}
function tableOf(arr){ return arr===POSTS?'posts': arr===BANNERS?'banners':'ticker'; }

/* =========================================================
   PRZYCISKI
   ========================================================= */
function bindButtons(){
  $('#new-post').onclick = ()=>{
    editPost = null;
    $('#p-title').value=''; $('#p-excerpt').value=''; $('#p-category').value='';
    $('#p-slug').value=''; $('#p-published').checked=true; $('#p-pinned').checked=false;
    $('#p-body').innerHTML=''; $('#p-cover-prev').style.display='none';
    $('#posts-list-view').hidden=true; $('#post-edit-view').hidden=false;
    $('#new-post').hidden=true; $('#back-posts').hidden=false;
    window.scrollTo(0,0);
  };
  $('#back-posts').onclick = closePostEditor;
  $('#p-save').onclick = savePost;
  $('#p-delete').onclick = async ()=>{
    if(!editPost) return;
    if(!confirm('Usunąć ogłoszenie?')) return;
    await sb.from('posts').delete().eq('id', editPost.id);
    toast('Usunięto.'); closePostEditor(); loadPosts();
  };

  $('#p-cover-up').onclick = ()=>{ $('#file-input').dataset.target='cover'; $('#file-input').click(); };
  $('#p-cover-pick').onclick = ()=>pickMedia(p=>{ if(editPost) editPost.cover=p; const im=$('#p-cover-prev'); im.src=pub(p); im.style.display='block'; });
  $('#p-cover-del').onclick = ()=>{ if(editPost){ delete editPost.cover; const im=$('#p-cover-prev'); im.style.display='none'; } };

  $('#new-banner').onclick = newBanner;
  $('#b-save').onclick = saveBanner;
  $('#b-cancel').onclick = ()=>$('#banner-form').hidden=true;
  $('#b-delete').onclick = async ()=>{
    if(!editBanner || !editBanner.id) return;
    if(!confirm('Usunąć baner?')) return;
    await sb.from('banners').delete().eq('id', editBanner.id);
    toast('Usunięto baner.'); $('#banner-form').hidden=true; loadBanners();
  };
  $('#b-up').onclick = ()=>{ $('#file-input').dataset.target='banner'; $('#file-input').click(); };
  $('#b-pick').onclick = ()=>pickMedia(p=>{
    if(!editBanner) editBanner = {path:''};
    editBanner.path = p;
    const im = $('#b-prev'); im.src = pub(p); im.style.display='block';
  });

  $('#new-ticker').onclick = ()=>{
    editTicker = null; $('#t-text').value=''; $('#t-link').value=''; $('#t-active').checked=true;
    $('#ticker-form').hidden=false; $('#ticker-form-title').textContent='Nowy wpis';
  };
  $('#t-save').onclick = saveTicker;
  $('#t-cancel').onclick = ()=>$('#ticker-form').hidden=true;
  $('#t-delete').onclick = async ()=>{
    if(!editTicker || !editTicker.id) return;
    if(!confirm('Usunąć wpis?')) return;
    await sb.from('ticker').delete().eq('id', editTicker.id);
    toast('Usunięto wpis.'); $('#ticker-form').hidden=true; loadTicker();
  };

  $('#m-refresh').onclick = loadMessages;
  $('#media-up').onclick = ()=>{ $('#file-input').dataset.target='media'; $('#file-input').click(); };
  $('#st-save').onclick = saveSettings;

  $('#file-input').onchange = async e=>{
    const target = e.target.dataset.target;
    const files = e.target.files; e.target.value='';
    const names = await uploadFiles([...files]);
    if(!names || !names.length) return;
    if(target==='cover'){ if(editPost) editPost.cover = names[0]; const im=$('#p-cover-prev'); im.src=pub(names[0]); im.style.display='block'; }
    if(target==='banner'){ if(!editBanner) editBanner={path:''}; editBanner.path = names[0]; const im=$('#b-prev'); im.src=pub(names[0]); im.style.display='block'; }
    if(target==='modal'){ const grid=$('#m-grid'); if(grid) grid.querySelector('.media-item[data-path="'+names[0]+'"]')?.click(); }
    toast('Wgrano plik.');
  };
}

function renderStats(){
  const unread = MSGS.filter(m=>!m.read).length;
  $('#stats').innerHTML = [
    ['Ogłoszenia', POSTS.length],
    ['Banery', BANNERS.length],
    ['Wpisy w pasku', TICKER.length],
    ['Pliki w mediach', MEDIA.length],
    ['Nieprzeczytane wiadomości', unread]
  ].map(([k,v])=>'<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #eee"><span>'+k+'</span><b>'+v+'</b></div>').join('');
}
```[cite: 2]

3. Zapisz plik i odśwież stronę (`Ctrl + Shift + R`). Czerwony `SyntaxError` powinien zniknąć[cite: 4].
