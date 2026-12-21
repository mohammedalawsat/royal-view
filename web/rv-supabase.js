/* ===== رويال فيو: الربط مع Supabase (قاعدة البيانات + الملفات + تسجيل الدخول) ===== */
(function () {
  const CFG = window.RV_CONFIG || {};
  const URL_ = CFG.supabaseUrl; const KEY = CFG.supabaseKey;
  if (!URL_ || !KEY || !window.supabase) return;

  const EMAIL_DOMAIN = 'royal-view.app';
  const T = 'rv_docs';
  const BUCKET = 'rv-files';
  const sb = window.supabase.createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'rv-auth' } });

  // اسم المستخدم ← إيميل داخلي (المستخدم ما يشوفه)
  const toEmail = (u) => {
    const n = String(u).trim().toLowerCase();
    const local = /^[a-z0-9._-]{1,60}$/.test(n) ? n : 'u-' + [...new TextEncoder().encode(n)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 58);
    return `${local}@${EMAIL_DOMAIN}`;
  };
  const errOf = (error, fallback) => {
    const m = (error && (error.message || error.error_description)) || fallback || 'خطأ';
    const e = new Error(m);
    if (/fetch|network|Failed to/i.test(m)) { e.code = 'unavailable'; e.network = true; }
    else if (/row-level security|permission|not allowed|violates/i.test(m)) e.code = 'invalid_argument';
    else if (/size|too large|exceeded/i.test(m)) e.code = 'too_large';
    else e.code = 'upstream_error';
    return e;
  };
  let UID = null;

  // ---------- تسجيل الدخول ----------
  window.RV_AUTH = {
    uid: () => UID,
    async resume() {
      const { data } = await sb.auth.getSession();
      UID = data && data.session ? data.session.user.id : null;
      return !!UID;
    },
    async signIn(username, password) {
      const { data, error } = await sb.auth.signInWithPassword({ email: toEmail(username), password });
      if (error) throw errOf(error);
      UID = data.user.id;
    },
    async isEmpty() {
      const { data, error } = await sb.rpc('rv_status');
      if (error) throw errOf(error);
      return !!(data && data.empty);
    },
    async bootstrap(username, password) {
      const { data, error } = await sb.auth.signUp({ email: toEmail(username), password });
      if (error) throw errOf(error, 'تعذر إنشاء حساب المدير');
      if (!data.session) throw new Error('فعّل خيار الدخول بدون تأكيد الإيميل بـSupabase (Confirm email = Off) وجرب مرة ثانية');
      UID = data.user.id;
      const r = await sb.rpc('rv_claim_admin');
      if (r.error || !r.data) throw new Error('النظام مُعد مسبقاً، سجل دخول بحسابك');
    },
    async signOut() { UID = null; await sb.auth.signOut(); },
    async updateOwnPassword(pw) { const { error } = await sb.auth.updateUser({ password: pw }); if (error) throw errOf(error); },
    async createUser(username, password, isAdmin, active) {
      // عميل ثاني حتى ما يطلع المدير من حسابه
      const tmp = window.supabase.createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'rv-tmp' } });
      const { data, error } = await tmp.auth.signUp({ email: toEmail(username), password });
      if (error) throw errOf(error, 'تعذر إنشاء الحساب');
      if (!data.user || (data.user.identities && !data.user.identities.length)) throw new Error('اسم المستخدم مستخدم سابقاً');
      const r = await sb.rpc('rv_add_member', { p_uid: data.user.id, p_admin: !!isAdmin, p_active: !!active });
      if (r.error) throw errOf(r.error);
      return data.user.id;
    },
    async setMember(uid, active, isAdmin) { const { error } = await sb.rpc('rv_set_member', { p_uid: uid, p_active: !!active, p_admin: !!isAdmin }); if (error) throw errOf(error); },
    async setPassword(uid, pw) { const { error } = await sb.rpc('rv_set_password', { p_uid: uid, p_password: pw }); if (error) throw errOf(error); },
    async deleteUser(uid) { const { error } = await sb.rpc('rv_delete_user', { p_uid: uid }); if (error) throw errOf(error); },
    async onLoginScreen() {
      try {
        if (await this.isEmpty()) {
          const box = document.getElementById('loginError');
          if (box && !document.getElementById('firstRunHint')) box.insertAdjacentHTML('afterend', '<div class="first-hint" id="firstRunHint">أول تشغيل: اكتب اسم مستخدم وكلمة مرور تختارهم، وراح يصير هذا حساب المدير.</div>');
        }
      } catch { /* */ }
    },
  };

  // ---------- قاعدة البيانات بنفس واجهة البرنامج ----------
  const colOf = (p) => p.split('/').slice(0, -1).join('/');
  let ALL = null; // تحميل أول مرة: كل البيانات بطلب واحد
  async function fetchRows(col) {
    const out = []; const step = 1000;
    for (let from = 0; ; from += step) {
      let q = sb.from(T).select('path,data').order('path').range(from, from + step - 1);
      if (col) q = q.eq('col', col);
      const { data, error } = await q;
      if (error) throw errOf(error);
      out.push(...data);
      if (data.length < step) break;
    }
    return out;
  }
  const meta = { fromCache: false, hasPendingWrites: false };
  const docSnap = (path, data) => ({ id: path.split('/').pop(), exists: data != null, data: () => data == null ? undefined : data, metadata: meta });
  const colSnap = (rows) => { const docs = rows.map((r) => docSnap(r.path, r.data)); return { docs, size: docs.length, empty: !docs.length, metadata: meta, docChanges: () => [] }; };

  const colSubs = {}; const docSubs = {};
  const timers = {};
  function refreshLater(key, fn) { clearTimeout(timers[key]); timers[key] = setTimeout(fn, 400); }
  async function pushCol(col) {
    try { const rows = await fetchRows(col); (colSubs[col] || []).forEach((s) => s.next(colSnap(rows))); }
    catch (e) { /* يحاول بالتغيير الجاي */ }
  }
  async function pushDoc(path) {
    try {
      const { data, error } = await sb.from(T).select('data').eq('path', path).maybeSingle();
      if (error) throw error;
      (docSubs[path] || []).forEach((s) => s.next(docSnap(path, data ? data.data : null)));
    } catch { /* */ }
  }
  let channel = null;
  function ensureRealtime() {
    if (channel) return;
    channel = sb.channel('rv-docs').on('postgres_changes', { event: '*', schema: 'public', table: T }, (pl) => {
      const p = (pl.new && pl.new.path) || (pl.old && pl.old.path); if (!p) return;
      if (docSubs[p]) refreshLater('d:' + p, () => pushDoc(p));
      const c = colOf(p); if (colSubs[c]) refreshLater('c:' + c, () => pushCol(c));
    }).subscribe();
  }
  function firstLoad() { if (!ALL) ALL = fetchRows(null); return ALL; }

  const DBAPI = {
    doc(path) {
      return {
        path,
        async get() { const { data, error } = await sb.from(T).select('data').eq('path', path).maybeSingle(); if (error) throw errOf(error); return docSnap(path, data ? data.data : null); },
        async set(d) { const { error } = await sb.from(T).upsert({ path, col: colOf(path), data: d, updated_at: new Date().toISOString() }); if (error) throw errOf(error); },
        async delete() { const { error } = await sb.from(T).delete().eq('path', path); if (error) throw errOf(error); },
        onSnapshot(next, err) {
          (docSubs[path] = docSubs[path] || []).push({ next, err }); ensureRealtime();
          firstLoad().then((rows) => { const r = rows.find((x) => x.path === path); next(docSnap(path, r ? r.data : null)); }).catch((e) => err && err(e));
          return () => {};
        },
      };
    },
    collection(col) {
      return {
        onSnapshot(next, err) {
          (colSubs[col] = colSubs[col] || []).push({ next, err }); ensureRealtime();
          firstLoad().then((rows) => next(colSnap(rows.filter((r) => colOf(r.path) === col)))).catch((e) => err && err(e));
          return () => {};
        },
      };
    },
  };

  // ---------- الملفات ----------
  const EXT = { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov' };
  const ASSETS = {
    async upload(blob, opts) {
      const type = (opts && opts.type) || blob.type || 'application/octet-stream';
      const id = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)) + (EXT[type] || '');
      const { error } = await sb.storage.from(BUCKET).upload(id, blob, { contentType: type, upsert: false });
      if (error) throw errOf(error);
      return { id, url: '' };
    },
    async delete(id) { const { error } = await sb.storage.from(BUCKET).remove([id]); if (error) throw errOf(error); return { deleted: true }; },
  };
  const signed = {};
  window.RV_BLOB_URL = async (id) => {
    const c = signed[id];
    if (c && c.exp > Date.now()) return c.url;
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(id, 6 * 3600);
    if (error) throw errOf(error);
    signed[id] = { url: data.signedUrl, exp: Date.now() + 5 * 3600 * 1000 };
    return data.signedUrl;
  };

  window.claude = { use: async (n) => (n === 'db' ? DBAPI : n === 'assets' ? ASSETS : null) };
})();
