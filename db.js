const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');
const { modules, ACTIONS, PERMISSION_MODULES } = require('./schema');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'aqarat.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

function sqlType(f) {
  if (f.type === 'number' || f.type === 'money' || f.type === 'rate') return 'REAL';
  if (f.type === 'ref') return 'INTEGER';
  return 'TEXT';
}

db.exec(`
CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  permissions TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT,
  phone TEXT,
  role_id INTEGER REFERENCES roles(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER, username TEXT, action TEXT, module TEXT, record_id INTEGER,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  module TEXT, record_id INTEGER, doc_type TEXT, doc_no TEXT, title TEXT,
  filename TEXT NOT NULL, created_by INTEGER, created_by_name TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  module TEXT NOT NULL, record_id INTEGER NOT NULL,
  kind TEXT NOT NULL, filename TEXT NOT NULL, original_name TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
`);

// إنشاء جداول الأقسام وإضافة أي حقل جديد تلقائياً عند التحديث
for (const [name, m] of Object.entries(modules)) {
  db.exec(`CREATE TABLE IF NOT EXISTS ${name} (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_by INTEGER,
    created_at TEXT DEFAULT (datetime('now','localtime')),
    updated_at TEXT
  )`);
  const existing = new Set(db.prepare(`PRAGMA table_info(${name})`).all().map((c) => c.name));
  for (const f of m.fields) {
    if (!existing.has(f.name)) db.exec(`ALTER TABLE ${name} ADD COLUMN ${f.name} ${sqlType(f)}`);
  }
}

function fullPermissions() {
  const p = {};
  for (const mod of Object.keys(PERMISSION_MODULES)) {
    p[mod] = Object.fromEntries(Object.keys(ACTIONS).map((a) => [a, true]));
  }
  return p;
}

// بيانات أولية: الأدوار والمدير والإعدادات
if (db.prepare('SELECT COUNT(*) AS n FROM roles').get().n === 0) {
  const ins = db.prepare('INSERT INTO roles (name, permissions) VALUES (?, ?)');
  ins.run('مدير النظام', JSON.stringify(fullPermissions()));

  const staff = {};
  for (const mod of Object.keys(PERMISSION_MODULES)) {
    staff[mod] = { view: true, create: true, edit: true, delete: false };
  }
  staff.settings = { view: false, create: false, edit: false, delete: false };
  staff.commissions = { view: false, create: false, edit: false, delete: false };
  ins.run('موظف مبيعات', JSON.stringify(staff));

  const viewer = {};
  for (const mod of Object.keys(PERMISSION_MODULES)) {
    viewer[mod] = { view: mod !== 'settings', create: false, edit: false, delete: false };
  }
  ins.run('مشاهد فقط', JSON.stringify(viewer));
}

if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0) {
  const adminRole = db.prepare("SELECT id FROM roles WHERE name = 'مدير النظام'").get();
  db.prepare('INSERT INTO users (username, password_hash, full_name, role_id) VALUES (?, ?, ?, ?)')
    .run('admin', bcrypt.hashSync('admin123', 10), 'مدير النظام', adminRole.id);
}

const defaults = {
  company_name: 'رويال فيو للتجارة العامة والاستثمار العقاري',
  company_phone: '',
  company_address: '',
  currency: 'د.ع',
  alert_days: '30',
  map_center: '33.3152,44.3661', // بغداد
  usd_rate: '1500',
  google_maps_key: '',
  contract_city: 'بغداد',
};
const insSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
for (const [k, v] of Object.entries(defaults)) insSetting.run(k, v);

module.exports = { db, DATA_DIR, fullPermissions };

// صلاحيات خاصة لكل مستخدم (إذا فارغة تُستخدم صلاحيات الدور)
{
  const ucols = new Set(db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  if (!ucols.has('permissions')) db.exec('ALTER TABLE users ADD COLUMN permissions TEXT');
}

// رمز مشاركة لكل عقار (لصفحة الزبون العامة)
{
  const cols = new Set(db.prepare('PRAGMA table_info(properties)').all().map((c) => c.name));
  if (!cols.has('share_token')) db.exec('ALTER TABLE properties ADD COLUMN share_token TEXT');
}
