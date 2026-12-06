// === WPISZ SWOJE DANE Z SUPABASE (Project Settings → API) ===
window.SB_URL = 'https://zjvhsfkrhhzkkmzolwsa.supabase.co';
window.SB_KEY = 'sb_publishable_C3kYLSD0Q_Gwq4p3dKwHxA_ZcYZr4Gb'; // klucz "anon public" (NIE service_role!)

window.sb = supabase.createClient(SB_URL, SB_KEY);
window.pub = p => p ? sb.storage.from('media').getPublicUrl(p).data.publicUrl : '';
window.safe = u => /^(https?:|mailto:|\/|#)/i.test((u || '').trim()) ? u.trim() : '#';

// prosty sanitizer treści z edytora (biała lista tagów i atrybutów)
(() => {
  const OK = { A:['href','class'], IMG:['src','alt','class'], DIV:['style','class'], P:['style','class'], SPAN:['style'],
    H2:['style'], H3:['style'], B:[], STRONG:[], I:[], EM:[], U:[], S:[], STRIKE:[], BR:[], UL:[], OL:[], LI:[], BLOCKQUOTE:[], HR:[], FONT:['color'] };
  const BAD = /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|SVG)$/;
  window.san = html => {
    const d = document.createElement('div'); d.innerHTML = html || '';
    (function w(n) {
      [...n.childNodes].forEach(c => {
        if (c.nodeType === 3) return;
        if (c.nodeType !== 1 || BAD.test(c.tagName)) { c.remove(); return; }
        w(c);
        const ok = OK[c.tagName];
        if (!ok) { c.replaceWith(...c.childNodes); return; }
        [...c.attributes].forEach(a => {
          const k = a.name;
          if (!ok.includes(k)) c.removeAttribute(k);
          else if (k === 'href' || k === 'src') { if (!/^(https?:|mailto:|\/|#)/i.test(a.value.trim())) c.removeAttribute(k); }
          else if (k === 'style') c.setAttribute('style', a.value.split(';').filter(x => /^\s*(text-align|color)\s*:\s*[#\w(),. %]+$/i.test(x)).join(';'));
          else if (k === 'class') c.setAttribute('class', a.value.replace(/[^\w -]/g, ''));
        });
        if (c.tagName === 'A') { c.target = '_blank'; c.rel = 'noopener'; }
      });
    })(d);
    return d.innerHTML;
  };
})();
