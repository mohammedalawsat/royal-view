/* ===== رويال فيو: لغات الواجهة (عربي / English / کوردی) =====
   الترجمة تشتغل على الواجهة بعد ما تنرسم: كل نص عربي معروف بالقاموس يتبدل باللغة المختارة.
   القيم المحفوظة بقاعدة البيانات تبقى بالعربي، فتغيير اللغة ما يأثر على البيانات.
   المستندات المطبوعة (العقود والوصولات) تبقى بالعربي. */
(function () {
  const LANGS = { ar: { name: 'عربي', dir: 'rtl' }, en: { name: 'English', dir: 'ltr' }, ckb: { name: 'کوردی', dir: 'rtl' } };
  let LANG = 'ar';
  try { LANG = localStorage.getItem('rv-lang') || 'ar'; } catch { /* */ }
  if (!LANGS[LANG]) LANG = 'ar';
  const IDX = LANG === 'en' ? 0 : LANG === 'ckb' ? 1 : -1;
  const DICT = window.RV_I18N || {};
  const root = document.documentElement;
  root.lang = LANG; root.dir = LANGS[LANG].dir;

  const AR = /[\u0600-\u06FF]/;
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  const NUM = /[0-9\u0660-\u0669][0-9\u0660-\u0669,.]*/g;
  function lookup(k, deep) {
    let e = DICT[k];
    if (e) return e[IDX];
    // قوالب مثل "إضافة {x}" أو "{x} جديد"
    if (!deep) {
      const sp = [...k.matchAll(/ /g)].map((m) => m.index);
      for (const i of sp) {
        const a = k.slice(0, i); const b = k.slice(i + 1);
        if (DICT[a + ' {x}']) { const x = lookup(b, true); if (x != null) return DICT[a + ' {x}'][IDX].replace('{x}', x); }
        if (DICT['{x} ' + b]) { const x = lookup(a, true); if (x != null) return DICT['{x} ' + b][IDX].replace('{x}', x); }
      }
    }
    const nums = [];
    const kn = k.replace(NUM, (m) => { nums.push(m); return '{n}'; });
    if (kn !== k && (e = DICT[kn])) { let i = 0; return e[IDX].replace(/\{n\}/g, () => nums[i++] ?? ''); }
    return null;
  }
  function trString(t) {
    let k = norm(t);
    if (!k || !AR.test(k)) return null;
    let tail = '';
    let out = lookup(k);
    if (out != null) return out;
    const m = k.match(/^(.*?)\s*([:*؟?!.…]+)$/);
    if (m && m[1]) { k = m[1]; tail = m[2]; out = lookup(k); }
    if (out == null) {
      // رمز أو إيموجي قبل النص
      const pm = (tail ? (k + tail) : k).match(/^([^\p{L}\p{N}]+)(.+)$/u);
      if (pm) { const x = lookup(pm[2].trim()); if (x != null) { out = pm[1] + x; tail = ''; } }
      const pm2 = !out && k.match(/^([^\p{L}\p{N}]+)(.+)$/u);
      if (pm2) { const x = lookup(pm2[2].trim()); if (x != null) out = pm2[1] + x; }
    }
    if (out == null) {
      // نص مركب: نترجم كل قطعة بين الفواصل
      const parts = k.split(/( — | · | \| | - | \/ |، |: |\(|\))/);
      if (parts.length > 1) {
        let hit = false;
        out = parts.map((p) => { if (!AR.test(p)) return p; const x = lookup(norm(p)); if (x != null) { hit = true; return p.match(/^\s*/)[0] + x + p.match(/\s*$/)[0]; } return p; }).join('');
        if (!hit) out = null;
      }
    }
    return out == null ? null : out + tail;
  }
  window.rvTr = (s) => (IDX < 0 ? s : (trString(String(s)) ?? s));

  const done = new WeakMap();
  function textNode(n) {
    const v = n.nodeValue;
    if (done.get(n) === v || !AR.test(v)) return;
    const t = trString(v);
    if (t != null) { const lead = v.match(/^\s*/)[0]; const trail = v.match(/\s*$/)[0]; n.nodeValue = lead + t + trail; }
    done.set(n, n.nodeValue);
  }
  const ATTRS = ['placeholder', 'title', 'aria-label', 'data-l'];
  function attrs(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v && AR.test(v)) { const t = trString(v); if (t != null) el.setAttribute(a, t); }
    }
  }
  const SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, CODE: 1 };
  const skipEl = (el) => SKIP[el.tagName] || (el.classList && (el.classList.contains('doc-page') || el.classList.contains('doc-scroll'))) || el.hasAttribute('data-noi18n') || el.isContentEditable;
  function walk(node) {
    if (IDX < 0 || !node) return;
    if (node.nodeType === 3) { const p = node.parentElement; if (p && !p.closest('.doc-page,[data-noi18n],textarea,script,style')) textNode(node); return; }
    if (node.nodeType !== 1 || skipEl(node) || node.closest('.doc-page,[data-noi18n]')) return;
    attrs(node);
    const w = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.nodeType === 1 && skipEl(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    let n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) textNode(n); else attrs(n); }
  }
  function titleFix() { if (IDX >= 0 && AR.test(document.title)) { const t = trString(document.title); if (t) document.title = t; } }

  function picker() {
    const s = document.createElement('select');
    s.className = 'lang-sel'; s.setAttribute('data-noi18n', ''); s.title = 'Language / اللغة / زمان';
    for (const [k, v] of Object.entries(LANGS)) { const o = document.createElement('option'); o.value = k; o.textContent = v.name; if (k === LANG) o.selected = true; s.appendChild(o); }
    s.onchange = () => { try { localStorage.setItem('rv-lang', s.value); } catch { /* */ } location.reload(); };
    return s;
  }
  function start() {
    const lf = document.getElementById('loginForm');
    if (lf && !lf.querySelector('.lang-sel')) { const w = document.createElement('div'); w.className = 'lang-row'; w.appendChild(picker()); lf.insertBefore(w, lf.firstChild); }
    const ub = document.querySelector('.userbox');
    if (ub && !ub.querySelector('.lang-sel')) ub.insertBefore(picker(), ub.firstChild);
    if (IDX < 0) return;
    walk(document.body); titleFix();
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') walk(m.target);
        else if (m.type === 'attributes') attrs(m.target);
        else m.addedNodes.forEach(walk);
      }
      titleFix();
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'title'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
