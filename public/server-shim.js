// نسخة السيرفر المحلي (server.js): تعريفات بسيطة حتى تشتغل plus.js بدون قاعدة الموقع
window.RV_SERVER = true;
var DB = { t: new Proxy({}, { get: (o, k) => o[k] || [] }), settings: {}, users: [], files: [], trash: [] };
var pad = (n) => String(n).padStart(2, '0');
var ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
var todayStr = () => ymd(new Date());
var addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
var daysBetween = (a, b) => Math.round((new Date(a + 'T00:00:00') - new Date(b + 'T00:00:00')) / 864e5);
var rateFor = () => Number(S.rate) || 1500;
