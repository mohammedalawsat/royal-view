// ======================= المتابعة، التجديد، الطلبات، العربون، أجور المكتب =======================
const LIVE = ['ساري', 'مكتمل', 'منتهي', 'مجدد'];
const DEAD = ['ملغي', 'مرفوض من الأسايش'];
const isRent = (c) => ['إيجار', 'استثمار'].includes(c.contract_type || 'إيجار');
const byId = (mod, id) => DB.t[mod].find((x) => x.id === id);
// التأمينات وأجور المكتب مو من الإيجار ولا من فلوس المالك
const ownMoney = (p) => !['تأمينات', 'أجور مكتب'].includes(p.pay_type);
const isRentPay = (p) => ownMoney(p) && !p.sale_id && !['ثمن بيع', 'أخرى'].includes(p.pay_type) && !(p.contract_id && (byId('contracts', p.contract_id) || {}).contract_type === 'بيع');
const linkedSale = (cid) => cid ? DB.t.sales.find((s) => s.contract_id === cid && s.status !== 'ملغي') : undefined;
// دفعة بنفس عملة العقد تنحسب بسعر صرف العقد، حتى تغير الدولار ما يطلع دين وهمي
function payIqd(p) {
  const c = (p.contract_id && byId('contracts', p.contract_id)) || (p.sale_id && byId('sales', p.sale_id)) || {};
  return toIQD(p.amount, p.currency, c.currency === p.currency && c.exchange_rate ? c.exchange_rate : p.exchange_rate);
}
const inCur = (p, base) => (p.currency || 'دينار') === (base.currency || 'دينار') ? Number(p.amount) || 0 : base.currency === 'دولار' ? toIQD(p.amount, p.currency, p.exchange_rate) / (Number(base.exchange_rate) || rateFor()) : toIQD(p.amount, p.currency, p.exchange_rate);
const normAr = (v) => String(v ?? '').toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/[ىی]/g, 'ي').replace(/ک/g, 'ك').replace(/[\u064B-\u0652ـ]/g, '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
function refText(ref, id) {
  if (id == null) return '';
  if (ref === 'users') return (DB.users.find((x) => x.id === id) || {}).full_name || '';
  const r = DB.t[ref] && byId(ref, id); if (!r) return '';
  return ['name', 'phone', 'phone2', 'code', 'title', 'building_no', 'unit_no', 'contract_no'].map((k) => r[k] || '').join(' ');
}

// ---- أجور المكتب من كل طرف ----
const FEE_KEYS = ['owner_fee', 'owner_fee_disc', 'client_fee', 'client_fee_disc'];
const hasFees = (c) => c.owner_fee != null || c.client_fee != null;
const netFee = (c, side) => Math.max(0, (Number(c[side + '_fee']) || 0) - (Number(c[side + '_fee_disc']) || 0));
function plusFees(rec, ex) {
  const m = { ...ex, ...rec };
  if (hasFees(m)) rec.commission = netFee(m, 'owner') + netFee(m, 'client');
  else if (hasFees(ex)) rec.commission = null;
}
function feesText(c, A) {
  if (!hasFees(c)) return '';
  const o = netFee(c, 'owner'); const k = netFee(c, 'client');
  return [o ? `على الطرف الأول ${A(o)}` : '', k ? `على الطرف الثاني ${A(k)}` : ''].filter(Boolean).join('، ');
}

// ---- التأمينات ----
const depIn = (cid) => DB.t.payments.filter((p) => p.contract_id === cid && p.pay_type === 'تأمينات').reduce((a, p) => a + payIqd(p), 0);
const depOut = (cid) => DB.t.expenses.filter((p) => p.contract_id === cid && p.category === 'إرجاع تأمينات').reduce((a, p) => a + payIqd(p), 0);
const depHeld = (cid) => depIn(cid) - depOut(cid);
const heldTotal = () => DB.t.contracts.reduce((a, c) => a + depHeld(c.id), 0);
// تأمينات العقد القديم تبقى محسوبة للعقد المجدد
function chainHeld(c) { let t = 0; const seen = new Set(); while (c && !seen.has(c.id)) { seen.add(c.id); t += depHeld(c.id); c = c.renewed_from ? byId('contracts', c.renewed_from) : null; } return t; }

// ---- التجديد ----
const childOf = (id) => DB.t.contracts.find((c) => c.renewed_from === id && !DEAD.includes(c.status));
const canRenew = (c) => isRent(c) && ['ساري', 'منتهي'].includes(c.status) && !!c.end_date && !childOf(c.id);
const needsRenew = (c) => canRenew(c) && daysBetween(c.end_date, todayStr()) <= (Number(DB.settings.alert_days) || 30);
const shiftDay = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
function renewContract(id) {
  const c = byId('contracts', id); if (!c) return;
  if (childOf(id)) return toast('هذا العقد مجدد مسبقاً', true);
  const start = shiftDay(c.end_date, 1); const p = { renewed_from: id, start_date: start, end_date: shiftDay(addMonths(start, 12), -1), status: 'مسودة' };
  for (const k of ['contract_type', 'property_id', 'owner_id', 'client_id', 'currency', 'rent_amount', 'payment_cycle', 'deposit', 'agent_id', 'purpose_of_use', 'notes', 'contract_lang', 'branch_id', ...FEE_KEYS]) if (c[k] != null) p[k] = c[k];
  $('#modals').innerHTML = '';
  openForm('contracts', null, () => route(), p);
}

// ---- منع التكرار والتداخل ----
function guard(mod, r, id, ex) {
  const e = []; const T = DB.t;
  const changed = (...ks) => !ex || ks.some((k) => (ex[k] ?? null) !== (r[k] ?? null));
  if (mod === 'contracts' && !DEAD.includes(r.status) && changed('property_id', 'start_date', 'end_date', 'status', 'contract_type', 'client_id')) {
    if (isRent(r) && ['مسودة', 'بانتظار موافقة الأسايش', 'ساري'].includes(r.status)) {
      if (r.end_date && r.start_date && r.end_date < r.start_date) e.push('تاريخ الانتهاء قبل تاريخ البداية');
      const o = T.contracts.find((c) => c.id !== id && c.property_id === r.property_id && isRent(c) && ['ساري', 'مجدد', 'بانتظار موافقة الأسايش'].includes(c.status) && c.start_date <= r.end_date && (c.end_date || '9999') >= r.start_date);
      if (o) e.push(`العقار مؤجر بنفس الفترة بالعقد ${o.contract_no} (${o.start_date} - ${o.end_date})`);
      const sold = T.sales.find((s) => s.property_id === r.property_id && s.status === 'مكتمل' && s.sale_date <= r.start_date && s.client_id && !(r.owner_id && r.owner_id !== s.owner_id));
      if (sold) e.push('هذا العقار مباع. إذا المالك الجديد يريد يأجره، غيّر المالك بسجل العقار وبالعقد');
    }
    if (r.contract_type === 'بيع') {
      const o = T.contracts.find((c) => c.id !== id && c.property_id === r.property_id && c.contract_type === 'بيع' && c.owner_id === r.owner_id && !DEAD.includes(c.status));
      if (o) e.push(`العقار عليه عقد بيع ثاني: ${o.contract_no}`);
      const s = T.sales.find((x) => x.property_id === r.property_id && x.status !== 'ملغي' && !x.contract_id && x.client_id !== r.client_id && x.owner_id === r.owner_id);
      if (s) e.push(`العقار مسجل مباع لمشتري ثاني بعملية بيع #${s.id}`);
    }
  }
  if (mod === 'sales' && r.status !== 'ملغي' && changed('property_id', 'status', 'owner_id')) {
    const o = T.sales.find((x) => x.id !== id && x.property_id === r.property_id && x.status !== 'ملغي' && x.owner_id === r.owner_id);
    if (o) e.push(`هذا البيع مسجل مسبقاً بعملية بيع #${o.id}. عقد البيع النهائي يسجلها تلقائياً`);
  }
  if (mod === 'mandates' && r.status === 'ساري') {
    if (r.end_date < r.start_date) e.push('تاريخ الانتهاء قبل تاريخ البداية');
    const o = T.mandates.find((a) => a.id !== id && a.status === 'ساري' && a.property_id === r.property_id && a.purpose === r.purpose);
    if (o && changed('property_id', 'purpose', 'status')) e.push(`العقار عليه تخويل ساري: ${o.mandate_no}`);
  }
  if (mod === 'bookings') {
    const p = byId('properties', r.property_id);
    if (r.status === 'محجوز' && changed('property_id', 'status')) {
      if (p && p.status === 'مباع') e.push('هذا العقار مباع');
      const o = T.bookings.find((b) => b.id !== id && b.property_id === r.property_id && b.status === 'محجوز');
      if (o) e.push(`العقار محجوز بوصل عربون ${o.booking_no}`);
    }
    if (ex && ex.status === 'تحول لعقد' && changed('status', 'amount', 'currency', 'exchange_rate', 'contract_id', 'property_id', 'pay_date')) e.push('هذا العربون تحول لعقد وانكتب بيه وصل قبض، ما يتغير');
  }
  return e;
}
function freeProperty(pid, was) {
  const p = byId('properties', pid); if (!p || !was.includes(p.status)) return;
  const act = DB.t.contracts.some((c) => c.property_id === pid && c.status === 'ساري');
  if (!act) p.status = DB.t.bookings.some((b) => b.property_id === pid && b.status === 'محجوز') ? 'محجوز' : 'متاح';
}
function cancelContract(c) {
  const s = linkedSale(c.id); if (s) s.status = 'ملغي';
  const old = c.renewed_from && byId('contracts', c.renewed_from);
  if (old && old.status === 'مجدد' && !childOf(old.id)) old.status = old.end_date < todayStr() ? 'منتهي' : 'ساري';
  DB.t.commissions = DB.t.commissions.filter((k) => !(k.contract_id === c.id && k.paid === 'غير مستلمة' && k.notes === 'سُجلت تلقائياً'));
  freeProperty(c.property_id, c.contract_type === 'بيع' ? ['مباع'] : isRent(c) ? ['مؤجر'] : []);
}
function paymentTouched(p, force) {
  syncSalePaid(p.sale_id, force); const s = linkedSale(p.contract_id); if (s && s.id !== p.sale_id) syncSalePaid(s.id, force);
  // وصل "أجور مكتب" يسدد أجور نفس العقد للطرف الثاني
  if (!force && p.pay_type === 'أجور مكتب' && p.contract_id) {
    const got = DB.t.payments.filter((x) => x.contract_id === p.contract_id && x.pay_type === 'أجور مكتب');
    const k = DB.t.commissions.find((x) => x.contract_id === p.contract_id && x.party === 'العميل' && x.paid !== 'مستلمة');
    if (k && got.reduce((a, x) => a + inCur(x, k), 0) >= k.amount - 0.5) { k.paid = 'مستلمة'; k.received_date = p.pay_date; }
  }
}
function bookingTouched(u, b) {
  const p = byId('properties', b.property_id);
  if (b.status === 'محجوز') { if (p && p.status === 'متاح') p.status = 'محجوز'; return; }
  if (b.status === 'تحول لعقد' && b.contract_id && !DB.t.payments.some((x) => x.booking_id === b.id)) {
    const c = byId('contracts', b.contract_id) || {};
    const r = { pay_date: b.pay_date, pay_type: 'مقدمة', client_id: c.client_id ?? null, received_from: b.client_name, contract_id: b.contract_id, currency: b.currency, exchange_rate: b.exchange_rate ?? null, amount: b.amount, period: `عربون ${b.booking_no}`, method: b.method, booking_id: b.id, created_at: nowStamp(), created_by: u.id };
    autoNumber('payments', r); r.id = nextId('payments'); DB.t.payments.push(r); paymentTouched(r);
  }
  if (b.status !== 'تحول لعقد') freeProperty(b.property_id, ['محجوز']);
}
function afterDelete(mod, old) {
  if (mod === 'sales') { DB.t.commissions = DB.t.commissions.filter((k) => !(k.sale_id === old.id && k.paid !== 'مستلمة' && k.notes === 'سُجلت تلقائياً')); if (old.status === 'مكتمل') freeProperty(old.property_id, ['مباع']); }
  if (mod === 'payments') paymentTouched(old, true);
  if (mod === 'contracts') cancelContract(old);
  if (mod === 'bookings') freeProperty(old.property_id, ['محجوز']);
}
function bookingCash(f, t) {
  const lines = []; let iqd = 0; let us = 0;
  if (!can('bookings', 'view')) return { lines, iqd, usd: us };
  const add = (b, d, sign) => { if (!d || d < f || d > t) return; const v = toIQD(b.amount, b.currency, b.exchange_rate); lines.push({ doc: ['booking', 'bookings', b.id], date: d, desc: `${sign > 0 ? 'عربون' : 'إرجاع عربون'} ${b.booking_no} — ${b.client_name}${origAmt(b)}`, [sign > 0 ? 'debit' : 'credit']: v }); if (b.currency === 'دولار') us += sign * b.amount; else iqd += sign * b.amount; };
  // العربون اللي تحول لعقد صار وصل قبض، فما ينحسب مرتين
  for (const b of DB.t.bookings) if (b.status !== 'تحول لعقد') { add(b, b.pay_date, 1); if (b.status === 'رُجع للزبون') add(b, b.return_date, -1); }
  return { lines, iqd, usd: us };
}

// ---- كشف المالك ----
function ownerLines(id) {
  const T = DB.t; const lines = [];
  const props = T.properties.filter((p) => p.owner_id === id).map((p) => p.id);
  const mine = (x) => x.owner_id != null ? x.owner_id === id : props.includes(x.property_id);
  const cIds = T.contracts.filter(mine).map((x) => x.id); const sIds = T.sales.filter(mine).map((x) => x.id);
  const hit = (x) => cIds.includes(x.contract_id) || sIds.includes(x.sale_id);
  for (const p of T.payments.filter((x) => ownMoney(x) && hit(x))) lines.push({ doc: ['receipt', 'payments', p.id], date: p.pay_date, desc: `مقبوض لحسابه — وصل ${p.receipt_no || ''} ${p.period || ''}${origAmt(p)}`, debit: payIqd(p) });
  for (const k of T.commissions.filter((x) => hit(x) && x.party !== 'العميل' && x.collect !== 'يدفعها نقداً')) lines.push({ date: k.com_date, desc: `عمولة المكتب${k.party === 'الطرفين' ? ' (حصة المالك)' : ''}`, credit: payIqd(k) / (k.party === 'الطرفين' ? 2 : 1) });
  for (const e of T.expenses.filter((x) => x.category === 'صيانة' && x.charge_to === 'المالك' && props.includes(x.property_id))) lines.push({ doc: ['voucher', 'expenses', e.id], date: e.exp_date, desc: `صيانة على حسابه — سند ${e.voucher_no || ''} ${e.description || ''}${origAmt(e)}`, credit: toIQD(e.amount, e.currency, e.exchange_rate) });
  for (const e of T.expenses.filter((x) => x.owner_id === id && x.category !== 'إرجاع تأمينات')) lines.push({ doc: ['voucher', 'expenses', e.id], date: e.exp_date, desc: `دُفع له — سند ${e.voucher_no || ''} ${e.description || ''}${origAmt(e)}`, credit: payIqd(e) });
  return lines;
}

// ---- الطلبات والمطابقة ----
const openRequests = () => DB.t.requests.filter((q) => ['جديد', 'قيد المتابعة'].includes(q.status));
const priceOf = (p, purpose) => purpose === 'بيع' ? p.sale_price : p.rent_price;
function matchProps(q) {
  const has = (a, b) => !b || normAr(a).includes(normAr(b));
  return DB.t.properties.filter((p) => {
    const pl = byId('places', p.place_id) || {}; const price = priceOf(p, q.purpose);
    return p.status === 'متاح' && p.purpose === q.purpose && p.property_type === q.property_type && (!q.place_id || p.place_id === q.place_id)
      && has(`${p.city || ''} ${pl.city || ''}`, q.city) && has(`${p.district || ''} ${pl.district || ''} ${pl.name || ''} ${p.address || ''}`, q.district)
      && (!q.min_area || Number(p.area_m2) >= q.min_area) && (!q.min_rooms || Number(p.rooms) >= q.min_rooms)
      && (!q.budget || (price && toIQD(price, p.currency, p.exchange_rate) <= toIQD(q.budget, q.currency, q.exchange_rate) * 1.1));
  });
}
const waNum = (v) => { let d = normAr(v).replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.startsWith('0')) d = '964' + d.slice(1); else if (/^7\d{9}$/.test(d)) d = '964' + d; return d; };
const waBtn = (phone, text) => waNum(phone) ? `<a class="btn sm wa" target="_blank" rel="noopener" href="https://wa.me/${waNum(phone)}?text=${encodeURIComponent(text)}">واتساب</a>` : '';
function showMatches(id) {
  const q = byId('requests', id); if (!q) return;
  const ps = can('properties', 'view') ? matchProps(q) : [];
  const line = (p) => `${p.title} - ${[p.city, p.district].filter(Boolean).join(' ')} - ${p.area_m2 || ''} م² - ${amountText(priceOf(p, q.purpose), p.currency)}`;
  const md = modal(`العقارات المطابقة: ${q.client_name}`, ps.length ? `<div class="toolbar">${waBtn(q.phone, `مرحباً ${q.client_name}، هذه العقارات تناسب طلبك:\n${ps.map(line).join('\n')}`)}</div><div class="table-wrap"><table><thead><tr><th>الرمز</th><th>العقار</th><th>المساحة</th><th>السعر</th></tr></thead><tbody>
    ${ps.map((p) => `<tr data-p="${p.id}"><td>${esc(p.code)}</td><td>${esc(p.title)}</td><td>${esc(p.area_m2)} م²</td><td>${amountText(priceOf(p, q.purpose), p.currency)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">ماكو عقار متاح يطابق هذا الطلب هسه</div>');
  $$('tr[data-p]', md.el).forEach((tr) => tr.onclick = () => openRecord('properties', Number(tr.dataset.p)));
}

// ---- المتابعة اليومية ----
function followData() {
  const T = DB.t; const t = todayStr(); const soon = addDays(7); const out = {};
  const name = (c) => byId('clients', c.client_id) || {}; const title = (c) => (byId('properties', c.property_id) || {}).title || '';
  const paid = (c) => { const s = linkedSale(c.id); return T.payments.filter((p) => ownMoney(p) && (p.contract_id === c.id || (s && p.sale_id === s.id))).reduce((a, p) => a + payIqd(p), 0); };
  const row = (c, x) => ({ mod: 'contracts', id: c.id, no: c.contract_no, title: title(c), who: name(c).name, phone: name(c).phone, ...x });
  const live = T.contracts.filter((c) => LIVE.includes(c.status));
  if (can('contracts', 'view') && can('payments', 'view')) {
    out.late = []; out.soon = [];
    for (const c of live.filter(isRent)) {
      const p = paid(c); const due = contractDues(c, t).reduce((a, d) => a + d.iqd, 0);
      const pay = (amount) => ({ mod: 'payments', set: { contract_id: c.id, client_id: c.client_id, pay_type: 'إيجار', currency: c.currency, amount: c.currency === 'دولار' ? Math.round(amount / (c.exchange_rate || S.rate)) : Math.round(amount) } });
      if (due - p > 0.5) out.late.push(row(c, { amount: due - p, add: pay(due - p), wa: `السلام عليكم، نذكركم بمبلغ إيجار متأخر قدره ${money(due - p)} عن العقد ${c.contract_no}.` }));
      const next = c.status === 'ساري' ? contractDues(c, soon).filter((d) => d.date > t) : []; const need = due + next.reduce((a, d) => a + d.iqd, 0) - Math.max(p, due);
      if (next.length && need > 0.5) out.soon.push(row(c, { amount: need, date: next[0].date, add: pay(need), wa: `السلام عليكم، نذكركم بموعد دفع الإيجار بتاريخ ${next[0].date} عن العقد ${c.contract_no}.` }));
    }
    out.down = live.filter((c) => c.contract_type === 'بيع' && c.down_payment && c.status !== 'مكتمل').map((c) => ({ c, r: toIQD(c.down_payment, c.currency, c.exchange_rate) - paid(c) })).filter((x) => x.r > 0.5).map(({ c, r }) => row(c, { amount: r, add: { mod: 'payments', set: { contract_id: c.id, client_id: c.client_id, pay_type: 'مقدمة', currency: c.currency } } }));
    out.dep = T.contracts.filter((c) => isRent(c) && c.status === 'ساري' && c.deposit).map((c) => ({ c, r: toIQD(c.deposit, c.currency, c.exchange_rate) - chainHeld(c) })).filter((x) => x.r > 0.5).map(({ c, r }) => row(c, { amount: r, add: { mod: 'payments', set: { contract_id: c.id, client_id: c.client_id, pay_type: 'تأمينات', currency: c.currency } } }));
    if (can('expenses', 'view')) out.depBack = T.contracts.filter((c) => isRent(c) && ['منتهي', 'مكتمل', 'ملغي'].includes(c.status) && !childOf(c.id) && chainHeld(c) > 0.5).map((c) => row(c, { amount: chainHeld(c), add: { mod: 'expenses', set: { category: 'إرجاع تأمينات', contract_id: c.id, paid_to: name(c).name, currency: c.currency } } }));
  }
  if (can('accounts', 'view') && can('owners', 'view')) out.owner = T.owners.map((o) => ({ o, b: ownerLines(o.id).reduce((a, l) => a + (l.debit || 0) - (l.credit || 0), 0) })).filter((x) => x.b > 0.5).map(({ o, b }) => ({ mod: 'owners', id: o.id, no: '', title: '', who: o.name, phone: o.phone, amount: b, add: { mod: 'expenses', set: { category: 'دفع للمالك', owner_id: o.id, paid_to: o.name } } }));
  if (can('commissions', 'view')) out.fee = T.commissions.filter((k) => k.paid !== 'مستلمة').map((k) => { const c = byId('contracts', k.contract_id) || byId('sales', k.sale_id) || {}; const w = k.party === 'المالك' ? byId('owners', c.owner_id) || {} : name(c); return { mod: 'commissions', id: k.id, no: c.contract_no || '', title: title(c), who: w.name, phone: w.phone, amount: toIQD(k.amount, k.currency, k.exchange_rate) }; });
  if (can('contracts', 'view')) out.renew = T.contracts.filter(needsRenew).sort((a, b) => a.end_date.localeCompare(b.end_date)).map((c) => row(c, { date: c.end_date, renew: true, wa: `السلام عليكم، عقد الإيجار ${c.contract_no} ينتهي بتاريخ ${c.end_date}. هل ترغبون بالتجديد؟` }));
  if (can('mandates', 'view')) out.mand = T.mandates.filter((a) => a.status === 'ساري' && a.end_date <= soon).map((a) => { const o = byId('owners', a.owner_id || (byId('properties', a.property_id) || {}).owner_id) || {}; return { mod: 'mandates', id: a.id, no: a.mandate_no, title: title(a), who: o.name, phone: o.phone, date: a.end_date }; });
  if (can('contracts', 'view') && can('handovers', 'view')) out.hand = T.contracts.filter((c) => isRent(c) && c.status === 'ساري' && !c.renewed_from && c.start_date <= t && !T.handovers.some((h) => h.contract_id === c.id)).map((c) => row(c, { date: c.start_date, hand: true }));
  if (can('contracts', 'view') && can('expenses', 'view')) out.broker = live.filter((c) => c.broker_fee).map((c) => ({ c, r: toIQD(c.broker_fee, c.currency, c.exchange_rate) - T.expenses.filter((x) => x.contract_id === c.id && x.category === 'حصة مكتب وسيط').reduce((a, x) => a + payIqd(x), 0) })).filter((x) => x.r > 0.5).map(({ c, r }) => row(c, { who: c.broker_name, phone: '', amount: r, add: { mod: 'expenses', set: { category: 'حصة مكتب وسيط', contract_id: c.id, paid_to: c.broker_name, currency: c.currency } } }));
  if (can('bookings', 'view')) out.book = T.bookings.filter((b) => b.status === 'محجوز' && b.valid_until <= addDays(2)).map((b) => ({ mod: 'bookings', id: b.id, no: b.booking_no, title: title(b), who: b.client_name, phone: b.phone, amount: toIQD(b.amount, b.currency, b.exchange_rate), date: b.valid_until }));
  if (can('requests', 'view') && can('properties', 'view')) out.req = openRequests().filter((q) => matchProps(q).length).map((q) => ({ mod: 'requests', id: q.id, no: '', title: `${matchProps(q).length} عقار مطابق`, who: q.client_name, phone: q.phone, match: true }));
  return out;
}
const FOLLOW = { late: 'أجرة متأخرة على المستأجر', soon: 'أجرة تستحق خلال 7 أيام', owner: 'مبالغ للمالكين ما اندفعت', renew: 'عقود تحتاج تجديد', dep: 'تأمينات ما انقبضت', depBack: 'تأمينات لازم ترجع', down: 'مقدمات بيع ما اكتملت', fee: 'أجور مكتب ما انقبضت', book: 'عربون قرب ينتهي', req: 'طلبات إلها عقار مطابق', mand: 'تخويلات قرب تنتهي', hand: 'عقود بدون محضر تسليم', broker: 'حصص مكاتب وسيطة ما اندفعت' };
function followTiles() {
  if (window.RV_SERVER) return '';
  const d = followData(); const ks = Object.keys(FOLLOW).filter((k) => d[k]);
  return ks.length ? `<h3 style="margin:0 0 10px">المتابعة اليومية</h3><div class="grid follow">${ks.map((k) => `<button type="button" class="fl ${d[k].length ? '' : 'zero'}" data-follow="${k}"><b>${d[k].length}</b><span>${FOLLOW[k]}</span></button>`).join('')}</div>` : '';
}
function renderFollow(c, key) {
  refresh(); const rows = followData()[key] || []; $('#pageTitle').textContent = FOLLOW[key] || '';
  const any = (k) => rows.some((r) => r[k]);
  const tot = rows.reduce((a, r) => a + (r.amount || 0), 0);
  const cols = [['no', 'الرقم', (r) => esc(r.no)], ['title', 'العقار', (r) => esc(r.title)], ['who', 'الاسم', (r) => esc(r.who)], ['phone', 'الهاتف', (r) => esc(r.phone)], ['date', 'التاريخ', (r) => esc(r.date)], ['amount', 'المبلغ', (r) => money(r.amount)]].filter(([k]) => any(k));
  c.innerHTML = `<div class="toolbar"><button class="btn" type="button" id="back">رجوع للرئيسية</button>${tot ? `<b>المجموع: ${money(tot)}</b>` : ''}</div>${rows.length ? `<div class="table-wrap"><table><thead><tr>${cols.map((x) => `<th>${x[1]}</th>`).join('')}<th class="actions"></th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr data-i="${i}">${cols.map((x) => `<td data-l="${x[1]}">${x[2](r)}</td>`).join('')}<td class="actions">${r.add && can(r.add.mod, 'create') ? `<button class="btn sm primary" type="button" data-add="${i}">${r.add.mod === 'payments' ? 'وصل قبض' : 'سند صرف'}</button> ` : ''}${r.renew && can('contracts', 'create') ? `<button class="btn sm primary" type="button" data-renew="${r.id}">🔄 تجديد</button> ` : ''}${r.hand && can('handovers', 'create') ? `<button class="btn sm primary" type="button" data-hand="${r.id}">🔑 محضر تسليم</button> ` : ''}${r.match ? `<button class="btn sm primary" type="button" data-match="${r.id}">🏠 العقارات المطابقة</button> ` : ''}${r.wa ? waBtn(r.phone, r.wa) : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="table-wrap"><div class="empty">ماكو شي يحتاج متابعة هنا</div></div>'}`;
  $('#back', c).onclick = () => go('dashboard');
  $$('tr[data-i]', c).forEach((tr) => tr.onclick = (e) => { if (e.target.closest('button,a')) return; const r = rows[Number(tr.dataset.i)]; if (can(r.mod, 'view')) openRecord(r.mod, r.id); });
  $$('[data-add]', c).forEach((b) => b.onclick = () => { const a = rows[Number(b.dataset.add)].add; openForm(a.mod, null, () => route(), a.set); });
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-follow],[data-renew],[data-match]'); if (!b) return;
  if (b.dataset.follow) go('follow:' + b.dataset.follow);
  else if (b.dataset.renew) renewContract(Number(b.dataset.renew));
  else showMatches(Number(b.dataset.match));
});
function plusAutoFill(mod, form, el) {
  if (['contracts', 'mandates'].includes(mod) && el('property_id')) el('property_id').addEventListener('change', () => {
    const p = byId('properties', Number(el('property_id').value)); if (!p) return;
    if (el('branch_id') && !el('branch_id').value && p.branch_id) el('branch_id').value = p.branch_id;
    if (mod === 'mandates' && !el('owner_id').value && p.owner_id) el('owner_id').value = p.owner_id;
  });
  if (mod === 'payments' && el('contract_id')) el('contract_id').addEventListener('change', () => {
    const c = byId('contracts', Number(el('contract_id').value)); if (!c) return;
    if (!el('client_id').value && c.client_id) el('client_id').value = c.client_id;
    if (c.contract_type === 'بيع' && el('pay_type').value === 'إيجار') el('pay_type').value = 'ثمن بيع';
    if (!el('amount').value) { el('currency').value = c.currency || 'دينار'; if (isRent(c) && el('pay_type').value === 'إيجار') el('amount').value = c.rent_amount || ''; el('currency').dispatchEvent(new Event('change')); }
  });
  if (mod === 'payments' && el('sale_id')) el('sale_id').addEventListener('change', () => { if (el('sale_id').value && el('pay_type').value === 'إيجار') el('pay_type').value = 'ثمن بيع'; });
  if (mod === 'contracts' && el('owner_fee')) {
    const v = () => { const r = {}; for (const k of FEE_KEYS) r[k] = el(k).value === '' ? null : Number(el(k).value); if (hasFees(r)) el('commission').value = netFee(r, 'owner') + netFee(r, 'client'); };
    FEE_KEYS.forEach((k) => el(k).addEventListener('input', v)); v();
  }
}
DOC_BUILDERS.booking = async (id) => {
  const r = await getRec('bookings', id); const p = await getRec('properties', r.property_id);
  return { no: r.booking_no, title: `وصل عربون ${r.booking_no}`, html: `<div class="doc-page half">${docHeader(r.booking_no, r.pay_date)}
    <div class="doc-title">وصل عربون</div>
    <p>استلمنا من السيد/ة: <b>${esc(r.client_name)}</b>${r.phone ? ` — ${esc(r.phone)}` : ''}</p>
    <p>مبلغاً وقدره: <span class="amount-box">${amountText(r.amount, r.currency)}</span></p>
    <p>فقط: <b>${amountWords(r.amount, r.currency)}</b></p>
    <p>وذلك عربون عن (${esc(r.purpose)}) العقار: <b>${esc(p.title || '')} ${p.code ? `(${esc(p.code)})` : ''}</b></p>
    <p>الحجز صالح لغاية: <b>${esc(r.valid_until || '')}</b></p><p>طريقة الدفع: ${esc(r.method || '')}</p>
    ${r.notes ? `<p>ملاحظات: ${esc(r.notes)}</p>` : ''}
    <div class="doc-sign"><div>المستلم</div><div>الزبون</div></div><div class="doc-foot">${esc(S.settings.company_name || '')} — ${esc(S.settings.company_phone || '')}</div></div>` };
};

// ======================= الفروع وسعر المتر =======================
const branchOf = (r) => (r && r.branch_id && byId('branches', r.branch_id)) || {};
// رقم العقد حسب الفرع: رمز الفرع - R إيجار / S بيع - السنة - التسلسل
function branchNo(r) {
  const k = `${String(branchOf(r).code).trim().toUpperCase()}-${isRent(r) ? 'R' : r.contract_type === 'بيع' ? 'S' : 'O'}-${String(r.start_date || todayStr()).slice(2, 4)}-`;
  const all = [...DB.t.contracts, ...DB.trash.filter((x) => x.mod === 'contracts').map((x) => x.rec)].map((c) => String(c.contract_no || '')).filter((n) => n.startsWith(k)).map((n) => parseInt(n.slice(k.length), 10) || 0);
  return k + (Math.max(0, ...all) + 1);
}
function perMeter(mod, r) {
  const p = mod === 'sales' ? byId('properties', r.property_id) || {} : r; const v = mod === 'sales' ? r.final_price : priceOf(r, r.purpose);
  return v && Number(p.area_m2) ? amountText(Math.round(v / p.area_m2 * 100) / 100, r.currency) : '';
}
function branchReport(from, to) {
  if (!DB.t.branches.length) return [];
  const cs = DB.t.contracts.filter((c) => LIVE.includes(c.status) && between(c.start_date, from, to));
  return [...DB.t.branches, { id: null, name: 'بدون فرع' }].map((b) => { const x = cs.filter((c) => (c.branch_id ?? null) === b.id); return { branch: b.name, rent: x.filter(isRent).length, sale: x.filter((c) => c.contract_type === 'بيع').length, fees: x.reduce((a, c) => a + toIQD(c.commission, c.currency, c.exchange_rate), 0) }; }).filter((x) => x.rent + x.sale || x.branch !== 'بدون فرع');
}

// ======================= الأرشيف =======================
const ARCHIVE = {
  contracts: [(r) => ['مكتمل', 'مجدد'].includes(r.status) || (r.status === 'منتهي' && !needsRenew(r)), (r) => r.status === 'ملغي'],
  sales: [(r) => r.status === 'مكتمل', (r) => r.status === 'ملغي'],
  requests: [(r) => r.status === 'تم', (r) => r.status === 'ملغي'],
  bookings: [(r) => ['تحول لعقد', 'رُجع للزبون'].includes(r.status), (r) => r.status === 'سقط حق الزبون'],
  mandates: [(r) => r.status === 'منتهي', (r) => r.status === 'ملغي'],
  offers: [(r) => r.status === 'منتهي', (r) => r.status === 'متوقف'],
};
const ARCH_SEL = {};
function archiveTabs(mod, rows, searching, reload) {
  const box = $('#archTabs'); const A = ARCHIVE[mod];
  if (!A || !box || window.RV_SERVER) return rows;
  if (searching) { box.innerHTML = ''; return rows; } // البحث يشمل الأرشيف
  const sel = ARCH_SEL[mod] || 0;
  const g = [rows.filter((r) => !A[0](r) && !A[1](r)), rows.filter(A[0]), rows.filter(A[1])];
  const names = ['الحالية', 'الأرشيف', mod === 'bookings' ? 'سقط حق الزبون' : mod === 'offers' ? 'متوقف' : 'الملغاة'];
  box.innerHTML = `<div class="tabs">${names.map((n, i) => `<button type="button" data-ar="${i}" class="${i === sel ? 'active' : ''}">${n} (${g[i].length})</button>`).join('')}</div>`;
  $$('[data-ar]', box).forEach((b) => b.onclick = () => { ARCH_SEL[mod] = Number(b.dataset.ar); reload(); });
  return g[sel];
}

// ======================= سلة المحذوفات =======================
const AUTO = 'سُجلت تلقائياً';
// ما نحذف سجل مربوط بسجلات ثانية، حتى ما تضيع الحسابات
function usedBy(mod, rec) {
  if (mod === 'sales' && rec.contract_id && rec.status !== 'ملغي' && byId('contracts', rec.contract_id)) return 'هذا البيع مربوط بعقد بيع. ألغِ العقد وتنلغي وياه';
  for (const [m, def] of Object.entries(SCH.modules)) for (const f of def.fields) {
    if (f.type !== 'ref' || f.ref !== mod) continue;
    const x = DB.t[m].find((r) => r[f.name] === rec.id && !(['contracts', 'sales'].includes(mod) && m === 'commissions' && r.paid !== 'مستلمة' && r.notes === AUTO) && !(mod === 'contracts' && m === 'sales' && r.notes === AUTO));
    if (x) return `ما ينحذف لأنه مربوط بقسم "${def.label}" (${x[def.display] || '#' + x.id}). تكدر تغير حالته أو تحذف المربوط أولاً`;
  }
  return '';
}
function trashApi(u, method, seg) {
  const id = Number(seg[1]);
  if (method === 'GET') return DB.trash.filter((x) => canU(u, x.mod, 'delete')).sort((a, b) => b.id - a.id).map((x) => ({ id: x.id, mod: x.mod, label: SCH.modules[x.mod].label, name: String(x.rec[SCH.modules[x.mod].display] || x.rec.title || '#' + x.rec.id), info: refText('clients', x.rec.client_id).trim() || x.rec.client_name || '', at: x.at, by: x.by }));
  const t = DB.trash.find((x) => x.id === id); if (!t) E(404, 'غير موجود');
  const mod = t.mod; const rec = t.rec; needP(u, mod, 'delete');
  if (method === 'POST') {
    for (const f of SCH.modules[mod].fields) if (f.type === 'ref' && f.ref !== 'users' && rec[f.name] != null && !byId(f.ref, rec[f.name])) E(400, `رجّع أولاً السجل المربوط بيه من قسم "${SCH.modules[f.ref].label}"`);
    const bad = guard(mod, rec, rec.id, null); if (bad.length) E(400, bad.join('، '));
    DB.trash = DB.trash.filter((x) => x !== t); DB.t[mod].push(rec); DB.t[mod].sort((a, b) => a.id - b.id);
    after(u, mod, rec.id, rec, mod === 'sales' && !rec.contract_id && !DB.t.commissions.some((c) => c.sale_id === rec.id));
    logA(u, 'استرجاع', mod, rec.id); save(); return { ok: true };
  }
  if (method === 'DELETE') {
    if (u.role_name !== ADMIN_ROLE) E(403, 'الحذف النهائي لمدير النظام فقط');
    const mine = DB.files.filter((f) => f.module === mod && f.record_id === rec.id);
    for (const f of mine) if (ASSETS && f.asset) ASSETS.delete(f.asset).catch(() => {});
    DB.files = DB.files.filter((f) => !mine.includes(f)); DB.trash = DB.trash.filter((x) => x !== t);
    logA(u, 'حذف نهائي', mod, rec.id); save(); return { ok: true };
  }
}
async function renderTrash(c) {
  $('#pageTitle').textContent = 'سلة المحذوفات';
  const rows = await api('/api/trash'); const adm = S.user.role_name === 'مدير النظام';
  c.innerHTML = rows.length ? `<div class="table-wrap"><table><thead><tr><th>القسم</th><th>السجل</th><th>الاسم</th><th>تاريخ الحذف</th><th>بواسطة</th><th class="actions"></th></tr></thead><tbody>
    ${rows.map((r) => `<tr style="cursor:default"><td data-l="القسم">${esc(r.label)}</td><td data-l="السجل">${esc(r.name)}</td><td data-l="الاسم">${esc(r.info)}</td><td data-l="تاريخ الحذف">${esc(r.at)}</td><td data-l="بواسطة">${esc(r.by)}</td>
      <td class="actions"><button class="btn sm primary" type="button" data-back="${r.id}">استرجاع</button>${adm ? ` <button class="btn sm danger" type="button" data-kill="${r.id}">حذف نهائي</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="table-wrap"><div class="empty">السلة فارغة</div></div>';
  const run = async (id, method, msg) => { try { await api('/api/trash/' + id, { method }); S.lookups = {}; toast(msg); } catch (e) { toast(e.message, true); } renderTrash(c); };
  $$('[data-back]', c).forEach((b) => b.onclick = () => run(b.dataset.back, 'POST', 'رجع السجل لمكانه'));
  $$('[data-kill]', c).forEach((b) => b.onclick = async () => { if (await confirmBox('حذف نهائي ويه مرفقاته؟ ما تكدر ترجعه بعدين.')) run(b.dataset.kill, 'DELETE', 'تم الحذف النهائي'); });
}

// ======================= التخويل والتسليم =======================
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-hand]'); if (!b) return;
  const id = Number(b.dataset.hand); const out = DB.t.handovers.some((h) => h.contract_id === id && h.kind === 'تسليم للمستأجر');
  $('#modals').innerHTML = ''; openForm('handovers', null, () => route(), { contract_id: id, kind: out ? 'استلام من المستأجر' : 'تسليم للمستأجر' });
});
DOC_BUILDERS.mandate = async (id) => {
  const r = await getRec('mandates', id); const p = await getRec('properties', r.property_id); const o = await getRec('owners', r.owner_id || p.owner_id);
  const co = esc(S.settings.company_name || 'المكتب'); const K = [
    `يخوّل المالك (${esc(o.name || '—')}) ${co} بعرض العقار الموصوف أعلاه لغرض (${esc(r.purpose)}) والتفاوض مع الزبائن بشأنه.`,
    `مدة التخويل من (${esc(r.start_date || '')}) ولغاية (${esc(r.end_date || '')}).`,
    r.min_price ? `أقل سعر يقبله المالك ${amountText(r.min_price, r.currency)} (${amountWords(r.min_price, r.currency)})، ولا يجوز الاتفاق على أقل منه إلا بموافقته.` : '',
    r.exclusive === 'نعم' ? 'هذا التخويل حصري، ويتعهد المالك بعدم تخويل مكتب آخر خلال مدته.' : 'هذا التخويل غير حصري.',
    r.fee_note ? `أجور المكتب المتفق عليها: ${esc(r.fee_note)}.` : '',
    'يقر المالك بأنه صاحب الحق بالتصرف بالعقار وأن المعلومات والمستمسكات المقدمة صحيحة.',
    'لا يُعد هذا التخويل عقد بيع أو إيجار، ولا يوقع العقد النهائي إلا المالك أو وكيله القانوني.',
    ...String(r.notes || '').split('\n').map((x) => esc(x.trim())),
  ].filter(Boolean);
  return { no: r.mandate_no, title: `عقد تخويل ${r.mandate_no}`, html: `<div class="doc-page">${docHeader(r.mandate_no, r.start_date)}<div class="doc-title">عقد تخويل</div>${partyBox('المالك', o)}${propBox('العقار', p)}
    ${K.map((x, i) => `<p><b>${i + 1}.</b> ${x}</p>`).join('')}<div class="doc-sign"><div>المالك</div><div>المكتب</div></div><div class="doc-foot">${co} — ${esc(S.settings.company_phone || '')}</div></div>` };
};
DOC_BUILDERS.handover = async (id) => {
  const r = await getRec('handovers', id); const c = await getRec('contracts', r.contract_id);
  const [p, o, cl] = await Promise.all([getRec('properties', c.property_id), getRec('owners', c.owner_id), getRec('clients', c.client_id)]);
  const give = r.kind !== 'استلام من المستأجر'; const L = (l, v) => v || v === 0 ? `<tr><th style="width:220px">${l}</th><td>${esc(v)}</td></tr>` : '';
  return { no: r.handover_no, title: `محضر ${r.kind} ${r.handover_no}`, html: `<div class="doc-page">${docHeader(r.handover_no, r.hand_date)}<div class="doc-title">محضر ${give ? 'تسليم عقار للمستأجر' : 'استلام عقار من المستأجر'}<small>عقد رقم ${esc(c.contract_no || '')}</small></div>
    ${partyBox('المالك', o)}${partyBox('المستأجر', cl)}${propBox('العقار', p)}
    <table class="dt">${L('تاريخ المحضر', r.hand_date)}${L('قراءة مقياس الكهرباء', r.electricity)}${L('قراءة مقياس الماء', r.water)}${L('عدد المفاتيح', r.keys_count)}${L('حالة العقار', r.condition)}${L('الأثاث والمحتويات', r.contents)}${L('النواقص والأضرار', r.notes || 'لا يوجد')}</table>
    <p>${give ? 'استلم المستأجر العقار بالحالة الموصوفة أعلاه، ويلتزم بإعادته بنفس الحالة عند انتهاء العقد.' : 'سلّم المستأجر العقار بالحالة الموصوفة أعلاه، وتُسوى التأمينات بعد خصم الأضرار والفواتير المستحقة إن وجدت.'}</p>
    <div class="doc-sign"><div>المالك أو من يمثله</div><div>المستأجر</div><div>ممثل المكتب</div></div><div class="doc-foot">${esc(S.settings.company_name || '')}</div></div>` };
};

// ======================= العقد باللغة الكردية (سۆرانی) =======================
const kuT = (v) => (v && window.RV_I18N && window.RV_I18N[v] ? window.RV_I18N[v][1] : v) || '';
function kuNum(n) {
  n = Math.floor(Math.abs(Number(n) || 0)); if (!n) return 'سفر';
  const a = ['', 'یەک', 'دوو', 'سێ', 'چوار', 'پێنج', 'شەش', 'حەوت', 'هەشت', 'نۆ', 'دە', 'یازدە', 'دوازدە', 'سێزدە', 'چواردە', 'پازدە', 'شازدە', 'حەڤدە', 'هەژدە', 'نۆزدە'];
  const b = ['', '', 'بیست', 'سی', 'چل', 'پەنجا', 'شەست', 'حەفتا', 'هەشتا', 'نەوەد']; const out = [];
  const f = (x) => { const o = []; if (x >= 100) { const h = Math.floor(x / 100); o.push(h === 1 ? 'سەد' : `${a[h]} سەد`); x %= 100; } if (x >= 20) { o.push(b[Math.floor(x / 10)]); x %= 10; } if (x) o.push(a[x]); return o.join(' و '); };
  for (const [v, w] of [[1e9, 'ملیار'], [1e6, 'ملیۆن'], [1e3, 'هەزار']]) { const k = Math.floor(n / v); if (k) { out.push(k === 1 && v === 1e3 ? w : `${f(k)} ${w}`); n %= v; } }
  if (n) out.push(f(n)); return out.join(' و ');
}
function contractFormKu(c, p, o, cl, disc, place) {
  const type = c.contract_type || 'إيجار'; const sale = type === 'بيع'; const rent = isRent(c);
  const A = (v) => v ? `(${amountText(v, c.currency)}) (${kuNum(v)} ${c.currency === 'دولار' ? 'دۆلاری ئەمریکی' : 'دیناری عێراقی'})` : '';
  const P1 = sale ? 'لایەنی یەکەم (فرۆشیار)' : rent ? 'لایەنی یەکەم (بەکرێدەر)' : 'لایەنی یەکەم'; const P2 = sale ? 'لایەنی دووەم (کڕیار)' : rent ? 'لایەنی دووەم (کرێچی)' : 'لایەنی دووەم';
  const n1 = esc(o.name || '—'); const n2 = esc(cl.name || '—'); const co = esc(S.settings.company_name || 'نووسینگە'); const city = esc(kuT(S.settings.contract_city) || '');
  const title = sale ? 'گرێبەستی کڕین و فرۆشتن' : type === 'إيجار' ? 'گرێبەستی کرێ' : type === 'استثمار' ? 'گرێبەستی وەبەرهێنان' : `گرێبەستی ${esc(c.subject || '')}`;
  const pid = (x) => (x.national_id ? ` — ناسنامە: ${esc(x.national_id)}` : '') + (x.phone ? ` — ${esc(x.phone)}` : '');
  const F = [[P1, n1 + pid(o)], [P2, n2 + pid(cl)], ['جۆری موڵک', esc(kuT(p.property_type))], ['پڕۆژە / گەڕەک', esc([place.name, p.district, p.address].filter(Boolean).join(' / ') || kuT(p.city))], ['ژمارەی موڵک', esc([p.building_no, p.unit_no].filter(Boolean).join('-') || p.code || '')], ['ڕووبەر', p.area_m2 ? `${esc(p.area_m2)} م²` : ''], ['ناونیشان', esc([kuT(p.city), p.district].filter(Boolean).join(' - ') + (p.landmark ? ` — نزیک ${p.landmark}` : ''))]];
  if (cl.guarantor) F.push(['کەفیل', esc(cl.guarantor) + (cl.guarantor_phone ? ` — ${esc(cl.guarantor_phone)}` : '')]);
  if (c.broker_name) F.push(['نووسینگەی ناوەندگیر', esc(c.broker_name)]);
  const fo = netFee(c, 'owner'); const fk = netFee(c, 'client');
  const fee = hasFees(c) ? ([fo ? `لەسەر لایەنی یەکەم ${A(fo)}` : '', fk ? `لەسەر لایەنی دووەم ${A(fk)}` : ''].filter(Boolean).join('، ')) : c.commission ? A(c.commission) : '';
  let K = [];
  if (sale) {
    const rem = (Number(c.sale_price) || 0) - (Number(c.down_payment) || 0);
    K = [`لایەنی یەکەم (${n1}) ئەو موڵکەی لە سەرەوە باس کراوە دەفرۆشێت بە لایەنی دووەم (${n2}) بە نرخی گشتیی ${A(c.sale_price)} بەپێی مەرجەکانی ئەم گرێبەستە.`,
      'لایەنی دووەم دان بەوەدا دەنێت کە ڕازییە بە کڕینی موڵکەکە بەو نرخەی لە بڕگەی یەکەمدا هاتووە و موڵکەکەی بە تەواوی بینیوە.',
      c.down_payment ? `لایەنی دووەم لە کاتی واژۆکردنی ئەم گرێبەستە پێشەکییەکی بە بڕی ${A(c.down_payment)} داوە بە لایەنی یەکەم.` : '',
      rem > 0 ? `بڕی ماوە کە ${A(rem)}ـە لایەنی دووەم بەم شێوەیە دەیدات بە لایەنی یەکەم: ${esc(c.remaining_method && c.remaining_method !== 'كاش' ? c.remaining_method : 'نەختینە')}.` : '',
      `لایەنی یەکەم پابەندە بە ڕادەستکردنی موڵکەکە بە لایەنی دووەم${c.handover_date ? ` لە بەرواری (${esc(c.handover_date)})` : ''} دوای وەرگرتنی تەواوی مافەکانی.`,
      c.delay_penalty ? `ئەگەر لایەنی یەکەم لە کاتی دیاریکراودا موڵکەکە ڕادەست نەکات، بۆ هەر ڕۆژێکی دواکەوتن غەرامەی ${A(c.delay_penalty)} دەدات بە لایەنی دووەم.` : '',
      'لایەنی یەکەم هەموو قەرز و کرێی کارەبا و ئاو و خزمەتگوزارییەکانی موڵکەکە دەدات تا بەرواری ڕادەستکردنی.',
      c.breach_penalty ? `هەر لایەنێک لەم گرێبەستە پەشیمان بێتەوە یان بڕگەیەکی پێشێل بکات، پابەندە بە دانی قەرەبووی ${A(c.breach_penalty)} بە لایەنی زیانلێکەوتوو، و کرێی ${co} لە جیاتی هەردوو لایەن دەدات.` : '',
      'ڕەسم و خەرجیی فرۆشتن و گواستنەوەی خاوەندارێتی و باجی خانووبەرە لەسەر لایەنی یەکەمە، و ڕەسمی کەشف و تۆمارکردن لەسەر لایەنی دووەمە، بەپێی یاسا.',
      `لایەنی یەکەم دوای واژۆکردن بریکارنامەیەکی فەرمی دەدات${c.lawyer_name ? ` بە پارێزەر (${esc(c.lawyer_name)})${c.lawyer_phone ? ` ژمارە تەلەفۆن (${esc(c.lawyer_phone)})` : ''}` : ''} بۆ گواستنەوە و تۆمارکردنی موڵکەکە بە ناوی لایەنی دووەم لە فەرمانگەی تۆماری خانووبەرە.`];
  } else if (rent) {
    K = [`لایەنی یەکەم (${n1}) ئەو موڵکەی لە سەرەوە باس کراوە بە کرێ دەدات بە لایەنی دووەم (${n2}) بۆ مەبەستی (${esc(kuT(c.purpose_of_use) || 'نیشتەجێبوون')}) و نابێت بۆ مەبەستی تر بەکاربهێنرێت.`,
      `ماوەی گرێبەست لە (${esc(c.start_date || '')}) تا (${esc(c.end_date || '')}).`,
      `بڕی کرێ ${A(c.rent_amount)}، پێشەکی دەدرێت و خولی پارەدان (${esc(kuT(c.payment_cycle || 'شهري'))}).`,
      disc ? `داشکاندن لەسەر گرێبەست: ${esc(disc.name)} (${esc(disc.value)}${disc.discount_type === 'نسبة مئوية' ? '%' : ''}).` : '',
      c.deposit ? `لایەنی دووەم بارمتەیەکی بە بڕی ${A(c.deposit)} داوە، لە کۆتایی گرێبەست بۆی دەگەڕێندرێتەوە دوای دڵنیابوون لە سەلامەتیی موڵک و دانی هەموو کرێ و پسوولەکان.` : '',
      'لایەنی دووەم پابەندە بە پاراستنی موڵکەکە و نابێت هیچ گۆڕانکارییەک تێیدا بکات بەبێ ڕەزامەندیی نووسراوی لایەنی یەکەم.',
      'لایەنی دووەم مافی نییە موڵکەکە یان بەشێکی بە کرێ بداتەوە بە کەسی تر یان دەستبەرداری بێت بەبێ ڕەزامەندیی نووسراوی لایەنی یەکەم.',
      'کرێی ئاو و کارەبا و مۆلیدە و پاککردنەوە و خزمەتگوزارییەکان لە ماوەی گرێبەستدا لەسەر لایەنی دووەمە.',
      'چاککردنەوەی سادە کە بەهۆی بەکارهێنانەوەیە لەسەر لایەنی دووەمە، و چاککردنەوەی بنەڕەتیی بینا لەسەر لایەنی یەکەمە.',
      'لە کۆتایی ماوەی گرێبەست، لایەنی دووەم موڵکەکە بەو دۆخەی وەریگرتووە ڕادەست دەکاتەوە، مەگەر هەردوو لایەن لەسەر نوێکردنەوە بە گرێبەستێکی نوێ ڕێک بکەون.',
      'ئەگەر لایەنی دووەم لە کاتی خۆیدا کرێ نەدات، لایەنی یەکەم مافی داواکردنی هەڵوەشاندنەوەی گرێبەستی هەیە بەپێی یاسا.'];
  } else K = [c.subject ? `بابەتی ئەم گرێبەستە: (${esc(c.subject)}) و پەیوەندی بە موڵکی سەرەوە هەیە.` : '', c.contract_value ? `بەهای گرێبەست ${A(c.contract_value)}.` : '', c.end_date_other ? `ماوەی گرێبەست لە (${esc(c.start_date || '')}) تا (${esc(c.end_date_other)}).` : ''];
  if (c.currency === 'دولار') K.push(`نرخی دراو لە کاتی نووسیندا: 1$ = ${fmt(c.exchange_rate || S.rate)} دینار.`);
  if (fee) K.push(`کرێی ${co}: ${fee}.`);
  K.push(...String(c.notes || '').split('\n').map((x) => esc(x.trim())));
  K.push(`هەر ناکۆکییەک لەسەر ئەم گرێبەستە سەرەتا بە ڕێککەوتن چارەسەر دەکرێت، ئەگەر نەکرا دادگاکانی ${city} تایبەتمەندن و یاسای عێراقی جێبەجێ دەکرێت.`);
  K = K.filter(Boolean); K.push(`ئەم گرێبەستە لە (${K.length + 1}) بڕگە پێکدێت و بە دوو دانەی ڕەسەنی وەک یەک نووسراوە، هەر لایەنێک دانەیەکی لایە، و وێنەیەکی لای ${co} دەپارێزرێت.`);
  const draft = ['مسودة', 'بانتظار موافقة الأسايش', 'مرفوض من الأسايش'].includes(c.status);
  return { no: c.contract_no, title: `${draft ? 'ڕەشنووسی ' : ''}${title} ${c.contract_no || ''}`.trim(), html: `<div class="doc-page cform ku${draft ? ' draft' : ''}">${draft ? '<div class="cf-draft">ڕەشنووس — کارا نییە تا ڕەزامەندیی ئاسایش</div>' : ''}
    <div class="cf-head"><div><div class="cf-title">${title}</div><div class="cf-co"><img class="cf-logo" src="${window.LOGO_URL || '/logo.svg'}" alt=""><span>${co}</span></div></div>
      <table class="cf-meta"><tr><th>لق</th><td>${esc(branchOf(c).name || S.settings.company_branch || S.settings.company_address || kuT(S.settings.contract_city))}</td></tr><tr><th>ژمارەی گرێبەست</th><td dir="ltr">${esc(c.contract_no || '')}</td></tr><tr><th>بەروار</th><td>${esc(c.start_date || '')}</td></tr></table></div>
    ${c.asayish_no ? `<div class="cf-appr">ڕەزامەندیی ئاسایش ژمارە (${esc(c.asayish_no)}) لە بەرواری (${esc(c.asayish_date || '')})</div>` : ''}
    <div class="cf-fields">${F.map(([l, v]) => `<div class="cf-row"><b>${l}:</b><span>${v || ''}</span></div>`).join('')}</div><div class="cf-sep"></div>
    <p><b>هەردوو لایەن، بە تەواوی ئەهلییەتی یاساییەوە، لەسەر ئەم بڕگانە ڕێککەوتن:</b></p>
    <div class="cf-clauses">${K.map((x, i) => `<div class="cf-clause"><b>بڕگەی ${i + 1}:</b><div>${x}</div></div>`).join('')}</div>
    <div class="cf-signs"><div><div class="cf-box">لایەنی یەکەم</div><b>${n1}</b></div><div><div class="cf-box">ڕێکخەری گرێبەست</div><b>${esc(refLabel('users', c.agent_id) || (S.user && (S.user.full_name || S.user.username)) || '')}</b><div dir="ltr">${esc(branchOf(c).phone || S.settings.company_phone || '')}</div></div><div><div class="cf-box">لایەنی دووەم</div><b>${n2}</b></div></div>
    <div class="doc-foot">${co} — ${esc(S.settings.company_address || '')} — ${esc(S.settings.company_phone || '')}</div></div>` };
}
