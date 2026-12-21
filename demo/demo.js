/* ===== نسخة تجريبية: الخادم يعمل داخل المتصفح والبيانات تنحفظ على نفس الجهاز ===== */
const DEMO_KEY = 'aqarat-demo-v2';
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

function seed() {
  const db = { seq: {}, t: {}, users: [], roles: [], settings: {}, log: [] };
  for (const m of Object.keys(SCH.modules)) { db.t[m] = []; db.seq[m] = 0; }
  const staff = {}; const viewer = {};
  for (const m of Object.keys(SCH.PERMISSION_MODULES)) {
    staff[m] = { view: true, create: true, edit: true, delete: false };
    viewer[m] = { view: m !== 'settings', create: false, edit: false, delete: false };
  }
  staff.settings = { view: false, create: false, edit: false, delete: false };
  staff.commissions = { view: false, create: false, edit: false, delete: false };
  db.roles = [{ id: 1, name: 'مدير النظام', permissions: fullPerms() }, { id: 2, name: 'موظف مبيعات', permissions: staff }, { id: 3, name: 'مشاهد فقط', permissions: viewer }];
  db.users = [
    { id: 1, username: 'admin', password: 'admin123', full_name: 'مدير النظام', phone: '', role_id: 1, active: 1, created_at: nowStamp() },
    { id: 2, username: 'ali', password: '123456', full_name: 'علي حسين', phone: '07701234567', role_id: 2, active: 1, created_at: nowStamp() },
    { id: 3, username: 'sara', password: '123456', full_name: 'سارة كريم', phone: '07801234567', role_id: 2, active: 1, created_at: nowStamp() },
  ];
  db.settings = { company_name: 'رويال فيو للتجارة العامة والاستثمار العقاري', company_phone: '07700000000', company_address: 'بغداد - الكرادة', currency: 'د.ع', alert_days: '30', map_center: '33.3152,44.3661', usd_rate: '1500', contract_city: 'بغداد', google_maps_key: '' };
  const ins = (m, r) => { r.id = ++db.seq[m]; r.created_at = nowStamp(); r.created_by = 1; db.t[m].push(r); return r.id; };
  ins('exchange_rates', { rate_date: addDays(-30), rate: 1490 });
  ins('exchange_rates', { rate_date: addDays(-7), rate: 1475 });
  ins('exchange_rates', { rate_date: todayStr(), rate: 1480, notes: 'سعر السوق' });
  ins('places', { name: 'مجمع بسماية السكني', place_type: 'مجمع سكني', city: 'بغداد', district: 'بسماية', developer: 'هانوا', units_count: 100000, location: '33.1890,44.6280' });
  ins('places', { name: 'مجمع زيونة السكني', place_type: 'مجمع سكني', city: 'بغداد', district: 'زيونة', location: '33.3300,44.4560' });
  ins('places', { name: 'مجمع إمبراطورية أربيل', place_type: 'مجمع سكني', city: 'أربيل', district: 'طريق كركوك', location: '36.1650,44.0200' });
  ins('places', { name: 'أبراج البصرة', place_type: 'برج سكني', city: 'البصرة', district: 'البراضعية', location: '30.4900,47.8150' });
  ins('owners', { name: 'حيدر عبد الأمير', phone: '07701112233', national_id: '199012345678', address: 'بغداد - المنصور' });
  ins('owners', { name: 'محمد جاسم الربيعي', phone: '07812223344', national_id: '198512345678', address: 'البصرة - العشار' });
  ins('owners', { name: 'نور الهدى صالح', phone: '07503334455', address: 'أربيل - عينكاوة' });
  ins('owners', { name: 'كاظم عباس', phone: '07724445566', address: 'النجف - حي السعد' });
  ins('clients', { name: 'أحمد فاضل', client_type: 'مستأجر', phone: '07705556677', job: 'مهندس', guarantor: 'فاضل حسن' });
  ins('clients', { name: 'زينب علي', client_type: 'مستأجر', phone: '07806667788', job: 'طبيبة' });
  ins('clients', { name: 'مصطفى كريم', client_type: 'مشتري', phone: '07507778899' });
  ins('clients', { name: 'شركة الرافدين للتجارة', client_type: 'مستأجر', phone: '07718889900' });
  ins('clients', { name: 'رسل محمود', client_type: 'مستأجر ومشتري', phone: '07729990011' });
  const P = [
    ['B-101', 'شقة طابق ثاني - الكرادة', 'شقة', 'إيجار', 'مؤجر', 1, 'بغداد', 'الكرادة', 140, 3, 2, '2', 'نعم', 900000, null, '33.3045,44.4215'],
    ['B-102', 'بيت 200م - المنصور', 'بيت', 'بيع', 'متاح', 1, 'بغداد', 'المنصور', 200, 4, 3, '', 'لا', null, 450000000, '33.3189,44.3307'],
    ['B-103', 'محل تجاري - شارع فلسطين', 'محل تجاري', 'إيجار', 'مؤجر', 1, 'بغداد', 'شارع فلسطين', 60, 0, 1, '0', 'لا', 1500000, null, '33.3446,44.4307'],
    ['BS-201', 'فيلا - البراضعية', 'فيلا', 'بيع', 'مباع', 2, 'البصرة', 'البراضعية', 400, 5, 4, '', 'جزئي', null, 380000000, '30.4794,47.8261'],
    ['BS-202', 'شقة - العشار', 'شقة', 'إيجار', 'متاح', 2, 'البصرة', 'العشار', 110, 2, 1, '3', 'لا', 600000, null, '30.5233,47.8433'],
    ['E-301', 'شقة - عينكاوة', 'شقة', 'إيجار', 'مؤجر', 3, 'أربيل', 'عينكاوة', 130, 3, 2, '5', 'نعم', 1000000, null, '36.2290,43.9958'],
    ['N-401', 'بيت - حي السعد', 'بيت', 'بيع', 'متاح', 4, 'النجف', 'حي السعد', 250, 4, 2, '', 'لا', null, 220000000, '32.0123,44.3570'],
    ['B-104', 'مكتب - الجادرية', 'مكتب', 'إيجار', 'متاح', 1, 'بغداد', 'الجادرية', 80, 2, 1, '1', 'نعم', 1200000, null, '33.2771,44.3803'],
  ];
  for (const p of P) ins('properties', { currency: 'دينار', place_id: p[0] === 'E-301' ? 3 : p[0] === 'BS-201' ? 4 : null, code: p[0], title: p[1], property_type: p[2], purpose: p[3], status: p[4], owner_id: p[5], city: p[6], district: p[7], area_m2: p[8], rooms: p[9], bathrooms: p[10], floor: p[11], furnished: p[12], rent_price: p[13], sale_price: p[14], location: p[15], description: 'قريب من الخدمات والأسواق، شارع مبلط، ماء وكهرباء وطنية + مولدة.' });
  ins('discounts', { name: 'خصم نهاية السنة', discount_type: 'نسبة مئوية', value: 10, applies_to: 'الكل', start_date: addDays(-10), end_date: addDays(20), active: 'نعم' });
  ins('discounts', { name: 'خصم دفع سنوي مقدم', discount_type: 'مبلغ ثابت', value: 500000, applies_to: 'الإيجار', start_date: addDays(-60), end_date: addDays(120), active: 'نعم' });
  ins('offers', { currency: 'دينار', title: 'عرض بيت المنصور', property_id: 2, offer_type: 'بيع', price: 420000000, discount_id: 1, start_date: addDays(-5), end_date: addDays(25), status: 'فعال' });
  ins('offers', { title: 'شقة العشار بسعر مميز', property_id: 5, offer_type: 'إيجار', currency: 'دينار', price: 550000, start_date: addDays(-3), end_date: addDays(40), status: 'فعال' });
  ins('offers', { title: 'مكتب الجادرية - بالدولار', property_id: 8, offer_type: 'إيجار', currency: 'دولار', exchange_rate: 1480, price: 800, discount_id: 2, start_date: addDays(-1), end_date: addDays(30), status: 'فعال' });
  const C = [
    ['2026/001', 1, 1, 1, addDays(-355), addDays(10), 900000, 'شهري', 2, 300000],
    ['2026/002', 3, 1, 4, addDays(-200), addDays(165), 1000, 'كل 3 أشهر', 3, 300, 'دولار'],
    ['2026/003', 6, 3, 2, addDays(-340), addDays(25), 1000000, 'شهري', 2, 400000],
    ['2025/014', 5, 2, 5, addDays(-400), addDays(-35), 600000, 'شهري', 3, 200000],
  ];
  for (const c of C) {
    const cu = c[10] || 'دينار'; const rt = cu === 'دولار' ? 1480 : null;
    const id = ins('contracts', { currency: cu, exchange_rate: rt, purpose_of_use: c[1] === 3 ? 'تجاري' : 'سكن', notes: 'يلتزم المستأجر بدفع اشتراك المولدة.', contract_no: c[0], property_id: c[1], owner_id: c[2], client_id: c[3], start_date: c[4], end_date: c[5], rent_amount: c[6], payment_cycle: c[7], deposit: c[6], agent_id: c[8], commission: c[9], status: c[5] < todayStr() ? 'منتهي' : 'ساري' });
    ins('commissions', { currency: cu, exchange_rate: rt, agent_id: c[8], source: 'إيجار', contract_id: id, party: 'الطرفين', amount: c[9], com_date: c[4], paid: 'مستلمة', notes: 'سُجلت تلقائياً' });
  }
  let rn = 0; const R = () => 'R-' + String(++rn).padStart(6, '0');
  for (let i = 0; i < 10; i++) ins('payments', { receipt_no: R(), client_id: 1, contract_id: 1, pay_date: addDays(-330 + i * 30), currency: 'دينار', amount: 900000, period: `إيجار شهر ${i + 1}`, method: 'نقداً' });
  ins('payments', { receipt_no: R(), client_id: 4, contract_id: 2, pay_date: addDays(-200), currency: 'دولار', exchange_rate: 1490, amount: 1000, period: 'الدفعة الأولى', method: 'نقداً' });
  ins('payments', { receipt_no: R(), client_id: 4, contract_id: 2, pay_date: addDays(-110), currency: 'دولار', exchange_rate: 1485, amount: 1000, period: 'الدفعة الثانية', method: 'تحويل بنكي' });
  for (let i = 0; i < 11; i++) ins('payments', { receipt_no: R(), client_id: 2, contract_id: 3, pay_date: addDays(-340 + i * 30), currency: 'دينار', amount: 1000000, period: `إيجار شهر ${i + 1}`, method: 'زين كاش' });
  const s1 = ins('sales', { currency: 'دينار', property_id: 4, owner_id: 2, client_id: 3, sale_date: addDays(-12), price: 380000000, discount_amount: 10000000, final_price: 370000000, paid_amount: 300000000, agent_id: 2, commission: 7400000, status: 'مكتمل' });
  ins('commissions', { currency: 'دينار', agent_id: 2, source: 'بيع', sale_id: s1, party: 'الطرفين', amount: 7400000, com_date: addDays(-12), paid: 'غير مستلمة', notes: 'سُجلت تلقائياً' });
  ins('payments', { receipt_no: R(), client_id: 3, sale_id: 1, pay_date: addDays(-12), currency: 'دينار', amount: 300000000, period: 'دفعة من ثمن الفيلا', method: 'صك' });
  const s2 = ins('sales', { currency: 'دينار', property_id: 7, owner_id: 4, client_id: 5, sale_date: addDays(-2), price: 220000000, discount_amount: 0, final_price: 220000000, paid_amount: 50000000, agent_id: 3, commission: 4400000, status: 'قيد الإجراء' });
  ins('payments', { receipt_no: R(), client_id: 5, sale_id: 2, pay_date: addDays(-2), currency: 'دينار', amount: 50000000, period: 'عربون', method: 'نقداً' });
  ins('expenses', { voucher_no: 'V-000001', exp_date: addDays(-20), category: 'دفع للمالك', owner_id: 1, paid_to: 'حيدر عبد الأمير', currency: 'دينار', amount: 2400000, description: 'إيجارات شقة الكرادة', method: 'نقداً' });
  ins('expenses', { voucher_no: 'V-000002', exp_date: addDays(-15), category: 'دفع للمالك', owner_id: 1, paid_to: 'حيدر عبد الأمير', currency: 'دولار', exchange_rate: 1480, amount: 1700, description: 'إيجار المحل التجاري', method: 'نقداً' });
  ins('expenses', { voucher_no: 'V-000003', exp_date: addDays(-3), category: 'إعلانات', paid_to: 'صفحة فيسبوك', currency: 'دولار', exchange_rate: 1480, amount: 100, description: 'إعلان ممول', method: 'ماستر كارد' });
  ins('commissions', { currency: 'دينار', agent_id: 3, source: 'بيع', sale_id: s2, party: 'المالك', amount: 4400000, com_date: addDays(-2), paid: 'غير مستلمة', notes: 'سُجلت تلقائياً' });
  return db;
}

let DB;
try { DB = JSON.parse(localStorage.getItem(DEMO_KEY)); } catch { DB = null; }
if (!DB) DB = seed();
for (const m of Object.keys(SCH.modules)) { if (!DB.t[m]) { DB.t[m] = []; DB.seq[m] = 0; } }
if (DB.settings.company_name === 'شركة الدار العقارية') DB.settings.company_name = 'رويال فيو للتجارة العامة والاستثمار العقاري';
let SESSION_USER = null;
try { SESSION_USER = Number(sessionStorage.getItem(DEMO_KEY + '-u')) || null; } catch { /* */ }
const save = () => { try { localStorage.setItem(DEMO_KEY, JSON.stringify(DB)); } catch { /* */ } };
save();

// ---- الصور والفيديو في IndexedDB ----
const idb = new Promise((res) => {
  try {
    const r = indexedDB.open('aqarat-demo-media', 2);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains('media')) r.result.createObjectStore('media', { keyPath: 'id', autoIncrement: true });
      if (!r.result.objectStoreNames.contains('docs')) r.result.createObjectStore('docs', { keyPath: 'id', autoIncrement: true });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => res(null);
  } catch { res(null); }
});
async function idbDo(mode, fn, store = 'media') {
  const d = await idb;
  if (!d) throw new Error('التخزين غير متاح بهذا المتصفح');
  return new Promise((res, rej) => {
    const tx = d.transaction(store, mode);
    const out = fn(tx.objectStore(store));
    tx.oncomplete = () => res(out.result);
    tx.onerror = () => rej(tx.error);
  });
}
const urlCache = {};

class HttpErr extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const E = (s, m) => { throw new HttpErr(s, m); };

function curUser() {
  const u = DB.users.find((x) => x.id === SESSION_USER);
  if (!u || !u.active) E(401, 'يرجى تسجيل الدخول');
  const r = DB.roles.find((x) => x.id === u.role_id) || { name: '', permissions: {} };
  return { id: u.id, username: u.username, full_name: u.full_name, active: u.active, role_id: u.role_id, role_name: r.name, permissions: r.name === 'مدير النظام' ? fullPerms() : (u.permissions || r.permissions) };
}
const canU = (u, m, a) => !!(u.permissions[m] && u.permissions[m][a]);
const needP = (u, m, a) => { if (!canU(u, m, a)) E(403, 'ليس لديك صلاحية لهذا الإجراء'); };
const logA = (u, action, module, rid) => { DB.log.unshift({ id: DB.log.length + 1, username: u?.username, action, module, record_id: rid ?? null, created_at: nowStamp() }); DB.log = DB.log.slice(0, 300); };

function refresh() {
  const t = todayStr();
  for (const c of DB.t.contracts) if (c.status === 'ساري' && c.end_date < t) c.status = 'منتهي';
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
  const pfx = { payments: ['receipt_no', 'R-'], expenses: ['voucher_no', 'V-'] }[mod];
  if (!pfx || rec[pfx[0]]) return;
  rec[pfx[0]] = pfx[1] + String(DB.seq[mod] + 1).padStart(6, '0');
}
function syncSalePaid(saleId) {
  if (!saleId) return;
  const sale = DB.t.sales.find((x) => x.id === saleId); if (!sale) return;
  const rows = DB.t.payments.filter((p) => p.sale_id === saleId); if (!rows.length) return;
  const t = rows.reduce((a, r) => a + iq(r.amount, r.currency, r.exchange_rate), 0);
  sale.paid_amount = Math.round((sale.currency === 'دولار' ? t / (Number(sale.exchange_rate) || rateFor()) : t) * 100) / 100;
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
const required = (mod, rec) => SCH.modules[mod].fields.filter((f) => f.required && (rec[f.name] === null || rec[f.name] === undefined || rec[f.name] === '')).map((f) => `حقل "${f.label}" مطلوب`);
function compute(mod, rec, ex = {}) {
  if (SCH.modules[mod].fields.some((f) => f.name === 'exchange_rate') && (rec.currency ?? ex.currency) === 'دولار' && !(rec.exchange_rate ?? ex.exchange_rate)) {
    const r = { ...ex, ...rec };
    rec.exchange_rate = rateFor(r.pay_date || r.exp_date || r.sale_date || r.start_date || r.com_date);
  }
  if (mod === 'sales') rec.final_price = Number(rec.price ?? ex.price ?? 0) - Number(rec.discount_amount ?? ex.discount_amount ?? 0);
  if ((mod === 'contracts' || mod === 'sales') && rec.property_id && rec.owner_id == null) {
    const p = DB.t.properties.find((x) => x.id === rec.property_id); if (p) rec.owner_id = p.owner_id;
  }
}
function after(u, mod, id, rec, isNew) {
  if (mod === 'payments') syncSalePaid(rec.sale_id);
  const setP = (s) => { const p = DB.t.properties.find((x) => x.id === rec.property_id); if (p) p.status = s; };
  if (mod === 'contracts' && rec.status === 'ساري' && rec.property_id) setP('مؤجر');
  if (mod === 'sales' && rec.status === 'مكتمل' && rec.property_id) setP('مباع');
  if ((mod === 'sales' || mod === 'contracts') && isNew && Number(rec.commission) > 0) {
    DB.t.commissions.push({ id: ++DB.seq.commissions, created_at: nowStamp(), created_by: u.id, agent_id: rec.agent_id ?? null, source: mod === 'sales' ? 'بيع' : 'إيجار', sale_id: mod === 'sales' ? id : null, contract_id: mod === 'contracts' ? id : null, party: 'الطرفين', currency: rec.currency || 'دينار', exchange_rate: rec.exchange_rate ?? null, amount: rec.commission, com_date: mod === 'sales' ? rec.sale_date : rec.start_date, paid: 'غير مستلمة', notes: 'سُجلت تلقائياً' });
  }
}
const sum = (arr, f) => arr.reduce((a, x) => a + (Number(typeof f === 'function' ? f(x) : x[f]) || 0), 0);
const between = (d, a, b) => d && d >= a && d <= b;

async function handle(method, path, q, body) {
  const seg = path.split('/').filter(Boolean).slice(1); // بعد api
  if (seg[0] === 'login' && method === 'POST') {
    const u = DB.users.find((x) => x.username === String(body.username || '').trim());
    if (!u || u.password !== String(body.password || '')) E(401, 'اسم المستخدم أو كلمة المرور غير صحيحة');
    if (!u.active) E(403, 'هذا الحساب موقوف، راجع مدير النظام');
    SESSION_USER = u.id; try { sessionStorage.setItem(DEMO_KEY + '-u', u.id); } catch { /* */ }
    logA(u, 'تسجيل دخول', 'users', u.id); save();
    return { ok: true };
  }
  if (seg[0] === 'logout') { SESSION_USER = null; try { sessionStorage.removeItem(DEMO_KEY + '-u'); } catch { /* */ } return { ok: true }; }
  const u = curUser();

  if (seg[0] === 'me' && !seg[1]) return { user: u, settings: DB.settings, modules: SCH.modules, actions: SCH.ACTIONS, permissionModules: SCH.PERMISSION_MODULES, rate: rateFor() };
  if (seg[0] === 'rate') return { rate: rateFor(q.get('date')) };
  if (seg[0] === 'documents') {
    if (method === 'GET') {
      needP(u, 'documents', 'view');
      const all = await idbDo('readonly', (st) => st.getAll(), 'docs');
      return all.filter((d) => (!q.get('module') || d.module === q.get('module')) && (!q.get('record_id') || d.record_id === Number(q.get('record_id'))) && (!q.get('doc_type') || d.doc_type === q.get('doc_type')))
        .sort((a, b) => b.id - a.id).map((d) => ({ ...d, blob: undefined, url: '#doc-' + d.id }));
    }
    if (method === 'POST') {
      needP(u, 'documents', 'create');
      const rec = { module: body.get('module'), record_id: Number(body.get('record_id')), doc_type: body.get('doc_type'), doc_no: body.get('doc_no'), title: body.get('title'), blob: body.get('file'), created_by_name: u.full_name || u.username, created_at: nowStamp() };
      await idbDo('readwrite', (st) => st.add(rec), 'docs');
      return { ok: true };
    }
    if (method === 'DELETE') { needP(u, 'documents', 'delete'); await idbDo('readwrite', (st) => st.delete(Number(seg[1])), 'docs'); return { ok: true }; }
  }
  if (seg[0] === 'me' && seg[1] === 'password') {
    const row = DB.users.find((x) => x.id === u.id);
    if (row.password !== String(body.current || '')) E(400, 'كلمة المرور الحالية غير صحيحة');
    if (!body.next || String(body.next).length < 6) E(400, 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل');
    row.password = String(body.next); save(); return { ok: true };
  }

  if (seg[0] === 'dashboard') {
    refresh(); save();
    const days = Number(DB.settings.alert_days) || 30; const t = todayStr(); const lim = addDays(days); const month = t.slice(0, 7);
    const T = DB.t; const cnt = (a, f) => a.filter(f).length;
    const out = {
      alertDays: days,
      counts: { properties: T.properties.length, available: cnt(T.properties, (p) => p.status === 'متاح'), rented: cnt(T.properties, (p) => p.status === 'مؤجر'), sold: cnt(T.properties, (p) => p.status === 'مباع'),
        activeContracts: cnt(T.contracts, (c) => c.status === 'ساري'), activeOffers: cnt(T.offers, (o) => o.status === 'فعال'), activeDiscounts: cnt(T.discounts, (d) => d.active === 'نعم'), owners: T.owners.length, clients: T.clients.length },
      money: {
        salesMonth: sum(T.sales.filter((s) => s.status !== 'ملغي' && (s.sale_date || '').slice(0, 7) === month), (x) => iq(x.final_price, x.currency, x.exchange_rate)),
        paymentsMonth: sum(T.payments.filter((p) => (p.pay_date || '').slice(0, 7) === month), (x) => iq(x.amount, x.currency, x.exchange_rate)),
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
      payments: { total: sum(T.payments.filter((p) => between(p.pay_date, from, to)), (x) => iq(x.amount, x.currency, x.exchange_rate)) },
      contracts: { n: T.contracts.filter((c) => between(c.start_date, from, to)).length, commission: sum(T.contracts.filter((c) => between(c.start_date, from, to)), (x) => iq(x.commission, x.currency, x.exchange_rate)) },
      byAgent: Object.values(agents).sort((a, b) => b.total - a.total),
      byType: Object.values(types),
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
      if (DB.users.find((x) => x.id === u.id).password !== String(body.password || '')) E(400, 'كلمة المرور غير صحيحة');
      if (String(body.confirm || '').trim() !== 'مسح') E(400, 'اكتب كلمة "مسح" للتأكيد');
      for (const m of Object.keys(SCH.modules)) { DB.t[m] = []; DB.seq[m] = 0; }
      DB.log = [];
      if (!body.keepLists) for (const k of Object.keys(DB.settings)) if (k.startsWith('list_')) delete DB.settings[k];
      try { await idbDo('readwrite', (st) => st.clear()); await idbDo('readwrite', (st) => st.clear(), 'docs'); } catch { /* */ }
      logA(u, 'مسح كل البيانات', 'settings'); save();
      return { ok: true };
    }
    if (seg[1] === 'users') {
      if (method === 'GET') { needP(u, 'settings', 'view'); return DB.users.map((x) => ({ ...x, password: undefined, role_name: (DB.roles.find((r) => r.id === x.role_id) || {}).name })); }
      if (method === 'POST') {
        needP(u, 'settings', 'create');
        if (!body.username || !body.password) E(400, 'اسم المستخدم وكلمة المرور مطلوبة');
        if (String(body.password).length < 6) E(400, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل');
        if (DB.users.some((x) => x.username === String(body.username).trim())) E(400, 'اسم المستخدم موجود مسبقاً');
        const nid = Math.max(0, ...DB.users.map((x) => x.id)) + 1;
        DB.users.push({ id: nid, username: String(body.username).trim(), password: String(body.password), full_name: body.full_name || null, phone: body.phone || null, role_id: body.role_id || null, active: body.active === 0 ? 0 : 1, permissions: body.permissions || null, created_at: nowStamp() });
        logA(u, 'إضافة مستخدم', 'users', nid); save(); return { id: nid };
      }
      if (method === 'PUT') {
        needP(u, 'settings', 'edit');
        const x = DB.users.find((y) => y.id === id); if (!x) E(404, 'غير موجود');
        if (id === u.id && body.active === 0) E(400, 'لا يمكنك إيقاف حسابك');
        if (body.username && DB.users.some((y) => y.username === String(body.username).trim() && y.id !== id)) E(400, 'اسم المستخدم موجود مسبقاً');
        if (body.password && String(body.password).length < 6) E(400, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل');
        Object.assign(x, { username: body.username ? String(body.username).trim() : x.username, full_name: body.full_name || null, phone: body.phone || null, role_id: body.role_id || null, active: body.active === 0 ? 0 : 1, permissions: body.permissions || null });
        if (body.password) x.password = String(body.password);
        logA(u, 'تعديل مستخدم', 'users', id); save(); return { ok: true };
      }
      if (method === 'DELETE') {
        needP(u, 'settings', 'delete'); if (id === u.id) E(400, 'لا يمكنك حذف حسابك');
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
    if (ref === 'properties') return [...T.properties].reverse().map((p) => ({ id: p.id, label: (p.code ? p.code + ' - ' : '') + p.title, owner_id: p.owner_id, status: p.status, rent_price: p.rent_price, sale_price: p.sale_price }));
    if (ref === 'contracts') return [...T.contracts].reverse().map((c) => ({ id: c.id, label: c.contract_no + ' - ' + ((T.clients.find((x) => x.id === c.client_id) || {}).name || '') }));
    if (ref === 'sales') return [...T.sales].reverse().map((s) => ({ id: s.id, label: 'بيع #' + s.id + ' - ' + ((T.properties.find((x) => x.id === s.property_id) || {}).title || '') }));
    if (ref === 'discounts') return [...T.discounts].reverse().map((d) => ({ id: d.id, label: `${d.name} (${d.value}${d.discount_type === 'نسبة مئوية' ? '%' : ''})` }));
    const m = SCH.modules[ref]; if (!m) E(404, 'غير موجود');
    return T[ref].map((r) => ({ id: r.id, label: r[m.display] })).sort((a, b) => String(a.label).localeCompare(String(b.label), 'ar'));
  }

  if (seg[0] === 'media') {
    if (method === 'DELETE') {
      const mid = Number(seg[1]);
      await idbDo('readwrite', (s) => s.delete(mid));
      if (urlCache[mid]) { URL.revokeObjectURL(urlCache[mid]); delete urlCache[mid]; }
      return { ok: true };
    }
    const mod = seg[1]; const rid = Number(seg[2]);
    if (method === 'GET') {
      const all = await idbDo('readonly', (s) => s.getAll());
      return all.filter((m) => m.module === mod && m.record_id === rid).map((m) => { if (!urlCache[m.id]) urlCache[m.id] = URL.createObjectURL(m.blob); return { id: m.id, kind: m.kind, url: urlCache[m.id], original_name: m.name }; });
    }
    needP(u, mod, 'edit');
    let n = 0;
    for (const f of body.getAll('files')) {
      if (!/^(image|video)\//.test(f.type)) continue;
      await idbDo('readwrite', (s) => s.add({ module: mod, record_id: rid, kind: f.type.startsWith('video') ? 'video' : 'image', blob: f, name: f.name }));
      n++;
    }
    return { ok: true, count: n };
  }

  if (seg[0] === 'data') {
    const mod = seg[1]; const m = SCH.modules[mod]; if (!m) E(404, 'قسم غير موجود');
    const T = DB.t[mod]; const id = Number(seg[2]);
    if (method === 'GET' && !seg[2]) {
      needP(u, mod, 'view'); refresh();
      let rows = [...T];
      const qq = q.get('q');
      if (qq) { const tf = m.fields.filter((f) => ['text', 'textarea', 'select'].includes(f.type)); rows = rows.filter((r) => tf.some((f) => String(r[f.name] ?? '').includes(qq))); }
      for (const f of m.fields) { const v = q.get(f.name); if (v) rows = rows.filter((r) => String(r[f.name]) === v); }
      const media = m.media ? await idbDo('readonly', (s) => s.getAll()).catch(() => []) : [];
      return rows.sort((a, b) => b.id - a.id).map((r) => ({ ...r,
        ...(mod === 'contracts' ? { days_left: r.end_date ? daysBetween(r.end_date, todayStr()) : null } : {}),
        ...(mod === 'sales' ? { remaining: (r.final_price || 0) - (r.paid_amount || 0) } : {}),
        ...(m.media ? { media_count: media.filter((x) => x.module === mod && x.record_id === r.id).length } : {}) }));
    }
    if (method === 'GET') { needP(u, mod, 'view'); const r = T.find((x) => x.id === id); if (!r) E(404, 'غير موجود'); return { ...r }; }
    if (method === 'POST') {
      needP(u, mod, 'create');
      const { out, errors } = clean(mod, body || {});
      for (const f of m.fields) if (f.default !== undefined && out[f.name] == null) out[f.name] = f.default === 'today' ? todayStr() : f.default;
      autoNumber(mod, out);
      compute(mod, out); errors.push(...required(mod, out));
      if (errors.length) E(400, errors.join('، '));
      out.id = ++DB.seq[mod]; out.created_at = nowStamp(); out.created_by = u.id;
      T.push(out); after(u, mod, out.id, out, true); logA(u, 'إضافة', mod, out.id); save();
      return { id: out.id };
    }
    if (method === 'PUT') {
      needP(u, mod, 'edit');
      const ex = T.find((x) => x.id === id); if (!ex) E(404, 'غير موجود');
      const { out, errors } = clean(mod, body || {});
      compute(mod, out, ex); errors.push(...required(mod, { ...ex, ...out }));
      if (errors.length) E(400, errors.join('، '));
      const oldSale = ex.sale_id;
      Object.assign(ex, out, { updated_at: nowStamp() }); after(u, mod, id, ex, false);
      if (mod === 'payments' && oldSale !== ex.sale_id) syncSalePaid(oldSale); logA(u, 'تعديل', mod, id); save();
      return { ok: true };
    }
    if (method === 'DELETE') {
      needP(u, mod, 'delete');
      const old = T.find((x) => x.id === id);
      DB.t[mod] = T.filter((x) => x.id !== id);
      if (mod === 'payments' && old) syncSalePaid(old.sale_id);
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
    grid.innerHTML = list.length ? list.map((m) => `<div class="media-item">${m.kind === 'video' ? `<video src="${m.url}" controls preload="metadata" playsinline></video>` : `<img src="${m.url}" alt="">`}
      ${readonly ? '' : `<button class="del" data-mid="${m.id}">حذف</button>`}</div>`).join('') : '<div class="muted">لا توجد صور أو فيديو بعد</div>';
    $$('[data-mid]', grid).forEach((b) => b.onclick = async () => { if (!(await confirmBox('حذف هذا الملف؟'))) return; await api('/api/media/' + b.dataset.mid, { method: 'DELETE' }); load(); });
  };
  if (!readonly) $('#uploadBtn', root).onclick = async () => {
    const files = $('#mediaFiles', root).files;
    if (!files.length) return toast('اختر صور أو فيديو أولاً', true);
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
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px">${spec('المساحة', p.area_m2 ? p.area_m2 + ' م²' : '')}${spec('الغرف', p.rooms)}${spec('الحمامات', p.bathrooms)}${spec('الطابق', p.floor)}${spec('مؤثث', p.furnished)}</div>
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

function resetDemo() {
  confirmBox('ترجيع البيانات التجريبية من البداية؟ كل التعديلات تنمسح.').then(async (ok) => {
    if (!ok) return;
    try { localStorage.removeItem(DEMO_KEY); } catch { /* */ }
    try { await idbDo('readwrite', (s) => s.clear()); await idbDo('readwrite', (s) => s.clear(), 'docs'); } catch { /* */ }
    DB = seed(); save(); S.lookups = {}; go('dashboard'); toast('تم ترجيع البيانات');
  });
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
    const d = await idbDo('readonly', (st) => st.get(id), 'docs');
    await saveFile(d.blob, (d.title || 'document') + '.pdf');
  } catch (err) { toast(err.message, true); }
});
