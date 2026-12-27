/* واجهة برنامج إدارة العقارات */
const S = { user: null, settings: {}, modules: {}, actions: {}, permissionModules: {}, lookups: {} };
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const can = (mod, act) => !!(S.user?.permissions?.[mod]?.[act]);
const fmt = (v) => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const money = (v) => (v === null || v === undefined || v === '') ? '' : fmt(v) + ' ' + (S.settings.currency || 'د.ع');
const usd = (v) => '$' + fmt(v);
// يحول أي مبلغ للدينار حسب العملة وسعر الصرف
const toIQD = (v, cur, rate) => (Number(v) || 0) * (cur === 'دولار' ? (Number(rate) || Number(S.rate) || 1500) : 1);
// عرض المبلغ بعملته، وإذا دولار يكتب التحويل بالدينار
function moneyCur(v, cur, rate) {
  if (v === null || v === undefined || v === '') return '';
  if (cur !== 'دولار') return money(v);
  return `${usd(v)} <span class="muted" style="font-size:12px">(≈ ${money(toIQD(v, cur, rate))})</span>`;
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const IRAQ_CENTER = [33.3152, 44.3661];

// يضيف اسم العمود لكل خلية حتى تنعرض الجداول كبطاقات على الموبايل
new MutationObserver(() => {
  for (const td of document.querySelectorAll('.table-wrap td:not([data-l])')) {
    const th = td.closest('table').querySelectorAll('thead th')[td.cellIndex];
    td.dataset.l = th ? th.textContent : '';
  }
}).observe(document.documentElement, { childList: true, subtree: true });

async function api(url, opts = {}) {
  const o = { headers: {}, ...opts };
  if (o.body && !(o.body instanceof FormData)) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.body); }
  const r = await fetch(url, o);
  let data = null;
  try { data = await r.json(); } catch { /* لا شيء */ }
  if (r.status === 401 && url !== '/api/login') { showLogin(); throw new Error(data?.error || 'يرجى تسجيل الدخول'); }
  if (!r.ok) throw new Error(data?.error || 'حدث خطأ');
  return data;
}

function toast(msg, err = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

function modal(title, bodyHtml, { size = '', foot = '' } = {}) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${size}"><div class="modal-head"><h3>${esc(title)}</h3><button class="x" data-close>×</button></div>
    <div class="modal-body">${bodyHtml}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div>`;
  $('#modals').appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.hasAttribute('data-close')) close(); });
  return { el: bg, close };
}

function confirmBox(msg) {
  return new Promise((resolve) => {
    const m = modal('تأكيد', `<p>${esc(msg)}</p>`, { size: 'small', foot: '<button class="btn danger" data-yes>نعم</button><button class="btn" data-close>إلغاء</button>' });
    $('[data-yes]', m.el).onclick = () => { m.close(); resolve(true); };
    m.el.addEventListener('click', (e) => { if (e.target.hasAttribute('data-close') || e.target === m.el) resolve(false); });
  });
}

// ---------- الدخول ----------
function showLogin() {
  $('#app').classList.add('hidden');
  $('#login').classList.remove('hidden');
  let saved = null;
  try { saved = localStorage.getItem('aqarat-user'); } catch { /* */ }
  if (saved) { $('#loginForm').elements.username.value = saved; $('#loginForm').elements.remember.checked = true; }
}
$('#eyeBtn').onclick = () => {
  const inp = $('#loginForm').elements.password;
  inp.type = inp.type === 'password' ? 'text' : 'password';
  $('#eyeBtn').innerHTML = inp.type === 'password' ? EYE : EYE_OFF;
};
const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22"/></svg>';
$('#eyeBtn').innerHTML = EYE;

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  $('#loginError').textContent = '';
  try {
    const remember = !!fd.get('remember');
    await api('/api/login', { method: 'POST', body: { username: fd.get('username'), password: fd.get('password'), remember } });
    try { if (remember) localStorage.setItem('aqarat-user', fd.get('username')); else localStorage.removeItem('aqarat-user'); } catch { /* */ }
    e.target.reset();
    if (window.resetPage) window.resetPage(); else history.replaceState(null, '', '#/dashboard'); // كل دخول يبدي من الرئيسية
    await boot();
  } catch (err) { $('#loginError').textContent = err.message; }
});

$('#logoutBtn').onclick = async () => { await api('/api/logout', { method: 'POST' }); showLogin(); };
$('#menuBtn').onclick = () => $('#sidebar').classList.toggle('open');
$('#profileBtn').onclick = changePasswordDialog;

async function boot() {
  try {
    const me = await api('/api/me');
    Object.assign(S, me);
    S.lookups = {};
    applyCustomLists();
  } catch { showLogin(); return; }
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  const nm = S.settings.company_name || 'رويال فيو';
  const short = nm.split(' للتجارة')[0].replace(/^شركة\s+/, '');
  $('#brandName').textContent = short;
  $('.brand-sub').textContent = nm.includes(' للتجارة') ? nm.slice(nm.indexOf(' للتجارة') + 1) : '';
  document.title = short;
  $('#userName').textContent = `${S.user.full_name || S.user.username} (${S.user.role_name || ''})`;
  buildNav();
  route();
}

function buildNav() {
  const items = [['dashboard', '🏠', 'الرئيسية']];
  const order = ['properties', 'places', 'mandates', 'offers', 'requests', 'bookings', 'discounts', 'contracts', 'handovers', 'payments', 'expenses', 'sales', 'commissions', 'owners', 'clients', 'branches', 'exchange_rates'];
  for (const k of order) if (can(k, 'view')) items.push([k, S.modules[k].icon, S.modules[k].label]);
  if (can('properties', 'view')) items.push(['map', '🗺️', 'خريطة العقارات']);
  const extra = [];
  if (can('accounts', 'view')) extra.push(['accounts', '📒', 'الحسابات والمطابقة']);
  if (can('documents', 'view')) extra.push(['documents', '🗂️', 'المستندات المحفوظة']);
  if (Object.keys(S.modules).some((m) => can(m, 'delete')) && !window.RV_SERVER) extra.push(['trash', '🗑️', 'سلة المحذوفات']);
  if (can('reports', 'view')) extra.push(['reports', '📊', 'التقارير']);
  if (can('settings', 'view')) extra.push(['settings', '⚙️', 'الإعدادات والمستخدمين']);
  $('#nav').innerHTML = items.map(([k, i, l]) => `<a href="#/${k}" data-k="${k}"><span class="ico">${i}</span>${esc(l)}</a>`).join('')
    + (extra.length ? '<div class="sep"></div>' + extra.map(([k, i, l]) => `<a href="#/${k}" data-k="${k}"><span class="ico">${i}</span>${esc(l)}</a>`).join('') : '');
}

window.addEventListener('hashchange', route);
function route() {
  if (!S.user) return;
  const page = (location.hash.replace(/^#\//, '') || 'dashboard').split('?')[0];
  $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.k === page));
  $('#sidebar').classList.remove('open');
  $('#modals').innerHTML = '';
  const c = $('#content');
  c.innerHTML = '<div class="empty">جاري التحميل...</div>';
  if (page === 'dashboard') return renderDashboard(c);
  if (page === 'reports') return renderReports(c);
  if (page === 'settings') return renderSettings(c);
  if (page === 'map') return renderMap(c);
  if (page === 'accounts') return renderAccounts(c);
  if (page === 'documents') return renderDocuments(c);
  if (S.modules[page]) return renderModule(c, page);
  c.innerHTML = '<div class="empty">الصفحة غير موجودة</div>';
}

// ---------- القوائم المرتبطة ----------
async function lookup(ref, fresh = false) {
  if (!S.lookups[ref] || fresh) S.lookups[ref] = await api('/api/lookup/' + ref);
  return S.lookups[ref];
}
function refLabel(ref, id) {
  if (id === null || id === undefined) return '';
  const r = (S.lookups[ref] || []).find((x) => x.id === id);
  return r ? r.label : '#' + id;
}

function statusBadge(v) {
  const map = { 'متاح': 'ok', 'فعال': 'ok', 'ساري': 'ok', 'مكتمل': 'ok', 'مستلمة': 'ok', 'نعم': 'ok',
    'مؤجر': 'info', 'مجدد': 'info', 'قيد الإجراء': 'warn', 'محجوز': 'warn', 'قيد الصيانة': 'warn', 'غير مستلمة': 'warn', 'متوقف': 'warn',
    'مباع': 'danger', 'منتهي': 'danger', 'ملغي': 'danger', 'لا': 'danger', 'مرفوض من الأسايش': 'danger', 'بانتظار موافقة الأسايش': 'pending', 'مسودة': 'draft', 'جديد': 'info', 'قيد المتابعة': 'warn', 'تم': 'ok', 'تحول لعقد': 'ok', 'رُجع للزبون': 'info', 'سقط حق الزبون': 'danger' };
  const ic = { 'مسودة': '📝 ', 'بانتظار موافقة الأسايش': '⏳ ', 'مرفوض من الأسايش': '⛔ ', 'ساري': '✅ ' }[v] || '';
  return `<span class="badge ${map[v] || ''}">${ic}${esc(v)}</span>`;
}

function daysBadge(d) {
  if (d === null || d === undefined) return '';
  if (d < 0) return `<span class="badge danger">منتهي منذ ${-d} يوم</span>`;
  if (d <= (Number(S.settings.alert_days) || 30)) return `<span class="badge warn">باقي ${d} يوم</span>`;
  return `<span class="badge ok">باقي ${d} يوم</span>`;
}

function cellValue(f, row) {
  const v = row[f.name];
  if (f.type === 'ref') return esc(refLabel(f.ref, v));
  if (f.type === 'money') return moneyCur(v, row.currency, row.exchange_rate);
  if (f.type === 'rate') return v ? fmt(v) : '';
  if (f.type === 'url') return v ? `<a href="${esc(v)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">فتح ↗</a>` : '';
  if (f.name === 'status' || f.name === 'paid' || f.name === 'active') return v ? statusBadge(v) : '';
  return esc(v);
}

// ---------- الرئيسية ----------
async function renderDashboard(c) {
  $('#pageTitle').textContent = 'الرئيسية';
  const d = await api('/api/dashboard');
  const st = (label, value, cls = '') => `<div class="stat ${cls}"><div class="label">${label}</div><div class="value">${value}</div></div>`;
  let html = followTiles() + `<div class="grid stats">
    ${st('إجمالي العقارات', d.counts.properties)}
    ${st('عقارات متاحة', d.counts.available)}
    ${st('عقارات مؤجرة', d.counts.rented)}
    ${st('عقارات مباعة', d.counts.sold)}
    ${st('سعر الدولار اليوم', fmt(S.rate) + ' د.ع', 'gold')}
    ${st('عقود سارية', d.counts.activeContracts)}
    ${d.counts.draftContracts != null ? st('📝 مسودات عقود', d.counts.draftContracts, d.counts.draftContracts ? 'draft' : '') : ''}
    ${d.counts.pendingContracts != null ? st('⏳ بانتظار موافقة الأسايش', d.counts.pendingContracts, d.counts.pendingContracts ? 'pending' : '') : ''}
    ${st('عروض فعالة', d.counts.activeOffers)}
    ${st('خصومات فعالة', d.counts.activeDiscounts)}
    ${st('الملاك / العملاء', d.counts.owners + ' / ' + d.counts.clients)}
  </div>
  <div class="grid stats">
    ${st('مبيعات هذا الشهر', money(d.money.salesMonth), 'gold')}
    ${st('إيجارات مستلمة هذا الشهر', money(d.money.paymentsMonth), 'gold')}
    ${st('عمولات هذا الشهر', money(d.money.commissionsMonth), 'gold')}
    ${st('عمولات غير مستلمة', money(d.money.commissionsUnpaid), 'gold')}
  </div>`;
  if (d.expiring) {
    const rows = (list) => list.length ? `<div class="table-wrap"><table><thead><tr><th>رقم العقد</th><th>العقار</th><th>المستأجر</th><th>الهاتف</th><th>تاريخ الانتهاء</th><th>المتبقي</th></tr></thead><tbody>
      ${list.map((r) => `<tr data-go="contracts" data-id="${r.id}"><td>${esc(r.contract_no)}</td><td>${esc(r.property)}</td><td>${esc(r.client)}</td><td>${esc(r.client_phone)}</td><td>${esc(r.end_date)}</td><td>${daysBadge(r.days_left)}</td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty">لا يوجد</div>';
    html += `<div class="card"><h3>⏰ عقود تنتهي خلال ${d.alertDays} يوم</h3>${rows(d.expiring)}</div>
      <div class="card"><h3>❗ آخر العقود المنتهية</h3>${rows(d.expired)}</div>`;
  }
  if (d.offers) {
    html += `<div class="card"><h3>📣 العروض الفعالة</h3>${d.offers.length ? `<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(220px,1fr))">
      ${d.offers.map((o) => `<div class="offer-card"><b>${esc(o.title)}</b><div class="muted">${esc(o.property_type || '')} · ${esc(o.property || '')}</div>
      <div class="muted">${esc([o.city, o.district].filter(Boolean).join(' - '))}</div><div class="price">${money(o.price)} <span class="badge">${esc(o.offer_type)}</span></div>
      ${o.end_date ? `<div class="muted" style="font-size:12px">ينتهي: ${esc(o.end_date)}</div>` : ''}</div>`).join('')}</div>` : '<div class="empty">لا توجد عروض</div>'}</div>`;
  }
  c.innerHTML = html;
  $$('tr[data-go]', c).forEach((tr) => tr.onclick = () => openRecord(tr.dataset.go, Number(tr.dataset.id)));
}

// ---------- صفحة القسم ----------
async function renderModule(c, mod) {
  const m = S.modules[mod];
  $('#pageTitle').textContent = m.label;
  const refs = [...new Set(m.fields.filter((f) => f.type === 'ref').map((f) => f.ref))];
  await Promise.all(refs.map((r) => lookup(r, true)));
  const selects = m.fields.filter((f) => f.type === 'select' && f.list);
  c.innerHTML = `<div class="toolbar">
      <input class="input" id="q" placeholder="بحث...">
      ${selects.slice(0, 3).map((f) => `<select class="input" data-filter="${f.name}" style="max-width:160px"><option value="">${esc(f.label)}: الكل</option>${f.options.map((o) => `<option>${esc(o)}</option>`).join('')}</select>`).join('')}
      ${m.fields.some((f) => f.name === 'branch_id') && (S.lookups.branches || []).length ? `<select class="input" data-filter="branch_id" style="max-width:160px"><option value="">كل الفروع</option>${S.lookups.branches.map((o) => `<option value="${o.id}">${esc(o.label)}</option>`).join('')}</select>` : ''}
      <span class="spacer"></span>
      <button class="btn" id="exportBtn">⬇️ تصدير Excel</button>
      <button class="btn" onclick="window.print()">🖨️ طباعة</button>
      ${can(mod, 'create') ? `<button class="btn primary" id="addBtn">+ إضافة ${esc(m.single)}</button>` : ''}
    </div><div id="archTabs"></div><div id="tableArea"></div>`;
  let rows = [];
  const load = async () => {
    const params = new URLSearchParams();
    const q = $('#q').value.trim();
    if (q) params.set('q', q);
    $$('[data-filter]', c).forEach((s) => s.value && params.set(s.dataset.filter, s.value));
    rows = archiveTabs(mod, await api(`/api/data/${mod}?${params}`), params.has('q') || params.has('status'), load);
    drawTable(mod, rows);
  };
  let t;
  $('#q').oninput = () => { clearTimeout(t); t = setTimeout(load, 300); };
  $$('[data-filter]', c).forEach((s) => s.onchange = load);
  if ($('#addBtn')) $('#addBtn').onclick = () => openForm(mod, null, load);
  $('#exportBtn').onclick = () => exportCsv(mod, rows);
  S.reload = load;
  await load();
}

function listFields(mod) {
  const l = S.modules[mod].fields.filter((f) => f.list);
  const st = l.findIndex((f) => f.name === 'status');
  if (mod === 'contracts' && st > 2) l.splice(2, 0, ...l.splice(st, 1));
  return l;
}

function drawTable(mod, rows) {
  const fields = listFields(mod);
  const area = $('#tableArea');
  if (!rows.length) { area.innerHTML = '<div class="table-wrap"><div class="empty">لا توجد بيانات بعد</div></div>'; return; }
  const extraHead = mod === 'contracts' ? '<th>المتبقي</th>' : mod === 'sales' ? '<th>سعر المتر</th><th>المتبقي على المشتري</th>' : mod === 'properties' ? '<th>سعر المتر</th><th>صور/فيديو</th>' : '';
  area.innerHTML = `<div class="table-wrap"><table><thead><tr><th>#</th>${fields.map((f) => `<th>${esc(f.label)}</th>`).join('')}${extraHead}<th class="actions"></th></tr></thead>
    <tbody>${rows.map((r) => `<tr data-id="${r.id}" class="${mod === 'contracts' ? ({ 'مسودة': 'row-draft', 'بانتظار موافقة الأسايش': 'row-pending', 'مرفوض من الأسايش': 'row-rejected' }[r.status] || '') : ''}"><td>${r.id}</td>${fields.map((f) => `<td>${cellValue(f, r)}</td>`).join('')}
      ${mod === 'contracts' ? `<td>${r.status === 'ساري' || r.status === 'منتهي' ? daysBadge(r.days_left) : ''}</td>` : ''}
      ${mod === 'sales' ? `<td>${perMeter(mod, r)}</td><td>${money(r.remaining)}</td>` : ''}
      ${mod === 'properties' ? `<td>${perMeter(mod, r)}</td><td>${r.media_count ? `<span class="badge info">${r.media_count}</span>` : ''}</td>` : ''}
      <td class="actions">${(S.modules[mod].docs || []).map((d) => `<button class="btn sm" data-pdoc="${d}" data-pid="${r.id}" title="طباعة">${{ contract: '📄 العقد', invoice: '🧾 فاتورة', receipt: '🖨️ طباعة', voucher: '🖨️ طباعة', booking: '🖨️ طباعة', mandate: '🖨️ طباعة', handover: '🖨️ طباعة' }[d]}</button>`).join(' ')}
      ${mod === 'contracts' && needsRenew(r) && can('contracts', 'create') ? `<button class="btn sm" data-renew="${r.id}">🔄 تجديد</button>` : ''}
      ${mod === 'requests' ? `<button class="btn sm" data-match="${r.id}">🏠 مطابقة (${matchProps(r).length})</button>` : ''}
      ${mod === 'properties' ? `<button class="btn sm" data-share="${r.id}" title="رابط للزبون">🔗</button>` : ''}
      ${can(mod, 'delete') ? `<button class="btn sm danger" data-del="${r.id}">حذف</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div>`;
  $$('tbody tr', area).forEach((tr) => tr.onclick = (e) => { if (!e.target.closest('button')) openForm(mod, Number(tr.dataset.id), S.reload); });
  $$('[data-del]', area).forEach((b) => b.onclick = async () => {
    if (!(await confirmBox(window.RV_SERVER ? 'هل أنت متأكد من الحذف؟' : 'ينتقل السجل لسلة المحذوفات، وتكدر ترجعه منها. نكمل؟'))) return;
    try { await api(`/api/data/${mod}/${b.dataset.del}`, { method: 'DELETE' }); toast('تم الحذف'); S.reload(); } catch (e) { toast(e.message, true); }
  });
  $$('[data-share]', area).forEach((b) => b.onclick = () => shareDialog(Number(b.dataset.share)));
  $$('[data-pdoc]', area).forEach((b) => b.onclick = () => openDoc(b.dataset.pdoc, mod, Number(b.dataset.pid)));
}

function exportCsv(mod, rows) {
  const fields = listFields(mod);
  const lines = [['#', ...fields.map((f) => f.label)]];
  for (const r of rows) lines.push([r.id, ...fields.map((f) => f.type === 'ref' ? refLabel(f.ref, r[f.name]) : (r[f.name] ?? ''))]);
  const csv = '\ufeff' + lines.map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `${S.modules[mod].label}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}

async function openRecord(mod, id) {
  await Promise.all([...new Set(S.modules[mod].fields.filter((f) => f.type === 'ref').map((f) => f.ref))].map((r) => lookup(r)));
  openForm(mod, id, () => route());
}

// ---------- نموذج الإضافة والتعديل ----------
function fieldInput(f, v, readonly) {
  const dis = readonly ? 'disabled' : '';
  const val = v ?? (f.default === 'today' ? today() : (f.default ?? ''));
  if (f.computed) return `<input class="input" name="${f.name}" value="${esc(v ?? '')}" disabled>`;
  if (f.type === 'textarea') return `<textarea class="input" name="${f.name}" ${dis}>${esc(val)}</textarea>`;
  if (f.type === 'select') return `<select class="input" name="${f.name}" ${dis}>${(f.options.includes(val) || !val ? f.options : [val, ...f.options]).map((o) => `<option ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  if (f.type === 'ref') {
    const list = S.lookups[f.ref] || [];
    return `<select class="input" name="${f.name}" ${dis}><option value="">— اختر —</option>${list.map((o) => `<option value="${o.id}" ${o.id === v ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
  }
  if (f.type === 'location') return `<input type="hidden" name="${f.name}" value="${esc(v ?? '')}">`;
  const type = f.type === 'date' ? 'date' : (f.type === 'number' || f.type === 'money' || f.type === 'rate') ? 'number' : f.type === 'url' ? 'url' : 'text';
  return `<input class="input" type="${type}" ${type === 'number' ? 'step="any"' : ''} name="${f.name}" value="${esc(val)}" ${dis} ${f.type === 'url' ? 'dir="ltr" placeholder="https://..."' : ''}>`;
}

async function openForm(mod, id, onSaved, preset = {}) {
  const m = S.modules[mod];
  await Promise.all([...new Set(m.fields.filter((f) => f.type === 'ref').map((f) => f.ref))].map((r) => lookup(r)));
  const rec = id ? await api(`/api/data/${mod}/${id}`) : { ...preset };
  const readonly = id ? !can(mod, 'edit') : !can(mod, 'create');
  const locked = !!(id && m.lockedIf && Object.entries(m.lockedIf).every(([k, v]) => v.includes(rec[k])) && !(S.user && S.user.role_name === 'مدير النظام'));
  const ro = (f) => readonly || (locked && !(m.lockKeep || []).includes(f.name));
  const locField = m.fields.find((f) => f.type === 'location');
  const flow = mod === 'contracts';
  const stage = !flow ? 0 : !id || rec.status === 'مسودة' ? 1 : ['بانتظار موافقة الأسايش', 'مرفوض من الأسايش'].includes(rec.status) ? 2 : 3;
  const FLOW_F = ['status', 'asayish_sent', 'asayish_no', 'asayish_date', 'reject_reason'];
  const hideF = (f) => flow && (stage < 3 ? FLOW_F.includes(f.name) : ['asayish_sent', 'reject_reason'].includes(f.name));
  const stepper = flow ? `<div class="stepper">${['المسودة', 'موافقة الأسايش', 'العقد النهائي'].map((t, i) => `<div class="step ${i + 1 < stage ? 'done' : i + 1 === stage ? 'active' : ''}"><span>${i + 1 < stage ? '✓' : i + 1}</span>${t}</div>`).join('<div class="step-line"></div>')}</div>
    ${stage === 1 ? `<div class="stage-banner draft">📝 ${id ? 'الخطوة 1: المسودة محفوظة، والعقد بعده مو كامل. اطبع المسودة وديها للأسايش، وبعدين دوس "التالي".' : 'الخطوة 1: املأ بيانات العقد ودوس "حفظ المسودة".'}</div>
      ${id && !readonly ? '<div class="flow-actions"><button class="btn primary" type="button" id="toStep2">التالي: أرسلت المسودة للأسايش ←</button></div>' : ''}` : ''}
    ${stage === 2 ? `<div class="stage-banner ${rec.status === 'مرفوض من الأسايش' ? 'rejected' : 'pending'}">${rec.status === 'مرفوض من الأسايش' ? `⛔ الأسايش رفضوا العقد${rec.reject_reason ? `: ${esc(rec.reject_reason)}` : ''}. عدّل البيانات ودوس "رجوع للمسودة"، أو ألغِ العقد.` : `⏳ الخطوة 2: العقد عند الأسايش${rec.asayish_sent ? ` من ${esc(rec.asayish_sent)}` : ''}. من يوافقون اكتب رقم الموافقة وارفق صورتها.`}</div>
      ${readonly ? '' : `<div class="appr-box">
        <div class="form-grid"><div><label class="f">رقم موافقة الأسايش <span class="req">*</span></label><input class="input" id="apNo" value="${esc(rec.asayish_no || '')}"></div>
        <div><label class="f">تاريخ الموافقة <span class="req">*</span></label><input class="input" type="date" id="apDate" value="${esc(rec.asayish_date || today())}"></div>
        <div class="wide"><label class="f">صورة الموافقة (صورة أو PDF) <span class="req">*</span></label><input type="file" id="apFile" accept="image/*,application/pdf"></div></div>
        <div class="flow-actions"><button class="btn primary" type="button" id="apOk">✅ تثبيت الموافقة وإصدار العقد النهائي</button>
          <button class="btn" type="button" id="toDraft">↩️ رجوع للمسودة للتعديل</button>
          ${rec.status === 'مرفوض من الأسايش' ? '<button class="btn danger" type="button" id="toCancel">إلغاء العقد</button>' : '<input class="input" id="rjReason" placeholder="سبب الرفض (إذا رفضوا)" style="max-width:220px"><button class="btn danger" type="button" id="apNo2">⛔ الأسايش رفضوا</button>'}</div></div>`}` : ''}
    ${stage === 3 ? `<div class="stage-banner final">✅ الخطوة 3: عقد ${esc(rec.contract_type || 'إيجار')} نهائي رسمي${rec.asayish_no ? ` — موافقة الأسايش رقم ${esc(rec.asayish_no)}${rec.asayish_date ? ` بتاريخ ${esc(rec.asayish_date)}` : ''}` : ''}. اطبع الفورما النهائية من زر "العقد النهائي" جوه.</div>` : ''}` : '';
  const summary = flow && stage > 1 ? `<div class="cf-summary"><div><b>رقم العقد:</b> ${esc(rec.contract_no || '')}</div><div><b>النوع:</b> ${esc(rec.contract_type || 'إيجار')}</div>
    <div class="wide"><b>العقار:</b> ${esc(refLabel('properties', rec.property_id) || '')}</div><div><b>الطرف الأول:</b> ${esc(refLabel('owners', rec.owner_id) || '')}</div><div><b>الطرف الثاني:</b> ${esc(refLabel('clients', rec.client_id) || '')}</div>
    <div><b>المبلغ:</b> ${rec.contract_type === 'بيع' ? amountText(rec.sale_price, rec.currency) : rec.contract_type === 'أخرى' ? amountText(rec.contract_value, rec.currency) : amountText(rec.rent_amount, rec.currency) + ' / ' + esc(rec.payment_cycle || '')}</div><div><b>التاريخ:</b> ${esc(rec.start_date || '')}</div></div>` : '';
  const body = `${stepper}${summary}${flow && stage > 1 ? `<details class="cf-details"><summary>${stage === 3 ? 'تفاصيل العقد وتغيير حالته (منتهي / ملغي / مجدد)' : 'عرض تفاصيل العقد'}</summary>` : ''}<form id="recForm"><div class="form-grid">
    ${m.fields.filter((f) => f.type !== 'location' && !hideF(f)).map((f) => `<div data-f="${f.name}" class="${f.type === 'textarea' ? 'wide' : ''}"><label class="f">${esc(f.label)} ${f.required ? '<span class="req">*</span>' : ''}</label>${fieldInput(f, rec[f.name], ro(f) || readonly)}</div>`).join('')}
    </div>
    ${locField ? `<div class="section-title">📍 ${esc(locField.label)}</div>${fieldInput(locField, rec[locField.name], readonly)}
      ${readonly ? '' : `<div class="map-search"><input class="input" id="mapQ" placeholder="ابحث عن مدينة أو منطقة في العراق... مثال: الكرادة، بغداد"><button type="button" class="btn" id="mapQBtn">بحث</button></div>`}
      <div class="map-pick" id="pickMap"></div>
      <div class="loc-line" id="locLine"></div>
      <div class="muted" style="font-size:12px;margin-top:4px">${readonly ? '' : 'اضغط على الخريطة لتحديد مكان العقار، وتنملأ المدينة والمنطقة تلقائياً إذا كانت فارغة.'}</div>` : ''}
    </form>
    ${m.media ? `<div class="section-title">🎬 الصور والفيديو للزبون</div>
      ${id ? `${readonly ? '' : `<input type="file" id="mediaFiles" multiple accept="image/*,video/*"> <button class="btn sm" id="uploadBtn" type="button">رفع</button> <span class="muted" id="upMsg"></span>`}
      <div class="media-grid" id="mediaGrid"></div>` : `<input type="file" id="mediaFiles" multiple accept="image/*,video/*"> <div class="muted">اختار الصور والفيديو وتنرفع ويه الحفظ.</div>`}` : ''}
    ${flow && stage > 1 ? '</details>' : ''}
    ${m.attachments && !(flow && stage < 3) ? `<div class="section-title">📎 ${typeof m.attachments === 'string' ? esc(m.attachments) : 'المرفقات (صورة الهوية، الإقامة، أو أي PDF)'}</div>
      ${id ? `${readonly ? '' : `<input type="file" id="mediaFiles" multiple accept="image/*,application/pdf"> <button class="btn sm" id="uploadBtn" type="button">رفع</button> <span class="muted" id="upMsg"></span>`}
      <div class="media-grid" id="mediaGrid"></div>` : `<input type="file" id="mediaFiles" multiple accept="image/*,application/pdf"> <div class="muted">اختار الملفات وتنرفع ويه الحفظ.</div>`}` : ''}
    ${flow && locked ? '<div class="flow-note ok">🔒 هذا عقد رسمي مثبت بموافقة الأسايش. تقدر تغير الحالة والملاحظات بس. للتعديل الكامل: مدير النظام، أو ألغِ العقد وسوّي عقد جديد.</div>' : ''}
    <div class="error-msg" id="formErr"></div>`;
  const shareBtns = mod === 'properties' && id ? `<button class="btn" type="button" id="shareBtn">🔗 رابط للزبون / مشاركة</button>${rec.facebook_url ? `<a class="btn fb" href="${esc(rec.facebook_url)}" target="_blank" rel="noopener">بوست الفيسبوك ↗</a>` : ''}` : '';
  const DOC_LABELS = { contract: '📄 طباعة العقد', invoice: '🧾 فاتورة', receipt: '🖨️ طباعة الوصل', voucher: '🖨️ طباعة السند', booking: '🖨️ طباعة وصل العربون', mandate: '🖨️ طباعة عقد التخويل', handover: '🖨️ طباعة محضر التسليم' };
  if (flow) DOC_LABELS.contract = stage === 3 ? `📄 العقد النهائي (${rec.contract_type || 'إيجار'})` : '🖨️ طباعة المسودة';
  const docBtns = id ? (m.docs || []).filter((d) => !(flow && stage < 3 && d !== 'contract')).map((d) => `<button class="btn ${flow && stage === 3 && d === 'contract' ? 'primary big-print' : ''}" type="button" data-doc="${d}">${DOC_LABELS[d]}</button>`).join('') : '';
  const foot = `${readonly || stage === 2 ? '' : `<button class="btn ${flow && stage === 3 ? '' : 'primary'}" id="saveBtn">${flow && stage === 1 ? 'حفظ المسودة' : 'حفظ'}</button>`}<button class="btn" data-close>إغلاق</button>${docBtns}${shareBtns}${flow && stage === 3 && canRenew(rec) && can('contracts', 'create') ? `<button class="btn" type="button" data-renew="${id}">🔄 تجديد العقد</button>` : ''}${flow && stage === 3 && isRent(rec) && can('handovers', 'create') ? `<button class="btn" type="button" data-hand="${id}">🔑 محضر تسليم</button>` : ''}${mod === 'requests' && id ? `<button class="btn" type="button" data-match="${id}">🏠 العقارات المطابقة</button>` : ''}`;
  const md = modal(id ? `${m.single} #${id}` : `إضافة ${m.single}`, body, { foot });
  const form = $('#recForm', md.el);

  if (locField) setupPicker(md.el, form, locField, readonly);
  if ((m.media || m.attachments) && id && $('#mediaGrid', md.el)) setupMedia(md.el, mod, id, readonly);
  if ($('#shareBtn', md.el)) $('#shareBtn', md.el).onclick = () => shareDialog(id);
  if (flow && id && !readonly) {
    const step = async (body, msg) => {
      try { await api(`/api/data/${mod}/${id}`, { method: 'PUT', body }); toast(msg); md.close(); S.lookups = {}; onSaved && onSaved(); openForm(mod, id, onSaved); }
      catch (e) { $('#formErr', md.el).textContent = e.message; }
    };
    const on = (sel, fn) => { const b = $(sel, md.el); if (b) b.onclick = fn; };
    on('#toStep2', () => step({ status: 'بانتظار موافقة الأسايش', asayish_sent: today() }, 'انتقل العقد لمرحلة موافقة الأسايش'));
    on('#toDraft', () => step({ status: 'مسودة' }, 'رجع العقد مسودة'));
    on('#toCancel', async () => { if (await confirmBox('إلغاء هذا العقد؟')) step({ status: 'ملغي' }, 'تم إلغاء العقد'); });
    on('#apNo2', () => step({ status: 'مرفوض من الأسايش', reject_reason: $('#rjReason', md.el).value }, 'تم تسجيل الرفض'));
    on('#apOk', async () => {
      const no = $('#apNo', md.el).value.trim(); const dt = $('#apDate', md.el).value; const f = $('#apFile', md.el).files;
      if (!no || !dt) return ($('#formErr', md.el).textContent = 'اكتب رقم موافقة الأسايش وتاريخها');
      try {
        if (f.length) { const fd = new FormData(); fd.append('files', f[0]); await api(`/api/media/${mod}/${id}`, { method: 'POST', body: fd }); }
        await step({ status: 'ساري', asayish_no: no, asayish_date: dt }, 'تم تثبيت العقد كعقد نهائي');
      } catch (e) { $('#formErr', md.el).textContent = e.message; }
    });
  }
  autoFill(mod, form);
  setupCurrency(form);
  setupShowIf(form, m);
  $$('[data-doc]', md.el).forEach((b) => b.onclick = () => openDoc(b.dataset.doc, mod, id));
  if (id && m.docs && can('documents', 'view')) {
    const holder = document.createElement('div');
    $('.modal-body', md.el).appendChild(holder);
    listSavedDocs(holder, mod, id);
  }

  if ($('#saveBtn', md.el)) $('#saveBtn', md.el).onclick = async () => {
    const data = {};
    for (const f of m.fields) {
      const el = form.elements[f.name]; if (!el || f.computed) continue;
      const box = form.querySelector(`[data-f="${f.name}"]`);
      data[f.name] = box && box.style.display === 'none' ? '' : el.value; // الحقول المخفية ما تنحفظ
    }
    const pick = $('#mediaFiles', md.el);
    const upload = async (rid) => { if (!pick || !pick.files.length) return; const fd = new FormData(); for (const f of pick.files) fd.append('files', f); await api(`/api/media/${mod}/${rid}`, { method: 'POST', body: fd }); pick.value = ''; };
    if (m.needApprovalFile && m.lockedIf && Object.entries(m.lockedIf).every(([k, v]) => v.includes(data[k])) && !(pick && pick.files.length) && !$$('#mediaGrid .media-item', md.el).length) {
      $('#formErr', md.el).textContent = 'لازم ترفق صورة موافقة الأسايش قبل ما تحول العقد إلى رسمي (من خانة المرفقات جوه).'; return;
    }
    try {
      $('#saveBtn', md.el).disabled = true;
      if (id) await upload(id);
      if (id) { await api(`/api/data/${mod}/${id}`, { method: 'PUT', body: data }); toast('تم الحفظ'); md.close(); }
      else {
        const r = await api(`/api/data/${mod}`, { method: 'POST', body: data });
        try { await upload(r.id); } catch (e) { toast('انحفظ بس الملفات ما انرفعت: ' + e.message, true); }
        const nm = mod === 'properties' ? openRequests().filter((q) => matchProps(q).some((p) => p.id === r.id)).length : 0;
        toast(nm ? `تمت الإضافة. يطابق ${nm} من طلبات الزبائن` : 'تمت الإضافة');
        md.close();
      }
      S.lookups = {};
      onSaved && onSaved();
    } catch (e) { $('#formErr', md.el).textContent = e.message; $('#saveBtn', md.el).disabled = false; }
  };
}

// تعبئة تلقائية: عند اختيار العقار يتعبأ المالك والسعر، وعند اختيار الخصم يُحسب مبلغه
function autoFill(mod, form) {
  const el = (n) => form.elements[n];
  plusAutoFill(mod, form, el);
  if (el('property_id') && (mod === 'contracts' || mod === 'sales' || mod === 'offers')) {
    el('property_id').addEventListener('change', () => {
      const p = (S.lookups.properties || []).find((x) => x.id === Number(el('property_id').value));
      if (!p) return;
      if (el('owner_id') && !el('owner_id').value && p.owner_id) el('owner_id').value = p.owner_id;
      if (mod === 'contracts' && el('rent_amount') && !el('rent_amount').value && p.rent_price) el('rent_amount').value = p.rent_price;
      if (mod === 'contracts' && el('sale_price') && !el('sale_price').value && p.sale_price) el('sale_price').value = p.sale_price;
      if (mod === 'sales' && el('price') && !el('price').value && p.sale_price) el('price').value = p.sale_price;
      if (mod === 'offers' && el('price') && !el('price').value) el('price').value = (el('offer_type').value === 'بيع' ? p.sale_price : p.rent_price) || '';
    });
  }
  // اختيار المجمع يعبي المدينة والمنطقة والموقع إذا كانت فارغة
  if (mod === 'properties' && el('place_id')) {
    el('place_id').addEventListener('change', async () => {
      if (!el('place_id').value) return;
      let pl; try { pl = await api('/api/data/places/' + el('place_id').value); } catch { return; }
      for (const k of ['city', 'district', 'location']) if (el(k) && !el(k).value && pl[k]) { el(k).value = pl[k]; el(k).dispatchEvent(new Event('change')); }
    });
  }
  if (mod === 'sales') {
    const calc = () => { el('final_price').value = (Number(el('price').value) || 0) - (Number(el('discount_amount').value) || 0); };
    el('price').addEventListener('input', calc);
    el('discount_amount').addEventListener('input', calc);
  }
  if (mod === 'contracts' && el('start_date') && el('end_date')) {
    el('start_date').addEventListener('change', () => {
      if (el('end_date').value || !el('start_date').value) return;
      const d = new Date(el('start_date').value);
      d.setFullYear(d.getFullYear() + 1); d.setDate(d.getDate() - 1);
      el('end_date').value = d.toISOString().slice(0, 10);
    });
  }
}

// ---------- الخريطة ----------
function baseLayers() {
  const street = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' });
  const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: '© Esri' });
  return { street, sat };
}
function makeMap(el, center, zoom) {
  const { street, sat } = baseLayers();
  const map = L.map(el, { layers: [street] }).setView(center, zoom);
  L.control.layers({ 'خريطة': street, 'قمر صناعي': sat }).addTo(map);
  return map;
}
function parseLoc(v) {
  const p = String(v || '').split(',').map(Number);
  return p.length === 2 && p.every((n) => !Number.isNaN(n)) && v ? p : null;
}
const gmaps = (ll) => `https://www.google.com/maps?q=${ll[0]},${ll[1]}`;
function defaultCenter() { return parseLoc(S.settings.map_center) || IRAQ_CENTER; }

function setupPicker(root, form, f, readonly) {
  const hidden = form.elements[f.name];
  const cur = parseLoc(hidden.value);
  if (useGoogle()) {
    const line = $('#locLine', root);
    const showLine = (ll, onClear) => {
      line.innerHTML = ll ? `<span>📍 ${ll[0].toFixed(6)}, ${ll[1].toFixed(6)}</span><a href="${gmaps(ll)}" target="_blank" rel="noopener">فتح في تطبيق خرائط كوكل ↗</a>
        ${readonly ? '' : '<button type="button" class="btn sm danger" id="clearLoc">مسح الموقع</button>'}` : '<span>لم يتم تحديد الموقع</span>';
      const cl = $('#clearLoc', root);
      if (cl) cl.onclick = () => { hidden.value = ''; onClear && onClear(); showLine(null); };
    };
    if (!readonly) $('#mapQ', root).placeholder = 'ابحث بخرائط كوكل: مجمع، منطقة، شارع، مكان...';
    googlePicker(root, form, hidden, readonly, showLine).catch((e) => { $('#pickMap', root).innerHTML = `<div class="empty">${esc(e.message)}</div>`; });
    return;
  }
  const map = makeMap($('#pickMap', root), cur || defaultCenter(), cur ? 16 : 6);
  setTimeout(() => map.invalidateSize(), 200);
  let marker = null;
  const line = $('#locLine', root);
  const showLine = (ll) => {
    line.innerHTML = ll ? `<span>📍 ${ll[0].toFixed(6)}, ${ll[1].toFixed(6)}</span><a href="${gmaps(ll)}" target="_blank" rel="noopener">فتح في خرائط كوكل ↗</a>
      ${readonly ? '' : '<button type="button" class="btn sm danger" id="clearLoc">مسح الموقع</button>'}` : '<span>لم يتم تحديد الموقع</span>';
    const cl = $('#clearLoc', root);
    if (cl) cl.onclick = () => { hidden.value = ''; if (marker) { map.removeLayer(marker); marker = null; } showLine(null); };
  };
  const place = (ll) => {
    if (marker) marker.setLatLng(ll); else marker = L.marker(ll).addTo(map);
    hidden.value = `${ll[0].toFixed(6)},${ll[1].toFixed(6)}`;
    showLine(ll);
  };
  if (cur) { marker = L.marker(cur).addTo(map); }
  showLine(cur);
  if (readonly) return;
  map.on('click', async (e) => {
    const ll = [e.latlng.lat, e.latlng.lng];
    place(ll);
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=ar&zoom=16&lat=${ll[0]}&lon=${ll[1]}`).then((x) => x.json());
      const a = r.address || {};
      const city = a.city || a.town || a.village || a.county || a.state;
      const district = a.suburb || a.neighbourhood || a.quarter || a.city_district || a.residential || a.hamlet;
      if (form.elements.city && !form.elements.city.value && city) form.elements.city.value = city;
      if (form.elements.district && !form.elements.district.value && district) form.elements.district.value = district;
      if (form.elements.address && !form.elements.address.value && r.display_name) form.elements.address.value = r.display_name;
    } catch { /* بدون إنترنت أو الخدمة غير متاحة */ }
  });
  const search = async () => {
    const q = $('#mapQ', root).value.trim();
    if (!q) return;
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&accept-language=ar&countrycodes=iq&limit=1&q=${encodeURIComponent(q)}`).then((x) => x.json());
      if (!res.length) return toast('لم يتم العثور على المكان', true);
      map.setView([Number(res[0].lat), Number(res[0].lon)], 15);
    } catch { toast('تعذر البحث، تأكد من الإنترنت', true); }
  };
  $('#mapQBtn', root).onclick = search;
  $('#mapQ', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
}

async function renderMap(c) {
  $('#pageTitle').textContent = 'خريطة العقارات';
  await lookup('owners', true);
  const rows = await api('/api/data/properties');
  c.innerHTML = `<div class="toolbar"><select class="input" id="mf" style="max-width:200px"><option value="">كل الحالات</option><option>متاح</option><option>مؤجر</option><option>مباع</option><option>محجوز</option></select>
    <span class="muted" id="mapCount"></span><span class="spacer"></span><span class="muted" style="font-size:13px">🟪 المجمعات والمواقع</span></div><div class="map-big" id="bigMap"></div>`;
  const places = await safeList('places');
  if (useGoogle()) return googleBigMap(c, rows, places).catch((e) => { $('#bigMap').innerHTML = `<div class="empty">${esc(e.message)}</div>`; });
  const map = makeMap($('#bigMap'), defaultCenter(), 6);
  const layer = L.layerGroup().addTo(map);
  const colors = { 'متاح': '#1e8e4e', 'مؤجر': '#1d5fbf', 'مباع': '#c0392b', 'محجوز': '#e08e0b' };
  const draw = () => {
    layer.clearLayers();
    const f = $('#mf').value;
    const pts = [];
    for (const r of rows) {
      const ll = parseLoc(r.location);
      if (!ll || (f && r.status !== f)) continue;
      pts.push(ll);
      const mk = L.circleMarker(ll, { radius: 9, color: '#fff', weight: 2, fillColor: colors[r.status] || '#666', fillOpacity: .95 }).addTo(layer);
      mk.bindPopup(`<div dir="rtl"><b>${esc(r.title)}</b><br>${esc(r.property_type || '')} · ${esc(r.purpose || '')} · ${esc(r.status || '')}<br>
        ${esc([r.city, r.district].filter(Boolean).join(' - '))}<br>${r.rent_price ? 'إيجار: ' + money(r.rent_price) + '<br>' : ''}${r.sale_price ? 'بيع: ' + money(r.sale_price) + '<br>' : ''}
        <a href="#" data-open="${r.id}">التفاصيل</a> · <a href="${gmaps(ll)}" target="_blank" rel="noopener">خرائط كوكل</a></div>`);
    }
    for (const pl of places) {
      const ll = parseLoc(pl.location); if (!ll) continue;
      pts.push(ll);
      L.marker(ll, { icon: L.divIcon({ className: '', html: `<div style="background:#7b3fbf;color:#fff;padding:2px 6px;border-radius:6px;font-size:12px;white-space:nowrap;transform:translate(-50%,-50%);display:inline-block">${esc(pl.name)}</div>` }) }).addTo(layer);
    }
    $('#mapCount').textContent = `${rows.filter((r) => parseLoc(r.location)).length} عقار على الخريطة`;
    if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 15 });
  };
  map.on('popupopen', (e) => {
    const a = e.popup.getElement().querySelector('[data-open]');
    if (a) a.onclick = (ev) => { ev.preventDefault(); openRecord('properties', Number(a.dataset.open)); };
  });
  $('#mf').onchange = draw;
  draw();
}

// ---------- الصور والفيديو ----------
async function setupMedia(root, mod, id, readonly) {
  const grid = $('#mediaGrid', root);
  const load = async () => {
    const list = await api(`/api/media/${mod}/${id}`);
    grid.innerHTML = list.length ? list.map((m) => `<div class="media-item">${m.kind === 'pdf'
      ? `<a class="pdf-tile" href="/uploads/${esc(m.filename)}" target="_blank" rel="noopener">📄<span>${esc(m.original_name || 'PDF')}</span></a>`
      : m.kind === 'video'
      ? `<video src="/uploads/${esc(m.filename)}" controls preload="metadata"></video>`
      : `<a href="/uploads/${esc(m.filename)}" target="_blank"><img src="/uploads/${esc(m.filename)}" alt=""></a>`}
      ${readonly ? '' : `<button class="del" data-mid="${m.id}">حذف</button>`}</div>`).join('') : '<div class="muted">لا توجد ملفات بعد</div>';
    $$('[data-mid]', grid).forEach((b) => b.onclick = async () => {
      if (!(await confirmBox('حذف هذا الملف؟'))) return;
      await api('/api/media/' + b.dataset.mid, { method: 'DELETE' });
      load();
    });
  };
  if (!readonly) $('#uploadBtn', root).onclick = async () => {
    const files = $('#mediaFiles', root).files;
    if (!files.length) return toast('اختر صور أو فيديو أولاً', true);
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    $('#upMsg', root).textContent = 'جاري الرفع...';
    try { const r = await api(`/api/media/${mod}/${id}`, { method: 'POST', body: fd }); $('#upMsg', root).textContent = `تم رفع ${r.count} ملف`; $('#mediaFiles', root).value = ''; load(); S.reload && S.reload(); }
    catch (e) { $('#upMsg', root).textContent = e.message; }
  };
  load();
}

// ---------- المشاركة للزبون وفيسبوك ----------
async function shareDialog(id) {
  const { token } = await api(`/api/properties/${id}/share`, { method: 'POST' });
  const rec = await api(`/api/data/properties/${id}`);
  const link = `${location.origin}/p/${token}`;
  const text = `${rec.title}${rec.city ? ' - ' + rec.city : ''}${rec.district ? ' / ' + rec.district : ''}`;
  const isLocal = /localhost|127\.0\.0\.1/.test(location.hostname);
  const md = modal('مشاركة العقار مع الزبون', `
    <p>هذا الرابط يفتح صفحة فيها تفاصيل العقار والصور والفيديو والموقع على الخريطة، يقدر الزبون يشوفها بدون تسجيل دخول.</p>
    <input class="input" dir="ltr" value="${esc(link)}" readonly id="shareLink">
    ${isLocal ? '<p class="muted" style="font-size:13px">ملاحظة: البرنامج حالياً على جهازك (localhost)، حتى يفتح الرابط عند الزبون لازم يكون البرنامج مرفوع على سيرفر أو دومين.</p>' : ''}
    <div class="toolbar" style="margin-top:14px">
      <button class="btn primary" id="copyBtn">📋 نسخ الرابط</button>
      <a class="btn" href="${esc(link)}" target="_blank" rel="noopener">👁️ معاينة</a>
      <a class="btn fb" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}">نشر على فيسبوك</a>
      <a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text + '\n' + link)}">إرسال واتساب</a>
      ${rec.facebook_url ? `<a class="btn fb" href="${esc(rec.facebook_url)}" target="_blank" rel="noopener">فتح بوست الفيسبوك المرتبط ↗</a>` : ''}
    </div>
    <p class="muted" style="font-size:13px">بعد ما تنشر البوست على صفحة الفيسبوك، انسخ رابط البوست وحطه بحقل "رابط بوست الفيسبوك" بالعقار حتى يبقى مربوط بيه.</p>`, { size: 'small' });
  $('#copyBtn', md.el).onclick = async () => {
    try { await navigator.clipboard.writeText(link); } catch { $('#shareLink', md.el).select(); document.execCommand('copy'); }
    toast('تم نسخ الرابط');
  };
}

// ---------- التقارير ----------
async function renderReports(c) {
  $('#pageTitle').textContent = 'التقارير';
  const y = new Date().getFullYear();
  c.innerHTML = `<div class="toolbar"><label>من</label><input type="date" class="input" id="rf" value="${y}-01-01" style="max-width:170px">
    <label>إلى</label><input type="date" class="input" id="rt" value="${y}-12-31" style="max-width:170px">
    <button class="btn primary" id="rgo">عرض</button><span class="spacer"></span><button class="btn" onclick="window.print()">🖨️ طباعة</button></div><div id="rout"></div>`;
  const load = async () => {
    const r = await api(`/api/reports?from=${$('#rf').value}&to=${$('#rt').value}`);
    const st = (l, v) => `<div class="stat gold"><div class="label">${l}</div><div class="value">${v}</div></div>`;
    const tbl = (head, rows) => rows.length ? `<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<div class="empty">لا توجد بيانات</div>';
    $('#rout').innerHTML = `<div class="grid stats">
      ${st('عدد عمليات البيع', r.sales.n)}${st('إجمالي المبيعات قبل الخصم', money(r.sales.gross))}${st('إجمالي الخصومات', money(r.sales.discounts))}
      ${st('صافي المبيعات', money(r.sales.net))}${st('المستلم من المشترين', money(r.sales.paid))}${st('عمولات البيع', money(r.sales.commission))}
      ${st('عقود إيجار جديدة', r.contracts.n)}${st('عمولات الإيجار', money(r.contracts.commission))}${st('دفعات الإيجار المستلمة', money(r.payments.total))}
    </div>
    <div class="grid two-col">
      <div class="card"><h3>💰 العمولات حسب الموظف</h3>${tbl(['الموظف', 'العدد', 'الإجمالي', 'المستلم', 'المتبقي'], r.byAgent.map((a) => [esc(a.agent), a.n, money(a.total), money(a.received), money(a.total - a.received)]))}</div>
      <div class="card"><h3>🏷️ المبيعات حسب نوع العقار</h3>${tbl(['النوع', 'العدد', 'الإجمالي'], r.byType.map((a) => [esc(a.type || '-'), a.n, money(a.total)]))}</div>
    </div>
    ${(r.byBranch || []).length ? `<div class="card"><h3>🏬 العقود حسب الفرع</h3>${tbl(['الفرع', 'إيجار', 'بيع', 'أجور المكتب'], r.byBranch.map((a) => [esc(a.branch), a.rent, a.sale, money(a.fees)]))}</div>` : ''}
    <div class="card"><h3>👤 عقارات كل مالك</h3>${tbl(['المالك', 'عدد العقارات', 'مؤجر', 'متاح'], r.byOwner.map((a) => [esc(a.owner), a.properties, a.rented || 0, a.available || 0]))}</div>`;
  };
  $('#rgo').onclick = load;
  load();
}

// ---------- الإعدادات ----------
async function renderSettings(c, tab = 'general') {
  $('#pageTitle').textContent = 'الإعدادات والمستخدمين';
  const tabs = { general: 'إعدادات الشركة', ...(S.user.role_name === 'مدير النظام' ? { reset: 'مسح البيانات' } : {}), lists: 'القوائم (أنواع الصرف وغيرها)', users: 'المستخدمين', roles: 'الأدوار والصلاحيات', log: 'سجل العمليات' };
  c.innerHTML = `<div class="tabs">${Object.entries(tabs).map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'active' : ''}">${l}</button>`).join('')}</div><div id="sout"></div>`;
  $$('[data-tab]', c).forEach((b) => b.onclick = () => renderSettings(c, b.dataset.tab));
  const out = $('#sout');
  const edit = can('settings', 'edit');

  if (tab === 'general') {
    const s = await api('/api/settings');
    const f = (k, l, extra = '') => `<div><label class="f">${l}</label><input class="input" name="${k}" value="${esc(s[k] || '')}" ${extra} ${edit ? '' : 'disabled'}></div>`;
    out.innerHTML = `<div class="card"><form id="sf" class="form-grid">
      ${f('company_name', 'اسم الشركة')}${f('company_phone', 'هاتف الشركة')}${f('company_address', 'عنوان الشركة')}
      ${f('currency', 'العملة')}${f('alert_days', 'التنبيه قبل انتهاء العقد بـ (يوم)', 'type="number"')}
      ${f('map_center', 'مركز الخريطة الافتراضي (خط العرض,خط الطول)', 'dir="ltr"')}
      ${f('usd_rate', 'سعر الدولار الافتراضي (إذا ماكو سعر مسجل بأسعار الصرف)', 'type="number"')}
      ${f('contract_city', 'مدينة تحرير العقود')}
      ${f('company_branch', 'الفرع (يطلع بالعقد)')}
      <div class="wide">${f('google_maps_key', 'مفتاح خرائط كوكل (Google Maps API Key)', 'dir="ltr"')}<div class="muted" style="font-size:12px;margin-top:4px">حتى تشتغل خريطة كوكل الحقيقية بالبرنامج: من console.cloud.google.com سوّ مشروع، فعّل Maps JavaScript API و Places API و Geocoding API، وانسخ المفتاح هنا. بدون مفتاح تشتغل خريطة OpenStreetMap.</div></div>
      </form>${edit ? '<div style="margin-top:14px"><button class="btn primary" id="ssave">حفظ</button></div>' : ''}</div>`;
    if (edit) $('#ssave').onclick = async () => {
      const data = Object.fromEntries(new FormData($('#sf')));
      await api('/api/settings', { method: 'PUT', body: data });
      toast('تم حفظ الإعدادات');
      boot();
    };
  }

  if (tab === 'reset') {
    out.innerHTML = `<div class="card" style="border-color:#efc9c4">
      <h3 style="color:var(--danger)">🗑️ مسح كل البيانات والبداية من جديد</h3>
      <p>يمسح: العقارات، الملاك، العملاء، العقود، الوصولات، السندات، المبيعات، العمولات، العروض، الخصومات، المجمعات، أسعار الصرف، الصور والفيديو، المستندات المحفوظة، وسجل العمليات.</p>
      <p>يبقى: المستخدمين والأدوار والصلاحيات وإعدادات الشركة.</p>
      <p><b>ما تكدر ترجعها بعد المسح.</b> إذا تحتاجها، سوّ نسخة احتياطية من مجلد data قبل.</p>
      <label class="remember" style="margin:6px 0 14px"><input type="checkbox" id="rsKeep" checked> أبقي القوائم اللي عدلتها (أنواع الصرف وغيرها)</label>
      <div class="form-grid">
        <div><label class="f">اكتب كلمة <b>مسح</b> للتأكيد</label><input class="input" id="rsConfirm" autocomplete="off"></div>
        <div><label class="f">كلمة مرورك</label><input class="input" type="password" id="rsPass" autocomplete="current-password"></div>
      </div>
      <div class="error-msg" id="rsErr"></div>
      <button class="btn danger" id="rsGo" style="margin-top:8px">مسح كل البيانات</button></div>`;
    $('#rsGo').onclick = async () => {
      if (!(await confirmBox('متأكد؟ راح تنمسح كل البيانات نهائياً.'))) return;
      try {
        await api('/api/admin/reset', { method: 'POST', body: { password: $('#rsPass').value, confirm: $('#rsConfirm').value, keepLists: $('#rsKeep').checked } });
        toast('تم مسح البيانات. البرنامج هسه نظيف.');
        S.lookups = {};
        await boot();
      } catch (e) { $('#rsErr').textContent = e.message; }
    };
  }

  if (tab === 'lists') {
    const defs = customListDefs();
    out.innerHTML = `<p class="muted">من هنا تضيف أو تحذف الخيارات اللي تطلع بالقوائم. السجلات القديمة تبقى على قيمتها حتى لو حذفت الخيار.</p>
      ${Object.entries(defs).map(([k, d]) => `<div class="card" data-list="${k}"><h3>${esc(d.label)}</h3>
        <div class="chips">${d.options.map((o) => `<span class="chip">${esc(o)}${edit ? `<button type="button" data-rm="${esc(o)}" title="حذف">×</button>` : ''}</span>`).join('')}</div>
        ${edit ? `<div class="toolbar" style="margin:12px 0 0"><input class="input" placeholder="خيار جديد..." data-new><button class="btn primary" type="button" data-add>+ إضافة</button></div>` : ''}</div>`).join('')}`;
    const saveList = async (k, opts) => {
      await api('/api/settings', { method: 'PUT', body: { ['list_' + k]: JSON.stringify(opts) } });
      S.settings['list_' + k] = JSON.stringify(opts);
      applyCustomLists();
      renderSettings(c, 'lists');
      toast('تم الحفظ');
    };
    $$('[data-list]', out).forEach((card) => {
      const k = card.dataset.list; const opts = defs[k].options;
      $$('[data-rm]', card).forEach((b) => b.onclick = () => {
        if (opts.length <= 1) return toast('لازم يبقى خيار واحد على الأقل', true);
        saveList(k, opts.filter((o) => o !== b.dataset.rm));
      });
      const add = () => { const v = $('[data-new]', card).value.trim(); if (!v) return; if (opts.includes(v)) return toast('موجود مسبقاً', true); saveList(k, [...opts, v]); };
      if ($('[data-add]', card)) { $('[data-add]', card).onclick = add; $('[data-new]', card).addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); }); }
    });
  }

  if (tab === 'users') {
    const [users, roles] = await Promise.all([api('/api/admin/users'), api('/api/admin/roles')]);
    out.innerHTML = `<div class="toolbar"><span class="spacer"></span>${can('settings', 'create') ? '<button class="btn primary" id="uadd">+ إضافة مستخدم</button>' : ''}</div>
      <div class="table-wrap"><table><thead><tr><th>#</th><th>اسم المستخدم</th><th>الاسم الكامل</th><th>الهاتف</th><th>الدور</th><th>الحالة</th><th>تاريخ الإضافة</th><th></th></tr></thead><tbody>
      ${users.map((u) => `<tr data-uid="${u.id}"><td>${u.id}</td><td>${esc(u.username)}</td><td>${esc(u.full_name)}</td><td>${esc(u.phone)}</td><td>${esc(u.role_name)}${u.permissions ? ' <span class="badge warn">صلاحيات خاصة</span>' : ''}</td>
        <td>${u.active ? '<span class="badge ok">فعال</span>' : '<span class="badge danger">موقوف</span>'}</td><td>${esc(u.created_at)}</td>
        <td class="actions">${can('settings', 'delete') && u.id !== S.user.id ? `<button class="btn sm danger" data-udel="${u.id}">حذف</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>`;
    const dlg = (u) => {
      const md = modal(u ? 'تعديل مستخدم' : 'إضافة مستخدم', `<form id="uf" class="form-grid">
        <div><label class="f">اسم المستخدم <span class="req">*</span></label><input class="input" name="username" value="${esc(u?.username)}" dir="ltr" autocomplete="off"></div>
        <div><label class="f">كلمة المرور ${u ? '(اتركها فارغة إذا ما تريد تغييرها)' : '<span class="req">*</span>'}</label><input class="input" type="password" name="password" autocomplete="new-password"></div>
        <div><label class="f">الاسم الكامل</label><input class="input" name="full_name" value="${esc(u?.full_name)}"></div>
        <div><label class="f">الهاتف</label><input class="input" name="phone" value="${esc(u?.phone)}"></div>
        <div><label class="f">الدور / الصلاحيات</label><select class="input" name="role_id">${roles.map((r) => `<option value="${r.id}" ${u?.role_id === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></div>
        <div><label class="f">الحالة</label><select class="input" name="active"><option value="1">فعال</option><option value="0" ${u && !u.active ? 'selected' : ''}>موقوف</option></select></div>
        </form>
        <div class="section-title">🔐 صلاحيات هذا المستخدم</div>
        <label class="remember" style="margin:0 0 10px"><input type="checkbox" id="ownPerm" ${u?.permissions ? 'checked' : ''}> صلاحيات خاصة بيه (بدل صلاحيات الدور)</label>
        <div id="permBox"></div>
        <div class="error-msg" id="uerr"></div>`, { foot: `${edit || !u ? '<button class="btn primary" id="usave">حفظ</button>' : ''}<button class="btn" data-close>إغلاق</button>` });
      const roleSel = $('[name=role_id]', md.el);
      const drawPerms = () => {
        const own = $('#ownPerm', md.el).checked;
        const role = roles.find((r) => r.id === Number(roleSel.value)) || {};
        const isAdmin = role.name === 'مدير النظام';
        const cur = own && !isAdmin ? (permState || u?.permissions || role.permissions || {}) : (role.permissions || {});
        $('#permBox', md.el).innerHTML = isAdmin ? '<p class="muted">مدير النظام عنده كل الصلاحيات دائماً.</p>' : permGrid(cur, !own || !edit);
        if (!own && !isAdmin) $('#permBox', md.el).insertAdjacentHTML('afterbegin', `<p class="muted" style="margin-top:0">هذي صلاحيات دور "${esc(role.name || '')}". فعّل "صلاحيات خاصة" حتى تعدلها لهذا المستخدم بس.</p>`);
        bindPermGrid($('#permBox', md.el));
      };
      let permState = null;
      $('#ownPerm', md.el).onchange = () => {
        if ($('#ownPerm', md.el).checked && !permState) permState = JSON.parse(JSON.stringify(u?.permissions || (roles.find((r) => r.id === Number(roleSel.value)) || {}).permissions || {}));
        drawPerms();
      };
      roleSel.onchange = () => { if (!$('#ownPerm', md.el).checked) drawPerms(); };
      $('#permBox', md.el).addEventListener('change', () => { if ($('#ownPerm', md.el).checked) permState = readPermGrid($('#permBox', md.el)); });
      drawPerms();
      const b = $('#usave', md.el);
      if (b) b.onclick = async () => {
        const d = Object.fromEntries(new FormData($('#uf', md.el)));
        d.active = Number(d.active); d.role_id = Number(d.role_id);
        d.permissions = $('#ownPerm', md.el).checked ? readPermGrid($('#permBox', md.el)) : null;
        try {
          await api(u ? `/api/admin/users/${u.id}` : '/api/admin/users', { method: u ? 'PUT' : 'POST', body: d });
          md.close(); toast('تم الحفظ'); renderSettings(c, 'users');
        } catch (e) { $('#uerr', md.el).textContent = e.message; }
      };
    };
    if ($('#uadd')) $('#uadd').onclick = () => dlg(null);
    $$('tr[data-uid]', out).forEach((tr) => tr.onclick = (e) => { if (!e.target.closest('button')) dlg(users.find((u) => u.id === Number(tr.dataset.uid))); });
    $$('[data-udel]', out).forEach((b) => b.onclick = async () => {
      if (!(await confirmBox('حذف هذا المستخدم؟'))) return;
      try { await api('/api/admin/users/' + b.dataset.udel, { method: 'DELETE' }); renderSettings(c, 'users'); } catch (e) { toast(e.message, true); }
    });
  }

  if (tab === 'roles') {
    const roles = await api('/api/admin/roles');
    out.innerHTML = `<div class="toolbar"><span class="muted">كل دور يحدد شنو يكدر المستخدم يشوف ويضيف ويعدل ويحذف بكل قسم.</span><span class="spacer"></span>${can('settings', 'create') ? '<button class="btn primary" id="radd">+ دور جديد</button>' : ''}</div>
      <div class="table-wrap"><table><thead><tr><th>الدور</th><th>عدد المستخدمين</th><th></th></tr></thead><tbody>
      ${roles.map((r) => `<tr data-rid="${r.id}"><td>${esc(r.name)}</td><td>${r.users}</td><td class="actions">${can('settings', 'delete') && r.name !== 'مدير النظام' ? `<button class="btn sm danger" data-rdel="${r.id}">حذف</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>`;
    const dlg = (r) => {
      const isAdmin = r?.name === 'مدير النظام';
      const p = r?.permissions || {};
      const md = modal(r ? 'صلاحيات: ' + r.name : 'دور جديد', `
        <label class="f">اسم الدور</label><input class="input" id="rname" value="${esc(r?.name)}" ${isAdmin ? 'disabled' : ''}>
        ${isAdmin ? '<p class="muted">مدير النظام عنده كل الصلاحيات دائماً.</p>' : ''}
        <div class="table-wrap" style="margin-top:14px"><table class="perm-table"><thead><tr><th>القسم</th>${Object.values(S.actions).map((a) => `<th>${a}</th>`).join('')}<th>الكل</th></tr></thead><tbody>
        ${Object.entries(S.permissionModules).map(([mk, ml]) => `<tr><td>${esc(ml)}</td>${Object.keys(S.actions).map((ak) => `<td><input type="checkbox" data-m="${mk}" data-a="${ak}" ${isAdmin || p[mk]?.[ak] ? 'checked' : ''} ${isAdmin ? 'disabled' : ''}></td>`).join('')}
          <td><input type="checkbox" data-row="${mk}" ${isAdmin ? 'disabled checked' : ''}></td></tr>`).join('')}
        </tbody></table></div><div class="error-msg" id="rerr"></div>`, { foot: `${edit && !isAdmin ? '<button class="btn primary" id="rsave">حفظ</button>' : ''}<button class="btn" data-close>إغلاق</button>` });
      $$('[data-row]', md.el).forEach((cb) => cb.onchange = () => $$(`[data-m="${cb.dataset.row}"]`, md.el).forEach((x) => { x.checked = cb.checked; }));
      const b = $('#rsave', md.el);
      if (b) b.onclick = async () => {
        const perms = {};
        $$('[data-m]', md.el).forEach((x) => { perms[x.dataset.m] = perms[x.dataset.m] || {}; perms[x.dataset.m][x.dataset.a] = x.checked; });
        try {
          await api(r ? `/api/admin/roles/${r.id}` : '/api/admin/roles', { method: r ? 'PUT' : 'POST', body: { name: $('#rname', md.el).value, permissions: perms } });
          md.close(); toast('تم الحفظ'); renderSettings(c, 'roles');
        } catch (e) { $('#rerr', md.el).textContent = e.message; }
      };
    };
    if ($('#radd')) $('#radd').onclick = () => dlg(null);
    $$('tr[data-rid]', out).forEach((tr) => tr.onclick = (e) => { if (!e.target.closest('button')) dlg(roles.find((r) => r.id === Number(tr.dataset.rid))); });
    $$('[data-rdel]', out).forEach((b) => b.onclick = async () => {
      if (!(await confirmBox('حذف هذا الدور؟'))) return;
      try { await api('/api/admin/roles/' + b.dataset.rdel, { method: 'DELETE' }); renderSettings(c, 'roles'); } catch (e) { toast(e.message, true); }
    });
  }

  if (tab === 'log') {
    const logs = await api('/api/admin/log');
    const names = Object.fromEntries(Object.entries(S.modules).map(([k, m]) => [k, m.label]));
    names.users = 'المستخدمين'; names.roles = 'الأدوار'; names.settings = 'الإعدادات';
    out.innerHTML = `<div class="table-wrap"><table><thead><tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>القسم</th><th>رقم السجل</th></tr></thead><tbody>
      ${logs.map((l) => `<tr><td>${esc(l.created_at)}</td><td>${esc(l.username)}</td><td>${esc(l.action)}</td><td>${esc(names[l.module] || l.module)}</td><td>${l.record_id ?? ''}</td></tr>`).join('')}
      </tbody></table></div>`;
  }
}

function changePasswordDialog() {
  const md = modal('تغيير كلمة المرور', `<label class="f">كلمة المرور الحالية</label><input class="input" type="password" id="pc">
    <div style="height:10px"></div><label class="f">كلمة المرور الجديدة</label><input class="input" type="password" id="pn"><div class="error-msg" id="perr"></div>`,
  { size: 'small', foot: '<button class="btn primary" id="psave">حفظ</button><button class="btn" data-close>إلغاء</button>' });
  $('#psave', md.el).onclick = async () => {
    try { await api('/api/me/password', { method: 'POST', body: { current: $('#pc', md.el).value, next: $('#pn', md.el).value } }); md.close(); toast('تم تغيير كلمة المرور'); }
    catch (e) { $('#perr', md.el).textContent = e.message; }
  };
}

// ======================= جدول الصلاحيات =======================
function permGrid(p, disabled) {
  return `<div class="table-wrap"><table class="perm-table"><thead><tr><th>القسم</th>${Object.values(S.actions).map((a) => `<th>${a}</th>`).join('')}<th>الكل</th></tr></thead><tbody>
    ${Object.entries(S.permissionModules).map(([mk, ml]) => `<tr><td>${esc(ml)}</td>${Object.keys(S.actions).map((ak) => `<td><input type="checkbox" data-m="${mk}" data-a="${ak}" ${p[mk]?.[ak] ? 'checked' : ''} ${disabled ? 'disabled' : ''}></td>`).join('')}
      <td><input type="checkbox" data-row="${mk}" ${Object.keys(S.actions).every((ak) => p[mk]?.[ak]) ? 'checked' : ''} ${disabled ? 'disabled' : ''}></td></tr>`).join('')}
  </tbody></table></div>`;
}
function bindPermGrid(root) {
  $$('[data-row]', root).forEach((cb) => cb.onchange = () => $$(`[data-m="${cb.dataset.row}"]`, root).forEach((x) => { x.checked = cb.checked; }));
}
function readPermGrid(root) {
  const perms = {};
  $$('[data-m]', root).forEach((x) => { perms[x.dataset.m] = perms[x.dataset.m] || {}; perms[x.dataset.m][x.dataset.a] = x.checked; });
  return perms;
}

// ======================= حقول تطلع حسب الاختيار =======================
function setupShowIf(form, m) {
  const rules = m.fields.filter((f) => f.showIf);
  if (!rules.length) return;
  const keys = [...new Set(rules.flatMap((f) => Object.keys(f.showIf)))];
  const update = () => {
    for (const f of rules) {
      const ok = Object.entries(f.showIf).every(([k, vals]) => form.elements[k] && vals.includes(form.elements[k].value));
      const box = form.querySelector(`[data-f="${f.name}"]`);
      if (box) box.style.display = ok ? '' : 'none';
    }
  };
  keys.forEach((k) => form.elements[k] && form.elements[k].addEventListener('change', update));
  // اسم المستلم يتعبى من المالك أو الموظف
  let auto = '';
  for (const [n, ref] of [['owner_id', 'owners'], ['user_id', 'users']]) {
    const el = form.elements[n]; const to = form.elements.paid_to;
    if (!el || !to) continue;
    el.addEventListener('change', () => {
      const label = refLabel(ref, Number(el.value));
      if (el.value && (!to.value || to.value === auto)) { to.value = label; auto = label; }
    });
  }
  update();
}

// ======================= القوائم القابلة للتعديل =======================
const LIST_LABELS = { expense_categories: 'أنواع الصرف (سندات الصرف)', property_types: 'أنواع العقارات', place_types: 'أنواع المجمعات والمواقع', payment_methods: 'طرق الدفع' };
let DEFAULT_LISTS = null;
function customListDefs() {
  const out = {};
  for (const [k, label] of Object.entries(LIST_LABELS)) {
    let opts = null;
    try { opts = JSON.parse(S.settings['list_' + k] || 'null'); } catch { /* */ }
    out[k] = { label, options: Array.isArray(opts) && opts.length ? opts : DEFAULT_LISTS[k] };
  }
  return out;
}
function applyCustomLists() {
  if (!DEFAULT_LISTS) {
    DEFAULT_LISTS = {};
    for (const m of Object.values(S.modules)) for (const f of m.fields) if (f.listKey && !DEFAULT_LISTS[f.listKey]) DEFAULT_LISTS[f.listKey] = [...f.options];
  }
  const defs = customListDefs();
  for (const m of Object.values(S.modules)) for (const f of m.fields) if (f.listKey && defs[f.listKey]) {
    f.options = defs[f.listKey].options;
    if (!f.options.includes(f.default)) f.default = f.options[0];
  }
}

// ======================= العملات =======================
// يربط حقل العملة بسعر الصرف ويكتب التحويل تحت حقول المبالغ
function setupCurrency(form) {
  const curEl = form.elements.currency;
  const rateEl = form.elements.exchange_rate;
  if (!curEl || !rateEl) return;
  const rateBox = rateEl.closest('div');
  const moneyFields = Object.values(S.modules).flatMap((m) => m.fields).filter((f) => f.type === 'money').map((f) => f.name);
  const inputs = [...new Set(moneyFields)].map((n) => form.elements[n]).filter((el) => el && el.tagName === 'INPUT');
  for (const el of inputs) {
    if (!el.parentElement.querySelector('.conv-hint')) el.insertAdjacentHTML('afterend', '<div class="conv-hint"></div>');
  }
  const dateEl = ['pay_date', 'exp_date', 'sale_date', 'start_date', 'com_date'].map((n) => form.elements[n]).find(Boolean);
  const update = () => {
    const isUsd = curEl.value === 'دولار';
    rateBox.style.display = isUsd ? '' : 'none';
    for (const el of inputs) {
      const h = el.parentElement.querySelector('.conv-hint');
      h.textContent = isUsd && el.value ? `= ${money(toIQD(el.value, 'دولار', rateEl.value))}` : '';
    }
  };
  const fillRate = async () => {
    if (curEl.value !== 'دولار') return update();
    if (!rateEl.value) {
      try { const r = await api('/api/rate' + (dateEl && dateEl.value ? '?date=' + dateEl.value : '')); rateEl.value = r.rate; } catch { rateEl.value = S.rate || ''; }
    }
    update();
  };
  curEl.addEventListener('change', fillRate);
  if (dateEl) dateEl.addEventListener('change', () => { if (curEl.value === 'دولار' && !rateEl.disabled) { rateEl.value = ''; fillRate(); } });
  rateEl.addEventListener('input', update);
  inputs.forEach((el) => el.addEventListener('input', update));
  update();
}

// ======================= التفقيط (المبلغ بالحروف) =======================
function tafqit(n) {
  n = Math.floor(Math.abs(Number(n) || 0));
  if (n === 0) return 'صفر';
  const ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  const tens = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  const hundreds = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة'];
  const below1000 = (x) => {
    const parts = [];
    if (x >= 100) { parts.push(hundreds[Math.floor(x / 100)]); x %= 100; }
    if (x > 0) {
      if (x < 20) parts.push(ones[x]);
      else { const o = x % 10; parts.push(o ? `${ones[o]} و${tens[Math.floor(x / 10)]}` : tens[Math.floor(x / 10)]); }
    }
    return parts.join(' و');
  };
  const scales = [[1e9, 'مليار', 'ملياران', 'مليارات'], [1e6, 'مليون', 'مليونان', 'ملايين'], [1e3, 'ألف', 'ألفان', 'آلاف']];
  const out = [];
  for (const [v, one, two, many] of scales) {
    const k = Math.floor(n / v);
    if (k) {
      if (k === 1) out.push(one);
      else if (k === 2) out.push(two);
      else if (k <= 10) out.push(`${below1000(k)} ${many}`);
      else out.push(`${below1000(k)} ${one}`);
      n %= v;
    }
  }
  if (n) out.push(below1000(n));
  return out.join(' و');
}
const amountWords = (v, cur) => `${tafqit(v)} ${cur === 'دولار' ? 'دولار أمريكي' : 'دينار عراقي'} لا غير`;
const amountText = (v, cur) => cur === 'دولار' ? usd(v) : money(v);

// ======================= المستندات: عقد، فاتورة، وصل قبض، سند صرف =======================
async function getRec(mod, id) { if (!id) return {}; try { return await api(`/api/data/${mod}/${id}`); } catch { return {}; } }
function docHeader(no, date) {
  const s = S.settings;
  return `<div class="doc-head"><div style="display:flex;gap:12px;align-items:center"><img class="doc-logo" src="${window.LOGO_URL || '/logo.svg'}" alt=""><div><div class="co">${esc(s.company_name)}</div><div>${esc(s.company_address || '')}</div><div>${esc(s.company_phone || '')}</div></div></div>
    <div class="meta"><div>الرقم: <b>${esc(no)}</b></div><div>التاريخ: <b>${esc(date || today())}</b></div></div></div>`;
}
const convLine = (v, cur, rate) => cur === 'دولار' ? `<div class="muted" style="font-size:13px">سعر الصرف: 1$ = ${fmt(rate || S.rate)} د.ع — ما يعادل ${money(toIQD(v, cur, rate))}</div>` : '';

const partyBox = (label, x) => `<div class="box"><b>${label}:</b> ${esc(x.name || '')}${x.national_id ? ` — رقم الهوية: ${esc(x.national_id)}` : ''}${x.job ? ` — المهنة: ${esc(x.job)}` : ''}${x.address ? ` — العنوان: ${esc(x.address)}` : ''}${x.phone ? ` — الهاتف: ${esc(x.phone)}` : ''}</div>`;
const propBox = (label, p) => `<div class="box"><b>${label}:</b> ${esc(p.property_type || '')} ${esc(p.title || '')} ${p.code ? `(رمز ${esc(p.code)})` : ''} — ${esc([p.city, p.district, p.address].filter(Boolean).join(' - '))}${p.landmark ? ` — قرب ${esc(p.landmark)}` : ''}${p.building_no ? ` — عمارة ${esc(p.building_no)}` : ''}${p.unit_no ? ` — شقة ${esc(p.unit_no)}` : ''}${p.area_m2 ? ` — المساحة ${esc(p.area_m2)} م²` : ''}${p.rooms ? ` — ${esc(p.rooms)} غرف` : ''}${p.floor ? ` — الطابق ${esc(p.floor)}` : ''}</div>`;
function contractForm(c, p, o, cl, disc, place) {
  if (c.contract_lang === 'كوردي') return contractFormKu(c, p, o, cl, disc, place);
  const cur = c.currency; const type = c.contract_type || 'إيجار';
  const sale = type === 'بيع'; const rent = type === 'إيجار' || type === 'استثمار';
  const A = (v) => v ? `(${amountText(v, cur)}) (${amountWords(v, cur)})` : '';
  const P1 = sale ? 'الطرف الأول (البائع)' : rent ? 'الطرف الأول (المؤجر)' : 'الطرف الأول';
  const P2 = sale ? 'الطرف الثاني (المشتري)' : rent ? 'الطرف الثاني (المستأجر)' : 'الطرف الثاني';
  const n1 = esc(o.name || '—'); const n2 = esc(cl.name || '—');
  const city = esc(S.settings.contract_city || 'بغداد');
  const company = esc(S.settings.company_name || 'المكتب');
  const rate = cur === 'دولار' ? ` علماً أن سعر الصرف عند التحرير 1$ = ${fmt(c.exchange_rate || S.rate)} د.ع.` : '';
  const title = sale ? 'عقد البيع والشراء' : type === 'إيجار' ? 'عقد إيجار' : type === 'استثمار' ? 'عقد استثمار' : `عقد ${c.subject || ''}`.trim();
  const unitNo = [p.building_no, p.unit_no].filter(Boolean).join('-') || p.code || '';
  const project = [place.name, p.district, p.address].filter(Boolean).join(' / ');
  const fields = [
    [P1, n1 + (o.national_id ? ` — هوية: ${esc(o.national_id)}` : '') + (o.phone ? ` — ${esc(o.phone)}` : '')],
    [P2, n2 + (cl.national_id ? ` — هوية: ${esc(cl.national_id)}` : '') + (cl.phone ? ` — ${esc(cl.phone)}` : '')],
    ['نوع الملك', esc(p.property_type || '')],
    ['المشروع / المحلة', esc(project || p.city || '')],
    ['رقم العقار', esc(unitNo)],
    ['المساحة', p.area_m2 ? `${esc(p.area_m2)} م²` : ''],
    ['العنوان', esc([p.city, p.district].filter(Boolean).join(' - ') + (p.landmark ? ` — قرب ${p.landmark}` : ''))],
  ];
  if (cl.guarantor) fields.push(['الكفيل', esc(cl.guarantor) + (cl.guarantor_phone ? ` — ${esc(cl.guarantor_phone)}` : '')]);
  if (c.broker_name) fields.push(['المكتب الوسيط', esc(c.broker_name)]);
  let K = [];
  if (sale) {
    const rem = (Number(c.sale_price) || 0) - (Number(c.down_payment) || 0);
    K = [
      `يبيع الطرف الأول (${n1}) العقار الموصوف أعلاه إلى الطرف الثاني (${n2}) بثمن إجمالي قدره ${A(c.sale_price)} وفق الشروط الواردة في هذا العقد.${rate}`,
      `يقر الطرف الثاني (${n2}) بقبوله شراء العقار المذكور من الطرف الأول بالثمن المحدد في البند الأول، وبأنه عاين العقار معاينة نافية للجهالة.`,
      c.down_payment ? `دفع الطرف الثاني إلى الطرف الأول عند توقيع هذا العقد مقدمة قدرها ${A(c.down_payment)}.` : '',
      rem > 0 ? `يُدفع المبلغ المتبقي وقدره ${A(rem)} من الطرف الثاني إلى الطرف الأول بالطريقة التالية: ${esc(c.remaining_method || 'كاش')}.` : '',
      `يلتزم الطرف الأول بتسليم العقار المباع إلى الطرف الثاني${c.handover_date ? ` بتاريخ (${esc(c.handover_date)})` : ''} بعد استلام كامل مستحقاته، وإذا كان العقار قيد الإنشاء فيكون التسليم وفق موعد تسليم الجهة المنفذة.`,
      c.delay_penalty ? `إذا تأخر الطرف الأول عن تسليم العقار في الموعد المحدد يدفع للطرف الثاني غرامة تأخير قدرها ${A(c.delay_penalty)} عن كل يوم تأخير.` : '',
      `يتحمل الطرف الأول تسديد جميع الديون والأجور المترتبة على العقار من كهرباء وماء وخدمات لغاية تاريخ تسليمه إلى الطرف الثاني.`,
      c.breach_penalty ? `إذا تراجع أي من الطرفين عن هذا العقد أو أخل بأي من بنوده يلتزم الطرف المخالف بدفع تعويض قدره ${A(c.breach_penalty)} إلى الطرف المتضرر، دون الحاجة إلى إنذار أو مراجعة المحكمة، ويتحمل كذلك عمولة ${company} عن الطرفين.` : '',
      `رسوم ونفقات البيع ونقل الملكية والإفراز والتوحيد والتصحيح وضريبة العقار على الطرف الأول، ورسوم الكشف والتسجيل على الطرف الثاني، وفق القانون. وإذا لم يكن للعقار سند تسجيل دائم يتحمل كل طرف ما يخصه من نفقات نقل الملكية.`,
      `يلتزم الطرف الأول بعد توقيع هذا العقد بإصدار وكالة رسمية${c.lawyer_name ? ` للمحامي (${esc(c.lawyer_name)})${c.lawyer_phone ? ` رقم هاتفه (${esc(c.lawyer_phone)})` : ''}` : ''} لنقل وتسجيل العقار باسم الطرف الثاني في دائرة التسجيل العقاري.`,
      feesText(c, A) ? `أجور ${company} عن هذا البيع: ${feesText(c, A)}.` : c.commission ? `يلتزم الطرفان بدفع عمولة ${company} عن هذا البيع وقدرها ${A(c.commission)}.` : `يلتزم الطرفان بدفع عمولة ${company} عن هذا البيع حسب الاتفاق.`,
    ];
  } else if (rent) {
    K = [
      `أجّر الطرف الأول (${n1}) إلى الطرف الثاني (${n2}) العقار الموصوف أعلاه لغرض (${esc(c.purpose_of_use || 'السكن')}) ولا يجوز استعماله لغير هذا الغرض.`,
      `مدة العقد من (${esc(c.start_date || '')}) ولغاية (${esc(c.end_date || '')}).`,
      `بدل ${type === 'استثمار' ? 'الاستثمار' : 'الإيجار'} ${A(c.rent_amount)} يُدفع (${esc(c.payment_cycle || 'شهري')}) مقدماً.${rate}`,
      disc ? `يُطبق على العقد خصم: ${esc(disc.name)} (${esc(disc.value)}${disc.discount_type === 'نسبة مئوية' ? '%' : ''}).` : '',
      c.deposit ? `دفع الطرف الثاني تأمينات قدرها ${A(c.deposit)} تُعاد له عند انتهاء العقد بعد التأكد من سلامة العقار وتسديد جميع الأجور والفواتير.` : '',
      `يلتزم الطرف الثاني بالمحافظة على العقار واستعماله استعمال الشخص المعتاد، ولا يجوز له إجراء أي تغيير أو إضافة إلا بموافقة خطية من الطرف الأول.`,
      `لا يحق للطرف الثاني تأجير العقار أو جزء منه إلى الغير أو التنازل عنه دون موافقة خطية من الطرف الأول.`,
      `أجور الماء والكهرباء والمولدة والنظافة والخدمات طيلة مدة العقد على الطرف الثاني.`,
      `الصيانة البسيطة الناتجة عن الاستعمال على الطرف الثاني، والصيانة الأساسية للبناء على الطرف الأول.`,
      `عند انتهاء مدة العقد يلتزم الطرف الثاني بتسليم العقار بالحالة التي استلمه بها، ما لم يتفق الطرفان على التجديد بعقد جديد.`,
      `إذا تأخر الطرف الثاني عن دفع البدل في موعده يحق للطرف الأول المطالبة بفسخ العقد وفق القانون.`,
      feesText(c, A) ? `أجور ${company}: ${feesText(c, A)}.` : c.commission ? `عمولة ${company}: ${A(c.commission)}.` : '',
    ];
  } else {
    K = [
      c.subject ? `موضوع هذا العقد: (${esc(c.subject)}) ويخص العقار الموصوف أعلاه.` : '',
      c.contract_value ? `قيمة العقد ${A(c.contract_value)}.${rate}` : '',
      c.end_date_other ? `مدة العقد من (${esc(c.start_date || '')}) ولغاية (${esc(c.end_date_other)}).` : '',
      feesText(c, A) ? `أجور ${company}: ${feesText(c, A)}.` : c.commission ? `عمولة ${company}: ${A(c.commission)}.` : '',
    ];
  }
  K.push(...String(c.notes || '').split('\n').map((x) => x.trim()).filter(Boolean).map(esc));
  K.push(`في حال نشوء أي خلاف بشأن هذا العقد يُحل ودياً بين الطرفين، وإذا تعذر ذلك تختص محاكم ${city} بالنظر فيه ويطبق عليه القانون العراقي.`);
  K = K.filter(Boolean);
  K.push(`يتكون هذا العقد من (${K.length + 1}) بنداً، وحُرر بنسختين أصليتين متطابقتين، بيد كل طرف نسخة للعمل بموجبها، وتحفظ صورة منه لدى ${company}.`);
  const organizer = esc(refLabel('users', c.agent_id) || (S.user && (S.user.full_name || S.user.username)) || '');
  const head = `<div class="cf-head">
      <div><div class="cf-title">${esc(title)}</div><div class="cf-co"><img class="cf-logo" src="${window.LOGO_URL || '/logo.svg'}" alt=""><span>${company}</span></div></div>
      <table class="cf-meta"><tr><th>الفرع</th><td>${esc(branchOf(c).name || S.settings.company_branch || S.settings.company_address || S.settings.contract_city || '')}</td></tr>
        <tr><th>رقم العقد</th><td dir="ltr">${esc(c.contract_no || '')}</td></tr><tr><th>التاريخ</th><td>${esc(c.start_date || '')}</td></tr></table></div>`;
  const draft = ['مسودة', 'بانتظار موافقة الأسايش', 'مرفوض من الأسايش'].includes(c.status);
  const appr = c.asayish_no ? `<div class="cf-appr">موافقة الأسايش رقم (${esc(c.asayish_no)}) بتاريخ (${esc(c.asayish_date || '')})</div>` : '';
  return { no: c.contract_no, title: `${draft ? 'مسودة ' : ''}${title} ${c.contract_no || ''}`.trim(), html: `<div class="doc-page cform${draft ? ' draft' : ''}">${draft ? '<div class="cf-draft">مسودة — غير نافذة لحين موافقة الأسايش</div>' : ''}${head}${appr}
    <div class="cf-fields">${fields.map(([l, v]) => `<div class="cf-row"><b>${l}:</b><span>${v || ''}</span></div>`).join('')}</div>
    <div class="cf-sep"></div>
    <p><b>اتفق الطرفان وهما بكامل الأهلية المعتبرة شرعاً وقانوناً على البنود التالية:</b></p>
    <div class="cf-clauses">${K.map((x, i) => `<div class="cf-clause"><b>البند ${i + 1}:</b><div>${x}</div></div>`).join('')}</div>
    <div class="cf-signs"><div><div class="cf-box">${P1.replace(/ \(.*\)/, '')}</div><b>${n1}</b></div>
      <div><div class="cf-box">منظم العقد</div><b>${organizer}</b><div dir="ltr">${esc(S.settings.company_phone || '')}</div></div>
      <div><div class="cf-box">${P2.replace(/ \(.*\)/, '')}</div><b>${n2}</b></div></div>
    <div class="doc-foot">${company} — ${esc(S.settings.company_address || '')} — ${esc(S.settings.company_phone || '')}</div></div>` };
}

const DOC_BUILDERS = {
  async contract(id) {
    const c = await getRec('contracts', id);
    const [p, o, cl] = await Promise.all([getRec('properties', c.property_id), getRec('owners', c.owner_id), getRec('clients', c.client_id)]);
    const [disc, place] = await Promise.all([c.discount_id ? getRec('discounts', c.discount_id) : null, p.place_id ? getRec('places', p.place_id) : {}]);
    return contractForm(c, p, o, cl, disc, place);
  },

  async invoice(id, mod) {
    const r = await getRec(mod, id);
    const cur = r.currency;
    let rows = []; let party = {}; let no; let date; let total; let paid = null;
    if (mod === 'sales') {
      const [p, cl] = await Promise.all([getRec('properties', r.property_id), getRec('clients', r.client_id)]);
      party = cl; no = `INV-S${String(id).padStart(5, '0')}`; date = r.sale_date;
      rows = [[`بيع عقار: ${p.title || ''} ${p.code ? '(' + p.code + ')' : ''} — ${[p.city, p.district].filter(Boolean).join(' - ')}`, r.price]];
      if (r.discount_amount) rows.push(['خصم', -r.discount_amount]);
      total = r.final_price; paid = r.paid_amount || 0;
    } else {
      const [p, cl] = await Promise.all([getRec('properties', r.property_id), getRec('clients', r.client_id)]);
      let pays = [];
      try { pays = await api(`/api/data/payments?contract_id=${id}`); } catch { /* */ }
      party = cl; no = `INV-C${String(id).padStart(5, '0')}-${today().replace(/-/g, '').slice(0, 6)}`; date = today();
      const ct = r.contract_type || 'إيجار';
      const amt = ct === 'بيع' ? r.sale_price : ct === 'أخرى' ? r.contract_value : r.rent_amount;
      rows = [[ct === 'بيع' ? `ثمن بيع ${p.title || ''} — عقد ${r.contract_no}` : ct === 'أخرى' ? `${r.subject || 'عقد'} — ${p.title || ''} — عقد ${r.contract_no}` : `بدل ${ct} ${p.title || ''} — عقد ${r.contract_no} — دفعة ${r.payment_cycle || ''}`, amt]];
      total = amt;
      paid = pays.filter(ownMoney).filter((x) => ['بيع', 'أخرى'].includes(r.contract_type) || (x.pay_date && x.pay_date.slice(0, 7) === today().slice(0, 7))).reduce((a, x) => a + toIQD(x.amount, x.currency, x.exchange_rate), 0) / (cur === 'دولار' ? (r.exchange_rate || S.rate) : 1);
    }
    return { no, title: `فاتورة ${no}`, html: `<div class="doc-page">${docHeader(no, date)}
      <div class="doc-title">فاتورة<small>${mod === 'sales' || r.contract_type === 'بيع' ? 'بيع عقار' : (r.contract_type || 'إيجار')}</small></div>
      <div class="box"><b>إلى السيد/ة:</b> ${esc(party.name || '')}${party.phone ? ` — ${esc(party.phone)}` : ''}${party.address ? ` — ${esc(party.address)}` : ''}</div>
      <table class="dt"><thead><tr><th style="width:50px">#</th><th>البيان</th><th style="width:200px">المبلغ</th></tr></thead><tbody>
        ${rows.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x[0])}</td><td>${amountText(x[1], cur)}</td></tr>`).join('')}
        <tr><th colspan="2">المجموع</th><th>${amountText(total, cur)}</th></tr>
        ${paid !== null ? `<tr><td colspan="2">المدفوع</td><td>${amountText(paid, cur)}</td></tr><tr><th colspan="2">المتبقي</th><th>${amountText((total || 0) - (paid || 0), cur)}</th></tr>` : ''}
      </tbody></table>
      <p>المبلغ: ${amountWords(total, cur)}</p>${convLine(total, cur, r.exchange_rate)}
      <div class="doc-sign"><div>المحاسب</div><div>المستلم</div></div>
      <div class="doc-foot">شكراً لتعاملكم مع ${esc(S.settings.company_name || '')}</div></div>` };
  },

  async receipt(id) {
    const r = await getRec('payments', id);
    const [cl, c] = await Promise.all([getRec('clients', r.client_id), getRec('contracts', r.contract_id)]);
    let p = {};
    if (c.property_id) p = await getRec('properties', c.property_id);
    const from = cl.name || r.received_from || '';
    const forText = [r.pay_type && r.pay_type !== 'أخرى' ? r.pay_type : '', r.period, c.contract_no ? `عقد ${c.contract_type || 'إيجار'} رقم ${c.contract_no}${p.title ? ' — ' + p.title : ''}` : '', r.sale_id ? `عملية بيع رقم ${r.sale_id}` : ''].filter(Boolean).join(' — ');
    return { no: r.receipt_no, title: `وصل قبض ${r.receipt_no}`, html: `<div class="doc-page half">${docHeader(r.receipt_no, r.pay_date)}
      <div class="doc-title">وصل قبض</div>
      <p>استلمنا من السيد/ة: <b>${esc(from)}</b></p>
      <p>مبلغاً وقدره: <span class="amount-box">${amountText(r.amount, r.currency)}</span></p>
      <p>فقط: <b>${amountWords(r.amount, r.currency)}</b></p>${convLine(r.amount, r.currency, r.exchange_rate)}
      <p>وذلك عن: <b>${esc(forText || '—')}</b></p>
      <p>طريقة الدفع: ${esc(r.method || '')}</p>
      ${r.notes ? `<p>ملاحظات: ${esc(r.notes)}</p>` : ''}
      <div class="doc-sign"><div>المستلم</div><div>الدافع</div></div>
      <div class="doc-foot">${esc(S.settings.company_name || '')} — ${esc(S.settings.company_phone || '')}</div></div>` };
  },

  async voucher(id) {
    const r = await getRec('expenses', id);
    await lookup('users');
    const o = r.category === 'دفع للمالك' ? await getRec('owners', r.owner_id) : {};
    const to = r.paid_to || o.name || (r.user_id ? refLabel('users', r.user_id) : '') || '';
    const p = r.property_id && ['صيانة', 'إعلانات'].includes(r.category) ? await getRec('properties', r.property_id) : {};
    const c = r.contract_id && r.category === 'دفع للمالك' ? await getRec('contracts', r.contract_id) : {};
    const about = [r.description, r.period ? (r.category === 'رواتب' ? `راتب ${r.period}` : r.category === 'إيجار المكتب' ? `إيجار المكتب ${r.period}` : r.period) : '', c.contract_no ? `عقد ${c.contract_type || 'إيجار'} ${c.contract_no}` : '', p.title ? `العقار: ${p.title}` : '', r.category === 'صيانة' && r.charge_to ? `على حساب ${r.charge_to}` : ''].filter(Boolean).join(' — ');
    return { no: r.voucher_no, title: `سند صرف ${r.voucher_no}`, html: `<div class="doc-page half">${docHeader(r.voucher_no, r.exp_date)}
      <div class="doc-title">سند صرف<small>${esc(r.category || '')}</small></div>
      <p>صرفنا إلى السيد/ة: <b>${esc(to)}</b></p>
      <p>مبلغاً وقدره: <span class="amount-box">${amountText(r.amount, r.currency)}</span></p>
      <p>فقط: <b>${amountWords(r.amount, r.currency)}</b></p>${convLine(r.amount, r.currency, r.exchange_rate)}
      <p>وذلك عن: <b>${esc(about || r.category || '—')}</b></p>
      <p>طريقة الدفع: ${esc(r.method || '')}</p>
      <div class="doc-sign"><div>المحاسب</div><div>المدير</div><div>المستلم</div></div>
      <div class="doc-foot">${esc(S.settings.company_name || '')}</div></div>` };
  },
};

async function openDoc(type, mod, id) {
  let d;
  try { d = await DOC_BUILDERS[type](id, mod); } catch (e) { return toast('تعذر تجهيز المستند: ' + e.message, true); }
  const md = modal(d.title, `<div class="doc-toolbar">
      <button class="btn primary" id="docPrint">🖨️ طباعة</button>
      ${can('documents', 'create') ? '<button class="btn" id="docSave">💾 حفظ PDF بالبرنامج</button>' : ''}
      <button class="btn" id="docDown">⬇️ تنزيل PDF</button>
      <button class="btn" id="docWord">📝 تنزيل Word</button>
      <span class="muted" id="docMsg"></span></div>
    <div class="doc-scroll"><div id="docRender">${d.html}</div></div>`);
  // تصغير الورقة حتى تبين كاملة على شاشة الموبايل
  const fit = () => {
    const box = $('.doc-scroll', md.el); const r = $('#docRender', md.el); if (!box || !r) return;
    const k = Math.min(1, (box.clientWidth - 24) / 794);
    r.style.transform = k < 1 ? `scale(${k})` : ''; r.style.transformOrigin = 'top right';
    r.style.width = '794px'; r.style.marginRight = '0';
    box.style.height = k < 1 ? (r.firstElementChild.offsetHeight * k + 24) + 'px' : '';
  };
  setTimeout(fit, 0); window.addEventListener('resize', fit);
  $('#docPrint', md.el).onclick = () => printHtml(d.html);
  const mk = async () => { $('#docMsg', md.el).textContent = 'جاري تجهيز الـPDF...'; const b = await htmlToPdf($('#docRender .doc-page', md.el)); $('#docMsg', md.el).textContent = ''; return b; };
  if ($('#docSave', md.el)) $('#docSave', md.el).onclick = async () => {
    try {
      const blob = await mk();
      const fd = new FormData();
      fd.append('file', blob, d.title + '.pdf');
      fd.append('module', mod); fd.append('record_id', id); fd.append('doc_type', type); fd.append('doc_no', d.no || ''); fd.append('title', d.title);
      await api('/api/documents', { method: 'POST', body: fd });
      $('#docMsg', md.el).textContent = '✅ انحفظ بالمستندات';
      toast('تم حفظ الـPDF بالبرنامج');
    } catch (e) { $('#docMsg', md.el).textContent = e.message; }
  };
  $('#docWord', md.el).onclick = async () => { try { await saveFile(wordBlob(d.html), d.title + '.doc'); } catch (e) { $('#docMsg', md.el).textContent = e.message; } };
  $('#docDown', md.el).onclick = async () => { try { await saveFile(await mk(), d.title + '.pdf'); } catch (e) { $('#docMsg', md.el).textContent = e.message; } };
}

// نسخة Word قابلة للتعديل من نفس المستند
function wordBlob(html) {
  const body = html.replace(/<img[^>]*class="doc-logo"[^>]*>/g, '');
  const css = `body{font-family:Arial,Tahoma,sans-serif;font-size:14pt;line-height:1.7;direction:rtl}
    .doc-head{border-bottom:3px double #0f5c4d;padding-bottom:8px;margin-bottom:14px}.doc-head .co{font-size:18pt;font-weight:bold;color:#0f5c4d}
    .doc-head .meta{text-align:left}.doc-title{text-align:center;font-size:20pt;font-weight:bold;margin:8px 0 14px}.doc-title small{display:block;font-size:12pt;font-weight:normal;color:#555}
    .box{border:1px solid #999;padding:6px 10px;margin:8px 0}ol{list-style:none;padding:0;margin:0}li{margin-bottom:4px}
    table.dt{width:100%;border-collapse:collapse}table.dt th,table.dt td{border:1px solid #999;padding:5px 8px;text-align:right}
    .doc-sign div{display:inline-block;width:30%;text-align:center;border-top:1px solid #333;margin:40px 1% 0;padding-top:6px}
    .doc-foot{margin-top:24px;font-size:10pt;color:#666;text-align:center}
    .cf-title{font-size:20pt;font-weight:bold}.cf-meta{border-collapse:collapse}.cf-meta th,.cf-meta td{border:1px dotted #999;padding:3px 10px}.cf-row{border-bottom:1px dotted #999;padding:4px 0}.cf-clause{margin-bottom:6px}.cf-box{border:1px dotted #999;padding:3px}.cf-signs div{display:inline-block;width:30%;text-align:center;vertical-align:top;margin:30px 1% 0}.cf-logo{display:none}`;
  const doc = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>doc</title><style>${css}</style></head><body dir="rtl" lang="ar">${body}</body></html>`;
  return new Blob(['\ufeff', doc], { type: 'application/msword' });
}

function printHtml(html) {
  $('#printArea').innerHTML = html;
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); $('#printArea').innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(done, 1500);
}

let _h2p;
function loadHtml2pdf() {
  if (window.html2pdf) return Promise.resolve();
  if (!_h2p) _h2p = new Promise((res, rej) => { const s = document.createElement('script'); s.src = window.HTML2PDF_SRC; s.onload = res; s.onerror = () => rej(new Error('تعذر تحميل مكتبة PDF')); document.head.appendChild(s); });
  return _h2p;
}
async function htmlToPdf(el) {
  await loadHtml2pdf();
  return window.html2pdf().set({ margin: 0, image: { type: 'jpeg', quality: 0.95 }, html2canvas: { scale: 2, useCORS: true }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }, pagebreak: { mode: ['css', 'legacy'] } }).from(el).outputPdf('blob');
}
async function saveFile(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.style.display = 'none';
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
}

async function listSavedDocs(holder, mod, id) {
  let docs = [];
  try { docs = await api(`/api/documents?module=${mod}&record_id=${id}`); } catch { return; }
  holder.innerHTML = `<div class="section-title">🗂️ المستندات المحفوظة</div><div class="saved-docs">${docs.length ? docs.map((d) => `<div>📄 <a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.title || d.doc_no)}</a> <span class="muted" style="font-size:12px">${esc(d.created_at)} — ${esc(d.created_by_name || '')}</span></div>`).join('') : '<div class="muted">ماكو مستندات محفوظة بعد. اطبع العقد أو الفاتورة واضغط "حفظ PDF بالبرنامج".</div>'}</div>`;
}

async function renderDocuments(c) {
  $('#pageTitle').textContent = 'المستندات المحفوظة';
  const TYPES = { contract: 'عقد', invoice: 'فاتورة', receipt: 'وصل قبض', voucher: 'سند صرف', booking: 'وصل عربون', mandate: 'عقد تخويل', handover: 'محضر تسليم' };
  c.innerHTML = `<div class="toolbar"><select class="input" id="dt" style="max-width:200px"><option value="">كل الأنواع</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div><div id="dout"></div>`;
  const load = async () => {
    const docs = await api('/api/documents' + ($('#dt').value ? '?doc_type=' + $('#dt').value : ''));
    $('#dout').innerHTML = docs.length ? `<div class="table-wrap"><table><thead><tr><th>النوع</th><th>العنوان</th><th>الرقم</th><th>التاريخ</th><th>بواسطة</th><th class="actions"></th></tr></thead><tbody>
      ${docs.map((d) => `<tr><td>${esc(TYPES[d.doc_type] || d.doc_type || '')}</td><td><a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.title || '')}</a></td><td>${esc(d.doc_no || '')}</td><td>${esc(d.created_at)}</td><td>${esc(d.created_by_name || '')}</td>
        <td class="actions"><a class="btn sm" href="${esc(d.url)}" target="_blank" rel="noopener">فتح</a>${can('documents', 'delete') ? ` <button class="btn sm danger" data-ddel="${d.id}">حذف</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="table-wrap"><div class="empty">ماكو مستندات محفوظة بعد</div></div>';
    $$('[data-ddel]', c).forEach((b) => b.onclick = async () => { if (!(await confirmBox('حذف هذا المستند؟'))) return; await api('/api/documents/' + b.dataset.ddel, { method: 'DELETE' }); load(); });
  };
  $('#dt').onchange = load;
  load();
}

// ======================= الحسابات والمطابقة =======================
const CYCLE_MONTHS = { 'شهري': 1, 'كل 3 أشهر': 3, 'كل 6 أشهر': 6, 'سنوي': 12, 'دفعة واحدة': 0 };
function addMonths(dateStr, m) { const d = new Date(dateStr + 'T00:00:00'); d.setMonth(d.getMonth() + m); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
// استحقاقات العقد لغاية تاريخ معين
function contractDues(c, upto = today()) {
  const out = [];
  if (!c.start_date || ['ملغي', 'مسودة', 'بانتظار موافقة الأسايش', 'مرفوض من الأسايش'].includes(c.status)) return out;
  const ct = c.contract_type || 'إيجار';
  if (ct === 'بيع' || ct === 'أخرى') {
    const v = ct === 'بيع' ? c.sale_price : c.contract_value;
    if (v && c.start_date <= upto) out.push({ date: c.start_date, desc: `${ct === 'بيع' ? 'ثمن بيع' : (c.subject || 'قيمة عقد')} — عقد ${c.contract_no}`, amount: v, currency: c.currency, iqd: toIQD(v, c.currency, c.exchange_rate) });
    return out;
  }
  if (!c.rent_amount) return out;
  const step = CYCLE_MONTHS[c.payment_cycle] ?? 1;
  let d = c.start_date; let i = 1;
  while (d <= upto && (!c.end_date || d < c.end_date)) {
    out.push({ date: d, desc: `استحقاق إيجار ${i} — عقد ${c.contract_no}`, amount: c.rent_amount, currency: c.currency, iqd: toIQD(c.rent_amount, c.currency, c.exchange_rate) });
    if (!step) break;
    d = addMonths(c.start_date, step * i); i++;
  }
  return out;
}
async function safeList(mod, qs = '') { try { return can(mod, 'view') ? await api(`/api/data/${mod}${qs}`) : []; } catch { return []; } }
const origAmt = (x) => x.currency === 'دولار' ? ` (${usd(x.amount)})` : '';
function ledgerTable(lines, debitLabel, creditLabel) {
  let bal = 0;
  const rows = lines.sort((a, b) => (a.date || '').localeCompare(b.date || '')).map((l) => {
    bal += (l.debit || 0) - (l.credit || 0);
    const docAttr = l.doc ? ` data-dt="${l.doc[0]}" data-dm="${l.doc[1]}" data-di="${l.doc[2]}" style="cursor:pointer" title="اضغط حتى يفتح المستند ويطبع"` : '';
    return `<tr${docAttr}><td>${esc(l.date || '')}</td><td>${l.doc ? '🖨️ ' : ''}${esc(l.desc)}</td><td>${l.debit ? money(l.debit) : ''}</td><td>${l.credit ? money(l.credit) : ''}</td><td><b>${money(bal)}</b></td></tr>`;
  }).join('');
  const td = lines.reduce((a, l) => a + (l.debit || 0), 0); const tc = lines.reduce((a, l) => a + (l.credit || 0), 0);
  return { html: lines.length ? `<div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>البيان</th><th>${debitLabel}</th><th>${creditLabel}</th><th>الرصيد</th></tr></thead><tbody>${rows}
    <tr><th></th><th>المجموع</th><th>${money(td)}</th><th>${money(tc)}</th><th>${money(td - tc)}</th></tr></tbody></table></div>` : '<div class="table-wrap"><div class="empty">ماكو حركات</div></div>', td, tc, bal: td - tc };
}

async function renderAccounts(c, tab = 'cash') {
  $('#pageTitle').textContent = 'الحسابات والمطابقة';
  const tabs = { cash: 'الصندوق', reconcile: 'المطابقة والمتأخرات', client: 'كشف حساب عميل', owner: 'كشف حساب مالك' };
  c.innerHTML = `<div class="tabs">${Object.entries(tabs).map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'active' : ''}">${l}</button>`).join('')}</div><div id="aout"><div class="empty">جاري الحساب...</div></div>`;
  $$('[data-tab]', c).forEach((b) => b.onclick = () => renderAccounts(c, b.dataset.tab));
  const out = $('#aout');
  const [payments, expenses, contracts, sales, commissions, clients, owners, properties] = await Promise.all(
    ['payments', 'expenses', 'contracts', 'sales', 'commissions', 'clients', 'owners', 'properties'].map((m) => safeList(m)));
  if (window.RV_SERVER) Object.assign(DB.t, { payments, expenses, contracts, sales, commissions, clients, owners, properties });
  const st = (l, v, cls = 'gold') => `<div class="stat ${cls}"><div class="label">${l}</div><div class="value">${v}</div></div>`;

  if (tab === 'cash') {
    const y = new Date().getFullYear();
    out.innerHTML = `<div class="toolbar"><label>من</label><input type="date" class="input" id="af" value="${y}-01-01" style="max-width:170px"><label>إلى</label><input type="date" class="input" id="at" value="${today()}" style="max-width:170px"><button class="btn primary" id="ago">عرض</button></div><div id="cash"></div>`;
    const draw = () => {
      const f = $('#af').value; const t = $('#at').value;
      const inR = payments.filter((p) => p.pay_date >= f && p.pay_date <= t);
      const outR = expenses.filter((p) => p.exp_date >= f && p.exp_date <= t);
      const byCur = (arr, cur) => arr.filter((x) => (x.currency || 'دينار') === cur).reduce((a, x) => a + (x.amount || 0), 0);
      const bk = bookingCash(f, t);
      const lines = [
        ...bk.lines,
        ...inR.map((p) => ({ doc: ['receipt', 'payments', p.id], date: p.pay_date, desc: `قبض ${p.receipt_no || ''} — ${p.period || refLabel('clients', p.client_id) || p.received_from || ''}${origAmt(p)}`, debit: toIQD(p.amount, p.currency, p.exchange_rate) })),
        ...outR.map((p) => ({ doc: ['voucher', 'expenses', p.id], date: p.exp_date, desc: `صرف ${p.voucher_no || ''} — ${p.category || ''} ${p.paid_to || ''}${origAmt(p)}`, credit: toIQD(p.amount, p.currency, p.exchange_rate) })),
      ];
      const L = ledgerTable(lines, 'قبض (داخل)', 'صرف (طالع)');
      $('#cash').innerHTML = `<div class="grid stats">
        ${st('مجموع المقبوض (بالدينار)', money(L.td))}${st('مجموع المصروف (بالدينار)', money(L.tc))}${st('رصيد الصندوق (بالدينار)', money(L.bal), '')}
        ${st('صافي الدينار النقدي', money(byCur(inR, 'دينار') - byCur(outR, 'دينار') + bk.iqd), '')}${st('صافي الدولار النقدي', usd(byCur(inR, 'دولار') - byCur(outR, 'دولار') + bk.usd), '')}${st('تأمينات محفوظة للمستأجرين', money(heldTotal()), '')}
      </div>${L.html}`;
    };
    await Promise.all(['clients'].map((r) => lookup(r)));
    $('#ago').onclick = draw; draw();
  }

  if (tab === 'reconcile') {
    const t = today();
    const cRows = contracts.filter((x) => x.status !== 'ملغي' && !linkedSale(x.id)).map((x) => {
      const due = contractDues(x, t).reduce((a, d) => a + d.iqd, 0);
      const paid = payments.filter((p) => p.contract_id === x.id && ownMoney(p)).reduce((a, p) => a + payIqd(p), 0);
      const cl = clients.find((k) => k.id === x.client_id) || {};
      return { x, cl, due, paid, rem: due - paid };
    });
    const sRows = sales.filter((x) => x.status !== 'ملغي').map((x) => {
      const total = toIQD(x.final_price, x.currency, x.exchange_rate);
      const paid = toIQD(x.paid_amount, x.currency, x.exchange_rate);
      return { x, cl: clients.find((k) => k.id === x.client_id) || {}, total, paid, rem: total - paid };
    });
    const comDue = commissions.filter((k) => k.paid === 'غير مستلمة').reduce((a, k) => a + toIQD(k.amount, k.currency, k.exchange_rate), 0);
    const arrears = cRows.filter((r) => r.rem > 0.5);
    const badge = (v) => v > 0.5 ? `<span class="badge danger">${money(v)}</span>` : v < -0.5 ? `<span class="badge info">مقدم ${money(-v)}</span>` : '<span class="badge ok">مسدد</span>';
    out.innerHTML = `<div class="grid stats">
      ${st('متأخرات الإيجار', money(arrears.reduce((a, r) => a + r.rem, 0)))}${st('عقود عليها متأخرات', arrears.length, '')}
      ${st('متبقي على المشترين', money(sRows.reduce((a, r) => a + Math.max(0, r.rem), 0)))}${st('عمولات لم تُستلم', money(comDue))}
    </div>
    <div class="card"><h3>العقود: المستحق لغاية اليوم مقابل المدفوع</h3>${cRows.length ? `<div class="table-wrap"><table><thead><tr><th>العقد</th><th>المستأجر</th><th>الهاتف</th><th>المستحق لغاية اليوم</th><th>المدفوع</th><th>الفرق</th></tr></thead><tbody>
      ${cRows.map((r) => `<tr data-c="${r.x.id}"><td>${esc(r.x.contract_no)}</td><td>${esc(r.cl.name || '')}</td><td>${esc(r.cl.phone || '')}</td><td>${money(r.due)}</td><td>${money(r.paid)}</td><td>${badge(r.rem)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">ماكو عقود</div>'}</div>
    <div class="card"><h3>المبيعات: السعر النهائي مقابل المدفوع</h3>${sRows.length ? `<div class="table-wrap"><table><thead><tr><th>البيع</th><th>المشتري</th><th>السعر النهائي</th><th>المدفوع</th><th>المتبقي</th></tr></thead><tbody>
      ${sRows.map((r) => `<tr><td>#${r.x.id}</td><td>${esc(r.cl.name || '')}</td><td>${money(r.total)}</td><td>${money(r.paid)}</td><td>${badge(r.rem)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">ماكو مبيعات</div>'}</div>
    <p class="muted" style="font-size:13px">كل المبالغ محولة للدينار حسب سعر الصرف المسجل بكل حركة. المستحق يُحسب من تاريخ بداية العقد ودورة الدفع.</p>`;
    $$('tr[data-c]', out).forEach((tr) => tr.onclick = () => openRecord('contracts', Number(tr.dataset.c)));
  }

  if (tab === 'client' || tab === 'owner') {
    const list = tab === 'client' ? clients : owners;
    out.innerHTML = `<div class="toolbar"><select class="input" id="who" style="max-width:320px"><option value="">— اختر ${tab === 'client' ? 'العميل' : 'المالك'} —</option>${list.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></div><div id="stmt"><div class="empty">اختر من القائمة حتى يطلع كشف الحساب</div></div>`;
    $('#who').onchange = () => {
      const id = Number($('#who').value); if (!id) return;
      let L; let summary = '';
      if (tab === 'client') {
        const lines = [];
        for (const k of contracts.filter((x) => x.client_id === id && !linkedSale(x.id))) for (const d of contractDues(k)) lines.push({ date: d.date, desc: d.desc + (d.currency === 'دولار' ? ` (${usd(d.amount)})` : ''), debit: d.iqd });
        for (const s of sales.filter((x) => x.client_id === id && x.status !== 'ملغي')) lines.push({ doc: ['invoice', 'sales', s.id], date: s.sale_date, desc: `شراء عقار — بيع #${s.id}`, debit: toIQD(s.final_price, s.currency, s.exchange_rate) });
        const myContracts = contracts.filter((x) => x.client_id === id).map((x) => x.id); const mySales = sales.filter((x) => x.client_id === id).map((x) => x.id);
        for (const p of payments.filter((x) => ownMoney(x) && (x.client_id === id || myContracts.includes(x.contract_id) || mySales.includes(x.sale_id)))) lines.push({ doc: ['receipt', 'payments', p.id], date: p.pay_date, desc: `دفعة — وصل ${p.receipt_no || ''} ${p.period || ''}${origAmt(p)}`, credit: payIqd(p) });
        L = ledgerTable(lines, 'عليه (مستحق)', 'دفع');
        summary = `${st('مجموع المستحق', money(L.td))}${st('مجموع المدفوع', money(L.tc))}${st(L.bal > 0 ? 'باقي عليه' : 'رصيد له', money(Math.abs(L.bal)), '')}${st('تأمينات محفوظة عدنا', money(myContracts.reduce((a, k) => a + depHeld(k), 0)), '')}`;
      } else {
        const lines = ownerLines(id);
        L = ledgerTable(lines, 'له (مقبوض لحسابه)', 'خُصم / دُفع له');
        summary = `${st('مقبوض لحسابه', money(L.td))}${st('عمولات ومدفوعات له', money(L.tc))}${st(L.bal >= 0 ? 'باقي له عند الشركة' : 'عليه للشركة', money(Math.abs(L.bal)), '')}`;
      }
      $('#stmt').innerHTML = `<div class="grid stats">${summary}</div>${L.html}<p class="muted" style="font-size:13px">المبالغ بالدينار بعد التحويل حسب سعر صرف كل حركة.</p>`;
    };
  }
}

document.addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-dt]');
  if (tr) openDoc(tr.dataset.dt, tr.dataset.dm, Number(tr.dataset.di));
});

// ======================= خرائط كوكل =======================
let _gmaps;
const useGoogle = () => !!(S.settings.google_maps_key || '').trim();
function loadGoogle() {
  if (window.google && window.google.maps) return Promise.resolve();
  if (!_gmaps) _gmaps = new Promise((res, rej) => {
    window.__gmapsReady = res;
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(S.settings.google_maps_key.trim())}&language=ar&region=IQ&libraries=places&callback=__gmapsReady`;
    s.onerror = () => { _gmaps = null; rej(new Error('تعذر تحميل خرائط كوكل، تأكد من المفتاح والإنترنت')); };
    document.head.appendChild(s);
  });
  return _gmaps;
}
const placeIcon = () => ({ path: 'M -7,-7 7,-7 7,7 -7,7 z', fillColor: '#7b3fbf', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2, scale: 1 });
const dotIcon = (color) => ({ path: google.maps.SymbolPath.CIRCLE, scale: 9, fillColor: color, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 });

async function googlePicker(root, form, hidden, readonly, showLine) {
  await loadGoogle();
  const cur = parseLoc(hidden.value);
  const center = cur || defaultCenter();
  const map = new google.maps.Map($('#pickMap', root), { center: { lat: center[0], lng: center[1] }, zoom: cur ? 16 : 6, mapTypeControl: true, streetViewControl: false, gestureHandling: 'greedy' });
  let marker = cur ? new google.maps.Marker({ position: { lat: cur[0], lng: cur[1] }, map }) : null;
  // المجمعات المسجلة تطلع كمربعات بنفسجية
  try {
    for (const pl of await safeList('places')) {
      const ll = parseLoc(pl.location);
      if (ll) new google.maps.Marker({ position: { lat: ll[0], lng: ll[1] }, map, icon: placeIcon(), title: pl.name });
    }
  } catch { /* */ }
  showLine(cur);
  if (readonly) return;
  const geocoder = new google.maps.Geocoder();
  const place = (lat, lng, fill = true) => {
    const ll = [lat, lng];
    if (marker) marker.setPosition({ lat, lng }); else marker = new google.maps.Marker({ position: { lat, lng }, map });
    hidden.value = `${lat.toFixed(6)},${lng.toFixed(6)}`;
    showLine(ll, () => { if (marker) { marker.setMap(null); marker = null; } });
    if (!fill) return;
    geocoder.geocode({ location: { lat, lng }, language: 'ar' }, (res, status) => {
      if (status !== 'OK' || !res[0]) return;
      const get = (...types) => { for (const r of res) for (const c of r.address_components) if (types.some((t) => c.types.includes(t))) return c.long_name; return ''; };
      const city = get('locality', 'administrative_area_level_2', 'administrative_area_level_1');
      const district = get('sublocality_level_1', 'sublocality', 'neighborhood');
      if (form.elements.city && !form.elements.city.value && city) form.elements.city.value = city;
      if (form.elements.district && !form.elements.district.value && district) form.elements.district.value = district;
      if (form.elements.address && !form.elements.address.value) form.elements.address.value = res[0].formatted_address;
    });
  };
  map.addListener('click', (e) => place(e.latLng.lat(), e.latLng.lng()));
  const input = $('#mapQ', root);
  const ac = new google.maps.places.Autocomplete(input, { componentRestrictions: { country: 'iq' }, fields: ['geometry', 'name'] });
  ac.addListener('place_changed', () => {
    const p = ac.getPlace();
    if (!p.geometry) return;
    map.setCenter(p.geometry.location); map.setZoom(17);
    place(p.geometry.location.lat(), p.geometry.location.lng());
  });
  $('#mapQBtn', root).style.display = 'none';
}

async function googleBigMap(c, rows, places) {
  await loadGoogle();
  const el = $('#bigMap');
  const ctr = defaultCenter();
  const map = new google.maps.Map(el, { center: { lat: ctr[0], lng: ctr[1] }, zoom: 6, gestureHandling: 'greedy' });
  const info = new google.maps.InfoWindow();
  const colors = { 'متاح': '#1e8e4e', 'مؤجر': '#1d5fbf', 'مباع': '#c0392b', 'محجوز': '#e08e0b' };
  let markers = [];
  const draw = () => {
    markers.forEach((m) => m.setMap(null)); markers = [];
    const f = $('#mf').value; const bounds = new google.maps.LatLngBounds(); let n = 0;
    for (const r of rows) {
      const ll = parseLoc(r.location); if (!ll || (f && r.status !== f)) continue;
      const m = new google.maps.Marker({ position: { lat: ll[0], lng: ll[1] }, map, icon: dotIcon(colors[r.status] || '#666'), title: r.title });
      m.addListener('click', () => {
        info.setContent(`<div dir="rtl" style="font-family:inherit"><b>${esc(r.title)}</b><br>${esc(r.property_type || '')} · ${esc(r.status || '')}<br>${esc([r.city, r.district].filter(Boolean).join(' - '))}<br><a href="#" id="gOpen">التفاصيل</a></div>`);
        info.open(map, m);
        google.maps.event.addListenerOnce(info, 'domready', () => { const a = document.getElementById('gOpen'); if (a) a.onclick = (ev) => { ev.preventDefault(); openRecord('properties', r.id); }; });
      });
      markers.push(m); bounds.extend(m.getPosition()); n++;
    }
    for (const pl of places) {
      const ll = parseLoc(pl.location); if (!ll) continue;
      const m = new google.maps.Marker({ position: { lat: ll[0], lng: ll[1] }, map, icon: placeIcon(), title: pl.name, label: { text: pl.name, color: '#4a1f80', fontSize: '12px', fontWeight: '700', className: 'gm-label' } });
      markers.push(m); bounds.extend(m.getPosition());
    }
    $('#mapCount').textContent = `${n} عقار على الخريطة`;
    if (markers.length) map.fitBounds(bounds);
  };
  $('#mf').onchange = draw;
  draw();
}

boot();
