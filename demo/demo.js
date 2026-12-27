/* ===== رويال فيو: البرنامج يشتغل داخل الصفحة والبيانات تنحفظ بقاعدة بيانات أونلاين ===== */
const DEMO_KEY = 'royal-view';
const SCH = SCHEMA;
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const daysBetween = (a, b) => Math.round((new Date(a + 'T00:00:00') - new Date(b + 'T00:00:00')) / 864e5);
const nowStamp = () => { const d = new Date(); return `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function fullPerms() {
  const p = {};
  for (const m of Object.keys(SCH.PERMISSION_MODULES)) p[m] = { view: true, create: true, edit: true, delete: true };
  return p;
}

async function hashPw(pw) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('royal-view:' + String(pw)));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function pwOk(user, pw) { return !!user && user.pwh === await hashPw(pw); }

function emptyDb() {
  const db = { seq: {}, t: {}, users: [], roles: [], settings: {}, log: [], files: [], trash: [] };
  for (const m of Object.keys(SCH.modules)) { db.t[m] = []; db.seq[m] = 0; }
  return db;
}
// أول تشغيل: قاعدة فارغة بس بيها حساب المدير والأدوار والإعدادات
async function firstRun(adminName) {
  const db = emptyDb();
  const staff = {}; const viewer = {};
  for (const m of Object.keys(SCH.PERMISSION_MODULES)) {
    staff[m] = { view: true, create: true, edit: true, delete: false };
    viewer[m] = { view: m !== 'settings', create: false, edit: false, delete: false };
  }
  staff.settings = { view: false, create: false, edit: false, delete: false };
  staff.commissions = { view: false, create: false, edit: false, delete: false };
  db.roles = [{ id: 1, name: 'مدير النظام', permissions: fullPerms() }, { id: 2, name: 'موظف مبيعات', permissions: staff }, { id: 3, name: 'مشاهد فقط', permissions: viewer }];
  db.users = [{ id: 1, username: adminName || 'admin', ...(RVA() ? { uid: RVA().uid() } : { pwh: await hashPw('admin123') }), full_name: 'مدير النظام', phone: '', role_id: 1, active: 1, created_at: nowStamp() }];
  db.settings = { company_name: 'رويال فيو للتجارة العامة والاستثمار العقاري', company_phone: '', company_address: '', currency: 'د.ع', alert_days: '30', map_center: '33.3152,44.3661', usd_rate: '1500', contract_city: 'بغداد', google_maps_key: '' };
  return db;
}

const RVA = () => window.RV_AUTH || null;
const blobUrl = async (id) => (window.RV_BLOB_URL ? window.RV_BLOB_URL(id) : '/_blob/' + id);
const ADMIN_ROLE = 'مدير النظام';
const isAdminRole = (roleId) => (DB.roles.find((r) => r.id === Number(roleId)) || {}).name === ADMIN_ROLE;
let LOADED = false;

let DB = emptyDb();
let SESSION_USER = null;
try { SESSION_USER = Number(sessionStorage.getItem(DEMO_KEY + '-u') || localStorage.getItem(DEMO_KEY + '-u')) || null; } catch { /* */ }

// ---- قاعدة البيانات الأونلاين ----
// كل سجل وثيقة مستقلة: t_<القسم>/<id> ، users/<id> ، files/<id> ، meta/main ، log/main
let CLOUD = null; let ASSETS = null;
const SNAP = new Map();          // آخر نسخة محفوظة لكل وثيقة
const QUEUE = [];                // كتابات تنتظر الإرسال
let writing = false; let flushTimer = null;
const LATEST = {};               // آخر لقطة وصلت لكل مجموعة وما انطبقت بعد
const COLS = () => [...Object.keys(SCH.modules).map((m) => 't_' + m), 'users', 'files', 'trash'];

function currentDocs() {
  const out = new Map();
  out.set('meta/main', { settings: DB.settings, roles: DB.roles, seq: DB.seq });
  out.set('log/main', { items: DB.log });
  for (const m of Object.keys(SCH.modules)) for (const r of DB.t[m]) out.set(`t_${m}/${r.id}`, r);
  for (const u of DB.users) out.set(`users/${u.id}`, u);
  for (const f of DB.files) out.set(`files/${f.id}`, f);
  for (const x of DB.trash) out.set(`trash/${x.id}`, x);
  return out;
}
function setStatus(txt, bad) {
  const el = document.getElementById('syncState'); if (!el) return;
  el.textContent = txt; el.className = 'sync-state' + (bad ? ' bad' : '');
}
function save() {
  if (!CLOUD) return;
  clearTimeout(flushTimer);
  flushTimer = setTimeout(diffAndQueue, 0);
}
function diffAndQueue() {
  const cur = currentDocs();
  for (const [k, v] of cur) {
    const j = JSON.stringify(v);
    if (SNAP.get(k) !== j) { SNAP.set(k, j); QUEUE.push({ k, data: JSON.parse(j) }); }
  }
  for (const k of [...SNAP.keys()]) if (!cur.has(k)) { SNAP.delete(k); QUEUE.push({ k, del: true }); }
  pump();
}
async function pump() {
  if (writing) return;
  writing = true;
  while (QUEUE.length) {
    setStatus(`☁️ جاري الحفظ (${QUEUE.length})`);
    const w = QUEUE[0];
    // إذا نفس الوثيقة تكررت بالطابور، نرسل آخر نسخة بس
    if (QUEUE.slice(1).some((x) => x.k === w.k)) { QUEUE.shift(); continue; }
    try {
      const ref = CLOUD.doc(w.k);
      if (w.del) await ref.delete(); else await ref.set(w.data);
      QUEUE.shift();
    } catch (e) {
      if (e && e.code === 'unavailable' && !w.retried) { w.retried = true; await new Promise((r) => setTimeout(r, 800 + Math.random() * 800)); continue; }
      QUEUE.shift();
      const msg = e && e.code === 'quota_exceeded' ? 'قاعدة البيانات امتلأت، ما انحفظ التعديل' : e && e.code === 'invalid_argument' ? 'ما عندك صلاحية حفظ بهذا البرنامج' : 'ما انحفظ تعديل: ' + ((e && e.message) || 'خطأ بالاتصال');
      setStatus('⚠️ ' + msg, true); try { toast(msg, true); } catch { /* */ }
      SNAP.delete(w.k);
    }
  }
  writing = false;
  setStatus('☁️ محفوظ');
  for (const col of Object.keys(LATEST)) { const sn = LATEST[col]; delete LATEST[col]; applySnap(col, sn); }
}
window.addEventListener('beforeunload', (e) => { if (QUEUE.length || writing) { e.preventDefault(); e.returnValue = ''; } });

function applySnap(col, snap) {
  if (writing || QUEUE.length) { LATEST[col] = snap; return; }
  if (col === 'meta' || col === 'log') {
    const d = snap.exists ? snap.data() : null;
    if (!d) return;
    const j = JSON.parse(JSON.stringify(d));
    if (col === 'meta') { DB.settings = j.settings || {}; DB.roles = j.roles || []; DB.seq = { ...DB.seq, ...(j.seq || {}) }; }
    else DB.log = j.items || [];
    SNAP.set(col + '/main', JSON.stringify(col === 'meta' ? { settings: DB.settings, roles: DB.roles, seq: DB.seq } : { items: DB.log }));
    return;
  }
  const rows = snap.docs.map((d) => JSON.parse(JSON.stringify(d.data()))).filter((r) => r && r.id != null).sort((a, b) => a.id - b.id);
  for (const k of [...SNAP.keys()]) if (k.startsWith(col + '/')) SNAP.delete(k);
  for (const r of rows) SNAP.set(`${col}/${r.id}`, JSON.stringify(r));
  if (col === 'users') DB.users = rows;
  else if (col === 'files') DB.files = rows;
  else if (col === 'trash') DB.trash = rows;
  else DB.t[col.slice(2)] = rows;
}

function cloudScreen(msg, sub) {
  let el = document.getElementById('cloudScreen');
  if (!el) {
    el = document.createElement('div'); el.id = 'cloudScreen';
    el.innerHTML = `<div class="cloud-box"><img src="${window.LOGO_URL}" alt="" width="84"><h2>رويال فيو</h2><p id="cloudMsg"></p><p class="muted" id="cloudSub"></p></div>`;
    document.body.appendChild(el);
  }
  el.querySelector('#cloudMsg').textContent = msg;
  el.querySelector('#cloudSub').textContent = sub || '';
}

async function startCloud(adminName) {
  cloudScreen('جاري الاتصال بقاعدة البيانات...');
  CLOUD = window.claude && window.claude.use ? await window.claude.use('db') : null;
  if (!CLOUD) { cloudScreen('قاعدة البيانات مو متاحة هنا', 'سجل دخول بحساب Claude وافتح البرنامج من نفس الرابط حتى تنحفظ البيانات.'); return false; }
  try { ASSETS = await window.claude.use('assets'); } catch { ASSETS = null; }
  const pending = new Set(['meta', 'log', ...COLS()]);
  let metaExists = null;
  const ready = new Promise((resolve) => {
    const done = (col) => { if (pending.delete(col) && !pending.size) resolve(); };
    const onErr = (col) => (e) => { setStatus('⚠️ انقطع الاتصال بقاعدة البيانات، حدّث الصفحة', true); done(col); };
    for (const col of ['meta', 'log']) {
      CLOUD.doc(col + '/main').onSnapshot((sn) => {
        if (sn.metadata.fromCache && pending.has(col)) return;
        if (col === 'meta' && metaExists === null) metaExists = sn.exists;
        applySnap(col, sn); done(col);
      }, onErr(col));
    }
    for (const col of COLS()) {
      CLOUD.collection(col).onSnapshot((sn) => {
        if (sn.metadata.fromCache && pending.has(col)) return;
        applySnap(col, sn); done(col);
      }, onErr(col));
    }
  });
  const slow = setTimeout(() => cloudScreen('الاتصال بطيء...', 'دا ننتظر رد قاعدة البيانات، تأكد من الإنترنت.'), 10000);
  await ready; clearTimeout(slow);
  if (metaExists === false && !DB.users.length) {
    const init = await firstRun(adminName);
    DB.settings = init.settings; DB.roles = init.roles; DB.users = init.users;
    diffAndQueue();
  }
  for (const m of Object.keys(SCH.modules)) if (DB.seq[m] == null) DB.seq[m] = 0;
  if (DB.seq.files == null) DB.seq.files = 0;
  if (DB.seq.trash == null) DB.seq.trash = 0;
  const el = document.getElementById('cloudScreen'); if (el) el.remove();
  LOADED = true;
  return true;
}
function nextId(mod) {
  const list = mod === 'files' || mod === 'trash' ? DB[mod] : [...DB.t[mod], ...DB.trash.filter((x) => x.mod === mod).map((x) => x.rec)];
  DB.seq[mod] = Math.max(Number(DB.seq[mod]) || 0, ...list.map((r) => r.id)) + 1;
  return DB.seq[mod];
}


class HttpErr extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const E = (s, m) => { throw new HttpErr(s, m); };

function curUser() {
  const u = DB.users.find((x) => x.id === SESSION_USER);
  if (!u || !u.active) E(401, 'يرجى تسجيل الدخول');
  const r = DB.roles.find((x) => x.id === u.role_id) || { name: '', permissions: {} };
  const perms = r.name === 'مدير النظام' ? fullPerms() : { ...(u.permissions || r.permissions) };
  // الأقسام الجديدة تاخذ صلاحية أقرب قسم إلها لحد ما يحددها المدير
  for (const [k, base] of [['requests', 'offers'], ['bookings', 'payments'], ['mandates', 'contracts'], ['handovers', 'contracts'], ['branches', 'places']]) if (!perms[k]) perms[k] = perms[base] || {};
  return { id: u.id, username: u.username, full_name: u.full_name, active: u.active, role_id: u.role_id, role_name: r.name, permissions: perms };
}
const canU = (u, m, a) => !!(u.permissions[m] && u.permissions[m][a]);
const needP = (u, m, a) => { if (!canU(u, m, a)) E(403, 'ليس لديك صلاحية لهذا الإجراء'); };
const logA = (u, action, module, rid) => { DB.log.unshift({ id: DB.log.length + 1, username: u?.username, action, module, record_id: rid ?? null, created_at: nowStamp() }); DB.log = DB.log.slice(0, 300); };

function refresh() {
  const t = todayStr();
  for (const c of DB.t.contracts) if (c.status === 'ساري' && c.end_date && c.end_date < t && ['إيجار', 'استثمار', undefined].includes(c.contract_type)) c.status = 'منتهي';
  for (const a of DB.t.mandates) if (a.status === 'ساري' && a.end_date && a.end_date < t) a.status = 'منتهي';
  for (const o of DB.t.offers) if (o.status === 'فعال' && o.end_date && o.end_date < t) o.status = 'منتهي';
  for (const d of DB.t.discounts) if (d.active === 'نعم' && d.end_date && d.end_date < t) d.active = 'لا';
}

function rateFor(date) {
  const list = [...DB.t.exchange_rates].sort((a, b) => (b.rate_date || '').localeCompare(a.rate_date || '') || b.id - a.id);
  const r = list.find((x) => x.rate_date <= (date || todayStr())) || list[0];
  return r ? r.rate : Number(DB.settings.usd_rate) || 1500;
}
const iq = (v, cur, rate) => (Number(v) || 0) * (cur === 'دولار' ? (Number(rate) || rateFor()) : 1);
function autoNumber(mod, rec) {
  const pfx = { payments: ['receipt_no', 'R-', 6], expenses: ['voucher_no', 'V-', 6], properties: ['code', 'P-', 4], contracts: ['contract_no', 'C-', 4], bookings: ['booking_no', 'B-', 5], mandates: ['mandate_no', 'A-', 4], handovers: ['handover_no', 'H-', 5] }[mod];
  if (!pfx || rec[pfx[0]]) return;
  if (mod === 'contracts' && branchOf(rec).code) { rec.contract_no = branchNo(rec); return; }
  rec[pfx[0]] = pfx[1] + String(Math.max(Number(DB.seq[mod]) || 0, ...DB.t[mod].map((r) => r.id)) + 1).padStart(pfx[2], '0');
}
function syncSalePaid(saleId, force) {
  const sale = saleId && DB.t.sales.find((x) => x.id === saleId); if (!sale) return;
  const rows = DB.t.payments.filter((p) => ownMoney(p) && (p.sale_id === saleId || (sale.contract_id && p.contract_id === sale.contract_id)));
  if (!rows.length && !force) return;
  const t = rows.reduce((a, r) => a + inCur(r, sale), 0);
  sale.paid_amount = Math.round(t * 100) / 100;
}
function clean(mod, body) {
  const out = {}; const errors = [];
  for (const f of SCH.modules[mod].fields) {
    if (f.computed) continue;
    let v = body[f.name];
    if (v === undefined) continue;
    if (v === '' || v === null) v = null;
    else if (['number', 'money', 'ref'].includes(f.type)) { v = Number(v); if (Number.isNaN(v)) { errors.push(`${f.label}: قيمة غير صحيحة`); continue; } }
    else v = String(v).trim();
    if (f.type === 'url' && v && !/^https?:\/\//i.test(v)) v = 'https://' + v;
    out[f.name] = v;
  }
  return { out, errors };
}
const shown = (f, rec) => !f.showIf || Object.entries(f.showIf).every(([k, vals]) => vals.includes(rec[k] ?? ''));
const required = (mod, rec) => SCH.modules[mod].fields.filter((f) => f.required && shown(f, rec) && (rec[f.name] === null || rec[f.name] === undefined || rec[f.name] === '')).map((f) => `حقل "${f.label}" مطلوب`);
function compute(mod, rec, ex = {}) {
  if (SCH.modules[mod].fields.some((f) => f.name === 'exchange_rate') && (rec.currency ?? ex.currency) === 'دولار' && !(rec.exchange_rate ?? ex.exchange_rate)) {
    const r = { ...ex, ...rec };
    rec.exchange_rate = rateFor(r.pay_date || r.exp_date || r.sale_date || r.start_date || r.com_date);
  }
  if (mod === 'contracts') plusFees(rec, ex);
  if (mod === 'sales') rec.final_price = Number(rec.price ?? ex.price ?? 0) - Number(rec.discount_amount ?? ex.discount_amount ?? 0);
  if ((mod === 'contracts' || mod === 'sales') && rec.property_id && rec.owner_id == null) {
    const p = DB.t.properties.find((x) => x.id === rec.property_id); if (p) rec.owner_id = p.owner_id;
  }
}
const lockedRec = (mod, rec) => { const m = SCH.modules[mod]; return !!(m.lockedIf && Object.entries(m.lockedIf).every(([k, v]) => v.includes(rec[k]))); };
function after(u, mod, id, rec, isNew) {
  if (mod === 'payments') paymentTouched(rec);
  if (mod === 'bookings') bookingTouched(u, rec);
  const prop = rec.property_id && DB.t.properties.find((x) => x.id === rec.property_id);
  const setP = (s) => { if (prop && s) prop.status = s; };
  const ctype = rec.contract_type || 'إيجار';
  let hadCommission = false;
  if (mod === 'contracts') {
    if (['ساري', 'مكتمل'].includes(rec.status)) setP(ctype === 'بيع' ? 'مباع' : ctype === 'أخرى' ? null : 'مؤجر');
    // العقد المجدد: القديم يصير "مجدد" من يثبت الجديد
    if (rec.status === 'ساري' && rec.renewed_from) { const o = DB.t.contracts.find((x) => x.id === rec.renewed_from); if (o && ['ساري', 'منتهي'].includes(o.status)) o.status = 'مجدد'; }
    if (rec.status === 'ملغي') cancelContract(rec);
    // عقد البيع النهائي يسجل عملية البيع وحده، حتى ما تنكتب مرتين
    if (ctype === 'بيع' && lockedRec(mod, rec)) {
      let s = linkedSale(id) || DB.t.sales.find((x) => x.contract_id === id) || DB.t.sales.find((x) => !x.contract_id && x.property_id === rec.property_id && x.status !== 'ملغي');
      if (s) hadCommission = DB.t.commissions.some((c) => c.sale_id === s.id);
      else { s = { id: nextId('sales'), created_at: nowStamp(), created_by: u.id, discount_amount: 0, notes: 'سُجلت تلقائياً' }; DB.t.sales.push(s); }
      Object.assign(s, { contract_id: id, property_id: rec.property_id, owner_id: rec.owner_id ?? null, client_id: rec.client_id, sale_date: rec.start_date, currency: rec.currency || 'دينار', exchange_rate: rec.exchange_rate ?? null,
        price: Number(rec.sale_price) + Number(s.discount_amount || 0), final_price: rec.sale_price, agent_id: rec.agent_id ?? s.agent_id ?? null, status: rec.status === 'مكتمل' ? 'مكتمل' : 'قيد الإجراء' });
      if (!hadCommission) s.commission = rec.commission ?? null;
      syncSalePaid(s.id);
    }
  }
  if (mod === 'sales') { if (rec.status === 'مكتمل') setP('مباع'); syncSalePaid(id); }
  if (Number(rec.commission) > 0 && !hadCommission && ((mod === 'sales' && isNew) || (mod === 'contracts' && lockedRec(mod, rec) && !DB.t.commissions.some((c) => c.contract_id === id)))) {
    const add = (party, amount) => { if (amount > 0) DB.t.commissions.push({ id: nextId('commissions'), created_at: nowStamp(), created_by: u.id, agent_id: rec.agent_id ?? null, source: mod === 'sales' ? 'بيع' : ['بيع', 'إيجار'].includes(ctype) ? ctype : 'أخرى', sale_id: mod === 'sales' ? id : null, contract_id: mod === 'contracts' ? id : null, party, collect: 'تُخصم من حسابه', currency: rec.currency || 'دينار', exchange_rate: rec.exchange_rate ?? null, amount, com_date: mod === 'sales' ? rec.sale_date : rec.start_date, paid: 'غير مستلمة', notes: 'سُجلت تلقائياً' }); };
    if (mod === 'contracts' && hasFees(rec)) { add('المالك', netFee(rec, 'owner')); add('العميل', netFee(rec, 'client')); } else add('الطرفين', Number(rec.commission));
  }
}

const sum = (arr, f) => arr.reduce((a, x) => a + (Number(typeof f === 'function' ? f(x) : x[f]) || 0), 0);
const between = (d, a, b) => d && d >= a && d <= b;

async function handle(method, path, q, body) {
  const seg = path.split('/').filter(Boolean).slice(1); // بعد api
  if (seg[0] === 'login' && method === 'POST' && RVA()) {
    const uname = String(body.username || '').trim(); const pw = String(body.password || '');
    if (!uname || !pw) E(400, 'اكتب اسم المستخدم وكلمة المرور');
    let fresh = false;
    try { await RVA().signIn(uname, pw); } catch (e) {
      if (await RVA().isEmpty().catch(() => false)) {
        if (pw.length < 6) E(400, 'أول دخول ينشئ حساب المدير: كلمة المرور لازم 6 أحرف أو أكثر');
        await RVA().bootstrap(uname, pw); fresh = true;
      } else E(401, e && e.network ? 'ما گدرنا نوصل للسيرفر، تأكد من الإنترنت' : 'اسم المستخدم أو كلمة المرور غير صحيحة');
    }
    if (!LOADED && !(await startCloud(fresh ? uname : null))) E(500, 'تعذر الاتصال بقاعدة البيانات');
    const u = DB.users.find((x) => x.uid === RVA().uid()) || DB.users.find((x) => x.username === uname);
    if (!u) { await RVA().signOut(); E(403, 'هذا الحساب غير مضاف بالبرنامج، راجع مدير النظام'); }
    if (!u.active) { await RVA().signOut(); E(403, 'هذا الحساب موقوف، راجع مدير النظام'); }
    SESSION_USER = u.id;
    logA(u, 'تسجيل دخول', 'users', u.id); save();
    return { ok: true };
  }
  if (seg[0] === 'login' && method === 'POST') {
    const u = DB.users.find((x) => x.username === String(body.username || '').trim());
    if (!u || !(await pwOk(u, body.password || ''))) E(401, 'اسم المستخدم أو كلمة المرور غير صحيحة');
    if (!u.active) E(403, 'هذا الحساب موقوف، راجع مدير النظام');
    SESSION_USER = u.id; try { sessionStorage.setItem(DEMO_KEY + '-u', u.id); if (body.remember) localStorage.setItem(DEMO_KEY + '-u', u.id); else localStorage.removeItem(DEMO_KEY + '-u'); } catch { /* */ }
    logA(u, 'تسجيل دخول', 'users', u.id); save();
    return { ok: true };
  }
  if (seg[0] === 'logout' && RVA()) { SESSION_USER = null; await RVA().signOut().catch(() => {}); setTimeout(() => location.reload(), 30); return { ok: true }; }
  if (seg[0] === 'logout') { SESSION_USER = null; try { sessionStorage.removeItem(DEMO_KEY + '-u'); localStorage.removeItem(DEMO_KEY + '-u'); } catch { /* */ } return { ok: true }; }
  const u = curUser();

  if (seg[0] === 'me' && !seg[1]) return { user: u, settings: DB.settings, modules: SCH.modules, actions: SCH.ACTIONS, permissionModules: SCH.PERMISSION_MODULES, rate: rateFor() };
  if (seg[0] === 'rate') return { rate: rateFor(q.get('date')) };
  if (seg[0] === 'documents') {
    if (method === 'GET') {
      needP(u, 'documents', 'view');
      return DB.files.filter((d) => d.kind === 'doc' && (!q.get('module') || d.module === q.get('module')) && (!q.get('record_id') || d.record_id === Number(q.get('record_id'))) && (!q.get('doc_type') || d.doc_type === q.get('doc_type')))
        .sort((a, b) => b.id - a.id).map((d) => ({ ...d, url: '#doc-' + d.id }));
    }
    if (method === 'POST') {
      needP(u, 'documents', 'create');
      if (!ASSETS) E(403, 'رفع الملفات متاح لصاحب البرنامج والمحررين فقط');
      const up = await ASSETS.upload(body.get('file'), { type: 'application/pdf' }).catch((e) => E(400, 'ما انرفع الملف: ' + (e.message || e.code)));
      DB.files.push({ id: nextId('files'), kind: 'doc', asset: up.id, module: body.get('module'), record_id: Number(body.get('record_id')), doc_type: body.get('doc_type'), doc_no: body.get('doc_no'), title: body.get('title'), created_by_name: u.full_name || u.username, created_at: nowStamp() });
      save(); return { ok: true };
    }
    if (method === 'DELETE') {
      needP(u, 'documents', 'delete');
      const d = DB.files.find((x) => x.id === Number(seg[1]));
      if (d) { try { if (ASSETS && d.asset) await ASSETS.delete(d.asset); } catch { /* */ } DB.files = DB.files.filter((x) => x !== d); save(); }
      return { ok: true };
    }
  }
  if (seg[0] === 'me' && seg[1] === 'password') {
    const row = DB.users.find((x) => x.id === u.id);
    if (RVA()) {
      try { await RVA().signIn(row.username, String(body.current || '')); } catch { E(400, 'كلمة المرور الحالية غير صحيحة'); }
      if (!body.next || String(body.next).length < 6) E(400, 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل');
      await RVA().updateOwnPassword(String(body.next)); return { ok: true };
    }
    if (!(await pwOk(row, body.current || ''))) E(400, 'كلمة المرور الحالية غير صحيحة');
    if (!body.next || String(body.next).length < 6) E(400, 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل');
    row.pwh = await hashPw(body.next); delete row.password; save(); return { ok: true };
  }

  if (seg[0] === 'dashboard') {
    refresh(); save();
    const days = Number(DB.settings.alert_days) || 30; const t = todayStr(); const lim = addDays(days); const month = t.slice(0, 7);
    const T = DB.t; const cnt = (a, f) => a.filter(f).length;
    const out = {
      alertDays: days,
      counts: { properties: T.properties.length, available: cnt(T.properties, (p) => p.status === 'متاح'), rented: cnt(T.properties, (p) => p.status === 'مؤجر'), sold: cnt(T.properties, (p) => p.status === 'مباع'),
        activeContracts: cnt(T.contracts, (c) => c.status === 'ساري'), draftContracts: cnt(T.contracts, (c) => c.status === 'مسودة'), pendingContracts: cnt(T.contracts, (c) => c.status === 'بانتظار موافقة الأسايش'), activeOffers: cnt(T.offers, (o) => o.status === 'فعال'), activeDiscounts: cnt(T.discounts, (d) => d.active === 'نعم'), owners: T.owners.length, clients: T.clients.length },
      money: {
        salesMonth: sum(T.sales.filter((s) => s.status !== 'ملغي' && (s.sale_date || '').slice(0, 7) === month), (x) => iq(x.final_price, x.currency, x.exchange_rate)),
        paymentsMonth: sum(T.payments.filter((p) => isRentPay(p) && (p.pay_date || '').slice(0, 7) === month), (x) => iq(x.amount, x.currency, x.exchange_rate)),
        commissionsMonth: sum(T.commissions.filter((c) => (c.com_date || '').slice(0, 7) === month), (x) => iq(x.amount, x.currency, x.exchange_rate)),
        commissionsUnpaid: sum(T.commissions.filter((c) => c.paid === 'غير مستلمة'), (x) => iq(x.amount, x.currency, x.exchange_rate)),
      },
    };
    const row = (c) => { const p = T.properties.find((x) => x.id === c.property_id) || {}; const cl = T.clients.find((x) => x.id === c.client_id) || {}; return { id: c.id, contract_no: c.contract_no, end_date: c.end_date, rent_amount: c.rent_amount, property: p.title, client: cl.name, client_phone: cl.phone, days_left: daysBetween(c.end_date, t) }; };
    if (canU(u, 'contracts', 'view')) {
      out.expiring = T.contracts.filter((c) => c.status === 'ساري' && between(c.end_date, t, lim)).sort((a, b) => a.end_date.localeCompare(b.end_date)).map(row);
      out.expired = T.contracts.filter((c) => c.status === 'منتهي').sort((a, b) => b.end_date.localeCompare(a.end_date)).slice(0, 10).map(row);
    }
    if (canU(u, 'offers', 'view')) {
      out.offers = T.offers.filter((o) => o.status === 'فعال').sort((a, b) => b.id - a.id).slice(0, 8).map((o) => { const p = T.properties.find((x) => x.id === o.property_id) || {}; return { ...o, property: p.title, property_type: p.property_type, city: p.city, district: p.district }; });
    }
    return out;
  }

  if (seg[0] === 'reports') {
    needP(u, 'reports', 'view');
    const from = q.get('from') || '0000-01-01'; const to = q.get('to') || '9999-12-31'; const T = DB.t;
    const S2 = T.sales.filter((s) => s.status !== 'ملغي' && between(s.sale_date, from, to));
    const C2 = T.commissions.filter((c) => between(c.com_date || c.created_at.slice(0, 10), from, to));
    const agents = {};
    for (const c of C2) { const k = c.agent_id ?? 0; const a = iq(c.amount, c.currency, c.exchange_rate); agents[k] = agents[k] || { agent: (DB.users.find((x) => x.id === c.agent_id) || {}).full_name || 'بدون موظف', n: 0, total: 0, received: 0 }; agents[k].n++; agents[k].total += a; if (c.paid === 'مستلمة') agents[k].received += a; }
    const types = {};
    for (const s of S2) { const ty = (T.properties.find((p) => p.id === s.property_id) || {}).property_type || '-'; types[ty] = types[ty] || { type: ty, n: 0, total: 0 }; types[ty].n++; types[ty].total += iq(s.final_price, s.currency, s.exchange_rate); }
    return {
      sales: { n: S2.length, gross: sum(S2, (x) => iq(x.price, x.currency, x.exchange_rate)), discounts: sum(S2, (x) => iq(x.discount_amount, x.currency, x.exchange_rate)), net: sum(S2, (x) => iq(x.final_price, x.currency, x.exchange_rate)), paid: sum(S2, (x) => iq(x.paid_amount, x.currency, x.exchange_rate)), commission: sum(S2, (x) => iq(x.commission, x.currency, x.exchange_rate)) },
      payments: { total: sum(T.payments.filter((p) => isRentPay(p) && between(p.pay_date, from, to)), (x) => iq(x.amount, x.currency, x.exchange_rate)) },
      contracts: { n: T.contracts.filter((c) => isRent(c) && LIVE.includes(c.status) && between(c.start_date, from, to)).length, commission: sum(T.contracts.filter((c) => isRent(c) && LIVE.includes(c.status) && between(c.start_date, from, to)), (x) => iq(x.commission, x.currency, x.exchange_rate)) },
      byAgent: Object.values(agents).sort((a, b) => b.total - a.total),
      byType: Object.values(types),
      byBranch: branchReport(from, to),
      byOwner: T.owners.map((o) => { const ps = T.properties.filter((p) => p.owner_id === o.id); return { owner: o.name, properties: ps.length, rented: ps.filter((p) => p.status === 'مؤجر').length, available: ps.filter((p) => p.status === 'متاح').length }; }).sort((a, b) => b.properties - a.properties),
    };
  }

  if (seg[0] === 'settings') {
    if (method === 'GET') { needP(u, 'settings', 'view'); return DB.settings; }
    needP(u, 'settings', 'edit');
    for (const [k, v] of Object.entries(body || {})) DB.settings[k] = String(v ?? '');
    logA(u, 'تعديل الإعدادات', 'settings'); save(); return DB.settings;
  }

  if (seg[0] === 'admin') {
    const id = Number(seg[2]);
    if (seg[1] === 'log') { needP(u, 'settings', 'view'); return DB.log; }
    if (seg[1] === 'reset') {
      if (u.role_name !== 'مدير النظام') E(403, 'مسح البيانات لمدير النظام فقط');
      if (RVA()) { try { await RVA().signIn(u.username, String(body.password || '')); } catch { E(400, 'كلمة المرور غير صحيحة'); } }
      else if (!(await pwOk(DB.users.find((x) => x.id === u.id), body.password || ''))) E(400, 'كلمة المرور غير صحيحة');
      if (String(body.confirm || '').trim() !== 'مسح') E(400, 'اكتب كلمة "مسح" للتأكيد');
      for (const m of Object.keys(SCH.modules)) { DB.t[m] = []; DB.seq[m] = 0; }
      DB.log = []; DB.trash = [];
      if (!body.keepLists) for (const k of Object.keys(DB.settings)) if (k.startsWith('list_')) delete DB.settings[k];
      for (const f of DB.files) { try { if (ASSETS && f.asset) await ASSETS.delete(f.asset); } catch { /* */ } }
      DB.files = [];
      logA(u, 'مسح كل البيانات', 'settings'); save();
      return { ok: true };
    }
    if (seg[1] === 'users') {
      if (method === 'GET') { needP(u, 'settings', 'view'); return DB.users.map((x) => ({ ...x, password: undefined, pwh: undefined, role_name: (DB.roles.find((r) => r.id === x.role_id) || {}).name })); }
      if (method === 'POST') {
        needP(u, 'settings', 'create');
        if (!body.username || !body.password) E(400, 'اسم المستخدم وكلمة المرور مطلوبة');
        if (String(body.password).length < 6) E(400, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل');
        if (DB.users.some((x) => x.username === String(body.username).trim())) E(400, 'اسم المستخدم موجود مسبقاً');
        const nid = Math.max(0, ...DB.users.map((x) => x.id)) + 1;
        const auth = RVA() ? { uid: await RVA().createUser(String(body.username).trim(), String(body.password), isAdminRole(body.role_id), body.active !== 0) } : { pwh: await hashPw(body.password) };
        DB.users.push({ id: nid, username: String(body.username).trim(), ...auth, full_name: body.full_name || null, phone: body.phone || null, role_id: body.role_id || null, active: body.active === 0 ? 0 : 1, permissions: body.permissions || null, created_at: nowStamp() });
        logA(u, 'إضافة مستخدم', 'users', nid); save(); return { id: nid };
      }
      if (method === 'PUT') {
        needP(u, 'settings', 'edit');
        const x = DB.users.find((y) => y.id === id); if (!x) E(404, 'غير موجود');
        if (id === u.id && body.active === 0) E(400, 'لا يمكنك إيقاف حسابك');
        if (body.username && DB.users.some((y) => y.username === String(body.username).trim() && y.id !== id)) E(400, 'اسم المستخدم موجود مسبقاً');
        if (body.password && String(body.password).length < 6) E(400, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل');
        if (RVA() && body.username && String(body.username).trim() !== x.username) E(400, 'ما يصير تغيير اسم المستخدم، احذف الحساب وسوّي واحد جديد');
        if (RVA() && x.uid) { await RVA().setMember(x.uid, body.active !== 0, isAdminRole(body.role_id)); if (body.password) await RVA().setPassword(x.uid, String(body.password)); }
        Object.assign(x, { username: body.username ? String(body.username).trim() : x.username, full_name: body.full_name || null, phone: body.phone || null, role_id: body.role_id || null, active: body.active === 0 ? 0 : 1, permissions: body.permissions || null });
        if (body.password && !RVA()) { x.pwh = await hashPw(body.password); delete x.password; }
        logA(u, 'تعديل مستخدم', 'users', id); save(); return { ok: true };
      }
      if (method === 'DELETE') {
        needP(u, 'settings', 'delete'); if (id === u.id) E(400, 'لا يمكنك حذف حسابك');
        { const victim = DB.users.find((y) => y.id === id); if (RVA() && victim && victim.uid) await RVA().deleteUser(victim.uid); }
        DB.users = DB.users.filter((y) => y.id !== id); logA(u, 'حذف مستخدم', 'users', id); save(); return { ok: true };
      }
    }
    if (seg[1] === 'roles') {
      if (method === 'GET') { needP(u, 'settings', 'view'); return DB.roles.map((r) => ({ ...r, users: DB.users.filter((x) => x.role_id === r.id).length })); }
      if (method === 'POST') {
        needP(u, 'settings', 'create'); if (!body.name) E(400, 'اسم الدور مطلوب');
        if (DB.roles.some((r) => r.name === String(body.name).trim())) E(400, 'اسم الدور موجود مسبقاً');
        const nid = Math.max(0, ...DB.roles.map((r) => r.id)) + 1;
        DB.roles.push({ id: nid, name: String(body.name).trim(), permissions: body.permissions || {} }); logA(u, 'إضافة دور', 'roles', nid); save(); return { id: nid };
      }
      const r = DB.roles.find((x) => x.id === id); if (!r) E(404, 'غير موجود');
      if (method === 'PUT') { needP(u, 'settings', 'edit'); if (r.name !== 'مدير النظام') r.name = String(body.name || r.name).trim(); r.permissions = body.permissions || {}; logA(u, 'تعديل صلاحيات', 'roles', id); save(); return { ok: true }; }
      if (method === 'DELETE') {
        needP(u, 'settings', 'delete');
        if (r.name === 'مدير النظام') E(400, 'لا يمكن حذف دور مدير النظام');
        if (DB.users.some((x) => x.role_id === id)) E(400, 'هذا الدور مرتبط بمستخدمين، غيّر دورهم أولاً');
        DB.roles = DB.roles.filter((x) => x.id !== id); save(); return { ok: true };
      }
    }
  }

  if (seg[0] === 'lookup') {
    const ref = seg[1]; const T = DB.t;
    if (ref === 'users') return DB.users.filter((x) => x.active).map((x) => ({ id: x.id, label: x.full_name || x.username }));
    if (ref === 'contracts') return [...T.contracts].reverse().map((c) => ({ id: c.id, label: `${c.contract_no} (${c.contract_type || 'إيجار'}) - ${(T.clients.find((x) => x.id === c.client_id) || {}).name || ''}` }));
    if (ref === 'properties') return [...T.properties].reverse().map((p) => ({ id: p.id, label: [p.code, p.title, [p.city, p.district].filter(Boolean).join(' - ')].filter(Boolean).join(' | ') + (p.status ? ` (${p.status})` : ''), owner_id: p.owner_id, status: p.status, rent_price: p.rent_price, sale_price: p.sale_price }));
    if (ref === 'sales') return [...T.sales].reverse().map((s) => ({ id: s.id, label: 'بيع #' + s.id + ' - ' + ((T.properties.find((x) => x.id === s.property_id) || {}).title || '') }));
    if (ref === 'discounts') return [...T.discounts].reverse().map((d) => ({ id: d.id, label: `${d.name} (${d.value}${d.discount_type === 'نسبة مئوية' ? '%' : ''})` }));
    const m = SCH.modules[ref]; if (!m) E(404, 'غير موجود');
    return T[ref].map((r) => ({ id: r.id, label: r[m.display] })).sort((a, b) => String(a.label).localeCompare(String(b.label), 'ar'));
  }

  if (seg[0] === 'media') {
    if (method === 'DELETE') {
      const d = DB.files.find((x) => x.id === Number(seg[1]));
      if (d) { needP(u, d.module, 'edit'); try { if (ASSETS && d.asset) await ASSETS.delete(d.asset); } catch { /* */ } DB.files = DB.files.filter((x) => x !== d); save(); }
      return { ok: true };
    }
    const mod = seg[1]; const rid = Number(seg[2]);
    if (method === 'GET') {
      return Promise.all(DB.files.filter((m) => m.kind === 'media' && m.module === mod && m.record_id === rid).map(async (m) => ({ id: m.id, kind: m.mtype, url: await blobUrl(m.asset), original_name: m.name })));
    }
    needP(u, mod, 'edit');
    if (!ASSETS) E(403, 'رفع الصور والفيديو متاح لصاحب البرنامج والمحررين فقط');
    let n = 0; const bad = [];
    for (const f of body.getAll('files')) {
      const isPdf = f.type === 'application/pdf';
      if (!/^(image|video)\//.test(f.type) && !(isPdf && SCH.modules[mod] && SCH.modules[mod].attachments)) continue;
      try {
        const up = await ASSETS.upload(f, { type: f.type });
        DB.files.push({ id: nextId('files'), kind: 'media', mtype: isPdf ? 'pdf' : f.type.startsWith('video') ? 'video' : 'image', asset: up.id, module: mod, record_id: rid, name: f.name, created_at: nowStamp() });
        n++; save();
      } catch (e) { bad.push(f.name + (e.code === 'too_large' ? ' (أكبر من 32 ميغا)' : '')); }
    }
    if (bad.length && !n) E(400, 'ما انرفع: ' + bad.join('، '));
    return { ok: true, count: n };
  }

  if (seg[0] === 'trash') return trashApi(u, method, seg);

  if (seg[0] === 'data') {
    const mod = seg[1]; const m = SCH.modules[mod]; if (!m) E(404, 'قسم غير موجود');
    const T = DB.t[mod]; const id = Number(seg[2]);
    if (method === 'GET' && !seg[2]) {
      needP(u, mod, 'view'); refresh(); save();
      let rows = [...T];
      const qq = q.get('q');
      if (qq) { const tf = m.fields.filter((f) => ['text', 'textarea', 'select'].includes(f.type)); const nq = normAr(qq); const rf = m.fields.filter((f) => f.type === 'ref'); rows = rows.filter((r) => tf.some((f) => normAr(r[f.name]).includes(nq)) || rf.some((f) => normAr(refText(f.ref, r[f.name])).includes(nq))); }
      for (const f of m.fields) { const v = q.get(f.name); if (v) rows = rows.filter((r) => String(r[f.name]) === v); }
      const media = m.media || m.attachments ? DB.files.filter((x) => x.kind === 'media') : [];
      return rows.sort((a, b) => b.id - a.id).map((r) => ({ ...r,
        ...(mod === 'contracts' ? { days_left: r.end_date ? daysBetween(r.end_date, todayStr()) : null } : {}),
        ...(mod === 'sales' ? { remaining: (r.final_price || 0) - (r.paid_amount || 0) } : {}),
        ...(m.media || m.attachments ? { media_count: media.filter((x) => x.module === mod && x.record_id === r.id).length } : {}) }));
    }
    if (method === 'GET') { needP(u, mod, 'view'); const r = T.find((x) => x.id === id); if (!r) E(404, 'غير موجود'); return { ...r }; }
    if (method === 'POST') {
      needP(u, mod, 'create');
      const { out, errors } = clean(mod, body || {});
      for (const f of m.fields) if (f.default !== undefined && out[f.name] == null) out[f.name] = f.default === 'today' ? todayStr() : f.default;
      autoNumber(mod, out);
      compute(mod, out); errors.push(...required(mod, out), ...guard(mod, out, null, null));
      if (errors.length) E(400, errors.join('، '));
      out.id = nextId(mod); out.created_at = nowStamp(); out.created_by = u.id;
      T.push(out); after(u, mod, out.id, out, true); logA(u, 'إضافة', mod, out.id); save();
      return { id: out.id };
    }
    if (method === 'PUT') {
      needP(u, mod, 'edit');
      const ex = T.find((x) => x.id === id); if (!ex) E(404, 'غير موجود');
      const { out, errors } = clean(mod, body || {});
      if (lockedRec(mod, ex) && u.role_name !== 'مدير النظام') for (const k of Object.keys(out)) if (!(m.lockKeep || []).includes(k)) delete out[k];
      compute(mod, out, ex); errors.push(...required(mod, { ...ex, ...out }), ...guard(mod, { ...ex, ...out }, id, ex));
      if (m.needApprovalFile && !lockedRec(mod, ex) && lockedRec(mod, { ...ex, ...out }) && !DB.files.some((x) => x.kind === 'media' && x.module === mod && x.record_id === id)) errors.push('لازم ترفق صورة موافقة الأسايش قبل ما تحول العقد إلى رسمي');
      if (errors.length) E(400, errors.join('، '));
      const oldSale = ex.sale_id; const oldContract = mod === 'payments' ? ex.contract_id : null;
      Object.assign(ex, out, { updated_at: nowStamp() }); after(u, mod, id, ex, false);
      if (mod === 'payments') { if (oldSale !== ex.sale_id) syncSalePaid(oldSale, true); const os = linkedSale(oldContract); if (os && oldContract !== ex.contract_id) syncSalePaid(os.id, true); } logA(u, 'تعديل', mod, id); save();
      return { ok: true };
    }
    if (method === 'DELETE') {
      needP(u, mod, 'delete');
      const old = T.find((x) => x.id === id); if (!old) E(404, 'غير موجود');
      const used = usedBy(mod, old); if (used) E(400, used);
      DB.t[mod] = T.filter((x) => x.id !== id);
      DB.trash.push({ id: nextId('trash'), mod, rec: JSON.parse(JSON.stringify(old)), at: nowStamp(), by: u.full_name || u.username });
      afterDelete(mod, old);
      logA(u, 'حذف', mod, id); save();
      return { ok: true };
    }
  }
  E(404, 'غير موجود');
}

async function api(url, opts = {}) {
  const [path, qs] = url.split('?');
  const method = (opts.method || 'GET').toUpperCase();
  try {
    return JSON.parse(JSON.stringify(await handle(method, path, new URLSearchParams(qs || ''), opts.body), (k, v) => v));
  } catch (e) {
    if (e.status === 401 && path !== '/api/login') showLogin();
    throw new Error(e.message || 'حدث خطأ');
  }
}
// الوسائط ترجع روابط blob، فما نحولها لـ JSON
const _api = api;

// ---- التنقل داخل الصفحة بدل الروابط ----
let PAGE = 'dashboard';
function go(p) { PAGE = p; route(); window.scrollTo(0, 0); }
window.resetPage = () => { PAGE = 'dashboard'; };
function route() {
  if (!S.user) return;
  $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.k === PAGE));
  $('#sidebar').classList.remove('open');
  $('#modals').innerHTML = '';
  const c = $('#content');
  c.innerHTML = '<div class="empty">جاري التحميل...</div>';
  if (PAGE === 'dashboard') return renderDashboard(c);
  if (PAGE === 'reports') return renderReports(c);
  if (PAGE === 'settings') return renderSettings(c);
  if (PAGE === 'map') return renderMap(c);
  if (PAGE === 'accounts') return renderAccounts(c);
  if (PAGE === 'documents') return renderDocuments(c);
  if (PAGE === 'trash') return renderTrash(c);
  if (PAGE.startsWith('follow:')) return renderFollow(c, PAGE.slice(7));
  if (S.modules[PAGE]) return renderModule(c, PAGE);
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('#nav a[data-k]');
  if (a) { e.preventDefault(); go(a.dataset.k); }
});

// ---- خريطة العراق (رسم مبسط داخل الصفحة) ----
const IRAQ = [[38.79,33.38],[39.2,32.16],[40.4,31.95],[41.44,31.37],[42.08,31.11],[44.7,29.18],[46.57,29.1],[47.3,30.06],[48.0,30.0],[48.57,29.93],[48.0,30.45],[48.0,30.99],[47.69,31.0],[47.85,31.71],[47.33,32.47],[46.1,33.02],[45.4,33.97],[45.65,34.75],[46.15,35.09],[45.4,35.98],[44.77,37.17],[44.23,37.17],[43.94,37.26],[42.78,37.39],[42.35,37.23],[41.84,36.6],[41.29,36.36],[41.38,35.63],[41.0,34.42]];
const CITIES = [['بغداد',33.31,44.37],['البصرة',30.51,47.78],['الموصل',36.34,43.13],['أربيل',36.19,44.01],['السليمانية',35.56,45.43],['كركوك',35.47,44.39],['النجف',32.0,44.33],['كربلاء',32.62,44.02],['الحلة',32.48,44.42],['الناصرية',31.04,46.26],['العمارة',31.84,47.14],['الكوت',32.51,45.82],['الديوانية',31.99,44.92],['السماوة',31.31,45.28],['الرمادي',33.42,43.3],['الفلوجة',33.35,43.78],['تكريت',34.6,43.68],['بعقوبة',33.75,44.64],['دهوك',36.87,42.99]];
const PX = (lng) => (lng - 38.5) * 0.84 * 60;
const PY = (lat) => (37.7 - lat) * 60;
const UNX = (x) => x / (0.84 * 60) + 38.5;
const UNY = (y) => 37.7 - y / 60;
function nearestCity(lat, lng) {
  let best = null; let bd = 1e9;
  for (const c of CITIES) { const d = (c[1] - lat) ** 2 + (c[2] - lng) ** 2; if (d < bd) { bd = d; best = c[0]; } }
  return best;
}
const STATUS_COLORS = { 'متاح': '#1e8e4e', 'مؤجر': '#1d5fbf', 'مباع': '#c0392b', 'محجوز': '#e08e0b' };
function iraqSvg(points, onPick) {
  const poly = IRAQ.map(([lng, lat]) => `${PX(lng).toFixed(1)},${PY(lat).toFixed(1)}`).join(' ');
  const svg = `<svg viewBox="0 0 520 530" class="iraq" ${onPick ? 'style="cursor:crosshair"' : ''}>
    <polygon points="${poly}" fill="#e6f0ec" stroke="#0f5c4d" stroke-width="2"/>
    ${CITIES.map(([n, la, ln]) => `<circle cx="${PX(ln)}" cy="${PY(la)}" r="3" fill="#6b7a76"/><text x="${PX(ln) - 6}" y="${PY(la) + 4}" font-size="13" fill="#3d4a47" text-anchor="end">${n}</text>`).join('')}
    <g class="pts">${points.map((p) => `<circle data-pid="${p.id ?? ''}" cx="${PX(p.ll[1])}" cy="${PY(p.ll[0])}" r="${p.r || 8}" fill="${p.color || '#c99a2e'}" stroke="#fff" stroke-width="2.5" style="cursor:pointer"><title>${esc(p.title || '')}</title></circle>`).join('')}</g>
  </svg>`;
  return svg;
}
function svgPoint(svg, e) {
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  return [UNY(p.y), UNX(p.x)];
}

function setupPicker(root, form, f, readonly) {
  const hidden = form.elements[f.name];
  const box = $('#pickMap', root);
  box.style.height = 'auto';
  box.style.background = '#fff';
  const line = $('#locLine', root);
  const draw = () => {
    const ll = parseLoc(hidden.value);
    box.innerHTML = iraqSvg(ll ? [{ ll, r: 9, color: '#c0392b' }] : [], !readonly);
    line.innerHTML = ll ? `<span>📍 ${ll[0].toFixed(5)}, ${ll[1].toFixed(5)}</span><a href="${gmaps(ll)}" target="_blank" rel="noopener">فتح في خرائط كوكل ↗</a>
      ${readonly ? '' : '<button type="button" class="btn sm danger" id="clearLoc">مسح الموقع</button>'}` : '<span>لم يتم تحديد الموقع</span>';
    const cl = $('#clearLoc', root); if (cl) cl.onclick = () => { hidden.value = ''; draw(); };
    if (!readonly) $('svg', box).addEventListener('click', (e) => {
      const ll2 = svgPoint($('svg', box), e);
      hidden.value = `${ll2[0].toFixed(6)},${ll2[1].toFixed(6)}`;
      const city = nearestCity(ll2[0], ll2[1]);
      if (form.elements.city && !form.elements.city.value && city) form.elements.city.value = city;
      draw();
    });
  };
  draw();
  if (readonly) return;
  const ms = $('.map-search', root);
  ms.innerHTML = `<input class="input" id="mapQ" placeholder="الصق رابط خرائط كوكل أو الإحداثيات (مثال: 33.3045,44.4215)" dir="ltr"><button type="button" class="btn" id="mapQBtn">تحديد</button>`;
  $('#mapQBtn', root).onclick = () => {
    const v = $('#mapQ', root).value;
    const m = v.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
    if (!m) return toast('ما لكيت إحداثيات بالنص، انسخ الرابط من كوكل ماب', true);
    hidden.value = `${Number(m[1]).toFixed(6)},${Number(m[2]).toFixed(6)}`;
    const city = nearestCity(Number(m[1]), Number(m[2]));
    if (form.elements.city && !form.elements.city.value && city) form.elements.city.value = city;
    draw();
  };
}

async function renderMap(c) {
  $('#pageTitle').textContent = 'خريطة العقارات';
  const rows = await api('/api/data/properties');
  c.innerHTML = `<div class="toolbar"><select class="input" id="mf" style="max-width:200px"><option value="">كل الحالات</option><option>متاح</option><option>مؤجر</option><option>مباع</option><option>محجوز</option></select>
    <span class="muted" id="mapCount"></span></div>
    <div class="grid two-col"><div class="card" id="bigMap" style="padding:8px"></div><div class="card"><h3>العقارات</h3><div id="mapList"></div></div></div>
    <p class="muted" style="font-size:13px">بالنسخة الكاملة الخريطة تكون تفصيلية بالشوارع والقمر الصناعي. هنا رسم مبسط للتجربة.</p>`;
  const draw = () => {
    const f = $('#mf').value;
    const list = rows.filter((r) => parseLoc(r.location) && (!f || r.status === f));
    const pls = DB.t.places.filter((x) => parseLoc(x.location)).map((x) => ({ ll: parseLoc(x.location), color: '#7b3fbf', r: 7, title: x.name }));
    $('#bigMap').innerHTML = iraqSvg([...pls, ...list.map((r) => ({ id: r.id, ll: parseLoc(r.location), color: STATUS_COLORS[r.status] || '#666', title: r.title }))], false);
    $('#mapList').innerHTML = list.map((r) => `<div class="offer-card" style="margin-bottom:8px;cursor:pointer" data-open="${r.id}"><span class="badge" style="background:${STATUS_COLORS[r.status] || '#666'};color:#fff">${esc(r.status)}</span> <b>${esc(r.title)}</b>
      <div class="muted">${esc([r.city, r.district].filter(Boolean).join(' - '))}</div>
      <a href="${gmaps(parseLoc(r.location))}" target="_blank" rel="noopener">خرائط كوكل ↗</a></div>`).join('') || '<div class="empty">لا يوجد</div>';
    $('#mapCount').textContent = `${list.length} عقار على الخريطة`;
    $$('[data-open]', c).forEach((el) => el.onclick = (e) => { if (!e.target.closest('a')) openRecord('properties', Number(el.dataset.open)); });
    $$('circle[data-pid]', c).forEach((el) => el.onclick = () => openRecord('properties', Number(el.dataset.pid)));
  };
  $('#mf').onchange = draw;
  draw();
}

async function setupMedia(root, mod, id, readonly) {
  const grid = $('#mediaGrid', root);
  const load = async () => {
    let list = [];
    try { list = await api(`/api/media/${mod}/${id}`); } catch (e) { grid.innerHTML = `<div class="muted">${esc(e.message)}</div>`; return; }
    grid.innerHTML = list.length ? list.map((m) => `<div class="media-item">${m.kind === 'pdf' ? `<a class="pdf-tile" href="${m.url}" target="_blank" rel="noopener">📄<span>${esc(m.original_name || 'PDF')}</span></a>` : m.kind === 'video' ? `<video src="${m.url}" controls preload="metadata" playsinline></video>` : `<a href="${m.url}" target="_blank" rel="noopener"><img src="${m.url}" alt=""></a>`}
      ${readonly ? '' : `<button class="del" data-mid="${m.id}">حذف</button>`}</div>`).join('') : '<div class="muted">لا توجد ملفات بعد</div>';
    $$('[data-mid]', grid).forEach((b) => b.onclick = async () => { if (!(await confirmBox('حذف هذا الملف؟'))) return; await api('/api/media/' + b.dataset.mid, { method: 'DELETE' }); load(); });
  };
  if (!readonly) $('#uploadBtn', root).onclick = async () => {
    const files = $('#mediaFiles', root).files;
    if (!files.length) return toast('اختر ملف أولاً', true);
    const fd = new FormData(); for (const f of files) fd.append('files', f);
    $('#upMsg', root).textContent = 'جاري الرفع...';
    try { const r = await api(`/api/media/${mod}/${id}`, { method: 'POST', body: fd }); $('#upMsg', root).textContent = `تم رفع ${r.count} ملف`; $('#mediaFiles', root).value = ''; load(); S.reload && S.reload(); }
    catch (e) { $('#upMsg', root).textContent = e.message; }
  };
  load();
}

// صفحة الزبون: بالنسخة التجريبية تنعرض كمعاينة داخل البرنامج
async function shareDialog(id) {
  const p = await api(`/api/data/properties/${id}`);
  let media = []; try { media = await api(`/api/media/properties/${id}`); } catch { /* */ }
  const offers = DB.t.offers.filter((o) => o.property_id === id && o.status === 'فعال');
  const ll = parseLoc(p.location);
  const spec = (l, v) => v ? `<div class="offer-card"><div class="muted" style="font-size:12px">${l}</div><b>${esc(v)}</b></div>` : '';
  const price = p.purpose === 'بيع' ? money(p.sale_price) : (p.rent_price ? money(p.rent_price) + ' / شهرياً' : '');
  const text = `${p.title}${p.city ? ' - ' + p.city : ''}\n${price}\n${S.settings.company_name || ''} ${S.settings.company_phone || ''}`;
  const md = modal('معاينة صفحة الزبون', `
    <div style="background:linear-gradient(135deg,#0f5c4d,#0b3b33);color:#fff;border-radius:14px;padding:18px;margin-bottom:14px">
      <div style="opacity:.8">${esc(S.settings.company_name)}</div><div style="font-size:21px;font-weight:700">${esc(p.title)}</div>
      <div>${esc(p.property_type || '')} · لل${esc(p.purpose || '')} · ${esc([p.city, p.district].filter(Boolean).join(' - '))}</div>
      ${price ? `<div style="font-size:20px;color:#f3d27a;font-weight:700;margin-top:8px">${price}</div>` : ''}
      ${offers.map((o) => `<div style="margin-top:6px"><span class="badge warn">عرض: ${esc(o.title)} - ${money(o.price)}</span></div>`).join('')}
    </div>
    ${media.length ? `<div class="media-grid" style="margin-bottom:14px">${media.map((m) => `<div class="media-item">${m.kind === 'video' ? `<video src="${m.url}" controls playsinline></video>` : `<img src="${m.url}" alt="">`}</div>`).join('')}</div>` : '<p class="muted">ارفع صور أو فيديو للعقار من نافذة العقار حتى تطلع هنا للزبون.</p>'}
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px">${spec('أقرب نقطة دالة', p.landmark)}${spec('المساحة', p.area_m2 ? p.area_m2 + ' م²' : '')}${spec('مساحة البناء', p.building_area ? p.building_area + ' م²' : '')}${spec('عدد الطوابق', p.floors_count)}${spec('الواجهة', p.facade !== 'غير محدد' ? p.facade : '')}${spec('موقف سيارة', p.parking)}${spec('الخدمات', p.services)}${spec('الغرف', p.rooms)}${spec('الحمامات', p.bathrooms)}${spec('الطابق', p.floor)}${spec('مؤثث', p.furnished)}</div>
    ${p.description ? `<p style="white-space:pre-line">${esc(p.description)}</p>` : ''}
    ${ll ? `<div style="margin-top:10px">${iraqSvg([{ ll, r: 9, color: '#c0392b' }], false)}</div>` : ''}
    <div class="toolbar" style="margin-top:14px">
      ${ll ? `<a class="btn" href="${gmaps(ll)}" target="_blank" rel="noopener">📍 خرائط كوكل</a>` : ''}
      <a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">إرسال واتساب</a>
      ${p.facebook_url ? `<a class="btn fb" href="${esc(p.facebook_url)}" target="_blank" rel="noopener">بوست الفيسبوك ↗</a>` : ''}
    </div>
    <p class="muted" style="font-size:13px">بالنسخة الكاملة هذي الصفحة تصير رابط مستقل تنشره على الفيسبوك أو ترسله للزبون، ويفتحه بدون تسجيل دخول.</p>`);
  return md;
}

// التصدير: نسخ الجدول حتى تلصقه بإكسل
async function exportCsv(mod, rows) {
  const fields = listFields(mod);
  const lines = [['#', ...fields.map((f) => f.label)]];
  for (const r of rows) lines.push([r.id, ...fields.map((f) => f.type === 'ref' ? refLabel(f.ref, r[f.name]) : (r[f.name] ?? ''))]);
  try { await navigator.clipboard.writeText(lines.map((l) => l.join('\t')).join('\n')); toast('تم نسخ الجدول، الصقه بإكسل'); }
  catch { toast('المتصفح ما سمح بالنسخ', true); }
}

// ---- الطباعة والتنزيل داخل النسخة التجريبية ----
// هنا المتصفح ما يسمح بالطباعة المباشرة، فزر الطباعة ينزل الـPDF جاهز للطباعة
async function printHtml(html) {
  const holder = document.createElement('div');
  holder.style.cssText = 'position:fixed;left:-10000px;top:0';
  holder.innerHTML = html;
  document.body.appendChild(holder);
  try {
    toast('جاري تجهيز الملف للطباعة...');
    const blob = await htmlToPdf(holder.firstElementChild);
    const t = (holder.querySelector('.doc-title') || {}).textContent || 'مستند';
    await saveFile(blob, t.trim().split('\n')[0] + '.pdf');
    toast('افتح الملف واطبعه');
  } catch (e) { toast(e.message, true); } finally { holder.remove(); }
}
let _dl;
async function saveFile(blob, name) {
  if (!_dl) _dl = window.claude && window.claude.use ? window.claude.use('downloads') : Promise.resolve(null);
  const dl = await _dl;
  if (!dl) throw new Error('التنزيل غير متاح هنا');
  const buf = new Uint8Array(await blob.arrayBuffer());
  await dl.save({ filename: name, data: buf });
}
document.addEventListener('click', async (e) => {
  const a = e.target.closest('a[href^="#doc-"]');
  if (!a) return;
  e.preventDefault();
  const id = Number(a.getAttribute('href').slice(5));
  try {
    const d = DB.files.find((x) => x.id === id);
    if (!d) throw new Error('الملف غير موجود');
    const res = await fetch(await blobUrl(d.asset));
    if (!res.ok) throw new Error('ما گدرت أفتح الملف');
    await saveFile(await res.blob(), (d.title || 'document') + '.pdf');
  } catch (err) { toast(err.message, true); }
});

// ---- التشغيل ----
async function rvStart() {
  if (RVA()) {
    let has = false;
    try { has = await RVA().resume(); } catch { has = false; }
    if (has) {
      if (!(await startCloud())) return;
      const u = DB.users.find((x) => x.uid === RVA().uid());
      SESSION_USER = u && u.active ? u.id : null;
      if (!SESSION_USER) await RVA().signOut().catch(() => {});
    }
    if (RVA().onLoginScreen) RVA().onLoginScreen();
    return boot();
  }
  if (await startCloud()) boot();
}
