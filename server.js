const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { db, DATA_DIR, fullPermissions } = require('./db');
const { modules, ACTIONS, PERMISSION_MODULES } = require('./schema');

const PORT = process.env.PORT || 3000;
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

// مفتاح الجلسات يُحفظ مرة واحدة حتى لا يخرج المستخدمين عند كل إعادة تشغيل
const secretFile = path.join(DATA_DIR, '.session_secret');
if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'));
const SESSION_SECRET = process.env.SESSION_SECRET || fs.readFileSync(secretFile, 'utf8');

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 12 },
}));

// ---------- أدوات مساعدة ----------
const today = () => new Date().toISOString().slice(0, 10);
const getSettings = () => Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]));

function loadUser(id) {
  const u = db.prepare(`SELECT u.id, u.username, u.full_name, u.active, u.role_id, r.name AS role_name, r.permissions, u.permissions AS own_permissions
    FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.id = ?`).get(id);
  if (!u) return null;
  let perms = {};
  try { perms = JSON.parse(u.own_permissions || u.permissions || '{}'); } catch { /* تجاهل */ }
  if (u.role_name === 'مدير النظام') perms = fullPermissions();
  return { id: u.id, username: u.username, full_name: u.full_name, active: u.active, role_id: u.role_id, role_name: u.role_name, permissions: perms };
}

function auth(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: 'يرجى تسجيل الدخول' });
  const u = loadUser(req.session.userId);
  if (!u || !u.active) { req.session.destroy(() => {}); return res.status(401).json({ error: 'الحساب غير فعال' }); }
  req.user = u;
  next();
}

const can = (user, mod, action) => !!(user.permissions[mod] && user.permissions[mod][action]);
const need = (mod, action) => (req, res, next) =>
  can(req.user, mod, action) ? next() : res.status(403).json({ error: 'ليس لديك صلاحية لهذا الإجراء' });

function log(req, action, module, recordId) {
  db.prepare('INSERT INTO activity_log (user_id, username, action, module, record_id) VALUES (?,?,?,?,?)')
    .run(req.user?.id ?? null, req.user?.username ?? null, action, module, recordId ?? null);
}

function cleanRecord(mod, body) {
  const out = {};
  const errors = [];
  for (const f of modules[mod].fields) {
    if (f.computed) continue;
    let v = body[f.name];
    if (v === undefined) continue;
    if (v === '' || v === null) v = null;
    else if (['number', 'money', 'ref'].includes(f.type)) {
      v = Number(v);
      if (Number.isNaN(v)) { errors.push(`${f.label}: قيمة غير صحيحة`); continue; }
    } else v = String(v).trim();
    if (f.type === 'url' && v && !/^https?:\/\//i.test(v)) v = 'https://' + v;
    out[f.name] = v;
  }
  return { out, errors };
}

function checkRequired(mod, rec) {
  const shown = (f) => !f.showIf || Object.entries(f.showIf).every(([k, vals]) => vals.includes(rec[k] ?? ''));
  return modules[mod].fields.filter((f) => f.required && shown(f) && (rec[f.name] === null || rec[f.name] === undefined || rec[f.name] === ''))
    .map((f) => `حقل "${f.label}" مطلوب`);
}

// تحديث الحالات التلقائية (العقود والعروض المنتهية)
function refreshStatuses() {
  const t = today();
  db.prepare("UPDATE contracts SET status = 'منتهي' WHERE status = 'ساري' AND end_date IS NOT NULL AND end_date < ? AND COALESCE(contract_type,'إيجار') IN ('إيجار','استثمار')").run(t);
  db.prepare("UPDATE offers SET status = 'منتهي' WHERE status = 'فعال' AND end_date IS NOT NULL AND end_date < ?").run(t);
  db.prepare("UPDATE discounts SET active = 'لا' WHERE active = 'نعم' AND end_date IS NOT NULL AND end_date < ?").run(t);
}

// ---------- تسجيل الدخول ----------
app.post('/api/login', (req, res) => {
  const { username, password, remember } = req.body || {};
  const row = db.prepare('SELECT id, password_hash, active FROM users WHERE username = ?').get(String(username || '').trim());
  if (!row || !bcrypt.compareSync(String(password || ''), row.password_hash)) {
    return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
  }
  if (!row.active) return res.status(403).json({ error: 'هذا الحساب موقوف، راجع مدير النظام' });
  req.session.regenerate(() => {
    req.session.userId = row.id;
    if (remember) req.session.cookie.maxAge = 1000 * 60 * 60 * 24 * 30; // 30 يوم
    else req.session.cookie.expires = false; // ينتهي بغلق المتصفح
    req.user = loadUser(row.id);
    log(req, 'تسجيل دخول', 'users', row.id);
    res.json({ ok: true });
  });
});

app.post('/api/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));

app.get('/api/me', auth, (req, res) => {
  res.json({ user: req.user, settings: getSettings(), modules, actions: ACTIONS, permissionModules: PERMISSION_MODULES, rate: rateFor() });
});

app.get('/api/rate', auth, (req, res) => res.json({ rate: rateFor(req.query.date) }));

app.post('/api/me/password', auth, (req, res) => {
  const { current, next } = req.body || {};
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(String(current || ''), row.password_hash)) return res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة' });
  if (!next || String(next).length < 6) return res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(next), 10), req.user.id);
  res.json({ ok: true });
});

// ---------- اللوحة الرئيسية ----------
app.get('/api/dashboard', auth, (req, res) => {
  refreshStatuses();
  const s = getSettings();
  const days = Number(s.alert_days) || 30;
  const t = today();
  const limit = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
  const month = t.slice(0, 7);
  const one = (sql, ...p) => db.prepare(sql).get(...p);

  const out = {
    alertDays: days,
    counts: {
      properties: one('SELECT COUNT(*) n FROM properties').n,
      available: one("SELECT COUNT(*) n FROM properties WHERE status = 'متاح'").n,
      rented: one("SELECT COUNT(*) n FROM properties WHERE status = 'مؤجر'").n,
      sold: one("SELECT COUNT(*) n FROM properties WHERE status = 'مباع'").n,
      activeContracts: one("SELECT COUNT(*) n FROM contracts WHERE status = 'ساري'").n,
      draftContracts: one("SELECT COUNT(*) n FROM contracts WHERE status = 'مسودة'").n, pendingContracts: one("SELECT COUNT(*) n FROM contracts WHERE status = 'بانتظار موافقة الأسايش'").n,
      activeOffers: one("SELECT COUNT(*) n FROM offers WHERE status = 'فعال'").n,
      activeDiscounts: one("SELECT COUNT(*) n FROM discounts WHERE active = 'نعم'").n,
      owners: one('SELECT COUNT(*) n FROM owners').n,
      clients: one('SELECT COUNT(*) n FROM clients').n,
    },
    money: {
      salesMonth: one("SELECT COALESCE(SUM(IQD(final_price, currency, exchange_rate)),0) v FROM sales WHERE status != 'ملغي' AND substr(sale_date,1,7) = ?", month).v,
      paymentsMonth: one('SELECT COALESCE(SUM(IQD(amount, currency, exchange_rate)),0) v FROM payments WHERE substr(pay_date,1,7) = ?', month).v,
      commissionsMonth: one('SELECT COALESCE(SUM(IQD(amount, currency, exchange_rate)),0) v FROM commissions WHERE substr(com_date,1,7) = ?', month).v,
      commissionsUnpaid: one("SELECT COALESCE(SUM(IQD(amount, currency, exchange_rate)),0) v FROM commissions WHERE paid = 'غير مستلمة'").v,
    },
  };

  if (can(req.user, 'contracts', 'view')) {
    const q = `SELECT c.id, c.contract_no, c.end_date, c.rent_amount, p.title AS property, cl.name AS client, cl.phone AS client_phone,
      CAST(julianday(c.end_date) - julianday(?) AS INTEGER) AS days_left
      FROM contracts c LEFT JOIN properties p ON p.id = c.property_id LEFT JOIN clients cl ON cl.id = c.client_id`;
    out.expiring = db.prepare(`${q} WHERE c.status = 'ساري' AND c.end_date BETWEEN ? AND ? ORDER BY c.end_date`).all(t, t, limit);
    out.expired = db.prepare(`${q} WHERE c.status = 'منتهي' ORDER BY c.end_date DESC LIMIT 10`).all(t);
  }
  if (can(req.user, 'offers', 'view')) {
    out.offers = db.prepare(`SELECT o.id, o.title, o.price, o.offer_type, o.end_date, p.title AS property, p.property_type, p.city, p.district
      FROM offers o LEFT JOIN properties p ON p.id = o.property_id WHERE o.status = 'فعال' ORDER BY o.id DESC LIMIT 8`).all();
  }
  res.json(out);
});

// ---------- التقارير ----------
app.get('/api/reports', auth, need('reports', 'view'), (req, res) => {
  const from = req.query.from || '0000-01-01';
  const to = req.query.to || '9999-12-31';
  const r = {};
  r.sales = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(IQD(price, currency, exchange_rate)),0) gross, COALESCE(SUM(IQD(discount_amount, currency, exchange_rate)),0) discounts,
    COALESCE(SUM(IQD(final_price, currency, exchange_rate)),0) net, COALESCE(SUM(IQD(paid_amount, currency, exchange_rate)),0) paid, COALESCE(SUM(IQD(commission, currency, exchange_rate)),0) commission
    FROM sales WHERE status != 'ملغي' AND sale_date BETWEEN ? AND ?`).get(from, to);
  r.payments = db.prepare('SELECT COUNT(*) n, COALESCE(SUM(IQD(amount, currency, exchange_rate)),0) total FROM payments WHERE pay_date BETWEEN ? AND ?').get(from, to);
  r.contracts = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(IQD(commission, currency, exchange_rate)),0) commission FROM contracts WHERE start_date BETWEEN ? AND ?`).get(from, to);
  r.byAgent = db.prepare(`SELECT COALESCE(u.full_name, u.username, 'بدون موظف') AS agent,
      COUNT(*) n, COALESCE(SUM(IQD(c.amount, c.currency, c.exchange_rate)),0) total,
      COALESCE(SUM(CASE WHEN c.paid = 'مستلمة' THEN IQD(c.amount, c.currency, c.exchange_rate) ELSE 0 END),0) received
    FROM commissions c LEFT JOIN users u ON u.id = c.agent_id
    WHERE COALESCE(c.com_date, date(c.created_at)) BETWEEN ? AND ? GROUP BY c.agent_id ORDER BY total DESC`).all(from, to);
  r.byType = db.prepare(`SELECT p.property_type AS type, COUNT(*) n, COALESCE(SUM(IQD(s.final_price, s.currency, s.exchange_rate)),0) total
    FROM sales s LEFT JOIN properties p ON p.id = s.property_id WHERE s.status != 'ملغي' AND s.sale_date BETWEEN ? AND ? GROUP BY p.property_type`).all(from, to);
  r.byOwner = db.prepare(`SELECT o.name AS owner, COUNT(DISTINCT p.id) properties,
      SUM(CASE WHEN p.status = 'مؤجر' THEN 1 ELSE 0 END) rented, SUM(CASE WHEN p.status = 'متاح' THEN 1 ELSE 0 END) available
    FROM owners o LEFT JOIN properties p ON p.owner_id = o.id GROUP BY o.id ORDER BY properties DESC`).all();
  res.json(r);
});

// ---------- الإعدادات والمستخدمين والصلاحيات ----------
app.get('/api/settings', auth, need('settings', 'view'), (req, res) => res.json(getSettings()));
app.put('/api/settings', auth, need('settings', 'edit'), (req, res) => {
  const up = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(req.body || {})) up.run(k, String(v ?? ''));
  log(req, 'تعديل الإعدادات', 'settings');
  res.json(getSettings());
});

app.get('/api/admin/users', auth, need('settings', 'view'), (req, res) => {
  res.json(db.prepare(`SELECT u.id, u.username, u.full_name, u.phone, u.role_id, u.active, u.created_at, u.permissions, r.name AS role_name
    FROM users u LEFT JOIN roles r ON r.id = u.role_id ORDER BY u.id`).all().map((u) => ({ ...u, permissions: u.permissions ? JSON.parse(u.permissions) : null })));
});
app.post('/api/admin/users', auth, need('settings', 'create'), (req, res) => {
  const { username, password, full_name, phone, role_id, active, permissions } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'اسم المستخدم وكلمة المرور مطلوبة' });
  if (String(password).length < 6) return res.status(400).json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(String(username).trim())) return res.status(400).json({ error: 'اسم المستخدم موجود مسبقاً' });
  const r = db.prepare('INSERT INTO users (username, password_hash, full_name, phone, role_id, active, permissions) VALUES (?,?,?,?,?,?,?)')
    .run(String(username).trim(), bcrypt.hashSync(String(password), 10), full_name || null, phone || null, role_id || null, active === 0 ? 0 : 1, permissions ? JSON.stringify(permissions) : null);
  log(req, 'إضافة مستخدم', 'users', Number(r.lastInsertRowid));
  res.json({ id: Number(r.lastInsertRowid) });
});
app.put('/api/admin/users/:id', auth, need('settings', 'edit'), (req, res) => {
  const id = Number(req.params.id);
  const { username, password, full_name, phone, role_id, active, permissions } = req.body || {};
  if (id === req.user.id && active === 0) return res.status(400).json({ error: 'لا يمكنك إيقاف حسابك' });
  if (username && db.prepare('SELECT 1 FROM users WHERE username = ? AND id != ?').get(String(username).trim(), id)) return res.status(400).json({ error: 'اسم المستخدم موجود مسبقاً' });
  db.prepare('UPDATE users SET username = COALESCE(?, username), full_name = ?, phone = ?, role_id = ?, active = ?, permissions = ? WHERE id = ?')
    .run(username ? String(username).trim() : null, full_name || null, phone || null, role_id || null, active === 0 ? 0 : 1, permissions ? JSON.stringify(permissions) : null, id);
  if (password) {
    if (String(password).length < 6) return res.status(400).json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(password), 10), id);
  }
  log(req, 'تعديل مستخدم', 'users', id);
  res.json({ ok: true });
});
app.delete('/api/admin/users/:id', auth, need('settings', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: 'لا يمكنك حذف حسابك' });
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  log(req, 'حذف مستخدم', 'users', id);
  res.json({ ok: true });
});

app.get('/api/admin/roles', auth, need('settings', 'view'), (req, res) => {
  res.json(db.prepare('SELECT r.id, r.name, r.permissions, (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS users FROM roles r ORDER BY r.id').all()
    .map((r) => ({ ...r, permissions: JSON.parse(r.permissions || '{}') })));
});
app.post('/api/admin/roles', auth, need('settings', 'create'), (req, res) => {
  const { name, permissions } = req.body || {};
  if (!name) return res.status(400).json({ error: 'اسم الدور مطلوب' });
  try {
    const r = db.prepare('INSERT INTO roles (name, permissions) VALUES (?, ?)').run(String(name).trim(), JSON.stringify(permissions || {}));
    log(req, 'إضافة دور', 'roles', Number(r.lastInsertRowid));
    res.json({ id: Number(r.lastInsertRowid) });
  } catch { res.status(400).json({ error: 'اسم الدور موجود مسبقاً' }); }
});
app.put('/api/admin/roles/:id', auth, need('settings', 'edit'), (req, res) => {
  const { name, permissions } = req.body || {};
  const role = db.prepare('SELECT name FROM roles WHERE id = ?').get(Number(req.params.id));
  if (!role) return res.status(404).json({ error: 'غير موجود' });
  const newName = role.name === 'مدير النظام' ? role.name : String(name || role.name).trim();
  db.prepare('UPDATE roles SET name = ?, permissions = ? WHERE id = ?').run(newName, JSON.stringify(permissions || {}), Number(req.params.id));
  log(req, 'تعديل صلاحيات', 'roles', Number(req.params.id));
  res.json({ ok: true });
});
app.delete('/api/admin/roles/:id', auth, need('settings', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  const role = db.prepare('SELECT name, (SELECT COUNT(*) FROM users WHERE role_id = roles.id) AS n FROM roles WHERE id = ?').get(id);
  if (!role) return res.status(404).json({ error: 'غير موجود' });
  if (role.name === 'مدير النظام') return res.status(400).json({ error: 'لا يمكن حذف دور مدير النظام' });
  if (role.n > 0) return res.status(400).json({ error: 'هذا الدور مرتبط بمستخدمين، غيّر دورهم أولاً' });
  db.prepare('DELETE FROM roles WHERE id = ?').run(id);
  res.json({ ok: true });
});

// مسح البيانات (للبداية من جديد بعد التجربة): يمسح كل السجلات ويبقي المستخدمين والأدوار والإعدادات
app.post('/api/admin/reset', auth, (req, res) => {
  if (req.user.role_name !== 'مدير النظام') return res.status(403).json({ error: 'مسح البيانات لمدير النظام فقط' });
  const { password, confirm, keepLists } = req.body || {};
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(String(password || ''), row.password_hash)) return res.status(400).json({ error: 'كلمة المرور غير صحيحة' });
  if (String(confirm || '').trim() !== 'مسح') return res.status(400).json({ error: 'اكتب كلمة "مسح" للتأكيد' });
  const files = [...db.prepare('SELECT filename FROM media').all(), ...db.prepare('SELECT filename FROM documents').all()].map((r) => r.filename);
  db.exec('BEGIN');
  try {
    for (const name of Object.keys(modules)) db.exec(`DELETE FROM ${name}; DELETE FROM sqlite_sequence WHERE name = '${name}';`);
    db.exec("DELETE FROM media; DELETE FROM documents; DELETE FROM activity_log; DELETE FROM sqlite_sequence WHERE name IN ('media','documents','activity_log');");
    if (!keepLists) db.exec("DELETE FROM settings WHERE key LIKE 'list\_%' ESCAPE '\\'");
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  for (const f of files) fs.rm(path.join(UPLOAD_DIR, f), () => {});
  log(req, 'مسح كل البيانات', 'settings');
  res.json({ ok: true });
});

app.get('/api/admin/log', auth, need('settings', 'view'), (req, res) => {
  res.json(db.prepare('SELECT * FROM activity_log ORDER BY id DESC LIMIT 300').all());
});

// ---------- قوائم الاختيار (للحقول المرتبطة) ----------
app.get('/api/lookup/:ref', auth, (req, res) => {
  const ref = req.params.ref;
  if (ref === 'users') return res.json(db.prepare("SELECT id, COALESCE(full_name, username) AS label FROM users WHERE active = 1 ORDER BY label").all());
  const m = modules[ref];
  if (!m) return res.status(404).json({ error: 'غير موجود' });
  let sql;
  if (ref === 'properties') sql = "SELECT id, COALESCE(code || ' | ', '') || title || COALESCE(' | ' || NULLIF(TRIM(COALESCE(city,'') || ' - ' || COALESCE(district,''), ' -'), ''), '') || COALESCE(' (' || status || ')', '') AS label, owner_id, status, rent_price, sale_price FROM properties ORDER BY id DESC";
  else if (ref === 'contracts') sql = "SELECT c.id, c.contract_no || ' (' || COALESCE(c.contract_type,'إيجار') || ') - ' || COALESCE(cl.name,'') AS label FROM contracts c LEFT JOIN clients cl ON cl.id = c.client_id ORDER BY c.id DESC";
  else if (ref === 'sales') sql = "SELECT s.id, 'بيع #' || s.id || ' - ' || COALESCE(p.title,'') AS label FROM sales s LEFT JOIN properties p ON p.id = s.property_id ORDER BY s.id DESC";
  else if (ref === 'discounts') sql = "SELECT id, name || ' (' || value || CASE WHEN discount_type = 'نسبة مئوية' THEN '%' ELSE '' END || ')' AS label, discount_type, value, active FROM discounts ORDER BY id DESC";
  else sql = `SELECT id, ${m.display} AS label FROM ${ref} ORDER BY label`;
  res.json(db.prepare(sql).all());
});

// ---------- الصور والفيديو ----------
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, /^(image|video)\//.test(file.mimetype) || (file.mimetype === 'application/pdf' && !!(modules[req.params.module] || {}).attachments)),
});

app.get('/api/media/:module/:id', auth, (req, res) => {
  if (!modules[req.params.module] || !can(req.user, req.params.module, 'view')) return res.status(403).json({ error: 'غير مسموح' });
  res.json(db.prepare('SELECT * FROM media WHERE module = ? AND record_id = ? ORDER BY id').all(req.params.module, Number(req.params.id)));
});
app.post('/api/media/:module/:id', auth, (req, res, next) => {
  if (!modules[req.params.module] || !can(req.user, req.params.module, 'edit')) return res.status(403).json({ error: 'غير مسموح' });
  next();
}, upload.array('files', 20), (req, res) => {
  const ins = db.prepare('INSERT INTO media (module, record_id, kind, filename, original_name) VALUES (?,?,?,?,?)');
  for (const f of req.files || []) ins.run(req.params.module, Number(req.params.id), f.mimetype === 'application/pdf' ? 'pdf' : f.mimetype.startsWith('video') ? 'video' : 'image', f.filename, Buffer.from(f.originalname, 'latin1').toString('utf8'));
  res.json({ ok: true, count: (req.files || []).length });
});
app.delete('/api/media/:mediaId', auth, (req, res) => {
  const m = db.prepare('SELECT * FROM media WHERE id = ?').get(Number(req.params.mediaId));
  if (!m) return res.status(404).json({ error: 'غير موجود' });
  if (!can(req.user, m.module, 'edit')) return res.status(403).json({ error: 'غير مسموح' });
  db.prepare('DELETE FROM media WHERE id = ?').run(m.id);
  fs.rm(path.join(UPLOAD_DIR, m.filename), () => {});
  res.json({ ok: true });
});

// الملفات المرفوعة: للمستخدمين المسجلين، أو للزبون عبر رابط المشاركة
app.get('/uploads/:file', (req, res) => {
  const file = path.basename(req.params.file);
  let allowed = !!req.session.userId;
  if (!allowed && req.query.t) {
    allowed = !!db.prepare(`SELECT 1 FROM media m JOIN properties p ON p.id = m.record_id AND m.module = 'properties'
      WHERE m.filename = ? AND p.share_token = ?`).get(file, String(req.query.t));
  }
  if (!allowed) return res.status(403).end();
  res.sendFile(path.join(UPLOAD_DIR, file));
});

// ---------- المستندات المحفوظة (PDF): العقود والفواتير والوصولات ----------
const pdfUpload = multer({
  storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (req, file, cb) => cb(null, `doc-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.pdf`) }),
  limits: { fileSize: 30 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, file.mimetype === 'application/pdf'),
});
app.get('/api/documents', auth, need('documents', 'view'), (req, res) => {
  const w = []; const p = [];
  if (req.query.module) { w.push('module = ?'); p.push(req.query.module); }
  if (req.query.record_id) { w.push('record_id = ?'); p.push(Number(req.query.record_id)); }
  if (req.query.doc_type) { w.push('doc_type = ?'); p.push(req.query.doc_type); }
  res.json(db.prepare(`SELECT * FROM documents ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY id DESC LIMIT 500`).all(...p)
    .map((d) => ({ ...d, url: `/api/documents/${d.id}/file` })));
});
app.post('/api/documents', auth, need('documents', 'create'), pdfUpload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'ملف PDF مطلوب' });
  const b = req.body || {};
  const r = db.prepare('INSERT INTO documents (module, record_id, doc_type, doc_no, title, filename, created_by, created_by_name) VALUES (?,?,?,?,?,?,?,?)')
    .run(b.module || null, b.record_id ? Number(b.record_id) : null, b.doc_type || null, b.doc_no || null, b.title || null, req.file.filename, req.user.id, req.user.full_name || req.user.username);
  log(req, 'حفظ مستند PDF', b.module || 'documents', b.record_id ? Number(b.record_id) : null);
  res.json({ id: Number(r.lastInsertRowid) });
});
app.get('/api/documents/:id/file', auth, need('documents', 'view'), (req, res) => {
  const d = db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(req.params.id));
  if (!d) return res.status(404).end();
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent((d.title || 'document') + '.pdf')}`);
  res.sendFile(path.join(UPLOAD_DIR, d.filename));
});
app.delete('/api/documents/:id', auth, need('documents', 'delete'), (req, res) => {
  const d = db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(req.params.id));
  if (!d) return res.status(404).json({ error: 'غير موجود' });
  db.prepare('DELETE FROM documents WHERE id = ?').run(d.id);
  fs.rm(path.join(UPLOAD_DIR, d.filename), () => {});
  res.json({ ok: true });
});

// ---------- رابط العقار للزبون ----------
app.post('/api/properties/:id/share', auth, need('properties', 'view'), (req, res) => {
  const id = Number(req.params.id);
  let row = db.prepare('SELECT share_token FROM properties WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'غير موجود' });
  if (!row.share_token) {
    const token = crypto.randomBytes(12).toString('hex');
    db.prepare('UPDATE properties SET share_token = ? WHERE id = ?').run(token, id);
    row = { share_token: token };
  }
  res.json({ token: row.share_token });
});

app.get('/api/public/property/:token', (req, res) => {
  const p = db.prepare(`SELECT id, code, title, property_type, purpose, status, city, district, address, area_m2, rooms, bathrooms, floor, furnished,
    rent_price, sale_price, location, video_url, facebook_url, description FROM properties WHERE share_token = ?`).get(String(req.params.token));
  if (!p) return res.status(404).json({ error: 'العقار غير موجود' });
  const media = db.prepare("SELECT kind, filename FROM media WHERE module = 'properties' AND record_id = ? ORDER BY id").all(p.id);
  const offers = db.prepare("SELECT title, price, offer_type, end_date FROM offers WHERE property_id = ? AND status = 'فعال'").all(p.id);
  const s = getSettings();
  delete p.id;
  res.json({ property: p, media, offers, company: { name: s.company_name, phone: s.company_phone, address: s.company_address, currency: s.currency } });
});

// ---------- العمليات العامة لكل الأقسام ----------
function afterSave(req, mod, id, rec, isNew) {
  if (mod === 'payments') syncSalePaid(rec.sale_id);
  // تحديث حالة العقار حسب العقد أو البيع
  const ctype = rec.contract_type || 'إيجار';
  if (mod === 'contracts' && ['ساري', 'مكتمل'].includes(rec.status) && rec.property_id && ctype !== 'أخرى') {
    db.prepare('UPDATE properties SET status = ? WHERE id = ?').run(ctype === 'بيع' ? 'مباع' : 'مؤجر', rec.property_id);
  }
  if (mod === 'sales' && rec.status === 'مكتمل' && rec.property_id) {
    db.prepare("UPDATE properties SET status = 'مباع' WHERE id = ?").run(rec.property_id);
  }
  // تسجيل العمولة تلقائياً في قسم العمولات
  const official = mod === 'contracts' && Object.entries(modules.contracts.lockedIf).every(([k, v]) => v.includes(rec[k]));
  if (Number(rec.commission) > 0 && ((mod === 'sales' && isNew) || (official && !db.prepare('SELECT 1 FROM commissions WHERE contract_id = ?').get(id)))) {
    db.prepare('INSERT INTO commissions (agent_id, source, sale_id, contract_id, currency, exchange_rate, amount, com_date, paid, notes, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(rec.agent_id ?? null, mod === 'sales' ? 'بيع' : (['بيع', 'إيجار'].includes(ctype) ? ctype : 'أخرى'), mod === 'sales' ? id : null, mod === 'contracts' ? id : null,
        rec.currency || 'دينار', rec.exchange_rate ?? null, rec.commission, mod === 'sales' ? rec.sale_date : rec.start_date, 'غير مستلمة', 'سُجلت تلقائياً', req.user.id);
  }
}

// ---------- العملات ----------
// دالة SQL تحول أي مبلغ للدينار: IQD(المبلغ, العملة, سعر الصرف)
db.function('IQD', (amount, currency, rate) => (Number(amount) || 0) * (currency === 'دولار' ? (Number(rate) || rateFor()) : 1));
function rateFor(date) {
  const r = db.prepare('SELECT rate FROM exchange_rates WHERE rate_date <= ? ORDER BY rate_date DESC, id DESC LIMIT 1').get(date || today())
    || db.prepare('SELECT rate FROM exchange_rates ORDER BY rate_date DESC, id DESC LIMIT 1').get();
  return r ? r.rate : Number(getSettings().usd_rate) || 1500;
}
const recDate = (rec) => rec.pay_date || rec.exp_date || rec.sale_date || rec.start_date || rec.com_date || rec.rate_date || today();
const toIQD = (amount, currency, rate) => (Number(amount) || 0) * (currency === 'دولار' ? (Number(rate) || rateFor()) : 1);

function autoNumber(mod, rec) {
  const pfx = { payments: ['receipt_no', 'R-', 6], expenses: ['voucher_no', 'V-', 6], properties: ['code', 'P-', 4], contracts: ['contract_no', 'C-', 4] }[mod];
  if (!pfx || rec[pfx[0]]) return;
  const last = db.prepare(`SELECT MAX(id) AS n FROM ${mod}`).get().n || 0;
  rec[pfx[0]] = pfx[1] + String(last + 1).padStart(pfx[2], '0');
}

// يحدّث "المبلغ المدفوع" بالبيع من مجموع وصولات القبض المرتبطة بيه
function syncSalePaid(saleId) {
  if (!saleId) return;
  const sale = db.prepare('SELECT currency, exchange_rate FROM sales WHERE id = ?').get(saleId);
  if (!sale) return;
  const rows = db.prepare('SELECT amount, currency, exchange_rate FROM payments WHERE sale_id = ?').all(saleId);
  if (!rows.length) return;
  const iqd = rows.reduce((a, r) => a + toIQD(r.amount, r.currency, r.exchange_rate), 0);
  const paid = sale.currency === 'دولار' ? iqd / (Number(sale.exchange_rate) || rateFor()) : iqd;
  db.prepare('UPDATE sales SET paid_amount = ? WHERE id = ?').run(Math.round(paid * 100) / 100, saleId);
}

function computeFields(mod, rec, existing = {}) {
  const currency = rec.currency ?? existing.currency;
  if (modules[mod].fields.some((f) => f.name === 'exchange_rate')) {
    if (currency === 'دولار' && !(rec.exchange_rate ?? existing.exchange_rate)) rec.exchange_rate = rateFor(recDate({ ...existing, ...rec }));
  }
  if (mod === 'sales') {
    const price = rec.price ?? existing.price ?? 0;
    const disc = rec.discount_amount ?? existing.discount_amount ?? 0;
    rec.final_price = Number(price) - Number(disc || 0);
  }
  if ((mod === 'contracts' || mod === 'sales') && rec.property_id && rec.owner_id === undefined) {
    const p = db.prepare('SELECT owner_id FROM properties WHERE id = ?').get(rec.property_id);
    if (p) rec.owner_id = p.owner_id;
  }
}

const modParam = (req, res, next) => (modules[req.params.module] ? next() : res.status(404).json({ error: 'قسم غير موجود' }));

app.get('/api/data/:module', auth, modParam, (req, res, next) => need(req.params.module, 'view')(req, res, next), (req, res) => {
  refreshStatuses();
  const mod = req.params.module;
  const m = modules[mod];
  const where = [];
  const params = [];
  if (req.query.q) {
    const textFields = m.fields.filter((f) => ['text', 'textarea', 'select'].includes(f.type)).map((f) => `t.${f.name}`);
    where.push(`(${textFields.map((f) => `${f} LIKE ?`).join(' OR ')})`);
    textFields.forEach(() => params.push(`%${req.query.q}%`));
  }
  for (const f of m.fields) {
    if (req.query[f.name] !== undefined && req.query[f.name] !== '') { where.push(`t.${f.name} = ?`); params.push(req.query[f.name]); }
  }
  let extra = '';
  if (mod === 'contracts') extra = ", CAST(julianday(t.end_date) - julianday(date('now','localtime')) AS INTEGER) AS days_left";
  if (mod === 'sales') extra = ', (COALESCE(t.final_price,0) - COALESCE(t.paid_amount,0)) AS remaining';
  if (m.media || m.attachments) extra += ", (SELECT COUNT(*) FROM media WHERE module = '" + mod + "' AND record_id = t.id) AS media_count";
  const rows = db.prepare(`SELECT t.*${extra} FROM ${mod} t ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY t.id DESC`).all(...params);
  res.json(rows);
});

app.get('/api/data/:module/:id', auth, modParam, (req, res, next) => need(req.params.module, 'view')(req, res, next), (req, res) => {
  const row = db.prepare(`SELECT * FROM ${req.params.module} WHERE id = ?`).get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'غير موجود' });
  res.json(row);
});

app.post('/api/data/:module', auth, modParam, (req, res, next) => need(req.params.module, 'create')(req, res, next), (req, res) => {
  const mod = req.params.module;
  const { out, errors } = cleanRecord(mod, req.body || {});
  for (const f of modules[mod].fields) if (f.default !== undefined && (out[f.name] === undefined || out[f.name] === null)) out[f.name] = f.default === 'today' ? today() : f.default;
  autoNumber(mod, out);
  computeFields(mod, out);
  errors.push(...checkRequired(mod, out));
  if (errors.length) return res.status(400).json({ error: errors.join('، ') });
  out.created_by = req.user.id;
  const cols = Object.keys(out);
  const r = db.prepare(`INSERT INTO ${mod} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => out[c]));
  const id = Number(r.lastInsertRowid);
  afterSave(req, mod, id, out, true);
  log(req, 'إضافة', mod, id);
  res.json({ id });
});

app.put('/api/data/:module/:id', auth, modParam, (req, res, next) => need(req.params.module, 'edit')(req, res, next), (req, res) => {
  const mod = req.params.module;
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM ${mod} WHERE id = ?`).get(id);
  if (!existing) return res.status(404).json({ error: 'غير موجود' });
  const { out, errors } = cleanRecord(mod, req.body || {});
  const lk = modules[mod].lockedIf;
  if (lk && Object.entries(lk).every(([k, v]) => v.includes(existing[k])) && req.user.role_name !== 'مدير النظام') for (const k of Object.keys(out)) if (!(modules[mod].lockKeep || []).includes(k)) delete out[k];
  computeFields(mod, out, existing);
  errors.push(...checkRequired(mod, { ...existing, ...out }));
  if (modules[mod].needApprovalFile && lk) { const off = (r) => Object.entries(lk).every(([k, v]) => v.includes(r[k])); if (!off(existing) && off({ ...existing, ...out }) && !db.prepare('SELECT 1 FROM media WHERE module = ? AND record_id = ?').get(mod, id)) errors.push('لازم ترفق صورة موافقة الأسايش قبل ما تحول العقد إلى رسمي'); }
  if (errors.length) return res.status(400).json({ error: errors.join('، ') });
  out.updated_at = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const cols = Object.keys(out);
  db.prepare(`UPDATE ${mod} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...cols.map((c) => out[c]), id);
  afterSave(req, mod, id, { ...existing, ...out }, false);
  if (mod === 'payments' && existing.sale_id !== (out.sale_id ?? existing.sale_id)) syncSalePaid(existing.sale_id);
  log(req, 'تعديل', mod, id);
  res.json({ ok: true });
});

app.delete('/api/data/:module/:id', auth, modParam, (req, res, next) => need(req.params.module, 'delete')(req, res, next), (req, res) => {
  const mod = req.params.module;
  const id = Number(req.params.id);
  const old = db.prepare(`SELECT * FROM ${mod} WHERE id = ?`).get(id);
  try {
    db.prepare(`DELETE FROM ${mod} WHERE id = ?`).run(id);
    if (mod === 'payments' && old) syncSalePaid(old.sale_id);
  } catch {
    return res.status(400).json({ error: 'لا يمكن الحذف لأن السجل مرتبط ببيانات أخرى' });
  }
  for (const m of db.prepare('SELECT filename FROM media WHERE module = ? AND record_id = ?').all(mod, id)) fs.rm(path.join(UPLOAD_DIR, m.filename), () => {});
  db.prepare('DELETE FROM media WHERE module = ? AND record_id = ?').run(mod, id);
  log(req, 'حذف', mod, id);
  res.json({ ok: true });
});

// ---------- الواجهة ----------
app.use('/vendor/html2pdf', express.static(path.join(__dirname, 'node_modules', 'html2pdf.js', 'dist')));
app.use('/vendor/leaflet', express.static(path.join(__dirname, 'node_modules', 'leaflet', 'dist')));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/p/:token', (req, res) => res.sendFile(path.join(__dirname, 'public', 'property.html')));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'حدث خطأ في الخادم: ' + (err.message || '') });
});

app.listen(PORT, () => {
  console.log(`✅ برنامج إدارة العقارات يعمل على: http://localhost:${PORT}`);
  console.log('   الدخول الأول: admin / admin123  (غيّرها من الإعدادات)');
});
