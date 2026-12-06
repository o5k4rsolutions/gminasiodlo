/* =========================================================
   CMS Gmina Siodlo - konfiguracja Supabase
   Wpisz dane ze swojego projektu:
   Supabase > Project Settings > API
   ========================================================= */
const SUPABASE_URL      = 'https://zjvhsfkrhhzkkmzolwsa.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_C3kYLSD0Q_Gwq4p3dKwHxA_ZcYZr4Gb';

/* --- klient --- */
const CONFIG_OK = SUPABASE_URL.indexOf('TWOJ') === -1 && SUPABASE_ANON_KEY.indexOf('TWOJ') === -1;
const sb = window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;
if (!CONFIG_OK) console.warn('CMS: uzupelnij config.js (SUPABASE_URL / SUPABASE_ANON_KEY)');

/* --- pomocnicze --- */
const PUB_BUCKET = 'media';

/* publiczny URL pliku ze storage */
function pub(path){
  if(!path) return '';
  if(/^https?:\/\//i.test(path)) return path;
  return sb ? sb.storage.from(PUB_BUCKET).getPublicUrl(path).data.publicUrl : '';
}

/* bezpieczny link (tylko http/https) */
function safe(url){
  const u = String(url||'').trim();
  return /^https?:\/\//i.test(u) ? u : '#';
}

/* sanitizer HTML (do wyswietlania tresci z CMS) */
function san(html){
  const doc = new DOMParser().parseFromString(String(html||''), 'text/html');
  const allowed = {
    P:['class'],BR:[],STRONG:[],B:[],EM:[],I:[],U:[],S:[],STRIKE:[],
    H2:['class','id'],H3:['class','id'],H4:['class','id'],
    UL:['class'],OL:['class'],LI:['class'],
    A:['href','class','target','rel','title'],
    IMG:['src','alt','class','width','height','loading'],
    SPAN:['class'],DIV:['class'],HR:[],BLOCKQUOTE:['class'],FIGURE:['class'],
    FIGCAPTION:['class'],TABLE:['class'],THEAD:[],TBODY:[],TR:[],TD:[],TH:[],SMALL:['class']
  };
  const walk = node => {
    [...node.childNodes].forEach(ch => {
      if(ch.nodeType === 3) return;
      if(ch.nodeType !== 1){ ch.remove(); return; }
      const tag = ch.tagName;
      if(!allowed[tag]){ ch.remove(); return; }
      [...ch.attributes].forEach(a=>{
        if(!allowed[tag].includes(a.name)) ch.removeAttribute(a.name);
      });
      if(tag === 'A'){
        const h = ch.getAttribute('href')||'';
        if(/^javascript:/i.test(h)) ch.removeAttribute('href');
        ch.setAttribute('target','_blank');
        ch.setAttribute('rel','noopener');
      }
      if(tag === 'IMG'){
        const s = ch.getAttribute('src')||'';
        if(s && !/^https?:\/\//i.test(s) && !s.startsWith(PUB_BUCKET)) ch.removeAttribute('src');
        ch.setAttribute('loading','lazy');
      }
      walk(ch);
    });
  };
  walk(doc.body);
  return doc.body.innerHTML;
}

/* --- sesja / uzytkownik --- */
async function currentUser(){
  if(!sb) return null;
  const {data:{session}} = await sb.auth.getSession();
  if(!session) return null;
  const {data} = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
  return {user: session.user, profile: data, role: (data&&data.role)||'user'};
}
