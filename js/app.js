/* =====================================================================
   Second Opnion – Office Expense Manager
   Plain JavaScript + Supabase. No build step.
   ===================================================================== */
(() => {
  'use strict';

  const C = window.APP_CONFIG || {};
  const DEAL = C.DEAL_TYPES || {};
  const BUCKET = 'bills';

  // ---------- small helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => Number(v) || 0;
  const sum = (arr, k) => arr.reduce((a, r) => a + num(typeof k === 'function' ? k(r) : r[k]), 0);
  const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const inr = n => inrFmt.format(num(n));
  const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  // centre button of the bottom bar: Check In → Check Out → "Out"; a new day (after 12 midnight) shows Check In again
  let tabDay = null;
  function tabInLabel() {
    const tin = document.querySelector('.tabbar .tab-in'); if (!tin || !S.me) return;
    const r0 = attRow(S.me.id, today());
    const st = !r0 || !r0.check_in ? 'in' : r0.check_out ? 'done' : 'out';
    tin.lastChild.textContent = st === 'in' ? 'Check In' : st === 'out' ? 'Check Out' : 'Out झालं';
    // after Out nothing can be done from this button until 12 midnight (a new day brings Check In back)
    const done = st === 'done';
    tin.classList.toggle('tab-done', done);
    tin.firstChild.textContent = done ? '✅' : '🕘';
    if (done) { tin.setAttribute('aria-disabled', 'true'); tin.setAttribute('tabindex', '-1'); tin.title = 'आजचं Out झालं. रात्री 12 नंतर Check In'; }
    else { tin.removeAttribute('aria-disabled'); tin.removeAttribute('tabindex'); tin.title = ''; }
    setTimeout(loadOutPh, 600);
  }
  // the Out photo on "today" card
  function loadOutPh() {
    document.querySelectorAll('img[data-outph]:not([src])').forEach(i => signedUrl(i.dataset.outph).then(u => { i.src = u; i.hidden = false; }).catch(() => {}));
  }
  setInterval(() => {
    const d = today();
    if (!S.me) return;
    if (tabDay && d !== tabDay) { tabDay = d; refresh(); }
    else { tabDay = d; tabInLabel(); }
  }, 60000);
  const fmtDate = d => {
    if (!d) return '—';
    const x = new Date(String(d).length === 10 ? d + 'T00:00:00' : d);
    return isNaN(x) ? '—' : x.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  const fmtDateTime = d => d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const monthKey = d => String(d || '').slice(0, 7);
  const monthLabel = m => { const [y, mo] = m.split('-'); return new Date(+y, +mo - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }); };
  const fyStart = () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-04-01`; };
  const initials = n => String(n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const dealLabel = t => (DEAL[t] && DEAL[t].label) || t;

  const ICON = {
    dash: '<path d="M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z"/>',
    income: '<path d="M6 4h12M6 9h12M15 20 7 12h2.5a4 4 0 0 0 0-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    add: '<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    check: '<path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    report: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    team: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    menu: '<path d="M3 6h18M3 12h18M3 18h18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    clock: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
  };
  const icon = k => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICON[k]}</svg>`;

  const S = { sb: null, user: null, me: null, profiles: {}, profileList: [], incomes: [], expenses: [], attendance: [], moves: [], attMissing: false, stationery: [], assets: [], leaves: [], notes: [], empSal: [], slips: [], salSettings: null, notices: [], noticeReads: [], empProfiles: [], statMissing: false, stationeryDraft: null };
  const isAdmin = () => !!(S.me && S.me.role === 'admin' && S.me.active);
  // a real name has first + last; the default made from the email ("rohidasgirange13") does not count
  const realName = p => { const n = String((p && p.full_name) || '').trim(); return n && !(p.email && n === String(p.email).split('@')[0]) ? n : ''; };
  const personName = id => (S.profiles[id] && (realName(S.profiles[id]) || S.profiles[id].email)) || '—';

  // ---------- toast / modal / busy ----------
  function toast(msg, type = '') {
    const t = document.createElement('div');
    t.className = 'toast ' + type;
    t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), type === 'err' ? 6000 : 3200);
  }
  function fail(e) { console.error(e); toast((e && (e.message || e.error_description)) || String(e), 'err'); }

  function modal(title, body, onMount) {
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="Close">&times;</button></div>
      <div class="modal-body">${body}</div></div>`;
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
    if (onMount) onMount(wrap, close);
    const first = wrap.querySelector('input,textarea,select');
    if (first) setTimeout(() => first.focus(), 50);
    return close;
  }

  async function busy(btn, fn) {
    const html = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span> Please wait…';
    try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = html; }
  }

  function logoHTML(cls = 'logo') {
    return `<img class="${cls}" src="logo.png" alt="${esc(C.BRAND || '')} logo">`;
  }
  function fixLogos(root = document) {
    $$('img.logo', root).forEach(img => {
      const swap = () => { const d = document.createElement('div'); d.className = 'logo logo-fb'; d.textContent = 'SO'; img.replaceWith(d); };
      if (img.complete && img.naturalWidth === 0) swap(); else img.addEventListener('error', swap, { once: true });
    });
  }

  // ---------- data ----------
  async function fetchAll(table, orders) {
    let out = [], from = 0;
    const size = 1000;
    for (;;) {
      let q = S.sb.from(table).select('*');
      orders.forEach(([c, asc]) => { q = q.order(c, { ascending: asc }); });
      const { data, error } = await q.range(from, from + size - 1);
      if (error) throw error;
      out = out.concat(data || []);
      if (!data || data.length < size) break;
      from += size;
    }
    return out;
  }

  async function loadData() {
    const jobs = [
      fetchAll('profiles', [['full_name', true]]),
      fetchAll('expenses', [['expense_date', false], ['id', false]])
    ];
    if (isAdmin()) jobs.push(fetchAll('incomes', [['entry_date', false], ['id', false]]));
    const [p, e, i] = await Promise.all(jobs);
    S.profileList = p;
    S.profiles = Object.fromEntries(p.map(x => [x.id, x]));
    S.expenses = e;
    S.incomes = i || [];
    try { S.attendance = await fetchAll('attendance', [['att_date', false], ['id', false]]); S.attMissing = false; }
    catch (err) { S.attendance = []; S.attMissing = true; console.warn('attendance table not ready', err); }
    try { S.moves = S.attMissing ? [] : await fetchAll('attendance_moves', [['at', true], ['id', true]]); } catch (err) { S.moves = []; }
    try {
      await S.sb.rpc('leave_expire').then(() => {}, () => {});
      const [st, as, lv] = await Promise.all([fetchAll('stationery_requests', [['id', false]]), fetchAll('company_assets', [['id', false]]), fetchAll('leave_requests', [['id', false]])]);
      try { const ho = await S.sb.rpc('my_handovers'); S.handovers = ho.error ? [] : (ho.data || []); } catch (eH) { S.handovers = []; }
      S.stationery = st; S.assets = as; S.leaves = lv; S.statMissing = false;
      try { const { data: nt } = await S.sb.from('notifications').select('*').order('id', { ascending: false }).range(0, 49); S.notes = nt || []; } catch (e2) { S.notes = []; }
    } catch (err) { S.stationery = []; S.assets = []; S.leaves = []; S.statMissing = true; console.warn('stationery/assets not ready', err); }
    try {
      const [ss, es, sl] = await Promise.all([fetchAll('salary_settings', [['id', true]]), fetchAll('employee_salary', [['user_id', true]]), fetchAll('salary_slips', [['cycle_from', false], ['id', false]])]);
      S.salSettings = ss[0] || null; S.empSal = es; S.slips = sl; S.salMissing = false;
    } catch (err) { S.salSettings = null; S.empSal = []; S.slips = []; S.salMissing = true; console.warn('salary tables not ready', err); }
    try {
      const [nb, nr] = await Promise.all([fetchAll('notices', [['id', false]]), fetchAll('notice_reads', [['notice_id', false]])]);
      S.notices = nb; S.noticeReads = nr; S.nbMissing = false;
    } catch (err) { S.notices = []; S.noticeReads = []; S.nbMissing = true; console.warn('notice board not ready', err); }
    try { S.epChanges = await fetchAll('employee_profile_changes', [['id', false]]); } catch (eC) { S.epChanges = []; }
    try { S.attFixes = await fetchAll('attendance_fixes', [['id', false]]); } catch (eF) { S.attFixes = []; }
    try { S.empProfiles = await fetchAll('employee_profiles', [['user_id', true]]); S.epMissing = false; }
    catch (err) { S.empProfiles = []; S.epMissing = true; console.warn('employee profile not ready', err); }
    try { S.visitItems = S.attMissing ? [] : await fetchAll('visit_items', [['id', true]]); } catch (e4) { S.visitItems = []; }
    S.teamToday = [];
    if (!isAdmin() && !S.attMissing) { try { const { data, error } = await S.sb.rpc('team_today'); if (!error) S.teamToday = data || []; } catch (e3) { S.teamToday = []; } }
    await loadPhotos();
    if (S.profiles[S.me.id]) S.me = S.profiles[S.me.id];
    updateBadges();
  }

  // Refresh button: if a newer version of the app is live, load it now (no need to close the app); otherwise just fresh data
  async function newVersion() {
    if (window.SO_DEMO) return false;
    try {
      const mine = ((document.querySelector('script[src*="js/app.js"]') || {}).src || '').match(/[?&]v=(\d+)/);
      const html = await (await fetch('index.html?check=' + Date.now(), { cache: 'no-store' })).text();
      const live = html.match(/js\/app\.js\?v=(\d+)/);
      if (!mine || !live || +live[1] <= +mine[1]) return false;
      toast('ॲपचा नवीन बदल येतोय…', 'ok');
      try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); } catch (_) {}
      try { if (window.caches) for (const k of await caches.keys()) await caches.delete(k); } catch (_) {}
      location.reload();
      return true;
    } catch (_) { return false; }
  }
  async function refresh() {
    try { await loadData(); route(); } catch (e) { fail(e); }
  }

  // ---------- files: Google Drive (via Apps Script) or Supabase storage ----------
  const isDrive = p => /^gdrive:/.test(p || '');
  async function drive(body) {
    const { data: { session } } = await S.sb.auth.getSession();
    const r = await fetch(C.DRIVE_UPLOAD_URL, { method: 'POST', body: JSON.stringify(Object.assign({ token: session && session.access_token }, body)) });
    const txt = await r.text(); let j;
    try { j = JSON.parse(txt); } catch (_) { throw new Error(`Drive script ने data दिला नाही (HTTP ${r.status}). Deployment तपासा: ${txt.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140)}`); }
    if (j.error) throw new Error("Drive: " + j.error);
    return j;
  }
  const toB64 = file => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(file); });
  // returns { path, error }; path is "gdrive:<id>" for Drive files
  async function putFile(path, file) {
    file = await compressImage(file);
    if (uploadTypeError(file)) return { path: null, error: new Error(uploadTypeError(file)) };
    if (file.size > 10 * 1024 * 1024) return { path: null, error: new Error('File 10 MB पेक्षा मोठी आहे. PDF छोटी करा किंवा फोटो टाका.') };
    if (C.DRIVE_UPLOAD_URL) {
      try {
        const kind = (path.match(/-(checkin|in|leave|reach|out|product|payment|partner)-/) || [, 'bills'])[1];
        const j = await drive({ action: 'upload', owner: path.split('/')[0], name: path.split('/').pop(), mime: file.type, kind, data: await toB64(file) });
        return { path: 'gdrive:' + j.id, error: null };
      } catch (e) { return { path: null, error: e }; }
    }
    const up = await S.sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    return { path: up.error ? null : path, error: up.error };
  }
  const driveCache = {};
  async function signedUrl(path, seconds = 3600) {
    if (isDrive(path)) {
      if (!driveCache[path]) {
        const j = await drive({ action: 'get', id: path.slice(7) });
        const bin = atob(j.data), arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        driveCache[path] = URL.createObjectURL(new Blob([arr], { type: j.mime }));
      }
      return driveCache[path];
    }
    const { data, error } = await S.sb.storage.from(BUCKET).createSignedUrl(path, seconds);
    if (error) throw error;
    return data.signedUrl;
  }

  async function openBill(path) {
    const w = window.open('', '_blank');
    try {
      const url = await signedUrl(path);
      if (w) w.location.href = url; else location.href = url;
    } catch (e) { if (w) w.close(); fail(e); }
  }

  // ---------- boot ----------
  async function init() {
    const bad = v => !v || /YOUR-/.test(v);
    if (bad(C.SUPABASE_URL) || bad(C.SUPABASE_ANON_KEY) || !window.supabase) return renderSetupNeeded();
    S.sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);

    S.sb.auth.onAuthStateChange((evt) => {
      if (evt === 'SIGNED_OUT') { S.user = null; S.me = null; const ef = document.getElementById('epFull'); if (ef) ef.remove(); renderLogin(); }
      if (evt === 'PASSWORD_RECOVERY') setTimeout(() => changePassword(true), 300);
    });
    window.addEventListener('hashchange', route);

    const { data: { session } } = await S.sb.auth.getSession();
    if (session) await afterLogin(session.user); else renderLogin();
  }

  async function afterLogin(user) {
    S.user = user;
    const { data, error } = await S.sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (error || !data) { toast('Profile not found. Please ask Admin.', 'err'); await S.sb.auth.signOut(); return; }
    if (!data.active) { toast('Your account is inactive. Please contact Admin.', 'err'); await S.sb.auth.signOut(); return; }
    S.me = data;
    renderShell();
    try { await loadData(); } catch (e) { fail(e); }
    route();
    startNoticeWatch();
  }

  function renderSetupNeeded() {
    $('#root').innerHTML = `<div class="setup card">
      <h3>Setup pending</h3>
      <p>Open <code>js/config.js</code> and paste your Supabase <b>Project URL</b> and <b>anon public key</b>.
      See <code>README.md</code> for step-by-step instructions.</p>
      <p class="muted">js/config.js मध्ये Supabase URL आणि anon key टाका. सविस्तर माहिती README मध्ये आहे.</p></div>`;
  }

  // ---------- login ----------
  function renderLogin() {
    $('#root').innerHTML = `
      <div class="login-page"><div class="login-card">
        <div class="login-brand">${logoHTML()}<h1>${esc(C.APP_NAME || 'Office Expense Manager')}</h1><p>${esc(C.APP_SUB || '')}</p></div>
        <form id="loginForm" class="form" style="grid-template-columns:1fr">
          <div class="field"><label>Email</label><input class="input" type="email" name="email" required autocomplete="username"></div>
          <div class="field"><label>Password</label><input class="input" type="password" name="password" required autocomplete="current-password"></div>
          <button class="btn btn-gold btn-block" type="submit">Login</button>
          <button class="btn btn-ghost btn-block btn-sm" type="button" id="forgotBtn">Forgot password?</button>
        </form>
        <p class="login-sub">${esc(C.BRAND)} · ${esc(C.TAGLINE)}</p>
      </div></div>`;
    fixLogos();
    const f = $('#loginForm');
    f.addEventListener('submit', e => {
      e.preventDefault();
      const btn = f.querySelector('button[type=submit]');
      busy(btn, async () => {
        const { data, error } = await S.sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
        if (error) return toast(error.message === 'Invalid login credentials' ? 'Wrong email or password' : error.message, 'err');
        await afterLogin(data.user);
      });
    });
    $('#forgotBtn').addEventListener('click', async () => {
      const email = f.email.value.trim();
      if (!email) return toast('Type your email first, then click Forgot password.', 'err');
      const { error } = await S.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      if (error) return fail(error);
      toast('Password reset link sent to ' + email, 'ok');
    });
  }

  function changePassword(fromRecovery) {
    modal(fromRecovery ? 'Set a new password' : 'Change password', `
      <form class="form" id="pwForm">
        <div class="field"><label>New password</label><input class="input" type="password" name="p1" minlength="6" required autocomplete="new-password"></div>
        <div class="field"><label>Confirm password</label><input class="input" type="password" name="p2" minlength="6" required autocomplete="new-password"></div>
        <div class="form-actions"><button class="btn btn-gold" type="submit">Save password</button></div>
      </form>`, (w, close) => {
      const f = $('#pwForm', w);
      f.addEventListener('submit', e => {
        e.preventDefault();
        if (f.p1.value !== f.p2.value) return toast('Passwords do not match', 'err');
        busy(f.querySelector('button'), async () => {
          const { error } = await S.sb.auth.updateUser({ password: f.p1.value });
          if (error) return fail(error);
          toast('Password updated', 'ok'); close();
          if (fromRecovery && !S.me) { const { data } = await S.sb.auth.getUser(); if (data.user) afterLogin(data.user); }
        });
      });
    });
  }

  // =====================================================================
  //  SALARY / पगार: app works it out from attendance, Owner decides the
  //  final amount, Admin records the payment, each person downloads own slip
  // =====================================================================
  const SAL_DEF = { day_basis: 30, late_free_marks: 0, late_marks_per_cut: 3, late_cut_days: 0.5 };
  const salSet = () => Object.assign({}, SAL_DEF, S.salSettings || {});
  const monthlyOf = uid => { const r = S.empSal.find(x => x.user_id === uid); return r ? num(r.monthly_salary) : null; };
  const slipOf = (uid, from) => S.slips.find(x => x.user_id === uid && x.cycle_from === from);
  const r2 = n => Math.round(num(n) * 100) / 100;
  const SLIP_ST = { draft: ['Draft / तयार', 'pending'], approved: ['Approved / मंजूर', 'approved'], paid: ['Paid / पगार दिला', 'paid'] };
  const slipBadge = s => `<span class="badge b-${(SLIP_ST[s] || ['', 'type'])[1]}">${esc((SLIP_ST[s] || [s])[0])}</span>`;

  function calcSalary(uid, c) {
    const st = salSet(), ms = monthlyOf(uid) || 0, s = attSummary(uid, c.from, c.to);
    const lateOver = Math.max(0, s.late - num(st.late_free_marks));
    const lateCut = Math.floor(lateOver / Math.max(1, num(st.late_marks_per_cut))) * num(st.late_cut_days);
    const cut = s.unpaid + s.absent + s.noEntry + s.lvRep + s.half * 0.5 + lateCut;
    const per = r2(ms / Math.max(1, num(st.day_basis)));
    const net = Math.max(0, Math.round(ms - cut * per));
    return { monthly_salary: ms, working_days: s.working, present_days: s.present, half_days: s.half, paid_leave: s.paid, unpaid_leave: s.unpaid,
      leave_pending: s.lvRep, absent_days: s.absent, no_entry_days: s.noEntry, late_marks: s.late, late_cut_days: lateCut, cut_days: cut, per_day: per, computed_net: net };
  }

  function slipHTML(x) {
    const p = S.profiles[x.user_id] || {};
    const cutAmt = Math.round(num(x.cut_days) * num(x.per_day));
    const rowsA = [['Working days / कामाचे दिवस', x.working_days], ['Present / हजर', x.present_days], ['Half day / अर्धा दिवस', x.half_days], ['Paid leave / पगारी रजा', x.paid_leave],
      ['Unpaid leave / बिनपगारी रजा', x.unpaid_leave], ['Leave, process pending / प्रलंबित रजा', x.leave_pending], ['Absent / गैरहजर', x.absent_days], ['No entry / नोंद नाही', x.no_entry_days], ['Late marks / उशिरा', x.late_marks]];
    const rowsB = [['Monthly salary / मासिक पगार', inr(x.monthly_salary)], [`Days cut / कापलेले दिवस (${num(x.cut_days)} × ${inr(x.per_day)})`, '− ' + inr(cutAmt)],
      ['Late-mark cut (days) / उशिराचा कट', num(x.late_cut_days)], ['Other deductions / इतर कपात', '− ' + inr(x.other_deduction)], ['Bonus / बोनस', '+ ' + inr(x.bonus)]];
    return `<div class="slip" id="slipDoc">
      <div class="slip-head">${logoHTML('logo slip-logo')}<div><div class="slip-co">${esc(C.BRAND)}</div><div class="muted">${esc(C.TAGLINE || '')}</div></div>
        <div class="slip-title">Salary slip / पगार स्लिप<div class="muted">${esc(fmtDate(x.cycle_from))} – ${esc(fmtDate(x.cycle_to))}</div></div></div>
      <div class="slip-who"><div><b>${esc(realName(p) || p.email || '')}</b><div class="muted">${esc(p.email || '')}</div></div>
        <div>${x.status === 'paid' ? `Paid on ${esc(fmtDate(x.paid_on))} · ${esc(x.pay_method === 'cash' ? 'Cash' : 'Online')}${x.pay_ref ? ' · ' + esc(x.pay_ref) : ''}` : slipBadge(x.status)}</div></div>
      <div class="slip-cols"><table>${rowsA.map(([a, b]) => `<tr><td>${esc(a)}</td><td class="num">${esc(String(num(b)))}</td></tr>`).join('')}</table>
        <table>${rowsB.map(([a, b]) => `<tr><td>${esc(a)}</td><td class="num">${esc(String(b))}</td></tr>`).join('')}
          <tr class="slip-net"><td>Net salary / निव्वळ पगार</td><td class="num">${inr(x.status === 'paid' ? x.paid_amount : x.final_amount)}</td></tr></table></div>
      ${x.note ? `<p class="muted">Note: ${esc(x.note)}</p>` : ''}
      <p class="muted slip-foot">This is a computer-generated slip from ${esc(C.APP_NAME || 'SO Team')}.</p></div>`;
  }
  function openSlip(id) {
    const x = S.slips.find(s => String(s.id) === String(id));
    modal('Salary slip / पगार स्लिप', slipHTML(x) + `<div class="form-actions no-print"><button class="btn btn-gold" data-print>⬇ Download / Print (PDF)</button></div>`, w => {
      fixLogos(w);
      $('[data-print]', w).onclick = () => { document.body.classList.add('printing-slip'); setTimeout(() => { window.print(); setTimeout(() => document.body.classList.remove('printing-slip'), 500); }, 50); };
    });
  }

  function viewSalary() {
    if (S.salMissing) { setTitle('Salary / पगार'); $('#view').innerHTML = '<div class="card"><p class="muted">Run salary.sql in Supabase first.</p></div>'; return; }
    return isAdmin() ? adminSalary() : memberSalary();
  }

  function memberSalary() {
    setTitle('My salary / माझा पगार', 'फक्त तुमचा पगार तुम्हाला दिसतो');
    const mine = S.slips.filter(x => x.user_id === S.me.id).sort((a, b) => b.cycle_from.localeCompare(a.cycle_from));
    const ms = monthlyOf(S.me.id);
    $('#view').innerHTML = `<div class="kpis">${kpi('Monthly salary', ms === null ? '—' : inr(ms), 'Admin ने ठरवलेला', 'green')}${kpi('Slips', mine.filter(x => x.status === 'paid').length, 'downloadable', 'blue')}</div>
      <div class="card"><div class="card-head"><h3>Month-wise salary / महिन्यानुसार पगार</h3></div>
      <div class="table-wrap"><table><thead><tr><th>Pay cycle</th><th class="num">Net</th><th>Status</th><th></th></tr></thead>
      <tbody>${mine.map(x => `<tr><td>${esc(fmtDate(x.cycle_from))} – ${esc(fmtDate(x.cycle_to))}</td><td class="num">${inr(x.status === 'paid' ? x.paid_amount : x.final_amount)}</td>
        <td>${slipBadge(x.status)}${x.status === 'paid' ? `<div class="sub">${esc(fmtDate(x.paid_on))}</div>` : '<div class="sub muted">पगार दिल्यावर स्लिप मिळेल</div>'}</td>
        <td>${x.status === 'paid' ? `<button class="btn btn-gold btn-sm" data-slip="${x.id}">⬇ Slip</button>` : `<button class="btn btn-ghost btn-sm" data-slip="${x.id}">View</button>`}</td></tr>`).join('') || emptyRow(4, 'No salary yet')}</tbody></table></div></div>`;
    $('#view').onclick = e => { const b = e.target.closest('[data-slip]'); if (b) openSlip(b.dataset.slip); };
  }

  function adminSalary() {
    setTitle('Salary / पगार', 'हजेरीवरून पगार · Owner अंतिम ठरवतात');
    let back = 1;
    const draw = () => {
      const st = salSet(), c = cycleRange(back);
      const ppl = activePeople();
      const list = ppl.map(p => ({ p, ms: monthlyOf(p.id), k: calcSalary(p.id, c), sl: slipOf(p.id, c.from) }));
      const tot = k => list.reduce((a, x) => a + num(x.sl ? (k === 'paid' ? (x.sl.status === 'paid' ? x.sl.paid_amount : 0) : x.sl.final_amount) : (k === 'paid' ? 0 : x.k.computed_net)), 0);
      $('#view').innerHTML = `
        <div class="card"><div class="card-head"><h3>Rules / नियम</h3><span class="hint">उशिराचा कट Admin ठरवतो</span></div>
          <form class="form" id="salRules">
            <div class="field"><label>Per-day pay = monthly ÷</label><input class="input" type="number" min="1" step="1" name="day_basis" value="${num(st.day_basis)}"></div>
            <div class="field"><label>Late marks free per month / माफ उशिरा</label><input class="input" type="number" min="0" step="1" name="late_free_marks" value="${num(st.late_free_marks)}"></div>
            <div class="field"><label>Then every … late marks / नंतर प्रत्येक</label><input class="input" type="number" min="1" step="1" name="late_marks_per_cut" value="${num(st.late_marks_per_cut)}"></div>
            <div class="field"><label>… cut days of pay / इतके दिवस कट</label><input class="input" type="number" min="0" step="0.5" name="late_cut_days" value="${num(st.late_cut_days)}"></div>
            <div class="field full muted" style="font-size:12.5px">आत्ता: महिन्यात ${num(st.late_free_marks)} उशिरा माफ, नंतर प्रत्येक ${num(st.late_marks_per_cut)} उशिराला ${num(st.late_cut_days)} दिवसाचा पगार कट. बिनपगारी रजा, गैरहजर, नोंद नसलेले दिवस आणि फायनल मंजुरी न झालेली रजा पूर्ण दिवस कट; अर्धा दिवस अर्धा कट.</div>
            <div class="form-actions"><button class="btn btn-ghost" type="submit">Save rules</button></div></form></div>
        <div class="card"><div class="card-head"><h3>Monthly salary / पगार</h3><div class="filters"><select class="input" id="salCycle">${cycleOptions()}</select><button class="btn btn-ghost btn-sm" id="salCsv">⬇ CSV</button></div></div>
          <div class="kpis">${kpi('Computed / ॲपचा हिशोब', inr(tot('final')), esc(c.label), 'blue')}${kpi('Paid / दिले', inr(tot('paid')), `${list.filter(x => x.sl && x.sl.status === 'paid').length} of ${list.length}`, 'green')}</div>
          <div class="table-wrap"><table><thead><tr><th>Name</th><th class="num">Monthly</th><th class="num">Present</th><th class="num">Leave paid / unpaid / pending</th><th class="num">Absent + no entry</th><th class="num">Late (cut days)</th><th class="num">Days cut</th><th class="num">Computed</th><th class="num">Final</th><th>Status</th><th></th></tr></thead>
          <tbody>${list.map(({ p, ms, k, sl }) => `<tr><td><b>${esc(realName(p) || p.email)}</b>${payHold(p.id, c.from, c.to) ? '<div class="reason">⚠ रजा प्रक्रिया अपूर्ण</div>' : ''}</td>
            <td class="num">${ms === null ? `<button class="btn btn-ghost btn-sm" data-setsal="${p.id}">Set</button>` : `${inr(ms)} <button class="btn btn-ghost btn-sm" data-setsal="${p.id}">✎</button>`}</td>
            <td class="num">${k.present_days}${k.half_days ? ' + ' + k.half_days + '×½' : ''}</td><td class="num">${k.paid_leave} / ${k.unpaid_leave} / ${k.leave_pending}</td><td class="num">${k.absent_days + k.no_entry_days}</td>
            <td class="num">${k.late_marks} (${k.late_cut_days})</td><td class="num">${k.cut_days}</td><td class="num">${ms === null ? '—' : inr(k.computed_net)}</td>
            <td class="num">${sl ? inr(sl.status === 'paid' ? sl.paid_amount : sl.final_amount) : '—'}</td><td>${sl ? slipBadge(sl.status) : '<span class="badge b-nobill">Not started</span>'}</td>
            <td>${ms === null ? '' : !sl || sl.status === 'draft' ? `<button class="btn btn-dark btn-sm" data-review="${p.id}">Review</button>`
              : sl.status === 'approved' ? `<button class="btn btn-green btn-sm" data-paysal="${sl.id}">Salary Paid</button> <button class="btn btn-ghost btn-sm" data-slip="${sl.id}">Slip</button>` : `<button class="btn btn-ghost btn-sm" data-slip="${sl.id}">⬇ Slip</button>`}</td></tr>`).join('') || emptyRow(11, 'No team members')}</tbody></table></div>
          <p class="muted" style="margin:10px 0 0">Review मध्ये ॲपचा हिशोब दिसतो; अंतिम पगार Owner ठरवतात आणि Approve करतात. पगार दिल्यावर दिलेली रक्कम टाकून Salary Paid. प्रत्येकाला फक्त स्वतःची स्लिप दिसते.</p></div>`;
      $('#salCycle').value = String(back);
      $('#salCycle').addEventListener('input', e => { back = Number(e.target.value); draw(); });
      $('#salCsv').onclick = () => downloadCSV(`salary_${c.from}_to_${c.to}.csv`, [
        ['Name', 'Email', 'Cycle from', 'Cycle to', 'Monthly', 'Working days', 'Present', 'Half days', 'Paid leave', 'Unpaid leave', 'Leave pending', 'Absent', 'No entry', 'Late marks', 'Late cut days', 'Days cut', 'Per day', 'Computed', 'Other deduction', 'Bonus', 'Final', 'Status', 'Paid on', 'Paid amount', 'Mode', 'Ref'],
        ...list.map(({ p, ms, k, sl }) => [p.full_name, p.email, c.from, c.to, ms, k.working_days, k.present_days, k.half_days, k.paid_leave, k.unpaid_leave, k.leave_pending, k.absent_days, k.no_entry_days, k.late_marks, k.late_cut_days, k.cut_days, k.per_day, k.computed_net,
          sl ? sl.other_deduction : '', sl ? sl.bonus : '', sl ? sl.final_amount : '', sl ? sl.status : '', sl ? sl.paid_on || '' : '', sl ? sl.paid_amount || '' : '', sl ? sl.pay_method || '' : '', sl ? sl.pay_ref || '' : ''])]);
      $('#salRules').addEventListener('submit', e => { e.preventDefault(); const f = e.target.elements;
        busy(e.target.querySelector('button'), async () => {
          const row = { day_basis: num(f.day_basis.value) || 30, late_free_marks: num(f.late_free_marks.value), late_marks_per_cut: Math.max(1, num(f.late_marks_per_cut.value)), late_cut_days: num(f.late_cut_days.value) };
          const { error } = await S.sb.from('salary_settings').update(row).eq('id', 1);
          if (error) return fail(error);
          toast('Rules saved ✔', 'ok'); await loadData(); draw();
        }); });
      $('#view').onclick = e => {
        const ss = e.target.closest('[data-setsal]'); if (ss) return setSalary(ss.dataset.setsal, draw);
        const rv = e.target.closest('[data-review]'); if (rv) return reviewSalary(rv.dataset.review, c, draw);
        const ps = e.target.closest('[data-paysal]'); if (ps) return paySalary(ps.dataset.paysal, draw);
        const sp = e.target.closest('[data-slip]'); if (sp) openSlip(sp.dataset.slip);
      };
    };
    draw();
  }

  function setSalary(uid, done) {
    const cur = monthlyOf(uid);
    modal(`Monthly salary · ${personName(uid)}`, `<form class="form" id="ssf"><div class="field full"><label>Monthly salary (₹) / मासिक पगार</label><input class="input" type="number" min="0" step="1" name="m" value="${cur === null ? '' : cur}" required></div>
      <div class="form-actions"><button class="btn btn-gold" type="submit">Save</button></div></form>`, (w, close) => {
      const f = $('#ssf', w); f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button'), async () => {
        const m = num(f.elements.m.value);
        const { error } = cur === null ? await S.sb.from('employee_salary').insert({ user_id: uid, monthly_salary: m }) : await S.sb.from('employee_salary').update({ monthly_salary: m }).eq('user_id', uid);
        if (error) return fail(error);
        toast('Salary saved ✔', 'ok'); close(); await loadData(); done();
      }); });
    });
  }

  function reviewSalary(uid, c, done) {
    const k = calcSalary(uid, c), sl = slipOf(uid, c.from);
    const od = sl ? num(sl.other_deduction) : 0, bn = sl ? num(sl.bonus) : 0;
    modal(`Salary · ${personName(uid)} · ${c.label}`, `
      ${payHold(uid, c.from, c.to) ? '<div class="reason" style="margin-bottom:10px">⚠ या महिन्यात रजेची प्रक्रिया अपूर्ण आहे (फायनल मंजुरी / उशिरा अर्ज). ती रजा सध्या कट म्हणून धरली आहे.</div>' : ''}
      <table class="mini"><tbody>
        <tr><td>Monthly salary</td><td class="num">${inr(k.monthly_salary)}</td></tr>
        <tr><td>Present / half day</td><td class="num">${k.present_days} / ${k.half_days}</td></tr>
        <tr><td>Leave paid / unpaid / pending</td><td class="num">${k.paid_leave} / ${k.unpaid_leave} / ${k.leave_pending}</td></tr>
        <tr><td>Absent / no entry</td><td class="num">${k.absent_days} / ${k.no_entry_days}</td></tr>
        <tr><td>Late marks → cut days</td><td class="num">${k.late_marks} → ${k.late_cut_days}</td></tr>
        <tr><td>Days cut × per day</td><td class="num">${k.cut_days} × ${inr(k.per_day)}</td></tr>
        <tr><td><b>App's computed salary</b></td><td class="num"><b>${inr(k.computed_net)}</b></td></tr></tbody></table>
      <form class="form" id="rvf" style="margin-top:12px">
        <div class="field"><label>Other deductions (PF, PT, advance) / इतर कपात</label><input class="input" type="number" min="0" step="1" name="od" value="${od}"></div>
        <div class="field"><label>Bonus / बोनस</label><input class="input" type="number" min="0" step="1" name="bn" value="${bn}"></div>
        <div class="field"><label>Final salary (Owner decides) / अंतिम पगार</label><input class="input" type="number" min="0" step="1" name="fin" value="${sl ? num(sl.final_amount) : k.computed_net}" required></div>
        <div class="field"><label>Note / टीप</label><input class="input" name="note" value="${esc((sl && sl.note) || '')}"></div>
        <div class="form-actions"><button class="btn btn-ghost" type="submit" data-st="draft">Save draft</button><button class="btn btn-green" type="submit" data-st="approved">Approve / मंजूर</button></div></form>`, (w, close) => {
      const f = $('#rvf', w), el = f.elements;
      const sync = () => { el.fin.value = Math.max(0, Math.round(k.computed_net - num(el.od.value) + num(el.bn.value))); };
      el.od.addEventListener('input', sync); el.bn.addEventListener('input', sync);
      let st = 'draft'; $$('[data-st]', f).forEach(b => b.addEventListener('click', () => { st = b.dataset.st; }));
      f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector(`[data-st=${st}]`), async () => {
        const row = Object.assign({}, k, { cycle_to: c.to, other_deduction: num(el.od.value), bonus: num(el.bn.value), final_amount: num(el.fin.value), note: el.note.value.trim() || null, status: st });
        const { error } = sl ? await S.sb.from('salary_slips').update(row).eq('id', sl.id) : await S.sb.from('salary_slips').insert(Object.assign({ user_id: uid, cycle_from: c.from }, row));
        if (error) return fail(error);
        toast(st === 'approved' ? 'Salary approved ✔ पगार दिल्यावर Salary Paid दाबा' : 'Draft saved', 'ok'); close(); await loadData(); done();
      }); });
    });
  }

  function paySalary(id, done) {
    const sl = S.slips.find(x => String(x.id) === String(id));
    modal(`Salary paid · ${personName(sl.user_id)}`, `<form class="form" id="psf">
      <div class="field"><label>Paid on / तारीख</label><input class="input" type="date" name="on" value="${today()}" required></div>
      <div class="field"><label>Amount paid (₹) / रक्कम</label><input class="input" type="number" min="0" step="1" name="amt" value="${num(sl.final_amount)}" required></div>
      <div class="field"><label>Mode / कसा</label><select class="input" name="m"><option value="online">Online / बँक</option><option value="cash">Cash / रोख</option></select></div>
      <div class="field"><label>UTR / reference / कोणाकडे दिले</label><input class="input" name="ref"></div>
      <div class="form-actions"><button class="btn btn-green" type="submit">Salary Paid / पगार दिला</button></div></form>`, (w, close) => {
      const f = $('#psf', w), el = f.elements;
      f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button'), async () => {
        const { error } = await S.sb.from('salary_slips').update({ status: 'paid', paid_on: el.on.value, paid_amount: num(el.amt.value), pay_method: el.m.value, pay_ref: el.ref.value.trim() || null }).eq('id', sl.id);
        if (error) return fail(error);
        toast('Marked paid ✔ त्यांना स्लिप दिसेल', 'ok'); close(); await loadData(); done();
      }); });
    });
  }


  // =====================================================================
  //  TEAM CALENDAR / सुट्ट्यांचं कॅलेंडर: holidays, weekly offs, who is on leave
  //  (everyone sees it; no reasons, work lists or salary here)
  // =====================================================================
  const HOLIDAYS = C.HOLIDAYS || {};
  const firstName = uid => { const parts = (personName(uid) || '').split(' '), f = parts[0];
    const dup = activePeople().filter(p => (realName(p) || p.email || '').split(' ')[0] === f).length > 1;
    return dup && parts[1] ? `${f} ${parts[1][0]}.` : f; };
  async function viewCalendar() {
    setTitle('Team calendar / कॅलेंडर', 'सरकारी सुट्ट्या · weekly off · कोण रजेवर');
    let ym = today().slice(0, 7);
    const draw = async () => {
      const [y, m] = ym.split('-').map(Number);
      const first = new Date(y, m - 1, 1), last = new Date(y, m, 0);
      const from = isoLocal(first), to = isoLocal(last);
      let lv = [];
      if (!S.statMissing) { const { data, error } = await S.sb.rpc('team_leaves', { p_from: from, p_to: to }); if (!error) lv = data || []; }
      const ppl = activePeople();
      const cells = [];
      for (let i = 0; i < first.getDay(); i++) cells.push('<div class="cal-cell empty"></div>');
      for (let dd = 1; dd <= last.getDate(); dd++) {
        const dt = new Date(y, m - 1, dd), ds = isoLocal(dt), hol = HOLIDAYS[ds];
        const onLv = lv.filter(l => l.from_date <= ds && l.to_date >= ds && dt.getDay() !== weeklyOffOf(l.user_id));
        const offs = ppl.filter(p => weeklyOffOf(p.id) === dt.getDay());
        cells.push(`<div class="cal-cell${hol ? ' hol' : ''}${ds === today() ? ' today' : ''}"><div class="cal-d">${dd}</div>
          ${hol ? `<div class="cal-hol">🎉 ${esc(hol)}</div>` : ''}
          ${onLv.map(l => `<div class="cal-lv" title="${esc(personName(l.user_id))} रजेवर · काम: ${esc(personName(l.alternate_user))}">🏖 ${esc(firstName(l.user_id))}${l.alternate_user ? ` <span>→ ${esc(firstName(l.alternate_user))}</span>` : ''}</div>`).join('')}
          ${offs.length ? `<div class="cal-off">Off: ${offs.map(p => esc(firstName(p.id))).join(', ')}</div>` : ''}</div>`);
      }
      const monthName = first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
      const hols = Object.entries(HOLIDAYS).filter(([d]) => d >= from && d <= to);
      const byDay = DAYS_MR.map((d, i) => ({ d, names: ppl.filter(p => weeklyOffOf(p.id) === i).map(p => realName(p) || p.email) })).filter(x => x.names.length);
      $('#view').innerHTML = `<div class="card"><div class="card-head"><div class="filters"><button class="btn btn-ghost btn-sm" data-cm="-1">‹</button><h3 style="margin:0 8px">${esc(monthName)}</h3><button class="btn btn-ghost btn-sm" data-cm="1">›</button><button class="btn btn-ghost btn-sm" data-cm="0">Today</button></div>
          <span class="hint">🎉 सरकारी सुट्टी · 🏖 रजा (→ काम पाहणार) · Off = weekly off</span></div>
        <div class="cal-grid">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<div class="cal-h">${d}</div>`).join('')}${cells.join('')}</div></div>
        <div class="dash-grid">
          <div class="card"><div class="card-head"><h3>Holidays this month / सरकारी सुट्ट्या</h3></div>${hols.length ? `<ul class="mini-list">${hols.map(([d, n]) => `<li><b>${esc(fmtDate(d))}</b> · ${esc(n)}</li>`).join('')}</ul>` : '<p class="muted">या महिन्यात सरकारी सुट्टी नाही.</p>'}</div>
          <div class="card"><div class="card-head"><h3>Weekly offs / साप्ताहिक सुट्टी</h3></div><ul class="mini-list">${byDay.map(x => `<li><b>${esc(x.d.split(' / ')[0])}</b> · ${x.names.map(esc).join(', ')}</li>`).join('')}</ul></div>
        </div>`;
      $('#view').onclick = e => { const b = e.target.closest('[data-cm]'); if (!b) return; const k = Number(b.dataset.cm);
        if (!k) ym = today().slice(0, 7); else { const t = new Date(y, m - 1 + k, 1); ym = isoLocal(t).slice(0, 7); } draw(); };
    };
    await draw();
  }


  // =====================================================================
  //  NOTICE BOARD / सूचना फलक
  // =====================================================================
  const isRead = (nid, uid) => S.noticeReads.some(r => String(r.notice_id) === String(nid) && r.user_id === uid);
  const unreadNotices = () => (S.notices || []).filter(n => n.active && !isRead(n.id, S.me && S.me.id) && n.created_by !== (S.me && S.me.id));
  function noticeBannerHTML() {
    const un = unreadNotices();
    if (!un.length) return '';
    return `<div class="card nb-banner"><div class="card-head"><h3>📢 नवीन सूचना (${un.length})</h3><a href="#notices">सगळ्या सूचना →</a></div>
      ${un.slice(0, 3).map(n => `<div class="nb-item${n.important ? ' imp' : ''}"><div><b>${esc(n.title)}</b>${n.body ? `<div class="nb-body">${esc(n.body)}</div>` : ''}<div class="sub muted">${esc(fmtDateTime(n.created_at))}</div></div>
        <button class="btn btn-gold btn-sm" data-nbread="${n.id}">✔ वाचलं</button></div>`).join('')}</div>`;
  }
  async function markNoticeRead(id, quiet) {
    const { error } = await S.sb.from('notice_reads').insert({ notice_id: Number(id), user_id: S.me.id });
    if (error && !/duplicate|already/i.test(error.message || '')) return fail(error);
    if (!quiet) { toast('वाचलं ✔', 'ok'); await loadData(); route(); }
  }

  // New notice → pops up by itself for everyone (live while the app is open, and on the next open).
  // It stays until the person presses "Read / वाचलं".
  S.nbLater = S.nbLater || new Set();
  function popupNotices() {
    if (!S.me || S.nbMissing || $('#nbPop') || $('#epFull')) return;
    const n = unreadNotices().filter(x => !S.nbLater.has(String(x.id)))
      .sort((a, b) => (b.important - a.important) || String(a.created_at).localeCompare(String(b.created_at)))[0];
    if (!n) return;
    const left = unreadNotices().length;
    const close = modal(n.important ? '📢 महत्त्वाची सूचना' : '📢 नवीन सूचना', `<div id="nbPop" class="nb-pop${n.important ? ' imp' : ''}">
        <h3>${esc(n.title)}</h3>${n.body ? `<div class="nb-body">${esc(n.body)}</div>` : ''}
        <div class="sub muted">${esc(personName(n.created_by))} · ${esc(fmtDateTime(n.created_at))}${left > 1 ? ` · अजून ${left - 1} सूचना` : ''}</div>
        <div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" data-later>नंतर</button><button class="btn btn-gold" type="button" data-read>✔ Read / वाचलं</button></div></div>`,
      w => {
        $('[data-read]', w).onclick = e => busy(e.currentTarget, async () => {
          await markNoticeRead(n.id, true);
          S.noticeReads.push({ notice_id: n.id, user_id: S.me.id, read_at: new Date().toISOString() });
          close(); updateBadges(); toast('वाचलं ✔', 'ok');
          if (['dashboard', 'notices'].includes((location.hash || '#dashboard').slice(1))) route();
          setTimeout(popupNotices, 300);
        });
        // closing without "Read" only hides it until the app is opened again
        const later = () => { S.nbLater.add(String(n.id)); };
        $('[data-later]', w).onclick = () => { later(); close(); setTimeout(popupNotices, 300); };
        w.addEventListener('click', e => { if (e.target === w || e.target.closest('[data-close]')) later(); });
      });
  }
  async function checkNewNotices() {
    if (!S.me || S.nbMissing || document.hidden) return;
    try {
      const [nb, nr] = await Promise.all([fetchAll('notices', [['id', false]]), fetchAll('notice_reads', [['notice_id', false]])]);
      const had = new Set((S.notices || []).map(n => String(n.id)));
      S.notices = nb; S.noticeReads = nr;
      if (nb.some(n => !had.has(String(n.id)))) {
        try { const { data: nt } = await S.sb.from('notifications').select('*').order('id', { ascending: false }).range(0, 49); S.notes = nt || S.notes; } catch (e) { /* keep old list */ }
        if ((location.hash || '#dashboard').slice(1) === 'notices') route();
      }
      updateBadges(); popupNotices();
    } catch (e) { /* offline: try again next time */ }
  }
  function startNoticeWatch() {
    popupNotices();
    if (S.nbTimer) return;
    S.nbTimer = setInterval(checkNewNotices, 30000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNewNotices(); });
    try {
      if (S.sb.channel) S.nbChannel = S.sb.channel('notices-live')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notices' }, () => setTimeout(checkNewNotices, 500))
        .subscribe();
    } catch (e) { /* the 30-second check still works */ }
  }
  function viewNotices() {
    setTitle('Notice board / सूचना फलक', 'सूचना टाका · सगळ्यांना लगेच दिसेल');
    if (S.nbMissing) { $('#view').innerHTML = '<div class="card"><p class="muted">Run notices.sql in Supabase first.</p></div>'; return; }
    const ppl = activePeople();
    const mineOrAdmin = n => isAdmin() || n.created_by === S.me.id;
    const list = S.notices.filter(n => mineOrAdmin(n) || n.active).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    $('#view').innerHTML = `${true ? `<div class="card"><div class="card-head"><h3>New notice / नवीन सूचना</h3><span class="hint">सगळ्यांना लगेच पॉपअप आणि notification जाईल</span></div>
      <form class="form" id="nbForm"><div class="field full"><label>Title / विषय</label><input class="input" name="title" required placeholder="e.g. उद्या ऑफिस 11 वाजता उघडेल"></div>
        <div class="field full"><label>Details / सविस्तर</label><textarea class="input" name="body" rows="3"></textarea></div>
        <div class="field"><label><input type="checkbox" name="imp"> Important / महत्त्वाची</label></div>
        <div class="form-actions"><button class="btn btn-gold" type="submit">Post notice / सूचना टाका</button></div></form></div>` : ''}
      <div class="card"><div class="card-head"><h3>Notices / सूचना</h3></div>
      ${list.map(n => { const reads = S.noticeReads.filter(r => String(r.notice_id) === String(n.id)); const notRead = ppl.filter(p => p.id !== n.created_by && !reads.some(r => r.user_id === p.id));
        return `<div class="nb-item${n.important ? ' imp' : ''}${n.active ? '' : ' off'}"><div style="flex:1"><b>${n.important ? '📢 ' : ''}${esc(n.title)}</b>${n.active ? '' : ' <span class="badge b-nobill">काढली</span>'}
          ${n.body ? `<div class="nb-body">${esc(n.body)}</div>` : ''}<div class="sub muted">${esc(fmtDateTime(n.created_at))} · ${esc(personName(n.created_by))}</div>
          ${mineOrAdmin(n) ? `<div class="sub">✔ वाचली: ${reads.length} / ${ppl.filter(p => p.id !== n.created_by).length}${notRead.length ? ` · <span class="reason" style="display:inline">बाकी: ${notRead.map(p => esc(realName(p) || p.email)).join(', ')}</span>` : ' · सगळ्यांनी वाचली'}</div>` : ''}</div>
          <div>${n.created_by !== S.me.id ? (isRead(n.id, S.me.id) ? '<span class="badge b-paid">वाचलं ✔</span>' : `<button class="btn btn-gold btn-sm" data-nbread="${n.id}">✔ वाचलं</button>`) : ''}
            ${mineOrAdmin(n) ? ` <button class="btn btn-ghost btn-sm" data-nbtoggle="${n.id}">${n.active ? 'काढा' : 'परत लावा'}</button>` : ''}</div></div>`; }).join('') || '<p class="muted">अजून सूचना नाही.</p>'}</div>`;
    const f = $('#nbForm');
    if (f) f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button'), async () => {
      const { error } = await S.sb.from('notices').insert({ title: f.elements.title.value.trim(), body: f.elements.body.value.trim() || null, important: f.elements.imp.checked });
      if (error) return fail(error);
      toast('सूचना टाकली ✔ सगळ्यांना notification गेलं', 'ok'); await loadData(); route();
    }); });
    $('#view').onclick = e => {
      const r = e.target.closest('[data-nbread]'); if (r) return busy(r, () => markNoticeRead(r.dataset.nbread));
      const t = e.target.closest('[data-nbtoggle]'); if (t) { const n = S.notices.find(x => String(x.id) === t.dataset.nbtoggle);
        busy(t, async () => { const { error } = await S.sb.from('notices').update({ active: !n.active }).eq('id', n.id); if (error) return fail(error); await loadData(); route(); }); }
    };
  }


  // =====================================================================
  //  GALLERY / फोटो: everyone adds photos, everyone sees them, date-wise like a phone gallery.
  //  Nobody can delete or change a photo once added (no delete button, blocked in the database too).
  // =====================================================================
  // Files go to Google Drive (rohidasgirange13, through the photo script) in original quality, in 8 MB parts.
  // Supabase keeps only the record. The demo, which has no Drive, keeps them in the browser.
  const GAL_PART = 8 * 1024 * 1024;
  window.soLogErr = (c, m) => logErr(c, m);
  function logErr(context, err) {
    try { S.sb.from('client_errors').insert({ context, message: String((err && err.message) || err).slice(0, 1000), agent: navigator.userAgent.slice(0, 300) }).then(() => {}, () => {}); } catch (_) {}
  }
  const galThumbs = {}, galFulls = {};
  const isVideo = r => r.media_type === 'video';
  const b64Part = blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = rej; fr.readAsDataURL(blob); });
  async function galSave(file, onPart) {
    if (!C.DRIVE_UPLOAD_URL || window.SO_DEMO) {
      if (!window.SO_DEMO) throw new Error('Drive script is not set up (DRIVE_UPLOAD_URL)');
      const path = 'demo-gal/' + Date.now() + '-' + (file.name || 'file');
      await S.sb.storage.from('bills').upload(path, file, { contentType: file.type }); return path;
    }
    let st;
    try { st = await drive({ action: 'gstart', kind: 'gallery', name: file.name || 'file', mime: file.type, size: file.size }); }
    catch (err) {
      logErr('gallery gstart', err);
      // a photo up to 10 MB can still go the older way (same quality, no compression)
      if (/^image\/(jpeg|png|webp)$/.test(file.type) && file.size <= 10 * 1024 * 1024) {
        const j = await drive({ action: 'upload', kind: 'gallery', name: file.name || 'photo.jpg', mime: file.type, data: await b64Part(file) });
        if (onPart) onPart(1); return 'gdrive:' + j.id;
      }
      throw err;
    }
    let off = 0, id = null;
    while (off < file.size) {
      const part = file.slice(off, off + GAL_PART);
      let j; try { j = await drive({ action: 'gchunk', up: st.up, offset: off, data: await b64Part(part) }); } catch (err) { logErr('gallery gchunk', err); throw err; }
      off += part.size; if (onPart) onPart(off / file.size);
      if (j.id) { id = j.id; break; }
    }
    if (!id) throw new Error('Drive did not confirm the upload');
    return 'gdrive:' + id;
  }
  async function galThumb(r) {
    const p = r.photo_path; if (galThumbs[p] !== undefined) return galThumbs[p];
    if (!isDrive(p)) { const { data } = await S.sb.storage.from('bills').createSignedUrl(p, 3600); return (galThumbs[p] = (data && data.signedUrl) || ''); }
    try { let j;
      try { j = await drive({ action: 'thumb', id: p.slice(7) }); }
      catch (err) { if (isVideo(r)) throw err; j = await drive({ action: 'get', id: p.slice(7) }); }
      if (!j.data) return (galThumbs[p] = '');
      const bin = atob(j.data), arr = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return (galThumbs[p] = URL.createObjectURL(new Blob([arr], { type: j.mime }))); } catch (_) { return (galThumbs[p] = ''); }
  }
  async function galFull(r, onPart) {
    const p = r.photo_path; if (galFulls[p]) return galFulls[p];
    if (!isDrive(p)) return (galFulls[p] = await galThumb(r));
    if (!isVideo(r)) { try { return (galFulls[p] = await signedUrl(p)); } catch (_) {} }
    const parts = []; let from = 0, size = 1, mime = '';
    while (from < size) {
      const j = await drive({ action: 'getpart', id: p.slice(7), from, len: GAL_PART });
      size = j.size; mime = j.mime; if (!j.data) break;
      const bin = atob(j.data), arr = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      parts.push(arr); from += arr.length; if (onPart) onPart(Math.min(1, from / size));
    }
    return (galFulls[p] = URL.createObjectURL(new Blob(parts, { type: mime })));
  }
  const galDay = d => { const x = new Date(d + 'T00:00:00'), t = today(), y = (() => { const z = new Date(t + 'T00:00:00'); z.setDate(z.getDate() - 1); return z.toISOString().slice(0, 10); })();
    if (d === t) return 'Today / आज'; if (d === y) return 'Yesterday / काल';
    return x.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }); };
  const mb = n => n ? (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB' : '';
  let galAlbum = '';          // '' = all, 'none' = not in an album, or an album id
  let galPick = null;         // Admin select mode: Set of photo ids
  async function viewGallery() {
    setTitle('Gallery / फोटो', 'फोटो आणि व्हिडिओ, तारखेनुसार · मूळ HD क्वालिटी · फक्त Admin अल्बम बनवू, हलवू किंवा डिलीट करू शकतो');
    $('#view').innerHTML = '<div class="boot" style="min-height:30vh"><div class="spinner"></div></div>';
    const [{ data, error }, { data: albums }] = await Promise.all([
      S.sb.from('gallery_photos').select('*').is('deleted_at', null).order('taken_on', { ascending: false }).order('id', { ascending: false }).range(0, 1999),
      S.sb.from('gallery_albums').select('*').order('created_at', { ascending: false })]);
    if (error) { $('#view').innerHTML = `<div class="card"><p class="muted">${/gallery_photos/.test(error.message || '') ? 'Run gallery.sql in Supabase first.' : esc(error.message)}</p></div>`; return; }
    const all = data || [], alb = albums || [], adm = isAdmin();
    if (galAlbum && galAlbum !== 'none' && !alb.some(a => String(a.id) === String(galAlbum))) galAlbum = '';
    const list = all.filter(r => !galAlbum || (galAlbum === 'none' ? !r.album_id : String(r.album_id) === String(galAlbum)));
    const albName = id => (alb.find(a => String(a.id) === String(id)) || {}).name || '';
    const chips = `<div class="gal-albums">
      <button type="button" class="gal-chip${!galAlbum ? ' on' : ''}" data-alb="">सगळे · ${all.length}</button>
      ${alb.map(a => `<button type="button" class="gal-chip${String(galAlbum) === String(a.id) ? ' on' : ''}" data-alb="${a.id}">📁 ${esc(a.name)} · ${all.filter(r => String(r.album_id) === String(a.id)).length}</button>`).join('')}
      ${alb.length ? `<button type="button" class="gal-chip${galAlbum === 'none' ? ' on' : ''}" data-alb="none">अल्बममध्ये नाही · ${all.filter(r => !r.album_id).length}</button>` : ''}
      ${adm ? '<button type="button" class="gal-chip add" data-albnew>＋ नवीन अल्बम</button>' : ''}
      ${adm && list.length ? `<button type="button" class="gal-chip" data-galpick>${galPick ? '✕ निवड बंद' : '☑ निवडा'}</button>` : ''}</div>
      ${adm && galPick ? `<div class="card gal-actions"><b>${galPick.size} निवडले</b>
        <select class="input" id="galTo"><option value="">अल्बम निवडा…</option>${alb.map(a => `<option value="${a.id}">📁 ${esc(a.name)}</option>`).join('')}<option value="none">अल्बममधून काढा</option></select>
        <button type="button" class="btn btn-gold btn-sm" data-galmove>हलवा / Move</button>
        <button type="button" class="btn btn-red btn-sm" data-galdel>🗑 Delete</button></div>` : ''}`;
    const groups = [];
    list.forEach(r => { let g = groups.find(x => x.d === r.taken_on); if (!g) groups.push(g = { d: r.taken_on, items: [] }); g.items.push(r); });
    const evs = g => [...new Set(g.items.map(r => r.event_name).filter(Boolean))];
    $('#view').innerHTML = `<div class="card gal-add"><div class="card-head"><h3>📸 Add photos / videos · फोटो-व्हिडिओ टाका</h3><span class="hint">${list.length} files</span></div>
      <form class="form" id="galForm">
        <div class="field full"><label>Photos / Videos (एकावेळी अनेक निवडू शकता)</label><input class="input" type="file" name="files" accept="image/*,video/*" multiple required></div>
        <div class="field"><label>Event name / इव्हेंटचं नाव (ऐच्छिक)</label><input class="input" name="event" maxlength="120" placeholder="e.g. Diwali celebration 2026"></div>
        <div class="field"><label>Date / तारीख</label><input class="input" type="date" name="day" value="${today()}" max="${today()}"></div>
        ${adm && alb.length ? `<div class="field"><label>Album / अल्बम (ऐच्छिक)</label><select class="input" name="album"><option value="">—</option>${alb.map(a => `<option value="${a.id}"${String(galAlbum) === String(a.id) ? ' selected' : ''}>📁 ${esc(a.name)}</option>`).join('')}</select></div>` : ''}
        <div class="form-actions"><button class="btn btn-gold" type="submit">⬆ Add / टाका</button></div>
        <div class="full gal-prog" id="galProg" hidden></div>
        <p class="sub muted full">फोटो-व्हिडिओ मूळ HD क्वालिटीतच Google Drive मध्ये जातात. कर्मचाऱ्यांना टाकलेलं काढता किंवा बदलता येत नाही, फक्त Admin ला. मोठा व्हिडिओ जायला वेळ लागतो, तोपर्यंत हे पेज उघडं ठेवा.</p></form></div>
      ${groups.map(g => `<div class="gal-day"><div class="gal-head"><b>${esc(galDay(g.d))}</b>${evs(g).length ? ` <span class="gal-ev">${evs(g).map(esc).join(' · ')}</span>` : ''}<span class="muted"> · ${g.items.length}</span></div>
        <div class="gal-grid">${g.items.map(r => `<button type="button" class="gal-tile${isVideo(r) ? ' vid' : ''}" data-gal="${r.id}" title="${esc((r.event_name ? r.event_name + ' · ' : '') + personName(r.user_id))}"><span class="gal-ph">${isVideo(r) ? '🎬' : '📷'}</span>${isVideo(r) ? '<span class="gal-play">▶</span>' : ''}</button>`).join('')}</div></div>`).join('')
        || `<div class="card"><p class="muted">${galAlbum ? 'या अल्बममध्ये अजून फोटो नाहीत.' : 'अजून फोटो नाहीत. वरून पहिला फोटो टाका.'}</p></div>`}`;
    $('#view').insertAdjacentHTML('afterbegin', chips);
    if (galAlbum && galAlbum !== 'none') $('#view .gal-add h3').insertAdjacentHTML('beforeend', ` <span class="gal-ev">📁 ${esc(albName(galAlbum))}</span>`);
    if (galPick) $$('#view .gal-tile').forEach(t => t.classList.toggle('picked', galPick.has(t.dataset.gal)));
    // thumbnails, a few at a time
    (async () => { const tiles = [...$$('#view .gal-tile')]; let i = 0;
      const next = async () => { while (i < tiles.length) { const t = tiles[i++], r = list.find(x => String(x.id) === t.dataset.gal); const u = await galThumb(r);
        if (u && t.isConnected) t.insertAdjacentHTML('afterbegin', `<img src="${esc(u)}" alt="">`); } };
      await Promise.all([next(), next(), next(), next()]); })();
    const f = $('#galForm'), prog = $('#galProg');
    f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button[type=submit]'), async () => {
      const files = [...f.elements.files.files].filter(x => /^(image|video)\//.test(x.type) || /\.(jpe?g|png|webp|heic|heif|mp4|mov|m4v|3gp|webm)$/i.test(x.name || ''));
      if (!files.length) return toast('फोटो किंवा व्हिडिओ निवडा', 'err');
      const ev = f.elements.event.value.trim() || null, day = f.elements.day.value || today();
      let ok = 0; prog.hidden = false;
      for (const [k, file] of files.entries()) {
        const vid = /^video\//.test(file.type) || /\.(mp4|mov|m4v|3gp|webm)$/i.test(file.name || '');
        const show = x => { prog.innerHTML = `${k + 1} / ${files.length} · ${esc(file.name || '')} ${mb(file.size)} <div class="gal-bar"><i style="width:${Math.round(x * 100)}%"></i></div>`; };
        show(0);
        try {
          const path = await galSave(file.type ? file : new File([file], file.name, { type: vid ? 'video/mp4' : 'image/jpeg' }), show);
          const albId = f.elements.album && f.elements.album.value ? +f.elements.album.value : null;
          const { error: e2 } = await S.sb.from('gallery_photos').insert(Object.assign({ photo_path: path, event_name: ev, taken_on: day, media_type: vid ? 'video' : 'photo', size_bytes: file.size }, albId ? { album_id: albId } : {}));
          if (e2) throw e2; ok++;
        } catch (err) { logErr('gallery save', err); fail(err); prog.insertAdjacentHTML('afterend', `<p class="reason full">❌ ${esc(file.name || '')}: ${esc(err.message || String(err))}</p>`); }
      }
      prog.hidden = true;
      if (ok) toast(`${ok} फाईल टाकल्या ✔`, 'ok');
      if (ok === files.length) viewGallery();
    }); });
    $('#view').onclick = e => {
      const c = e.target.closest('[data-alb]'); if (c) { galAlbum = c.dataset.alb; galPick = null; return viewGallery(); }
      if (e.target.closest('[data-albnew]')) return galNewAlbum();
      if (e.target.closest('[data-galpick]')) { galPick = galPick ? null : new Set(); return viewGallery(); }
      const mv = e.target.closest('[data-galmove]'); if (mv) return busy(mv, () => galMove(list, alb));
      const dl = e.target.closest('[data-galdel]'); if (dl) return busy(dl, () => galDelete(list));
      const t = e.target.closest('[data-gal]'); if (!t) return;
      if (galPick) { galPick.has(t.dataset.gal) ? galPick.delete(t.dataset.gal) : galPick.add(t.dataset.gal); t.classList.toggle('picked'); const b = $('#view .gal-actions b'); if (b) b.textContent = galPick.size + ' निवडले'; return; }
      galLightbox(list, list.findIndex(r => String(r.id) === t.dataset.gal));
    };
  }
  async function galNewAlbum() {
    const name = (prompt('नवीन अल्बमचं नाव / New album name') || '').trim(); if (!name) return;
    const { data, error } = await S.sb.from('gallery_albums').insert({ name }).select();
    if (error) return fail(/duplicate|unique/i.test(error.message) ? new Error('या नावाचा अल्बम आधीच आहे') : error);
    toast('अल्बम बनवला ✔', 'ok'); galAlbum = String(((data || [])[0] || {}).id || ''); viewGallery();
  }
  async function galMove(list, alb) {
    const to = $('#galTo').value; if (!galPick || !galPick.size) return toast('आधी फोटो निवडा', 'err'); if (!to) return toast('अल्बम निवडा', 'err');
    const ids = [...galPick].map(Number);
    const { error } = await S.sb.rpc('gallery_move', { p_ids: ids, p_album: to === 'none' ? null : +to });
    if (error) return fail(error);
    const name = to === 'none' ? '' : (alb.find(a => String(a.id) === to) || {}).name;
    const fids = list.filter(r => galPick.has(String(r.id)) && isDrive(r.photo_path)).map(r => r.photo_path.slice(7));
    if (fids.length && C.DRIVE_UPLOAD_URL && !window.SO_DEMO) drive({ action: 'gmove', ids: fids, album: name }).catch(err => logErr('gallery gmove', err));
    toast(`${ids.length} फोटो हलवले ✔`, 'ok'); galPick = null; viewGallery();
  }
  async function galDelete(list) {
    if (!galPick || !galPick.size) return toast('आधी फोटो निवडा', 'err');
    const n = galPick.size;
    if (!confirm(`खात्री आहे? ${n} फोटो/व्हिडिओ Gallery मधून काढले जातील. Drive मध्ये ते Trash मध्ये जातील आणि 30 दिवसांत तिथून परत आणता येतील.`)) return;
    const ids = [...galPick].map(Number);
    const { error } = await S.sb.rpc('gallery_delete', { p_ids: ids });
    if (error) return fail(error);
    const fids = list.filter(r => galPick.has(String(r.id)) && isDrive(r.photo_path)).map(r => r.photo_path.slice(7));
    if (fids.length && C.DRIVE_UPLOAD_URL && !window.SO_DEMO) drive({ action: 'gtrash', ids: fids }).catch(err => logErr('gallery gtrash', err));
    toast(`${n} फोटो काढले ✔`, 'ok'); galPick = null; viewGallery();
  }
  function galLightbox(list, idx) {
    const box = document.createElement('div'); box.className = 'gal-lb';
    let seq = 0;
    const draw = async () => { const r = list[idx], my = ++seq;
      box.innerHTML = `<button class="gal-x" aria-label="Close">✕</button>${idx > 0 ? '<button class="gal-nav gal-prev" aria-label="Previous">‹</button>' : ''}${idx < list.length - 1 ? '<button class="gal-nav gal-next" aria-label="Next">›</button>' : ''}
        <div class="gal-media"><div class="gal-load">Loading… <span></span></div></div>
        <div class="gal-cap">${r.event_name ? `<b>${esc(r.event_name)}</b> · ` : ''}${esc(fmtDate(r.taken_on))} · ${esc(personName(r.user_id))}${r.size_bytes ? ' · ' + mb(r.size_bytes) : ''}</div>`;
      try {
        const url = await galFull(r, x => { const s0 = box.querySelector('.gal-load span'); if (s0 && my === seq) s0.textContent = Math.round(x * 100) + '%'; });
        if (my !== seq) return;
        box.querySelector('.gal-media').innerHTML = isVideo(r) ? `<video src="${esc(url)}" controls autoplay playsinline></video>` : `<img src="${esc(url)}" alt="">`;
        const dl = document.createElement('a'); dl.className = 'gal-dl'; dl.href = url; dl.download = (r.event_name || 'photo').replace(/[^\w\- ]+/g, '') + '-' + r.id + (isVideo(r) ? '.mp4' : '.jpg'); dl.textContent = '⬇ Download'; box.appendChild(dl);
      } catch (err) { if (my === seq) box.querySelector('.gal-media').innerHTML = `<div class="gal-load">${esc(err.message || 'Could not open')}</div>`; }
    };
    draw(); document.body.appendChild(box);
    let x0 = null;
    box.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    box.addEventListener('touchend', e => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) < 50 || e.target.closest('video')) return;
      if (dx < 0 && idx < list.length - 1) { idx++; draw(); } else if (dx > 0 && idx > 0) { idx--; draw(); } });
    box.addEventListener('click', e => {
      if (e.target.closest('.gal-prev')) { idx--; draw(); return; }
      if (e.target.closest('.gal-next')) { idx++; draw(); return; }
      if (e.target.closest('.gal-x') || e.target === box) { seq++; box.remove(); }
    });
  }


  // =====================================================================
  //  PARTNERS / पार्टनर्स: builders we work for (E-Registration, CRM) → projects → registrations start to end, and expenses.
  //  Each project can also open its own MIS sheet in Google Drive (the data there stays in Drive).
  // =====================================================================
  const REG_ST = { lineup: 'Lineup / लाईनअप', docs_ready: 'Documents ready / कागदपत्रं तयार', registered: 'Registered / रजिस्टर झालं', index2: 'Index II मिळाला', delivered: 'Delivered / कस्टमरला दिलं', on_hold: 'On hold / थांबलं', cancelled: 'Cancelled / रद्द' };
  const REG_BADGE = { lineup: 'b-pending', docs_ready: 'b-type', registered: 'b-paid', index2: 'b-paid', delivered: 'b-paid', on_hold: 'b-due', cancelled: 'b-rejected' };
  const BDEAL = { agreement: 'Agreement / करारनामा', supplementary: 'Supplementary deed', cancellation: 'Cancellation deed', other: 'Other / इतर' };
  const BEXP_CATS = ['Stamp duty', 'Registration fee', 'Travel / प्रवास', 'Xerox / printing', 'Courier', 'Food / चहा-नाश्ता', 'Other / इतर'];
  const P = { view: 'list', b: null, pr: null, q: '', st: '', tab: 'partners' };
  let PD = null;
  const flatOf = r => `${r.wing ? r.wing + '-' : ''}${r.flat_no}`;
  async function loadPartners() {
    const [b, pr, rg, ex] = await Promise.all([
      S.sb.from('builders').select('*').order('name'),
      S.sb.from('builder_projects').select('*').order('name'),
      S.sb.from('builder_regs').select('*').order('id', { ascending: false }).range(0, 4999),
      S.sb.from('builder_expenses').select('*').order('exp_date', { ascending: false }).range(0, 4999)]);
    const err = b.error || pr.error || rg.error || ex.error;
    if (err) throw err;
    PD = { b: b.data || [], pr: pr.data || [], rg: rg.data || [], ex: (ex.data || []).filter(x => x.status !== 'cancelled') };
    try { const mv = await S.sb.from('lineup_moves').select('*').order('created_at'); PD.mv = mv.data || []; } catch (e) { PD.mv = []; }
  }
  const regCounts = rows => { const c = { total: rows.filter(r => r.status !== 'cancelled').length }; Object.keys(REG_ST).forEach(k => c[k] = rows.filter(r => r.status === k).length);
    c.stamp = rows.filter(r => r.stamp_paid && r.status !== 'cancelled').length; return c; };
  async function viewPartners() {
    setTitle('Partners / पार्टनर्स', 'बिल्डर → प्रोजेक्ट → रजिस्ट्रेशन आणि खर्च, सुरुवातीपासून शेवटपर्यंत');
    $('#view').innerHTML = '<div class="boot" style="min-height:30vh"><div class="spinner"></div></div>';
    try { await loadPartners(); } catch (e) { $('#view').innerHTML = `<div class="card"><p class="muted">${/builders/.test(e.message || '') ? 'Run builders.sql in Supabase first.' : esc(e.message)}</p></div>`; return; }
    drawPartners();
  }
  function crumbs() {
    const b = PD.b.find(x => x.id === P.b), pr = PD.pr.find(x => x.id === P.pr);
    return `<div class="pt-crumbs"><a href="javascript:void 0" data-pgo="list">Partners</a>${b ? ` › <a href="javascript:void 0" data-pgo="b" data-id="${b.id}">${esc(b.name)}</a>` : ''}${pr && P.view === 'pr' ? ` › <b>${esc(pr.name)}</b>` : ''}</div>`;
  }
  function miniStats(c, money) {
    return `<div class="pt-mini"><span><b>${c.total}</b> regs</span><span><b>${c.lineup + c.docs_ready}</b> lineup</span><span><b>${c.stamp}</b> SD भरली</span><span><b>${c.registered + c.index2 + c.delivered}</b> registered</span>${money ? `<span><b>${inr(money)}</b> खर्च</span>` : ''}</div>`;
  }
  const fold = (title, body, open) => `<details class="pt-fold"${open ? ' open' : ''}><summary>${title}</summary><div class="pt-fold-b">${body}</div></details>`;
  function kpiRow(c, money) {
    return `<div class="kpis">${kpi('Registrations', c.total, `${c.lineup} lineup · ${c.docs_ready} docs ready`, 'blue')}${kpi('Stamp duty भरली', c.stamp, `of ${c.total}`, 'amber')}
      ${kpi('Registered', c.registered + c.index2 + c.delivered, `${c.index2} Index II · ${c.delivered} delivered`, 'green')}${kpi('Expenses / खर्च', inr(money), '', 'red')}</div>`;
  }
  const prName = id => (PD.pr.find(x => x.id === id) || {}).name || '';
  const isDate = v => Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v);
  let H2C = null;
  const h2cLib = () => H2C || (H2C = new Promise((ok, no) => { if (window.html2canvas) return ok(window.html2canvas); const sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'; sc.onload = () => ok(window.html2canvas); sc.onerror = () => { H2C = null; no(new Error('JPEG बनवणारं साधन लोड झालं नाही, नेट तपासा')); }; document.head.appendChild(sc); }));
  // projects tracked in their own MIS tracker tab
  function mtReportHTML(d) {
    const prs = PD.pr.filter(x => x.mis_url && LIVE[x.id] && LIVE[x.id].rt && LIVE[x.id].rt.rows.length); if (!prs.length) return '';
    const stages = ['नवीन', ...RT_COLS.filter(c => Array.isArray(c[2])).map(c => c[1])];
    return prs.map(x => { const L = LIVE[x.id], R = L.rt.rows, un = r => `${String(r[1]).replace(/\s*WING/i, '')}-${r[2]}`;
      const cnt = st => R.filter(r => (rtStep(r) || 'नवीन') === st).length, used = stages.filter(st => cnt(st));
      const lineToday = R.filter(r => isoOf(r[12]) === d), regToday = R.filter(r => isoOf(r[19]) === d), regDone = R.filter(r => rtDone(r[18])).length;
      const forms = L.acf ? L.acf.rows.length : null, tb2 = (rows, cols) => rows.length ? `<table class="rp-t"><thead><tr>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${cols.map(c => `<td>${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="rp-none">—</p>';
      return `<div class="rp-h">🏢 ${esc(x.name)} · MIS tracker</div>
        <div class="rp-kp"><div><b>${R.length}</b><span>ट्रॅकरमध्ये</span></div><div><b>${forms == null ? '—' : forms}</b><span>Agreement Conf. आले</span></div><div><b>${lineToday.length}</b><span>आज लाईनअप</span></div><div><b>${regToday.length}</b><span>आज रजिस्ट्रेशन</span></div><div><b>${regDone}</b><span>एकूण झाली</span></div></div>
        <table class="rp-t"><thead><tr>${used.map(st => `<th>${esc(st)}</th>`).join('')}</tr></thead><tbody><tr>${used.map(st => `<td><b>${cnt(st)}</b></td>`).join('')}</tr></tbody></table>
        ${lineToday.length || regToday.length ? `<div class="sub" style="margin-top:6px"><b>आज</b></div>${tb2([...new Set([...lineToday, ...regToday])], [['Unit', r => `<b>${esc(un(r))}</b>`], ['Applicant', r => esc(r[3])], ['Lineup', r => esc(r[12] || '')], ['Reg. status', r => esc(r[18] || '')], ['Reg. no.', r => esc(r[20] || '')]])}` : ''}`; }).join('');
  }
  function regReportHTML(d) {
    const live = PD.rg.filter(r => r.status !== 'cancelled'), prs = PD.pr.filter(x => live.some(r => r.project_id === x.id));
    const bn = id => (PD.b.find(b => b.id === id) || {}).name || '';
    const stepTxt = r => { const s0 = rStep(r); return s0 ? `${s0.t.split(' / ')[0]} (${fmtDate(s0.d)})` : 'नवीन'; };
    const tbl = (rows, cols) => rows.length ? `<table class="rp-t"><thead><tr>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${cols.map(c => `<td>${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="rp-none">—</p>';
    const all = { today: live.filter(r => r.reg_date === d), steps: [], done: live.filter(r => r.registered_on === d) };
    live.forEach(r => RSTEP.forEach(([k, t]) => { if (r[k] === d) all.steps.push({ r, t }); }));
    const cnt = rs => ({ total: rs.length, up: rs.filter(r => r.reg_date && r.reg_date >= d && !r.registered_on).length, reg: rs.filter(r => r.registered_on).length, ho: rs.filter(r => r.handover_on).length, sd: rs.filter(r => r.esbtr_paid_on).length });
    const T = cnt(live);
    return `<div class="rp-head">${logoHTML()}<div><div class="rp-title">Registration Report / रजिस्ट्रेशन रिपोर्ट</div><div class="rp-date">${esc(new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</div></div></div>
      <div class="rp-kp"><div><b>${all.today.length}</b><span>आजची रजिस्ट्रेशन</span></div><div><b>${all.done.length}</b><span>आज झाली</span></div><div><b>${all.steps.length}</b><span>आज अपडेट</span></div><div><b>${T.up}</b><span>पुढे लाईनअप</span></div><div><b>${T.reg}</b><span>एकूण झाली</span></div></div>
      <div class="rp-h">📅 आजची रजिस्ट्रेशन</div>${tbl(all.today.sort((a, b) => String(a.reg_time || '').localeCompare(String(b.reg_time || ''))), [['Time', r => r.reg_time ? esc(hm12(r.reg_time)) : '—'], ['Project', r => esc(prName(r.project_id))], ['Unit', r => `<b>${esc(flatOf(r))}</b>`], ['Customer', r => esc(r.customer_name)], ['Status', r => esc(stepTxt(r))]])}
      <div class="rp-h">✅ आज झालेले टप्पे</div>${tbl(all.steps, [['Project', x => esc(prName(x.r.project_id))], ['Unit', x => `<b>${esc(flatOf(x.r))}</b>`], ['Customer', x => esc(x.r.customer_name)], ['Step', x => esc(x.t.split(' / ')[0])]])}
      <div class="rp-h">📈 Progress / कोणत्या टप्प्यावर किती</div>${tbl(prs, [['Project', x => `<b>${esc(x.name)}</b>`], ['नवीन', x => live.filter(r => r.project_id === x.id && !rStep(r)).length],
        ...RSTEP.map(([k, t], i) => [esc(t.split(' / ')[0]), x => live.filter(r => r.project_id === x.id && (rStep(r) || {}).i === i).length])])}
      <div class="rp-h">📊 प्रोजेक्टनुसार</div>${tbl(prs, [['Partner · Project', x => `<b>${esc(bn(x.builder_id))}</b> · ${esc(x.name)}`], ['Total', x => cnt(live.filter(r => r.project_id === x.id)).total], ['Lineup', x => cnt(live.filter(r => r.project_id === x.id)).up], ['e-SBTR paid', x => cnt(live.filter(r => r.project_id === x.id)).sd], ['Registered', x => cnt(live.filter(r => r.project_id === x.id)).reg], ['Handed over', x => cnt(live.filter(r => r.project_id === x.id)).ho]])}
      <div class="rp-h">⏭ पुढची लाईनअप (7 दिवस)</div>${tbl(live.filter(r => r.reg_date > d && r.reg_date <= addDaysISO(d, 7) && !r.registered_on).sort((a, b) => (a.reg_date + (a.reg_time || '')).localeCompare(b.reg_date + (b.reg_time || ''))), [['Date', r => esc(fmtDate(r.reg_date))], ['Project', r => esc(prName(r.project_id))], ['Unit', r => `<b>${esc(flatOf(r))}</b>`], ['Customer', r => esc(r.customer_name)], ['Status', r => esc(stepTxt(r))]])}
      ${mtReportHTML(d)}
      <div class="rp-foot">Second Opnion · SO Team · ${esc(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }))}</div>`;
  }
  const addDaysISO = (d, n) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  function lineupHTML(rows, title, days0) {
    const t0 = today(), lim = days0 ? addDaysISO(t0, days0) : '9999', up0 = rows.filter(r => r.reg_date && r.reg_date >= t0 && r.reg_date <= lim && !['cancelled'].includes(r.status) && !r.handover_on).sort((a, b) => (a.reg_date + (a.reg_time || '')).localeCompare(b.reg_date + (b.reg_time || '')));
    const days = [...new Set(up0.map(r => r.reg_date))];
    const stepCell = r => { const s0 = rStep(r); return s0 ? `<span class="badge ${s0.i >= 3 ? 'b-paid' : 'b-pending'}">${esc(s0.t.split(' / ')[0])}</span><div class="sub muted">${esc(fmtDate(s0.d))}</div>` : '<span class="badge b-nobill">नवीन</span>'; };
    return `<div class="card"><div class="card-head"><h3>${title || (days0 ? `📅 पुढचे ${days0} दिवस` : '📅 Registration lineup')} (${up0.length})</h3><span><button class="btn btn-ghost btn-sm" data-pgo="cal">कॅलेंडर ›</button>${days0 ? '' : ' <button class="btn btn-gold btn-sm" data-padd="reg">＋</button>'}</span></div>
      ${days.length ? days.slice(0, days0 ? 7 : 30).map(d => { const L0 = up0.filter(r => r.reg_date === d);
        return `<div class="lu-day"><div class="lu-dh">${d === t0 ? 'आज · ' : ''}${esc(fmtDate(d))} <span class="muted">· ${L0.length}</span></div><div class="table-wrap"><table><tbody>
        ${L0.map(r => `<tr class="pt-row" data-reg="${r.id}"><td>${r.reg_time ? esc(hm12(r.reg_time)) : '—'}</td><td><b>${esc(flatOf(r))}</b> ${esc(r.customer_name)}<div class="sub muted">${esc(prName(r.project_id))}${r.stamp_duty ? ` · SD ${inr(r.stamp_duty)}` : ''}</div></td><td>${stepCell(r)}</td></tr>`).join('')}</tbody></table></div></div>`; }).join('')
        : '<p class="muted">पुढच्या तारखेचं रजिस्ट्रेशन नाही.</p>'}</div>`;
  }
  function lineupHTMLold(rows, title) {
    const t = today(), up = rows.filter(r => r.reg_date && r.reg_date >= t && ['lineup', 'docs_ready', 'on_hold'].includes(r.status)).sort((a, b) => (a.reg_date + (a.reg_time || '')).localeCompare(b.reg_date + (b.reg_time || '')));
    return `<div class="card"><div class="card-head"><h3>${title || '📅 Registration lineup / पुढची रजिस्ट्रेशन'} (${up.length})</h3><span><button class="btn btn-ghost btn-sm" data-padd="xl">📥 Excel upload</button> <button class="btn btn-gold btn-sm" data-padd="reg">＋ Registration</button></span></div>
      ${up.length ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Time</th><th>Project</th><th>Flat</th><th>Customer</th><th>Stamp duty</th><th>Status</th></tr></thead><tbody>
      ${up.slice(0, 60).map(r => `<tr class="pt-row" data-reg="${r.id}"><td><b>${r.reg_date === t ? 'आज' : esc(fmtDate(r.reg_date))}</b></td><td>${r.reg_time ? esc(hm12(r.reg_time)) : '—'}</td><td>${esc(prName(r.project_id))}</td><td><b>${esc(flatOf(r))}</b></td><td>${esc(r.customer_name)}</td>
        <td>${r.stamp_paid ? '<span class="badge b-paid">भरली ✔</span>' : '<span class="badge b-rejected">बाकी</span>'}</td><td><span class="badge ${REG_BADGE[r.status]}">${esc(REG_ST[r.status])}</span></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">पुढच्या तारखेचं रजिस्ट्रेशन नाही.</p>'}</div>`;
  }
  function drawPartners() {
    const adm = isAdmin(), V = $('#view');
    if (P.view === 'list') {
      const sumEx = PD.ex.reduce((a, x) => a + +x.amount, 0);
      const t0 = today(), t1 = addDaysISO(t0, 1), E0 = calEntries ? calEntries() : [];
      const nToday = E0.filter(e => e.d === t0 && !e.moved).length, nTom = E0.filter(e => e.d === t1 && !e.moved).length, nLate = E0.filter(e => calState(e) === 'late').length;
      const pstat = b => { const prs = PD.pr.filter(x => x.builder_id === b.id), rows = PD.rg.filter(r => prs.some(x => x.id === r.project_id)), c = regCounts(rows);
        const lv = prs.map(x => LIVE[x.id]).filter(L => L && L.ok), units = lv.reduce((a2, L) => a2 + (L.rt ? L.rt.rows.length : L.det.length), 0);
        const done = lv.reduce((a2, L) => a2 + (L.rt ? L.rt.rows.filter(r => rtDone(r[18])).length : liveStages(L).rows.filter(z => /Completed/.test(z.st)).length), 0);
        return `${prs.length} project${prs.length === 1 ? '' : 's'}${units ? ` · ${units} MIS units · ${done} झाली` : ''}${c.total ? ` · ${c.total} app regs` : ''}`; };
      V.innerHTML = `<div class="pt-actions"><button class="btn btn-ghost btn-sm" data-pgo="cal">📅 Calendar</button><button class="btn btn-ghost btn-sm" data-pgo="report">📄 Report</button><button class="btn btn-ghost btn-sm" data-padd="xl">📥 Excel</button><button class="btn btn-gold btn-sm" data-padd="reg">＋ Registration</button>${adm ? '<button class="btn btn-ghost btn-sm" data-padd="b">＋ Partner</button>' : ''}</div>
        <div class="pt-mini pt-day"><button type="button" data-pgo="cal"><b>${nToday}</b> आज</button><button type="button" data-pgo="cal"><b>${nTom}</b> उद्या</button><button type="button" data-pgo="cal" class="${nLate ? 'late' : ''}"><b>${nLate}</b> राहिलेले</button></div>
        <div id="ptTom">${tomorrowHTML()}</div>
        <div class="card pt-list"><div class="card-head"><h3>🤝 Partners (${PD.b.filter(b => b.active).length})</h3></div>
        ${PD.b.filter(b => b.active || adm).map(b => `<button type="button" class="pt-li" data-pgo="b" data-id="${b.id}"><div><b>${esc(b.name)}</b>${b.active ? '' : ' <span class="badge b-nobill">बंद</span>'}<div class="sub muted" data-pst="${b.id}">${esc(pstat(b))}</div></div><span class="pt-go">›</span></button>`).join('') || '<p class="muted">अजून पार्टनर नाहीत.</p>'}</div>
        ${lineupHTML(PD.rg, null, 7)}`;
      PD.pr.filter(x => x.mis_url && x.active !== false && !LIVE[x.id]).forEach(x => loadLive(x));
    } else if (P.view === 'cal') {
      PD.pr.filter(x => x.mis_url && x.active !== false && !LIVE[x.id]).forEach(x => loadLive(x));
      V.innerHTML = `${crumbs()}<div id="calBox">${calHTML()}</div>`;
    } else if (P.view === 'report') {
      V.innerHTML = `${crumbs()}<div class="card"><div class="card-head"><h3>📄 Registration report</h3><span><input class="input" type="date" id="rpD" value="${esc(P.rd || today())}" style="width:auto;display:inline-block"> <button class="btn btn-gold btn-sm" id="rpJ">⬇ JPEG</button></span></div>
        <div style="overflow-x:auto"><div id="rpBox" class="rp-box">${regReportHTML(P.rd || today())}</div></div></div>`;
      PD.pr.filter(x => x.mis_url && x.active !== false && !LIVE[x.id]).forEach(x => loadLive(x));
      $('#rpD').onchange = e => { P.rd = e.target.value || today(); $('#rpBox').innerHTML = regReportHTML(P.rd); };
      $('#rpJ').onclick = e => busy(e.currentTarget, async () => { try { const h2c = await h2cLib(); const c = await h2c($('#rpBox'), { scale: 2, backgroundColor: '#ffffff', useCORS: true });
        const a = document.createElement('a'); a.href = c.toDataURL('image/jpeg', 0.92); a.download = `registration-report-${P.rd || today()}.jpg`; document.body.appendChild(a); a.click(); a.remove(); toast('JPEG तयार ✔', 'ok'); } catch (err) { logErr('report jpeg', err); fail(err); } });
    } else if (P.view === 'b') {
      const b = PD.b.find(x => x.id === P.b); if (!b) { P.view = 'list'; return drawPartners(); }
      const prs = PD.pr.filter(x => x.builder_id === b.id), rows = PD.rg.filter(r => prs.some(x => x.id === r.project_id)), ex = PD.ex.filter(x => x.builder_id === b.id);
      V.innerHTML = `${crumbs()}<div class="card"><div class="card-head"><h3>${esc(b.name)}</h3>${adm ? `<span><button class="btn btn-ghost btn-sm" data-pedit="b" data-id="${b.id}">✏ Edit</button> <button class="btn btn-gold btn-sm" data-padd="pr">＋ Project</button></span>` : ''}</div>
        <div class="sub">${esc((b.services || []).join(' · '))}${b.contact_person ? ' · ' + esc(b.contact_person) : ''}${b.phone ? ' · ' + esc(b.phone) : ''}${b.email ? ' · ' + esc(b.email) : ''}</div>${b.notes ? `<p class="muted">${esc(b.notes)}</p>` : ''}</div>
        ${miniStats(regCounts(rows), ex.reduce((a, x) => a + +x.amount, 0))}
        <div class="card"><div class="card-head"><h3>🏢 Projects (${prs.length})</h3></div><div class="pt-grid">
        ${prs.map(x => { const c = regCounts(PD.rg.filter(r => r.project_id === x.id)); return `<button type="button" class="pt-card" data-pgo="pr" data-id="${x.id}"><b>${esc(x.name)}</b>${x.active ? '' : ' <span class="badge b-nobill">बंद</span>'}
          <div class="sub">${esc([x.location, x.sro].filter(Boolean).join(' · '))}${x.mis_url ? ' · 📊 MIS' : ''}${x.reg_owner || Object.keys(x.wing_owners || {}).length ? ` · 👤 ${esc([x.reg_owner && personName(x.reg_owner), ...Object.entries(x.wing_owners || {}).map(([wg, id]) => `${wg}: ${personName(id)}`)].filter(Boolean).join(', '))}` : ''}</div><div class="pt-nums"><span>${c.total} regs</span><span>${c.lineup + c.docs_ready} lineup</span><span>${c.registered + c.index2 + c.delivered} done</span></div></button>`; }).join('') || '<p class="muted">अजून प्रोजेक्ट नाही.</p>'}</div></div>
        ${lineupHTML(rows, null, 7)}${fold(`💵 खर्च · ${inr(ex.reduce((a, x) => a + +x.amount, 0))}`, expCardHTML(ex, b.id, null))}`;
    } else {
      const x = PD.pr.find(y => y.id === P.pr); if (!x) { P.view = 'list'; return drawPartners(); }
      const all = PD.rg.filter(r => r.project_id === x.id), ex = PD.ex.filter(e => e.project_id === x.id);
      const q = P.q.trim().toLowerCase();
      const rows = all.filter(r => (!P.st || r.status === P.st) && (!q || `${flatOf(r)} ${r.customer_name} ${r.customer_mobile || ''} ${r.doc_no || ''}`.toLowerCase().includes(q)));
      V.innerHTML = `${crumbs()}<div class="card"><div class="card-head"><h3>${esc(x.name)}</h3><span>${x.mis_url ? `<a class="btn btn-ghost btn-sm" href="${esc(x.mis_url)}" target="_blank" rel="noopener">📊 MIS उघडा</a> ` : ''}${adm ? `<button class="btn btn-ghost btn-sm" data-pedit="pr" data-id="${x.id}">✏ Edit</button> ` : ''}<button class="btn btn-gold btn-sm" data-padd="reg">＋ Registration</button></span></div>
        <div class="sub">${esc([x.location, x.sro && 'SRO: ' + x.sro].filter(Boolean).join(' · '))}</div>${x.mis_url ? '<p class="sub muted">या प्रोजेक्टचा पूर्ण डेटा त्याच्या MIS शीटमध्ये Google Drive वर आहे. ती शीट उघडायला तुमच्या Google खात्याला तिची परवानगी लागते.</p>' : ''}</div>
        <div id="ptLive">${x.mis_url && sheetIdOf(x.mis_url) ? liveHTML(x) : ''}</div>
        ${miniStats(regCounts(all), ex.reduce((a, e) => a + +e.amount, 0))}
        ${lineupHTML(all, null, 7)}
        <details class="pt-fold"${all.length && !x.mis_url || P.q || P.st ? ' open' : ''}><summary>📋 App मधली रजिस्ट्रेशन (${all.length})</summary><div class="pt-fold-b">
        <div class="card"><div class="card-head"><h3>📋 Registrations (${rows.length})</h3>
          <div class="filters"><input class="input" id="ptQ" placeholder="Flat / नाव / मोबाईल शोधा" value="${esc(P.q)}" style="max-width:220px"><select class="input" id="ptSt" style="max-width:200px"><option value="">All status</option>${Object.entries(REG_ST).map(([k, v]) => `<option value="${k}"${P.st === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></div></div>
        <div class="table-wrap"><table><thead><tr><th>Flat</th><th>Customer</th><th>Type</th><th>Reg. date</th><th class="num">Stamp duty</th><th>Status</th><th>Doc no.</th></tr></thead><tbody>
        ${rows.map(r => `<tr class="pt-row" data-reg="${r.id}"><td><b>${esc(flatOf(r))}</b></td><td>${esc(r.customer_name)}${r.customer_mobile ? `<div class="sub">${esc(r.customer_mobile)}</div>` : ''}</td><td>${esc((BDEAL[r.deal_type] || '').split(' /')[0])}</td>
          <td>${r.reg_date ? esc(fmtDate(r.reg_date)) + (r.reg_time ? ' · ' + esc(hm12(r.reg_time)) : '') : '—'}</td><td class="num">${r.stamp_duty ? inr(r.stamp_duty) : '—'} ${r.stamp_paid ? '<span class="badge b-paid">✔</span>' : r.stamp_duty ? '<span class="badge b-rejected">बाकी</span>' : ''}</td>
          <td><span class="badge ${REG_BADGE[r.status]}">${esc(REG_ST[r.status])}</span></td><td>${esc(r.doc_no || '')}</td></tr>`).join('') || emptyRow(7, 'अजून रजिस्ट्रेशन नाही. "＋ Registration" ने टाका.')}</tbody></table></div></div>
        </div></details>
        ${fold(`💵 खर्च · ${inr(ex.reduce((a, e) => a + +e.amount, 0))}`, expCardHTML(ex, x.builder_id, x.id))}`;
      if (x.mis_url && sheetIdOf(x.mis_url) && !LIVE[x.id]) loadLive(x);
      const qi = $('#ptQ'), si = $('#ptSt');
      qi.addEventListener('input', () => { P.q = qi.value; const pos = qi.selectionStart; drawPartners(); const n = $('#ptQ'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (_) {} });
      si.addEventListener('input', () => { P.st = si.value; drawPartners(); });
    }
    V.onclick = e => {
      const g = e.target.closest('[data-pgo]'); if (g) { P.view = g.dataset.pgo; if (g.dataset.pgo === 'b') { P.b = +g.dataset.id; } if (g.dataset.pgo === 'pr') { P.pr = +g.dataset.id; P.q = ''; P.st = ''; const pj = PD.pr.find(y => y.id === P.pr); if (pj) P.b = pj.builder_id; if (g.dataset.s && LIVE[P.pr]) LIVE[P.pr].flt = g.dataset.s; } if (g.dataset.pgo === 'list') { P.b = null; P.pr = null; } window.scrollTo(0, 0); return drawPartners(); }
      const cdd = e.target.closest('[data-cald]'); if (cdd) { P.cd = cdd.dataset.cald; $('#calBox').innerHTML = calHTML(); return; }
      const cmm = e.target.closest('[data-calm]'); if (cmm) { P.cm = cmm.dataset.calm; P.cd = null; $('#calBox').innerHTML = calHTML(); return; }
      const cpp = e.target.closest('[data-calpp]'); if (cpp) { const en = CAL[+cpp.dataset.calpp]; if (en) postponeDialog(en); return; }
      const tw = e.target.closest('[data-tomwa]'); if (tw) { const z = TOM[+tw.dataset.tomwa]; if (!z) return; return (async () => { const link = await trackLink(z.pj, z.wing, z.flat, z.name);
        waOffer({ kind: 'remind', mobile: z.mobile, name: z.name, unit: z.unit, project: z.pj.name, date: addDaysISO(today(), 1), time: z.time, link, address: z.pj.address, cash: z.pj.lineup_note }); })(); }
      const a = e.target.closest('[data-padd]'); if (a) return ({ b: () => builderDialog(null), pr: () => projectDialog(null), reg: () => regDialog(null), xl: () => regImportDialog(), exp: () => expDialog(+a.dataset.b, a.dataset.pr ? +a.dataset.pr : null) })[a.dataset.padd]();
      const ed = e.target.closest('[data-pedit]'); if (ed) return ed.dataset.pedit === 'b' ? builderDialog(PD.b.find(x => x.id === +ed.dataset.id)) : projectDialog(PD.pr.find(x => x.id === +ed.dataset.id));
      const r = e.target.closest('[data-reg]'); if (r) { const reg = PD.rg.find(x => x.id === +r.dataset.reg); if (P.view !== 'pr') { P.pr = reg.project_id; P.b = (PD.pr.find(x => x.id === reg.project_id) || {}).builder_id; } return regDialog(reg); }
      const xc = e.target.closest('[data-bexcancel]'); if (xc) { if (!confirm('हा खर्च Cancel करायचा?')) return; return busy(xc, async () => { const { error } = await S.sb.from('builder_expenses').update({ status: 'cancelled' }).eq('id', +xc.dataset.bexcancel); if (error) return fail(error); toast('Cancel केला', 'ok'); await loadPartners(); drawPartners(); }); }
      const bl = e.target.closest('[data-attphoto]'); if (bl) return openBill(bl.dataset.attphoto);
      const lv = e.target.closest('[data-live]'); if (lv) { const x = PD.pr.find(y => y.id === P.pr);
        if (lv.dataset.live === 'reload') { delete LIVE[x.id]; $('#ptLive').innerHTML = liveHTML(x); return loadLive(x); }
        if (lv.dataset.live === 'flt') { LIVE[x.id].flt = lv.dataset.s || null; $('#ptLive').innerHTML = liveHTML(x); return; }
        if (lv.dataset.live === 'tab') { LIVE[x.id].tab = lv.dataset.t; $('#ptLive').innerHTML = liveHTML(x); return; }
        if (lv.dataset.live === 'rmore') { LIVE[x.id].rn = (LIVE[x.id].rn || 60) + 100; $('#ptLive').innerHTML = liveHTML(x); return; }
        if (lv.dataset.live === 'rtab') return loadRaw(x, lv.dataset.tab);
        if (lv.dataset.live === 'rt') return rtDialog(x, lv.dataset.w, lv.dataset.u);
        if (lv.dataset.live === 'acf') { const z = (LIVE[x.id].acfList || [])[+lv.dataset.i]; if (!z) return; const av = z.agreement_value;
          return regDialog(null, { ...z, stamp_duty: av ? stampOf(av, x.stamp_rate != null ? +x.stamp_rate : 6) : null, reg_fee: 30000 }); }
        if (lv.dataset.live === 'rq') return;
        if (lv.dataset.live === 'unit') return liveUnitDialog(x, lv.dataset.w, lv.dataset.u);
        if (lv.dataset.live === 'add') return liveUnitDialog(x, '', '', true); }
    };
    V.onchange = e => { const t = e.target.closest('[data-live="rtab"]'); if (!t) return; const x = PD.pr.find(y => y.id === P.pr); if (x) { LIVE[x.id].rn = 60; loadRaw(x, t.value); } };
    V.oninput = e => { const t2 = e.target.closest('[data-live="rtq"]'); if (t2) { const x = PD.pr.find(y => y.id === P.pr); if (!x || !LIVE[x.id]) return; LIVE[x.id].rtq = t2.value;
        clearTimeout(V._rt); V._rt = setTimeout(() => { $('#ptLive').innerHTML = liveHTML(x); const i = $('#ptLive [data-live="rtq"]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 350); return; }
      const t = e.target.closest('[data-live="rq"]'); if (!t) return; const x = PD.pr.find(y => y.id === P.pr); if (!x || !LIVE[x.id]) return; LIVE[x.id].rq = t.value;
      clearTimeout(V._rq); V._rq = setTimeout(() => { $('#ptLive').innerHTML = liveHTML(x); const i = $('#ptLive [data-live="rq"]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 350); };
  }
  // ---------- live MIS sheet (read and update through the Drive script; nothing is stored in Supabase) ----------
  const LIVE = {};
  const sheetIdOf = u => (String(u || '').match(/\/spreadsheets\/d\/([\w-]{20,})/) || [])[1] || '';
  const T_TRK = 'E-REG TRACKER', T_DET = 'E REGISTRATION DETAILS', T_COL = 'Collection', T_SUM = 'SUMMARY', T_APP = 'APP TRACKER';
  // the registration steps kept in the sheet's own APP TRACKER tab: [column, label, kind]
  const RSTEPS = [['E', 'Draft ready / ड्राफ्ट तयार', 'date'], ['F', 'Stamp duty received / स्टॅम्प ड्युटी आली', 'date'], ['G', 'Stamp duty screenshot', 'file'], ['H', 'Stamp duty paid / भरली', 'date'], ['I', 'e-SBTR received', 'date'], ['J', 'e-SBTR photo', 'file'], ['K', 'Registration done / रजिस्ट्रेशन झालं', 'date']];
  const SIDX = c => c.charCodeAt(0) - 65;
  const q1 = t => `'${t}'`;
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const isoOf = v => { const t0 = String(v || '').trim(); let m0 = t0.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m0) return `${m0[1]}-${m0[2]}-${m0[3]}`;
    m0 = t0.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/); if (m0) { let y = +m0[3]; if (y < 100) y += 2000; if (+m0[2] >= 1 && +m0[2] <= 12) return `${y}-${m0[2].padStart(2, '0')}-${m0[1].padStart(2, '0')}`; }
    const m = t0.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/); if (!m || !MON[m[2].toLowerCase()]) return '';
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return `${y}-${String(MON[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`; };
  const numOf = v => +String(v || '').replace(/[₹,\s]/g, '') || 0;
  async function loadLive(x) {
    const id = sheetIdOf(x.mis_url);
    try {
      const j = await drive({ action: 'sheetget', sheet: id, ranges: [`${q1(T_SUM)}!B5:G6`, `${q1(T_SUM)}!B9:I14`, `${q1(T_DET)}!A1:Z500`, `${q1(T_TRK)}!B4:R500`, `${q1(T_COL)}!A1:H500`, `${q1(T_APP)}!A1:N600`] });
      const d = j.data || {}, get = k => d[Object.keys(d).find(z => z.startsWith(q1(k)))] || null;
      const det = get(T_DET), trk = get(T_TRK), col = get(T_COL);
      const keepTab = (LIVE[x.id] || {}).tab; const hasDet = !!d[Object.keys(d).find(z => z.startsWith(q1(T_DET)))];
      LIVE[x.id] = { ok: true, tab: keepTab || ((j.tabs || []).includes(T_RT) ? 'rt' : 'sheet'), raw: (LIVE[x.id] || {}).raw, rq: (LIVE[x.id] || {}).rq, tabs: j.tabs || [], at: new Date(),
        key: d[`${q1(T_SUM)}!B5:G6`], wing: d[`${q1(T_SUM)}!B9:I14`],
        detH: det ? det[0] : [], det: det ? det.slice(1).filter(r => r[1] && r[2]) : [],
        trkH: trk ? trk[0] : [], trk: trk ? trk.slice(2).filter(r => r[1] && r[2]) : [],
        colH: col ? col[0] : [], col: col ? col.slice(1).filter(r => r[2] && r[3]) : [],
        app: (get(T_APP) || []).slice(1).filter(r => r[0] && r[1]) };
    } catch (e) { LIVE[x.id] = { ok: false, err: e.message }; logErr('partners sheetget', e); }
    if (LIVE[x.id].ok && LIVE[x.id].tab === 'sheet' && !LIVE[x.id].raw) LIVE[x.id].raw = {};
    if (LIVE[x.id].ok && (LIVE[x.id].tabs || []).includes(T_RT)) loadRt(x);
    if (LIVE[x.id].ok) { const at = (LIVE[x.id].tabs || []).find(t => /agreement\s*confirmation/i.test(t) && !/excel/i.test(t));
      if (at) try { const j = await drive({ action: 'sheetget', sheet: id, ranges: [`${q1(at)}!A1:AZ2000`] }); const d = j.data || {}, k = Object.keys(d)[0], a = k && d[k];
        if (a && a.length) { const hi = a.findIndex(r => r.some(c => XL_COLS[1][2].test(String(c)))); const head = (a[Math.max(0, hi)] || []).map(c => String(c || '').trim());
          const map = {}; const used = new Set(); XL_COLS.forEach(([kk, , re]) => { const i = head.findIndex((c, jj) => !used.has(jj) && re.test(c)); map[kk] = i; if (i >= 0) used.add(i); });
          LIVE[x.id].acf = { tab: at, head, map, rows: a.slice(Math.max(0, hi) + 1).filter(r => r.some(c => String(c).trim())) }; } } catch (e) { logErr('partners acf', e); } }
    if (P.view === 'pr' && P.pr === x.id && $('#ptLive')) $('#ptLive').innerHTML = liveHTML(x);
    if (P.view === 'list' && $('#ptTom')) { drawPartners(); return; }
    if (P.view === 'cal' && $('#calBox')) $('#calBox').innerHTML = calHTML();
    if (P.view === 'report' && $('#rpBox')) $('#rpBox').innerHTML = regReportHTML(P.rd || today());
  }
  const LDONE = v => /^(done|yes|received|regist|ok|complete)/i.test(String(v || '').trim());
  function liveStages(L) {
    const H = (L.detH || []).slice(16, 26).map(h => String(h || '').replace(/\s*\(.*\)\s*/g, '').trim());
    const rows = L.det.map(r => { const vals = r.slice(16, 26); let i = vals.findIndex((v, k) => H[k] && !LDONE(v));
      const st = i < 0 ? '✅ Completed / पूर्ण' : `${H[i]} pending`; return { r, st, n: i < 0 ? 99 : i }; });
    const order = [...new Set(rows.slice().sort((a, b) => a.n - b.n).map(x => x.st))];
    return { rows, order, cnt: st => rows.filter(x => x.st === st).length };
  }
  // registration calendar: every lineup, from the app and the projects' own trackers
  const CLOSED = d => /-01-26$/.test(d); // 26 January: no lineup
  function calEntries() {
    const out = [];
    PD.rg.filter(r => r.reg_date && r.status !== 'cancelled').forEach(r => { const pj = PD.pr.find(x => x.id === r.project_id) || {};
      out.push({ src: 'reg', id: r.id, pj, d: r.reg_date, time: r.reg_time, unit: flatOf(r), wing: normW(r.wing), flat: String(r.flat_no), name: r.customer_name, done: !!r.registered_on, mobile: r.customer_mobile }); });
    PD.pr.forEach(pj => { const L = LIVE[pj.id]; if (!L || !L.rt) return; L.rt.rows.forEach(r => { const d = isoOf(r[12]); if (!d) return;
      out.push({ src: 'rt', pj, d, unit: `${normW(r[1])}-${r[2]}`, wing: normW(r[1]), flat: String(r[2]).trim(), rawWing: r[1], name: r[3], done: rtDone(r[18]), mobile: rtMobile(L, r[1], r[2]) }); }); });
    // the old dates of postponed flats
    (PD.mv || []).forEach(m => { const pj = PD.pr.find(x => x.id === m.project_id) || {};
      out.push({ src: 'mv', pj, d: m.from_date, to: m.to_date, unit: [m.wing, m.flat_no].filter(Boolean).join('-'), name: m.customer_name, moved: true }); });
    return out;
  }
  const calState = e => e.moved ? 'mv' : e.done ? 'ok' : e.d < today() ? 'late' : 'up';
  function calHTML() {
    const m = P.cm || today().slice(0, 7), [yy, mm] = m.split('-').map(Number), first = new Date(yy, mm - 1, 1), days = new Date(yy, mm, 0).getDate();
    const E = calEntries(), by = {}; E.forEach(e => { (by[e.d] = by[e.d] || []).push(e); });
    const prev = `${mm === 1 ? yy - 1 : yy}-${String(mm === 1 ? 12 : mm - 1).padStart(2, '0')}`, next = `${mm === 12 ? yy + 1 : yy}-${String(mm === 12 ? 1 : mm + 1).padStart(2, '0')}`;
    const cells = []; for (let i = 0; i < (first.getDay() + 6) % 7; i++) cells.push('<div class="cl-c cl-e"></div>');
    for (let dd = 1; dd <= days; dd++) { const d = `${m}-${String(dd).padStart(2, '0')}`, L0 = by[d] || [], late = L0.filter(e => calState(e) === 'late').length, ok = L0.filter(e => calState(e) === 'ok').length, mv = L0.filter(e => e.moved).length, up = L0.length - late - ok - mv;
      cells.push(`<button type="button" class="cl-c${d === today() ? ' cl-t' : ''}${late ? ' cl-late' : ''}${CLOSED(d) ? ' cl-x' : ''}${P.cd === d ? ' on' : ''}" data-cald="${d}"><b>${dd}</b>${CLOSED(d) ? '<i>बंद</i>' : ''}
        ${L0.length ? `<span class="cl-n">${late ? `<em class="r">${late}</em>` : ''}${ok ? `<em class="g">${ok}</em>` : ''}${up ? `<em class="b">${up}</em>` : ''}${mv ? `<em class="y">${mv}</em>` : ''}</span>` : ''}</button>`); }
    const sel = P.cd && by[P.cd] ? by[P.cd].slice().sort((a, b) => String(a.time || '').localeCompare(String(b.time || ''))) : [];
    CAL = sel;
    const tag = e => ({ ok: '<span class="badge b-paid">✅ झालं</span>', late: '<span class="badge b-rejected">⚠ राहिलं</span>', mv: `<span class="badge b-pending">↪ Postponed: ${esc(fmtDate(e.to))}</span>`, up: '<span class="badge b-type">📅 लाईनअप</span>' })[calState(e)];
    return `<div class="card"><div class="card-head"><h3>📅 Registration calendar</h3><span><button class="btn btn-ghost btn-sm" data-calm="${prev}">‹</button> <b>${esc(new Date(yy, mm - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }))}</b> <button class="btn btn-ghost btn-sm" data-calm="${next}">›</button></span></div>
      <div class="cl-legend"><span><em class="b"></em>लाईनअप</span><span><em class="g"></em>झालं</span><span><em class="r"></em>राहिलं</span><span><em class="y"></em>Postponed</span></div>
      <div class="cl-grid">${['सोम', 'मंगळ', 'बुध', 'गुरु', 'शुक्र', 'शनि', 'रवि'].map(x => `<div class="cl-h">${x}</div>`).join('')}${cells.join('')}</div></div>
      ${P.cd ? `<div class="card"><div class="card-head"><h3>${esc(fmtDate(P.cd))} · ${sel.length}</h3>${CLOSED(P.cd) ? '<span class="badge b-rejected">26 जानेवारी: बंद</span>' : ''}</div>
        ${sel.length ? `<div class="table-wrap"><table><tbody>${sel.map((e, i) => `<tr class="${calState(e) === 'late' ? 'cl-rowlate' : ''}"><td>${e.time ? esc(hm12(e.time)) : '—'}</td><td><b>${esc(e.unit)}</b> ${esc(e.name || '')}<div class="sub muted">${esc(e.pj.name || '')}</div></td><td>${tag(e)}</td>
          <td class="num">${!e.moved && !e.done ? `<button type="button" class="btn btn-ghost btn-sm" data-calpp="${i}">↪ Postpone</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">या दिवशी लाईनअप नाही.</p>'}</div>` : '<p class="sub muted">तारखेवर दाबा, त्या दिवसाची यादी दिसेल.</p>'}`;
  }
  let CAL = [];
  function postponeDialog(e) {
    modal(`↪ Postpone · ${e.unit} ${e.name || ''}`, `<form class="form" id="ppDF"><div class="field"><label>नवी तारीख</label><input class="input" type="date" name="d" required min="${today()}"></div>
      <div class="field"><label>वेळ (ऐच्छिक)</label><input class="input" type="time" name="t"></div><div class="field full"><label>कारण (ऐच्छिक)</label><input class="input" name="why" placeholder="उदा. अर्जदार हजर नव्हते"></div>
      <div class="form-actions"><button class="btn btn-gold" type="submit">Postpone करा</button></div></form>`, (w, close) => {
      const f = w.querySelector('#ppDF'); f.addEventListener('submit', ev => { ev.preventDefault(); busy(f.querySelector('button'), async () => {
        const nd = f.elements.d.value; if (!nd) return; if (CLOSED(nd)) return toast('26 जानेवारीला लाईनअप नाही. दुसरी तारीख निवडा.', 'err');
        if (e.src === 'reg') { const row = { reg_date: nd }; if (f.elements.t.value) row.reg_time = f.elements.t.value; const { error } = await S.sb.from('builder_regs').update(row).eq('id', e.id); if (error) return fail(error); }
        else { try { await drive({ action: 'sheetset', sheet: sheetIdOf(e.pj.mis_url), tab: T_RT, wing: e.rawWing, unit: e.flat, set: { M: nd } }); } catch (err) { logErr('postpone rt', err); return fail(err); } }
        const { error: e2 } = await S.sb.from('lineup_moves').insert({ project_id: e.pj.id, wing: e.wing || null, flat_no: e.flat, customer_name: e.name || null, from_date: e.d, to_date: nd, reason: f.elements.why.value.trim() || null });
        if (e2) logErr('lineup move', e2);
        close(); toast(`↪ ${fmtDate(nd)} ला हलवलं`, 'ok'); await loadPartners(); if (e.src === 'rt') await loadRt(e.pj); P.cd = e.d; drawPartners();
        const link = await trackLink(e.pj, e.wing, e.flat, e.name); waOffer({ kind: 'lineup', mobile: e.mobile, name: e.name, unit: e.unit, project: e.pj.name, date: nd, time: f.elements.t.value, link, address: e.pj.address, cash: e.pj.lineup_note }); }); });
    });
  }
  // who registers tomorrow: app lineup and the projects' own trackers
  function tomorrowList() {
    const tm = addDaysISO(today(), 1), out = [];
    PD.rg.filter(r => r.reg_date === tm && !r.registered_on && r.status !== 'cancelled').forEach(r => { const pj = PD.pr.find(x => x.id === r.project_id) || {};
      out.push({ src: 'reg', id: r.id, pj, unit: flatOf(r), name: r.customer_name, mobile: r.customer_mobile, time: r.reg_time, wing: r.wing, flat: r.flat_no }); });
    PD.pr.forEach(pj => { const L = LIVE[pj.id]; if (!L || !L.rt) return; L.rt.rows.filter(r => isoOf(r[12]) === tm && !rtDone(r[18])).forEach(r =>
      out.push({ src: 'rt', pj, unit: `${normW(r[1])}-${r[2]}`, name: r[3], mobile: rtMobile(L, r[1], r[2]), wing: r[1], flat: r[2] })); });
    return out;
  }
  function tomorrowHTML() {
    const L0 = tomorrowList(); if (!L0.length) return '';
    TOM = L0;
    return fold(`🔔 उद्या ${L0.length} रजिस्ट्रेशन <span class="muted">· आठवण पाठवा</span>`, `<div class="table-wrap"><table><tbody>${L0.map((z, i) => `<tr><td>${z.time ? esc(hm12(z.time)) : '—'}</td><td><b>${esc(z.unit)}</b> ${esc(z.name || '')}<div class="sub muted">${esc(z.pj.name || '')}</div></td>
        <td class="num">${waNum(z.mobile) ? `<button type="button" class="btn btn-gold btn-sm" data-tomwa="${i}">📲 आठवण</button>` : '<span class="badge b-nobill">नंबर नाही</span>'}</td></tr>`).join('')}</tbody></table></div>`);
  }
  let TOM = [];
  function partnerStatusHTML() {
    const prs = PD.pr.filter(x => x.mis_url && x.active !== false); if (!prs.length) return '';
    const bn = id => (PD.b.find(b => b.id === id) || {}).name || '';
    return `<div class="card"><div class="card-head"><h3>📊 Partners status / सध्याचं स्टेटस</h3><span class="muted">MIS शीटमधून</span></div>
      ${prs.map(x => { const L = LIVE[x.id];
        const body = !L ? '<p class="muted">आणतोय…</p>' : !L.ok ? `<p class="sub muted">शीट उघडता आली नाही (शीट शेअर + स्क्रिप्ट deploy बाकी?)</p>`
          : !L.det.length ? `<p class="sub muted">${(L.tabs || []).length} टॅब · उघडून MIS जशी आहे तशी पाहा</p>` : liveStatusHTML(x, L, true);
        return `<div class="pt-sumrow"><button type="button" class="pt-sumh" data-pgo="pr" data-id="${x.id}"><b>${esc(bn(x.builder_id))}</b> · ${esc(x.name)}${L && L.ok && L.det.length ? ` <span class="muted">· ${L.det.length} units</span>` : ''} ›</button>${body}</div>`; }).join('')}</div>`;
  }
  function liveStatusHTML(x, L, asLink) {
    const S0 = liveStages(L); if (!S0.rows.length) return '';
    return `<div class="pt-st">${S0.order.map(st => `<button type="button" class="pt-stb${L.flt === st ? ' on' : ''}${/Completed/.test(st) ? ' ok' : ''}" ${asLink ? `data-pgo="pr" data-id="${x.id}"` : 'data-live="flt"'} data-s="${esc(st)}"><b>${S0.cnt(st)}</b><span>${esc(st)}</span></button>`).join('')}</div>`;
  }
  // a sheet tab drawn the way the spreadsheet shows it (read only)
  function sheetGridHTML(F, tab) {
    const V0 = F.v || []; let nr = V0.length, nc = Math.max(0, ...V0.map(r => r.length));
    while (nr > 0 && !V0[nr - 1].some(c => String(c).trim())) nr--;
    while (nc > 0 && !V0.slice(0, nr).some(r => String(r[nc - 1] || '').trim())) nc--;
    const skip = new Set(), span = {};
    (F.m || []).forEach(([r, c, rs, cs]) => { if (r >= nr || c >= nc) return; span[`${r},${c}`] = [Math.min(rs, nr - r), Math.min(cs, nc - c)]; for (let i = r; i < r + rs; i++) for (let j = c; j < c + cs; j++) if (i !== r || j !== c) skip.add(`${i},${j}`); });
    const col = n => { let t = ''; n++; while (n) { const m = (n - 1) % 26; t = String.fromCharCode(65 + m) + t; n = Math.floor((n - 1) / 26); } return t; };
    const st = (r, c) => { const a = []; const bg = F.bg && F.bg[r] && F.bg[r][c]; if (bg && bg !== '#ffffff') a.push(`background:${bg}`);
      const fc = F.fc && F.fc[r] && F.fc[r][c]; if (fc && fc !== '#000000') a.push(`color:${fc}`); if (F.fw && F.fw[r] && F.fw[r][c] === 'bold') a.push('font-weight:700');
      const ha = F.ha && F.ha[r] && F.ha[r][c]; if (/center/.test(ha || '')) a.push('text-align:center'); else if (/right/.test(ha || '')) a.push('text-align:right'); return a.length ? ` style="${a.join(';').replace(/"/g, '')}"` : ''; };
    return `<div class="sub muted" style="margin:6px 0">${esc(tab)} · शीटमध्ये जसं दिसतं तसं, फक्त बघण्यासाठी · बोटाने बाजूला/खाली सरकवा</div>
      <div class="sh-wrap"><table class="sh-grid"><colgroup><col style="width:34px">${Array.from({ length: nc }, (_, i) => `<col style="width:${Math.max(40, Math.min(360, (F.w && F.w[i]) || 100))}px">`).join('')}</colgroup>
      <thead><tr><th></th>${Array.from({ length: nc }, (_, i) => `<th>${col(i)}</th>`).join('')}</tr></thead><tbody>
      ${Array.from({ length: nr }, (_, r) => `<tr><th>${r + 1}</th>${Array.from({ length: nc }, (_, c) => { const k = `${r},${c}`; if (skip.has(k)) return ''; const sp = span[k];
        return `<td${sp ? `${sp[0] > 1 ? ` rowspan="${sp[0]}"` : ''}${sp[1] > 1 ? ` colspan="${sp[1]}"` : ''}` : ''}${st(r, c)}>${esc(V0[r][c] == null ? '' : V0[r][c])}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  async function loadRaw(x, tab) {
    const L = LIVE[x.id]; if (!L || !tab) return; L.raw = { tab, loading: true }; if ($('#ptLive') && P.pr === x.id) $('#ptLive').innerHTML = liveHTML(x);
    try { const j = await drive({ action: 'sheetget', sheet: sheetIdOf(x.mis_url), tabFull: tab });
      if (j.full) L.raw = { tab, full: j.full };
      else { const j2 = await drive({ action: 'sheetget', sheet: sheetIdOf(x.mis_url), ranges: [`${q1(tab)}!A1:AZ1500`] }); const d = j2.data || {}, k = Object.keys(d)[0];
        L.raw = k && d[k] ? { tab, full: { v: d[k] } } : { tab, err: 'हा टॅब वाचता आला नाही' }; } } catch (e) { L.raw = { tab, err: e.message }; }
    if ($('#ptLive') && P.pr === x.id) $('#ptLive').innerHTML = liveHTML(x);
  }
  // a project's own REGISTRATION TRACKER tab, edited from the app (status dropdowns and dates)
  const T_RT = 'REGISTRATION TRACKER';
  const RT_COLS = [['F', 'Welcome mail', ['PENDING', 'SENT']], ['I', 'Data entry', ['PENDING', 'DONE']], ['J', 'Draft sent on mail', ['PENDING', 'SENT']], ['K', 'SDR paid', ['PENDING', 'PAID']], ['L', 'e-SBTR received', ['NO', 'YES']],
    ['M', 'Agreement lineup date', 'date'], ['N', 'Customer KYC', ['PENDING', 'DONE']], ['O', 'Document handling charges', ['PENDING', 'PAID']], ['P', 'Builder KYC', ['PENDING', 'DONE']], ['Q', 'Document upload', ['PENDING', 'DONE']],
    ['R', 'DSC / Final submission', ['PENDING', 'DONE']], ['S', 'Registration status', ['PENDING', 'DONE']], ['T', 'Registration date', 'date'], ['U', 'Registration number', 'text'],
    ['V', 'Documents download & save', ['PENDING', 'DOWNLOADED & SAVED']], ['W', 'Documents print', ['PENDING', 'DONE']], ['X', 'Documents handover', ['PENDING', 'DONE']], ['AB', 'Handover date', 'date']];
  const cIdx = c => c.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const rtDone = v => /^(done|sent|paid|yes|downloaded)/i.test(String(v || '').trim());
  function rtStep(r) { let last = null; RT_COLS.forEach(([c, t, k]) => { if (Array.isArray(k) && rtDone(r[cIdx(c)])) last = t; if (c === 'J' && r._ok) last = 'Customer approval'; }); return last; }
  const rtKey = (w, u) => `${String(w).replace(/\s*WING/i, '').trim().toUpperCase()}-${String(u).trim()}`;
  function rtHTML(x, L) {
    const R = L.rt; if (!R) return '<p class="muted">ट्रॅकर आणतोय…</p>';
    const q0 = (L.rtq || '').toLowerCase(), rows = R.rows.filter(r => !q0 || r.slice(0, 4).join(' ').toLowerCase().includes(q0));
    const cnt = {}; R.rows.forEach(r => { const st = rtStep(r) || 'नवीन'; cnt[st] = (cnt[st] || 0) + 1; });
    return `<div class="sub" style="margin:4px 0"><b>${esc(T_RT)}</b> · ${R.rows.length} · ओळीवर दाबा आणि अपडेट करा, बदल शीटमध्येच जातो</div>
      <div class="pt-nums" style="margin:0 0 8px">${Object.entries(cnt).map(([k, n]) => `<span>${esc(k)} · ${n}</span>`).join('')}</div>
      <input class="input" data-live="rtq" placeholder="शोधा: फ्लॅट, नाव…" value="${esc(L.rtq || '')}" style="max-width:240px;margin-bottom:8px">
      <div class="table-wrap"><table><thead><tr><th>Unit</th><th>Applicant</th><th>Last step done</th><th>Lineup</th><th>Reg. status</th><th>Payment</th></tr></thead><tbody>
      ${rows.slice(0, 400).map(r => `<tr class="pt-row" data-live="rt" data-w="${esc(r[1])}" data-u="${esc(r[2])}"><td><b>${esc(String(r[1]).replace(/\s*WING/i, ''))}-${esc(r[2])}</b></td><td>${esc(r[3])}</td>
        <td><span class="badge ${rtStep(r) ? 'b-pending' : 'b-nobill'}">${esc(rtStep(r) || 'नवीन')}</span></td><td>${esc(r[12] || '')}</td><td>${rtDone(r[18]) ? '<span class="badge b-paid">DONE</span>' : esc(r[18] || '')}</td><td>${esc(r[25] || '')}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function rtDialog(x, w, u) {
    const L = LIVE[x.id], r = L.rt.rows.find(z => String(z[1]).trim().toUpperCase() === String(w).trim().toUpperCase() && String(z[2]).trim() === String(u).trim()); if (!r) return;
    modal(`${String(w).replace(/\s*WING/i, '')}-${u} · ${r[3] || ''}`, `<form class="form" id="rtF">
      <div class="field full sub muted">AGR. CONF. FORM: <b>${esc(r[6] || '—')}</b> · SDR received: <b>${esc(r[7] || '—')}</b> · Due: <b>${esc(r[24] || '—')}</b> · Payment: <b>${esc(r[25] || '—')}</b></div>
      ${RT_COLS.map(([c, t, k]) => { const v0 = r[cIdx(c)] || '';
        const okF = c === 'K' ? `<div class="field"><label>Customer approval / कस्टमरची मंजुरी</label><select class="input" name="cOK">${['PENDING', 'APPROVED'].map(o => `<option ${(r._ok ? 'APPROVED' : 'PENDING') === o ? 'selected' : ''}>${o}</option>`).join('')}</select>${r._ok ? `<div class="sub muted">✔ ${esc(r._ok)}</div>` : ''}</div>` : '';
        return okF + `<div class="field"><label>${esc(t)}</label>${Array.isArray(k) ? `<select class="input" name="c${c}">${[...new Set([...k, v0].filter(Boolean))].map(o => `<option ${o === v0 ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
          : k === 'date' ? `<input class="input" type="date" name="c${c}" value="${isoOf(v0)}">` : `<input class="input" name="c${c}" value="${esc(v0)}">`}</div>`; }).join('')}
      <div class="form-actions"><button class="btn btn-ghost" type="button" data-rtagr>📄 Agreement</button> <button class="btn btn-ghost" type="button" data-rtwa>📲 WhatsApp</button><button class="btn btn-gold" type="submit">Save to MIS</button></div></form>`, (wr, close) => {
      const f = wr.querySelector('#rtF');
      wr.querySelector('[data-rtagr]').onclick = () => agrFileDialog(x, w, u, r[3]);
      wr.querySelector('[data-rtwa]').onclick = async () => { const link = await trackLink(x, w, u, r[3]); const un = `${String(w).replace(/\s*WING/i, '')}-${u}`, done = [], steps = RT_COLS.filter(c => Array.isArray(c[2]));
        steps.forEach(([c, t]) => { if (rtDone(r[cIdx(c)])) done.push([t, c === 'S' && r[19] ? r[19] : c === 'X' && r[27] ? r[27] : '']); if (c === 'J' && r._ok) done.push(['Customer approval', r._ok]); });
        const nx = steps.find(([c]) => !rtDone(r[cIdx(c)]));
        waOffer({ kind: link && !rtDone(r[9]) ? 'link' : 'status', status: waStatus(r[3], un, x.name, done, nx ? nx[1] : '', r[12] && !rtDone(r[18]) ? r[12] : ''), mobile: rtMobile(L, w, u), name: r[3], unit: un, project: x.name, date: isoOf(r[12]), link, address: x.address, cash: x.lineup_note }); };
      f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button'), async () => {
        const set = {}; RT_COLS.forEach(([c, , k]) => { const nv = f.elements['c' + c].value, ov = r[cIdx(c)] || ''; if (k === 'date' ? nv !== isoOf(ov) : nv !== ov) set[c] = nv; });
        if (set.M && CLOSED(set.M)) return toast('26 जानेवारीला लाईनअप नाही. दुसरी तारीख निवडा.', 'err');
        const okNow = f.elements.cOK.value === 'APPROVED';
        if (okNow !== !!r._ok) { if (!okNow && !isAdmin()) return toast('मंजुरी काढणं फक्त Admin करू शकतात', 'err');
          if (okNow && !rtDone(f.elements.cJ.value)) return toast('आधी "Draft sent on mail" SENT करा', 'err');
          try { await drive({ action: 'sheetset', sheet: sheetIdOf(x.mis_url), tab: T_APP, wing: String(w).replace(/\s*WING/i, '').trim(), unit: u, set: { C: r[3] || '', Q: okNow ? today() : '' } }); } catch (err) { logErr('partners rt ok', err); return fail(err); } }
        if (set.K && rtDone(set.K) && !(okNow || r._ok)) return toast('आधी Customer approval करा', 'err');
        if (!Object.keys(set).length) { close(); toast('सेव्ह झालं ✔', 'ok'); return loadRt(x); }
        try { await drive({ action: 'sheetset', sheet: sheetIdOf(x.mis_url), tab: T_RT, wing: w, unit: u, set }); } catch (err) { logErr('partners rt set', err); return fail(err); }
        close(); toast('MIS ट्रॅकरमध्ये सेव्ह झालं ✔', 'ok'); await loadRt(x);
        const kind = set.M ? 'lineup' : set.S && rtDone(set.S) ? 'review' : okNow && !r._ok ? 'ok' : set.J && rtDone(set.J) ? 'draft' : set.X && rtDone(set.X) ? 'handover' : set.W && rtDone(set.W) ? 'copy' : set.S && rtDone(set.S) ? 'reg' : set.K && rtDone(set.K) ? 'paid' : set.L && rtDone(set.L) ? 'esbtr' : set.F && rtDone(set.F) ? 'link' : null;
        if (kind) { const link = await trackLink(x, w, u, r[3]); if (kind === 'review') toast('⭐ आज रजिस्ट्रेशन झालं: कस्टमरकडून Google रिव्ह्यू घ्या', 'ok'); waOffer({ kind, mobile: rtMobile(L, w, u), name: r[3], unit: `${String(w).replace(/\s*WING/i, '')}-${u}`, project: x.name, date: set.M || isoOf(r[12]), link, address: x.address, cash: x.lineup_note }); } }); });
    });
  }
  function rtMobile(L, w, u) { const A = L.acf; if (!A || !(A.map.mobile >= 0)) return ''; const W = String(w).replace(/\s*WING/i, '').trim().toUpperCase();
    const row = A.rows.slice().reverse().find(r => { let wg = A.map.wing >= 0 ? normW(r[A.map.wing]) : '', fl = String(r[A.map.flat] || '').trim(); const m = !wg && fl.match(/^([A-Za-z]{1,3})\s*[-/ ]\s*(\w+)$/); if (m) { wg = m[1].toUpperCase(); fl = m[2]; } return wg === normW(W) && fl === String(u).trim(); });
    return row ? row[A.map.mobile] : ''; }
  async function loadRt(x) {
    const L = LIVE[x.id]; if (!L) return;
    try { const j = await drive({ action: 'sheetget', sheet: sheetIdOf(x.mis_url), ranges: [`${q1(T_RT)}!A1:AB1500`] }); const d = j.data || {}, k = Object.keys(d)[0], a = (k && d[k]) || [];
      L.rt = { rows: a.slice(1).filter(r => String(r[2] || '').trim() && String(r[3] || '').trim()) };
      const j2 = await drive({ action: 'sheetget', sheet: sheetIdOf(x.mis_url), ranges: [`${q1(T_APP)}!A1:R1500`] }); const d2 = j2.data || {}, k2 = Object.keys(d2)[0], ap = (k2 && d2[k2]) || [];
      const ok = {}; ap.slice(1).forEach(r => { if (r[16] || r[17]) ok[rtKey(r[0], r[1])] = r[16] || r[17]; }); L.rt.rows.forEach(r => { r._ok = ok[rtKey(r[1], r[2])] || ''; });
    } catch (e) { L.rt = L.rt || { rows: [] }; logErr('partners rt get', e); }
    if ($('#ptLive') && P.pr === x.id) $('#ptLive').innerHTML = liveHTML(x);
    if (P.view === 'report' && $('#rpBox')) $('#rpBox').innerHTML = regReportHTML(P.rd || today());
    if (P.view === 'list' && $('#ptTom')) drawPartners();
    if (P.view === 'cal' && $('#calBox')) $('#calBox').innerHTML = calHTML();
    trackSnap(x, L).catch(e => logErr('track snap', e));
    seenStages(x, L).catch(e => logErr('stage seen', e));
  }
  function acfHTML(x, L) {
    const A = L.acf; if (!A || !A.rows.length) return '';
    const g = (r, k) => A.map[k] >= 0 ? String(r[A.map[k]] == null ? '' : r[A.map[k]]).trim() : '';
    const list = A.rows.map(r => { let wg = g(r, 'wing'), fl = g(r, 'flat'); const m = !wg && fl.match(/^([A-Za-z]{1,3})\s*[-/ ]\s*(\w+)$/); if (m) { wg = m[1]; fl = m[2]; }
      return { wing: normW(wg), flat_no: fl, customer_name: g(r, 'name'), customer_mobile: g(r, 'mobile'), agreement_value: xlNum(g(r, 'av')) }; }).filter(z => z.flat_no && z.customer_name);
    const inReg = z => PD.rg.some(r => r.project_id === x.id && r.status !== 'cancelled' && String(r.wing || '').toUpperCase() === z.wing && String(r.flat_no) === z.flat_no);
    const seen = new Set(), fresh = list.filter(z => { const k = z.wing + '-' + z.flat_no; if (seen.has(k) || inReg(z)) return false; seen.add(k); return true; });
    L.acfList = fresh;
    return fold(`📝 Agreement Confirmation: <b>${fresh.length}</b> नवीन <span class="muted">· ${list.length} फॉर्म</span>`, `${fresh.length ? `<div class="table-wrap"><table><tbody>${fresh.slice(0, 100).map((z, i) => `<tr><td><b>${esc([z.wing, z.flat_no].filter(Boolean).join('-'))}</b> ${esc(z.customer_name)}</td><td class="num"><button type="button" class="btn btn-gold btn-sm" data-live="acf" data-i="${i}">＋ Lineup</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="sub muted">आलेले सगळे फॉर्म लाईनअपमध्ये आहेत.</p>'}`);
  }
  function liveHTML(x) {
    const L = LIVE[x.id];
    if (!L) return `<div class="card"><p class="muted">📊 MIS शीटमधून live माहिती आणतोय…</p></div>`;
    if (!L.ok) return `<div class="card"><div class="card-head"><h3>📊 Live MIS</h3><button class="btn btn-ghost btn-sm" data-live="reload">↻</button></div>
      <p class="reason">MIS शीट उघडता आली नाही: ${esc(L.err)}</p><p class="sub muted">शीट ॲपच्या Drive खात्याला (Editor म्हणून) शेअर केलेली आहे आणि Drive स्क्रिप्टची नवी आवृत्ती deploy झाली आहे, हे तपासा.</p></div>`;
    const stages = {}; L.trk.forEach(r => { const st = r[14] || '—'; stages[st] = (stages[st] || 0) + 1; });
    const appOf = (w, u) => L.app.find(r => String(r[0]).trim().toUpperCase() === String(w).trim().toUpperCase() && String(r[1]).trim() === String(u).trim());
    const tab = L.tab, tb = (k, t) => `<button type="button" class="btn btn-sm ${tab === k ? 'btn-gold' : 'btn-ghost'}" data-live="tab" data-t="${k}">${t}</button>`;
    const key = L.det.length && L.key && L.key.length > 1 ? `<div class="pt-mini">${L.key[0].slice(0, 6).map((h, i) => `<span><b>${esc(L.key[1][i] || '—')}</b> ${esc(h)}</span>`).join('')}</div>` : '';
    let body = '';
    const SG = liveStages(L), fl = L.flt && SG.rows.filter(z => z.st === L.flt);
    const stat = SG.rows.length ? `<div class="sub" style="margin:6px 0 4px"><b>सध्याचं स्टेटस</b> <span class="muted">· आकड्यावर दाबा, कस्टमर दिसतील</span></div>${liveStatusHTML(x, L, false)}
      ${fl ? `<div class="notice" style="margin:8px 0"><div class="card-head" style="margin:0 0 6px"><b>${esc(L.flt)} · ${fl.length} customers</b><button type="button" class="btn btn-ghost btn-sm" data-live="flt" data-s="">✕</button></div>
        <div class="table-wrap"><table><thead><tr><th>Unit</th><th>Customer</th><th>Mobile</th><th>Agreement</th><th class="num">Stamp duty</th></tr></thead><tbody>
        ${fl.map(({ r }) => `<tr class="pt-row" data-live="unit" data-w="${esc(r[1])}" data-u="${esc(r[2])}"><td><b>${esc(r[1])}-${esc(r[2])}</b></td><td>${esc(r[4])}</td><td>${r[5] ? `<a href="tel:${esc(String(r[5]).replace(/[^\d+]/g, ''))}">${esc(r[5])}</a>` : ''}</td><td>${esc(r[3])}</td><td class="num">${esc(r[13])}</td></tr>`).join('')}</tbody></table></div></div>` : ''}` : '';
    if (tab === 'steps') { const units = []; const seen = new Set();
      [...L.app.map(r => [r[0], r[1], r[2]]), ...L.trk.map(r => [r[1], r[2], r[3]]), ...L.det.map(r => [r[1], r[2], r[4]])].forEach(([w, u, n]) => { const k = `${String(w).trim().toUpperCase()}-${String(u).trim()}`; if (!seen.has(k)) { seen.add(k); units.push([w, u, n]); } });
      const stepOf = a => { if (!a) return 'नवीन'; for (let i = RSTEPS.length - 1; i >= 0; i--) if (RSTEPS[i][2] === 'date' && a[SIDX(RSTEPS[i][0])]) return RSTEPS[i][1].split(' /')[0]; return 'नवीन'; };
      const rows = units.map(([w, u, n]) => ({ w, u, n, a: appOf(w, u) })).sort((p1, p2) => ((p1.a && isoOf(p1.a[3])) || '9').localeCompare((p2.a && isoOf(p2.a[3])) || '9'));
      body = `<div class="table-wrap"><table><thead><tr><th>Unit</th><th>Name</th><th>Reg. date</th><th>Step / टप्पा</th><th>SD</th><th>e-SBTR</th><th>Remarks</th></tr></thead><tbody>
      ${rows.map(({ w, u, n, a }) => `<tr class="pt-row" data-live="unit" data-w="${esc(w)}" data-u="${esc(u)}"><td><b>${esc(w)}-${esc(u)}</b></td><td>${esc(n || (a && a[2]) || '')}</td><td>${esc(a ? a[3] : '')}</td>
        <td><span class="badge ${a && a[SIDX('K')] ? 'b-paid' : a ? 'b-pending' : 'b-nobill'}">${esc(stepOf(a))}</span></td><td>${a && a[SIDX('H')] ? '✅ भरली' : a && a[SIDX('F')] ? '⏳ आली' : '—'}</td><td>${a && a[SIDX('I')] ? '✅' : '—'}</td><td>${esc(a ? a[11] || '' : '')}</td></tr>`).join('')}</tbody></table></div>`; }
    if (tab === 'trk') body = `<div class="pt-nums" style="margin:0 0 8px">${Object.entries(stages).map(([k, n]) => `<span>${esc(k)} · ${n}</span>`).join('')}</div>
      <div class="table-wrap"><table><thead><tr><th>Unit</th><th>Name</th><th>Cust. KYC</th><th>Builder KYC</th><th>Submission</th><th>Registration</th><th>Handover</th><th>Stage</th><th class="num">Pending</th><th>Remarks</th></tr></thead><tbody>
      ${L.trk.map(r => `<tr class="pt-row" data-live="unit" data-w="${esc(r[1])}" data-u="${esc(r[2])}"><td><b>${esc(r[1])}-${esc(r[2])}</b></td><td>${esc(r[3])}</td>${[4, 5, 6, 7, 8].map(i => `<td>${esc(r[i] || '')}</td>`).join('')}
        <td><span class="badge ${/handed/i.test(r[14]) ? 'b-paid' : 'b-pending'}">${esc(r[14] || '')}</span></td><td class="num">${esc(r[15] || '')}</td><td>${esc(r[16] || '')}</td></tr>`).join('')}</tbody></table></div>`;
    if (tab === 'det') { const H = L.detH.slice(16, 26);
      body = `<div class="table-wrap"><table><thead><tr><th>Unit</th><th>Name</th><th>Agreement</th><th class="num">Stamp duty</th>${H.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
      ${L.det.map(r => `<tr class="pt-row" data-live="unit" data-w="${esc(r[1])}" data-u="${esc(r[2])}"><td><b>${esc(r[1])}-${esc(r[2])}</b></td><td>${esc(r[4])}</td><td>${esc(r[3])}</td><td class="num">${esc(r[13])}</td>
        ${r.slice(16, 26).map(v => `<td>${/^(done|yes|received|regist)/i.test(v) ? `<span class="badge b-paid">${esc(v)}</span>` : v ? `<span class="badge b-pending">${esc(v)}</span>` : '<span class="muted">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; }
    if (tab === 'col') { const tot = i => L.col.reduce((a, r) => a + numOf(r[i]), 0);
      body = `<div class="kpis">${kpi('SDR received', inr(tot(4)), '', 'green')}${kpi('SDR remaining', inr(tot(5)), '', 'red')}${kpi('OCR received', inr(tot(6)), '', 'green')}${kpi('OCR remaining', inr(tot(7)), '', 'red')}</div>
      <div class="table-wrap"><table><thead><tr><th>Unit</th><th>Name</th>${L.colH.slice(4, 8).map(h => `<th class="num">${esc(h)}</th>`).join('')}</tr></thead><tbody>
      ${L.col.map(r => `<tr><td><b>${esc(r[2])}-${esc(r[3])}</b></td><td>${esc(r[1])}</td>${[4, 5, 6, 7].map(i => `<td class="num"${i % 2 && numOf(r[i]) > 0 ? ' style="color:var(--red)"' : ''}>${inr(numOf(r[i]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="sub muted">हे आकडे शीटमधूनच येतात; ॲपमधून बदलता येत नाहीत.</p>`; }
    const hasRt = (L.tabs || []).includes(T_RT);
    if (tab === 'rt') body = rtHTML(x, L);
    if (tab === 'sheet') { const T0 = L.raw || {};
      body = `<div class="sh-boxes">${hasRt ? `<button type="button" class="sh-box reg" data-live="tab" data-t="rt">🧾<span>Registration / ट्रॅकर</span></button>` : ''}${(L.tabs || []).map(t => `<button type="button" class="sh-box${t === T0.tab ? ' on' : ''}" data-live="rtab" data-tab="${esc(t)}">📄<span>${esc(t)}</span></button>`).join('')}</div>
        ${!T0.tab ? '<p class="muted">वरचा टॅब निवडा.</p>' : T0.loading ? '<p class="muted">शीटमधून आणतोय…</p>' : T0.err ? `<p class="reason">${esc(T0.err)}</p>` : sheetGridHTML(T0.full, T0.tab)}`; }
    if (tab === 'wing' && L.wing) body = `<div class="table-wrap"><table><thead><tr>${L.wing[0].map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${L.wing.slice(1).filter(r => r[0]).map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    return `<div class="card pt-live"><div class="card-head"><h3>📊 Live MIS${L.det.length ? ` · ${L.det.length} units` : ''}</h3><span>${L.det.length ? '<button class="btn btn-gold btn-sm" data-live="add">＋ Tracker case</button> ' : ''}<button class="btn btn-ghost btn-sm" data-live="reload" title="Refresh">↻</button></span></div>
      ${key}${stat}${acfHTML(x, L)}<div class="filters" style="margin:6px 0 10px">${L.det.length ? tb('steps', 'Steps / टप्पे') + tb('trk', 'Tracker') + tb('det', 'E-Registration steps') + tb('col', 'Payments / पैसे') : ''}${L.wing ? tb('wing', 'Wing-wise') : ''}${(L.tabs || []).includes(T_RT) ? tb('rt', '🧾 Registration') : ''}${tb('sheet', '📄 MIS शीट्स')}</div>${body}
      <p class="sub muted">माहिती थेट MIS शीटमधून, ${esc(L.at.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }))} ला आणली. ओळीवर दाबून अपडेट करा, बदल शीटमध्येच सेव्ह होतो.</p></div>`;
  }
  function liveUnitDialog(x, w, u, isNew) {
    const L = LIVE[x.id]; if (!L || !L.ok) return;
    const tr = L.trk.find(r => String(r[1]).trim().toUpperCase() === String(w).toUpperCase() && String(r[2]).trim() === String(u));
    const de = L.det.find(r => String(r[1]).trim().toUpperCase() === String(w).toUpperCase() && String(r[2]).trim() === String(u));
    const DL = ['F', 'G', 'H', 'I', 'J'], DN = ['Customer KYC', 'Builder KYC', 'Submission', 'Registration', 'Handover'];
    const SC = ['Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'];
    const opts = i => { const seen = new Set(L.det.map(r => r[16 + i]).filter(Boolean)); ['DONE', 'PENDING', 'YES', 'NO', 'RECEIVED'].forEach(v => { if (i === 0 ? ['RECEIVED', 'PENDING'].includes(v) : i >= 8 ? ['YES', 'NO'].includes(v) : ['DONE', 'PENDING'].includes(v)) seen.add(v); }); return [...seen]; };
    modal(isNew ? 'New tracker case / नवीन केस' : `${w}-${u} · ${(de && de[4]) || (tr && tr[3]) || ''}`, `<form class="form" id="lvF">
      ${isNew ? `<div class="field"><label>Wing</label><input class="input" name="w" required maxlength="5"></div><div class="field"><label>Unit no.</label><input class="input" name="u" required maxlength="10"></div>
        <div class="field full"><label>Applicant name</label><input class="input" name="n" required></div>` : ''}
      ${(() => { const a = L.app.find(r => String(r[0]).trim().toUpperCase() === String(w).toUpperCase() && String(r[1]).trim() === String(u)) || [];
        return `<div class="field full"><b>🧾 Registration steps / टप्पे</b></div>
        <div class="field"><label>Registration date / तारीख</label><input class="input" type="date" name="sD" value="${isoOf(a[3])}"></div>
        ${RSTEPS.map(([c, t, k]) => k === 'date' ? `<div class="field"><label class="check"><input type="checkbox" name="c${c}" ${a[SIDX(c)] ? 'checked' : ''}> ${esc(t)}</label><input class="input" type="date" name="s${c}" value="${isoOf(a[SIDX(c)])}"></div>`
          : `<div class="field"><label>${esc(t)}</label>${/drive\.google\.com\/file\/d\//.test(a[SIDX(c)] || '') ? `<button type="button" class="btn btn-ghost btn-sm" data-lvph="${esc((a[SIDX(c)].match(/\/d\/([\w-]+)/) || [])[1] || '')}">📷 पाहा</button> ` : ''}<input class="input" type="file" name="f${c}" accept="image/*" capture="environment"></div>`).join('')}
        <div class="field full"><label>Remarks</label><input class="input" name="sL" value="${esc(a[11] || '')}"></div>`; })()}
      ${tr || isNew ? `<div class="field full"><b>⏱ Tracker (${esc(T_TRK)})</b></div>${DL.map((c, i) => `<div class="field"><label>${DN[i]}</label><input class="input" type="date" name="t${c}" value="${tr ? isoOf(tr[4 + i]) : ''}"></div>`).join('')}
        <div class="field full"><label>Remarks</label><input class="input" name="tR" value="${esc(tr ? tr[16] || '' : '')}"></div>` : (de ? `<div class="field full"><button type="button" class="btn btn-ghost btn-sm" data-lvadd>＋ हा unit Tracker मध्ये जोडा</button></div>` : '')}
      ${de ? `<div class="field full"><b>✅ E-Registration steps (${esc(T_DET)})</b></div>${SC.map((c, i) => `<div class="field"><label>${esc(L.detH[16 + i] || c)}</label><select class="input" name="d${c}"><option value="">—</option>${opts(i).map(v => `<option ${de[16 + i] === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></div>`).join('')}` : ''}
      <p class="sub muted full">Save केल्यावर बदल थेट MIS शीटमध्ये जातो. फक्त या जागा बदलता येतात; बाकीची शीट (formulas, रकमा) तशीच राहते.</p>
      <div class="form-actions"><button class="btn btn-gold" type="submit">Save to sheet</button></div></form>`, (wrap, close) => {
      const f = wrap.querySelector('#lvF'), id = sheetIdOf(x.mis_url);
      wrap.querySelectorAll('[data-lvph]').forEach(b => b.onclick = () => openBill('gdrive:' + b.dataset.lvph));
      RSTEPS.filter(s0 => s0[2] === 'date').forEach(([c]) => { const cb = f.elements['c' + c], dt = f.elements['s' + c]; cb.addEventListener('change', () => { if (cb.checked && !dt.value) dt.value = today(); if (!cb.checked) dt.value = ''; }); dt.addEventListener('input', () => { cb.checked = !!dt.value; }); });
      const ad = wrap.querySelector('[data-lvadd]'); if (ad) ad.onclick = () => busy(ad, async () => {
        await drive({ action: 'sheetadd', sheet: id, tab: T_TRK, wing: w, unit: u, name: de[4] }).catch(fail); close(); delete LIVE[x.id]; $('#ptLive').innerHTML = liveHTML(x); await loadLive(x); toast('Tracker मध्ये जोडलं ✔', 'ok'); });
      f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button[type=submit]'), async () => {
        const E = f.elements;
        try {
          let W = w, U = u;
          if (isNew) { W = E.w.value.trim().toUpperCase(); U = E.u.value.trim();
            await drive({ action: 'sheetadd', sheet: id, tab: T_TRK, wing: W, unit: U, name: E.n.value.trim() }); }
          if (tr || isNew) { const set = {}; DL.forEach(c => { const v = E['t' + c].value, old = tr ? isoOf(tr[4 + DL.indexOf(c)]) : ''; if (v !== old) set[c] = v; });
            if (E.tR.value.trim() !== (tr ? tr[16] || '' : '')) set.R = E.tR.value.trim();
            if (Object.keys(set).length) await drive({ action: 'sheetset', sheet: id, tab: T_TRK, wing: W, unit: U, set }); }
          { const a = L.app.find(r => String(r[0]).trim().toUpperCase() === String(W).toUpperCase() && String(r[1]).trim() === String(U)) || [], set = {};
            const nm = isNew ? E.n.value.trim() : ((de && de[4]) || (tr && tr[3]) || a[2] || ''); if (nm && nm !== (a[2] || '')) set.C = nm;
            if (E.sD.value !== isoOf(a[3])) set.D = E.sD.value;
            RSTEPS.forEach(([c, , k]) => { if (k === 'date') { if (E['s' + c].value !== isoOf(a[SIDX(c)])) set[c] = E['s' + c].value; } });
            for (const [c, , k] of RSTEPS) if (k === 'file' && E['f' + c].files[0]) { const file = E['f' + c].files[0];
              const up = await putFile(`${S.me.id}/mis-partner-${W}-${U}-${c}-${Date.now()}.jpg`.replace(/[^\w.\/-]+/g, '_'), file);
              if (up.error) throw up.error; if (isDrive(up.path)) set[c] = 'https://drive.google.com/file/d/' + up.path.slice(7) + '/view'; }
            if (E.sL.value.trim() !== (a[11] || '')) set.L = E.sL.value.trim();
            if (Object.keys(set).length && (Object.keys(set).length > 1 || !set.C)) await drive({ action: 'sheetset', sheet: id, tab: T_APP, wing: W, unit: U, set }); }
          if (de) { const set = {}; SC.forEach((c, i) => { const v = E['d' + c].value; if (v !== (de[16 + i] || '')) set[c] = v; });
            if (Object.keys(set).length) await drive({ action: 'sheetset', sheet: id, tab: T_DET, wing: W, unit: U, set }); }
        } catch (err) { logErr('partners sheetset', err); return fail(err); }
        close(); toast('MIS शीटमध्ये सेव्ह झालं ✔', 'ok'); delete LIVE[x.id]; $('#ptLive').innerHTML = liveHTML(x); await loadLive(x);
      }); });
    });
  }
  function expCardHTML(ex, bid, pid) {
    return `<div class="card"><div class="card-head"><h3>💵 Expenses / खर्च · ${inr(ex.reduce((a, x) => a + +x.amount, 0))}</h3><button class="btn btn-gold btn-sm" data-padd="exp" data-b="${bid}" ${pid ? `data-pr="${pid}"` : ''}>＋ Expense</button></div>
      ${ex.length ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Category</th><th>For</th><th class="num">Amount</th><th>By</th><th></th></tr></thead><tbody>
      ${ex.slice(0, 100).map(x => { const rg = x.reg_id && PD.rg.find(r => r.id === x.reg_id); const pr = !pid && x.project_id && PD.pr.find(p => p.id === x.project_id);
        return `<tr><td>${esc(fmtDate(x.exp_date))}</td><td>${esc(x.category)}</td><td>${esc([pr && pr.name, rg && flatOf(rg) + ' ' + rg.customer_name, x.note].filter(Boolean).join(' · '))}</td><td class="num">${inr(x.amount)}</td><td>${esc(personName(x.created_by))}</td>
          <td>${x.bill_path ? `<button class="btn btn-ghost btn-sm" data-attphoto="${esc(x.bill_path)}">🧾</button>` : ''}${isAdmin() || x.created_by === S.me.id ? ` <button class="btn btn-ghost btn-sm" data-bexcancel="${x.id}">Cancel</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="muted">अजून खर्च नाही.</p>'}</div>`;
  }
  function builderDialog(b) {
    const sv = ['E-Registration', 'CRM', 'Legal', 'Other'];
    modal(b ? 'Edit partner' : 'New partner / नवीन पार्टनर', `<form class="form" id="pbF">
      <div class="field full"><label>Builder / कंपनीचं नाव</label><input class="input" name="name" required value="${esc(b ? b.name : '')}"></div>
      <div class="field full"><label>Services / आपण काय काम करतो</label><div class="seg">${sv.map(x => `<label><input type="checkbox" name="sv" value="${x}" ${(b ? b.services || [] : ['E-Registration']).includes(x) ? 'checked' : ''}> ${x}</label>`).join('')}</div></div>
      <div class="field"><label>Contact person</label><input class="input" name="contact_person" value="${esc(b ? b.contact_person || '' : '')}"></div>
      <div class="field"><label>Phone</label><input class="input" name="phone" value="${esc(b ? b.phone || '' : '')}"></div>
      <div class="field"><label>Email</label><input class="input" type="email" name="email" value="${esc(b ? b.email || '' : '')}"></div>
      ${b ? `<div class="field"><label class="check"><input type="checkbox" name="active" ${b.active ? 'checked' : ''}> Active / चालू</label></div>` : ''}
      <div class="field full"><label>Notes</label><textarea class="input" name="notes" rows="2">${esc(b ? b.notes || '' : '')}</textarea></div>
      <div class="form-actions"><button class="btn btn-gold" type="submit">Save</button></div></form>`, (w, close) => {
      const f = w.querySelector('#pbF');
      f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button'), async () => {
        const row = { name: f.elements.name.value.trim(), services: [...f.querySelectorAll('[name=sv]:checked')].map(i => i.value), contact_person: f.elements.contact_person.value.trim() || null, phone: f.elements.phone.value.trim() || null, email: f.elements.email.value.trim() || null, notes: f.elements.notes.value.trim() || null };
        if (b) row.active = f.elements.active.checked; else row.active = true;
        const { data, error } = b ? await S.sb.from('builders').update(row).eq('id', b.id).select() : await S.sb.from('builders').insert(row).select();
        if (error) return fail(/duplicate|unique/i.test(error.message) ? new Error('या नावाचा पार्टनर आधीच आहे') : error);
        close(); toast('Saved ✔', 'ok'); await loadPartners(); if (!b && data && data[0]) { P.view = 'b'; P.b = data[0].id; } drawPartners(); }); });
    });
  }
  function projectDialog(x) {
    modal(x ? 'Edit project' : 'New project / नवीन प्रोजेक्ट', `<form class="form" id="ppF">
      <div class="field full"><label>Project name</label><input class="input" name="name" required value="${esc(x ? x.name : '')}"></div>
      <div class="field"><label>Location / ठिकाण</label><input class="input" name="location" value="${esc(x ? x.location || '' : '')}"></div>
      <div class="field"><label>SRO / रजिस्ट्रेशन ऑफिस</label><input class="input" name="sro" value="${esc(x ? x.sro || '' : '')}" placeholder="e.g. Haveli 12"></div>
      <div class="field"><label>नवीन रजिस्ट्रेशन कसं येतं</label><select class="input" name="intake"><option value="excel" ${!x || (x.intake || 'excel') === 'excel' ? 'selected' : ''}>बिल्डरची Excel upload</option><option value="form" ${x && x.intake === 'form' ? 'selected' : ''}>Agreement Confirmation फॉर्म</option></select></div>
      <div class="field full"><label>रजिस्ट्रेशनचा पत्ता (कस्टमरच्या मेसेजमध्ये जातो)</label><input class="input" name="address" value="${esc(x ? x.address || '' : '')}" placeholder="ऑफिस/साईटचा पूर्ण पत्ता"></div>
      <div class="field full"><label>Second Opnion ची Google review लिंक (रिव्ह्यू मेसेजमध्ये)</label><input class="input" name="rev" value="${esc(x ? x.review_url || '' : '')}" placeholder="https://g.page/r/…"></div>
      <div class="field full"><label>रजिस्ट्रेशनला आणायची रोख रक्कम (मेसेजमध्ये)</label><input class="input" name="lnote" value="${esc(x ? x.lineup_note || '' : '')}" placeholder="1 BHK: ₹15,000 | 2 BHK: ₹20,000"></div>
      <div class="field"><label>Stamp duty rate / स्टॅम्प ड्युटी (%)</label><input class="input" type="number" step="0.01" min="0" max="20" name="srate" value="${esc(x && x.stamp_rate != null ? x.stamp_rate : 6)}"></div>
      <div class="field full"><label>MIS sheet link (Google Sheets, ऐच्छिक)</label><input class="input" name="mis" value="${esc(x ? x.mis_url || '' : '')}" placeholder="https://docs.google.com/spreadsheets/d/…"></div>
      ${(() => { const ppl = activePeople(), op = (sel) => `<option value="">— कोणीही —</option>${ppl.map(q => `<option value="${q.id}" ${sel === q.id ? 'selected' : ''}>${esc(realName(q) || q.email)}</option>`).join('')}`;
        const wo = Object.entries((x && x.wing_owners) || {}); while (wo.length < 4) wo.push(['', '']);
        return `<div class="field full"><b>👤 टप्पे कोण अपडेट करणार</b> <span class="muted">(Admin सगळं बदलू शकतात)</span></div>
        <div class="field full"><label>Responsible person / जबाबदार व्यक्ती</label><select class="input" name="owner">${op(x && x.reg_owner)}</select></div>
        <div class="field full"><label>Wing-wise (ऐच्छिक) <span class="muted">· विंगला वेगळी व्यक्ती असेल तर</span></label>${wo.map(([wg, id], i) => `<div class="grid2" style="margin-bottom:6px"><input class="input" name="ww${i}" value="${esc(wg)}" placeholder="Wing, e.g. A" maxlength="5"><select class="input" name="wp${i}">${op(id)}</select></div>`).join('')}</div>
        <div class="field full"><label>e-SBTR paid कोण नोंदवणार</label><div class="seg">${ppl.map(q => `<label><input type="checkbox" name="eu" value="${q.id}" ${x && (x.esbtr_users || []).includes(q.id) ? 'checked' : ''}> ${esc(realName(q) || q.email)}</label>`).join('')}</div></div>`; })()}
      ${x ? `<div class="field"><label class="check"><input type="checkbox" name="active" ${x.active ? 'checked' : ''}> Active / चालू</label></div>` : ''}
      <div class="form-actions"><button class="btn btn-gold" type="submit">Save</button></div></form>`, (w, close) => {
      const f = w.querySelector('#ppF');
      f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button'), async () => {
        const mis = f.elements.mis.value.trim();
        if (mis && !/^https:\/\/docs\.google\.com\//.test(mis)) return toast('MIS ची लिंक docs.google.com ची हवी', 'err');
        const row = { name: f.elements.name.value.trim(), location: f.elements.location.value.trim() || null, sro: f.elements.sro.value.trim() || null, mis_url: mis || null, stamp_rate: f.elements.srate.value === '' ? 6 : +f.elements.srate.value, reg_owner: f.elements.owner.value || null, intake: f.elements.intake.value, address: f.elements.address.value.trim() || null, lineup_note: f.elements.lnote.value.trim() || null, review_url: /^https:\/\//.test(f.elements.rev.value.trim()) ? f.elements.rev.value.trim() : null,
          esbtr_users: [...f.querySelectorAll('[name=eu]:checked')].map(c => c.value), wing_owners: {} };
        for (let i = 0; i < 4; i++) { const wg = f.elements['ww' + i].value.trim().toUpperCase(), id = f.elements['wp' + i].value; if (wg && id) row.wing_owners[wg] = id; }
        if (x) row.active = f.elements.active.checked; else { row.builder_id = P.b; row.active = true; }
        const { data, error } = x ? await S.sb.from('builder_projects').update(row).eq('id', x.id).select() : await S.sb.from('builder_projects').insert(row).select();
        if (error) return fail(error);
        close(); toast('Saved ✔', 'ok'); await loadPartners(); if (!x && data && data[0]) { P.view = 'pr'; P.pr = data[0].id; } drawPartners(); }); });
    });
  }
  // stamp duty and registration fee, rounded up to the next ₹100
  const up100 = n => Math.ceil(n / 100) * 100;
  const stampOf = (av, rate) => up100(av * rate / 100);
  const regFeeOf = () => 30000;
  let XLSXP = null;
  const xlsxLib = () => XLSXP || (XLSXP = new Promise((ok, no) => { if (window.XLSX) return ok(window.XLSX); const sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'; sc.onload = () => ok(window.XLSX); sc.onerror = () => { XLSXP = null; no(new Error('Excel वाचणारं साधन लोड झालं नाही, नेट तपासा')); }; document.head.appendChild(sc); }));
  const XL_COLS = [['wing', 'Wing', /^(wing|bldg|building|tower|block)/i], ['flat', 'Flat / Unit no.', /(flat|unit|apartment|apt|shop)\s*(no|number|#)?/i],
    ['name', 'Customer name', /(customer|applicant|purchaser|buyer|client|allottee).*(name)?|^name/i], ['date', 'Registration date', /(reg(istration|n)?\.?\s*(date|dt)|lineup|appointment|slot|^date)/i],
    ['time', 'Time', /time/i], ['av', 'Agreement value', /(agreement|agr\.?|sale|consideration|deal)\s*(value|amount|price|cost)|^av$|total\s*value/i], ['pct', 'Stamp duty %', /(stamp|sd|s\.d\.).*(%|percent|rate)|^%$|^(sd|stamp)\s*%?$/i], ['mobile', 'Mobile', /(mobile|phone|contact|cell)/i]];
  function xlDate(v) {
    if (isDate(v)) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + v * 864e5); return d.toISOString().slice(0, 10); }
    const t = String(v || '').trim(); if (!t) return null;
    let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    m = t.match(/^(\d{1,2})[\/\-. ](\d{1,2}|[A-Za-z]{3,9})[\/\-. ,]*(\d{2,4})/); if (!m) return null;
    const mons = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '); let mo = /\d/.test(m[2]) ? +m[2] : mons.indexOf(m[2].slice(0, 3).toLowerCase()) + 1; let y = +m[3]; if (y < 100) y += 2000;
    if (!mo || mo > 12 || +m[1] > 31) return null; return `${y}-${String(mo).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  const xlNum = v => typeof v === 'number' ? v : +String(v || '').replace(/[^\d.]/g, '') || null;
  const xlTime = v => { if (typeof v === 'number' && v < 1) { const mi = Math.round(v * 1440); return `${String(Math.floor(mi / 60)).padStart(2, '0')}:${String(mi % 60).padStart(2, '0')}`; } if (isDate(v)) return `${String(v.getHours()).padStart(2, '0')}:${String(v.getMinutes()).padStart(2, '0')}`;
    const m = String(v || '').match(/(\d{1,2})[:.](\d{2})\s*(am|pm)?/i); if (!m) return null; let h = +m[1]; if (m[3] && /pm/i.test(m[3]) && h < 12) h += 12; if (m[3] && /am/i.test(m[3]) && h === 12) h = 0; return `${String(h).padStart(2, '0')}:${m[2]}`; };
  function regImportDialog() {
    const choose = PD.pr.filter(x => x.active !== false && (x.intake || 'excel') === 'excel' && (P.view !== 'b' || x.builder_id === P.b) && (P.view !== 'pr' || x.id === P.pr));
    if (!choose.length) return toast('या प्रोजेक्टमध्ये Excel upload नाही. Agreement Confirmation फॉर्मवरून किंवा ＋ Registration ने टाका.', 'err');
    const bName = id => (PD.b.find(b => b.id === id) || {}).name || '';
    let rows = [], head = [], map = {};
    modal('📥 Excel upload · Registration lineup', `<form class="form" id="xlF">
      <div class="field full"><label>Project / प्रोजेक्ट</label><select class="input" name="pid">${choose.map(x => `<option value="${x.id}">${esc(x.name)} · ${esc(bName(x.builder_id))} · SD ${esc(x.stamp_rate != null ? x.stamp_rate : 6)}%</option>`).join('')}</select></div>
      <div class="field full"><label>बिल्डरची Excel (.xlsx / .xls / .csv)</label><input class="input" type="file" name="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"></div>
      <div class="field full" id="xlMap"></div><div class="field full" id="xlPrev"></div>
      <div class="form-actions"><button class="btn btn-gold" type="submit" disabled>Lineup मध्ये टाका</button></div></form>`, (w, close) => {
      const f = w.querySelector('#xlF'), E = f.elements, sub = f.querySelector('button[type=submit]');
      const pj = () => PD.pr.find(x => x.id === +E.pid.value) || choose[0], rate = () => pj().stamp_rate != null ? +pj().stamp_rate : 6;
      const val = (r, k) => map[k] >= 0 ? r[map[k]] : '';
      const parsed = () => rows.map(r => { let wg = String(val(r, 'wing') || '').trim(), fl = String(val(r, 'flat') || '').trim();
          const m = !wg && fl.match(/^([A-Za-z]{1,3})\s*[-/ ]\s*(\w+)$/); if (m) { wg = m[1]; fl = m[2]; }
          const av = xlNum(val(r, 'av')); let pc = map.pct >= 0 ? val(r, 'pct') : ''; pc = typeof pc === 'number' ? (pc < 1 ? pc * 100 : pc) : xlNum(pc); const rt = pc && pc > 0 && pc <= 20 ? pc : rate();
          return { wing: wg.toUpperCase() || null, flat_no: fl, customer_name: String(val(r, 'name') || '').trim(), reg_date: xlDate(val(r, 'date')), reg_time: map.time >= 0 ? xlTime(val(r, 'time')) : null,
            agreement_value: av, stamp_duty: av ? stampOf(av, rt) : null, sd_pct: rt, reg_fee: 30000, customer_mobile: String(val(r, 'mobile') || '').trim() || null }; })
        .filter(x => x.flat_no && x.customer_name);
      const draw = () => {
        w.querySelector('#xlMap').innerHTML = head.length ? `<label>कॉलम जुळवा <span class="muted">(आपोआप ओळखले, चुकले असतील तर बदला)</span></label><div class="grid2">${XL_COLS.map(([k, t]) => `<div><span class="sub">${esc(t)}</span><select class="input" data-xm="${k}"><option value="-1">— नाही —</option>${head.map((h, i) => `<option value="${i}" ${map[k] === i ? 'selected' : ''}>${esc(h || `Column ${i + 1}`)}</option>`).join('')}</select></div>`).join('')}</div>` : '';
        w.querySelectorAll('[data-xm]').forEach(sl => sl.onchange = () => { map[sl.dataset.xm] = +sl.value; draw(); });
        const list = parsed(), ex = list.filter(x => PD.rg.some(r => r.project_id === pj().id && r.status !== 'cancelled' && String(r.wing || '').toUpperCase() === String(x.wing || '') && String(r.flat_no) === x.flat_no));
        w.querySelector('#xlPrev').innerHTML = !head.length ? '' : `<div class="sub"><b>${list.length}</b> registrations सापडली${ex.length ? ` · ${ex.length} आधीपासून आहेत (त्यांची तारीख/माहिती अपडेट होईल)` : ''} · स्टॅम्प ड्युटी Excel मधल्या % नुसार (नसेल तर ${rate()}%), 100 च्या पटीत वर, रजिस्ट्रेशन फी ₹30,000</div>
          <div class="table-wrap"><table><thead><tr><th>Unit</th><th>Customer</th><th>Reg. date</th><th class="num">Agreement</th><th class="num">Stamp duty</th><th class="num">Reg. fee</th></tr></thead><tbody>
          ${list.slice(0, 80).map(x => `<tr><td><b>${esc([x.wing, x.flat_no].filter(Boolean).join('-'))}</b></td><td>${esc(x.customer_name)}</td><td>${x.reg_date ? esc(fmtDate(x.reg_date)) : '<span class="badge b-rejected">तारीख नाही</span>'}${x.reg_time ? ' ' + esc(hm12(x.reg_time)) : ''}</td>
            <td class="num">${x.agreement_value ? inr(x.agreement_value) : '—'}</td><td class="num">${x.stamp_duty ? `${inr(x.stamp_duty)} <span class="muted">(${esc(+x.sd_pct.toFixed(2))}%)</span>` : '—'}</td><td class="num">${x.reg_fee ? inr(x.reg_fee) : '—'}</td></tr>`).join('')}</tbody></table></div>`;
        sub.disabled = !list.length;
      };
      E.pid.onchange = draw;
      E.file.onchange = () => { const file = E.file.files[0]; if (!file) return; sub.disabled = true; w.querySelector('#xlPrev').innerHTML = '<p class="muted">Excel वाचतोय…</p>';
        xlsxLib().then(async X => { const wb = X.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
          let best = null;
          wb.SheetNames.forEach(n => { const a = X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' });
            for (let i = 0; i < Math.min(a.length, 15); i++) { const h = a[i].map(c => String(c || '').trim()); const sc = XL_COLS.filter(([, , re]) => h.some(c => re.test(c))).length;
              if (h.some(c => XL_COLS[1][2].test(c)) && (!best || sc > best.sc)) best = { sc, a, i, h }; } });
          if (!best) { head = []; rows = []; w.querySelector('#xlPrev').innerHTML = '<p class="reason">या Excel मध्ये Flat / Unit चा कॉलम सापडला नाही.</p>'; return; }
          head = best.h; rows = best.a.slice(best.i + 1).filter(r => r.some(c => String(c).trim()));
          map = {}; const used = new Set();
          XL_COLS.forEach(([k, , re]) => { const i = head.findIndex((c, j) => !used.has(j) && re.test(c)); map[k] = i; if (i >= 0) used.add(i); });
          draw(); }).catch(e => { w.querySelector('#xlPrev').innerHTML = `<p class="reason">${esc(e.message)}</p>`; logErr('partners xlsx', e); });
      };
      f.addEventListener('submit', e => { e.preventDefault(); busy(sub, async () => {
        const list = parsed(), pid = pj().id; let add = 0, upd = 0;
        const fresh = [];
        for (const x of list) {
          const old = PD.rg.find(r => r.project_id === pid && r.status !== 'cancelled' && String(r.wing || '').toUpperCase() === String(x.wing || '') && String(r.flat_no) === x.flat_no);
          if (old) { const ch = {}; if (x.sd_pct == null) delete x.sd_pct; ['customer_name', 'reg_date', 'reg_time'].forEach(k => { if (x[k] && x[k] !== (k === 'reg_time' && old[k] ? hm(old[k]) : old[k])) ch[k] = x[k]; });
            ['agreement_value', 'stamp_duty', 'reg_fee', 'customer_mobile'].forEach(k => { if (x[k] && old[k] == null) ch[k] = x[k]; });
            if (Object.keys(ch).length) { delete ch.sd_pct; const { error } = await S.sb.from('builder_regs').update(ch).eq('id', old.id); if (error) return fail(error); upd++; } }
          else { const { sd_pct, ...y } = x; fresh.push({ ...y, project_id: pid, status: 'lineup', deal_type: 'agreement', sro: pj().sro || null }); }
        }
        for (let i = 0; i < fresh.length; i += 100) { const { error } = await S.sb.from('builder_regs').insert(fresh.slice(i, i + 100)); if (error) return fail(error); add += Math.min(100, fresh.length - i); }
        close(); toast(`${add} नवीन, ${upd} अपडेट ✔`, 'ok'); await loadPartners();
        (async () => { for (const r0 of PD.rg.filter(r => r.project_id === pid && list.some(x => x.flat_no === String(r.flat_no) && String(x.wing || '') === String(r.wing || '').toUpperCase()))) await pushToMis(r0); })(); P.view = 'pr'; P.pr = pid; P.b = pj().builder_id; drawPartners(); }); });
    });
  }
  const RSTEP = [['draft_on', 'Draft sent / ड्राफ्ट पाठवला'], ['cust_ok_on', 'Customer approval / कस्टमरची मंजुरी'], ['sd_recd_on', 'Stamp duty received / स्टॅम्प ड्युटी आली'], ['esbtr_paid_on', 'e-SBTR paid / भरलं'], ['esbtr_recd_on', 'e-SBTR hard copy received / मिळालं'],
    ['registered_on', 'Registration done / झालं'], ['regcopy_on', 'Registration copy received'], ['handover_on', 'Hard copy handed over / दिली']];
  const regOwner = (pr, wing) => ((pr && pr.wing_owners) || {})[String(wing || '').trim().toUpperCase()] || (pr && pr.reg_owner) || null;
  const rStep = r => { for (let i = RSTEP.length - 1; i >= 0; i--) if (r[RSTEP[i][0]]) return { i, t: RSTEP[i][1], d: r[RSTEP[i][0]] }; return null; };
  // copy a registration's steps into the project's MIS sheet (APP TRACKER tab), best effort
  const dlink = pth => pth && isDrive(pth) ? 'https://drive.google.com/file/d/' + pth.slice(7) + '/view' : (pth || '');
  async function pushToMis(reg) {
    const pj = PD.pr.find(x => x.id === reg.project_id); if (!pj || !pj.mis_url || !reg.flat_no) return;
    const set = { C: reg.customer_name || '', D: reg.reg_date || '', E: reg.draft_on || '', Q: reg.cust_ok_on || '', F: reg.sd_recd_on || '', G: dlink(reg.sd_shot), H: reg.esbtr_paid_on || '', I: reg.esbtr_recd_on || '', J: dlink(reg.esbtr_photo), K: reg.registered_on || '', L: reg.remarks || '', O: reg.regcopy_on || '', P: reg.handover_on || '' };
    try { await drive({ action: 'sheetset', sheet: sheetIdOf(pj.mis_url), tab: T_APP, wing: reg.wing || '-', unit: reg.flat_no, set }); if (LIVE[pj.id]) delete LIVE[pj.id]; }
    catch (e) { logErr('partners mis push', e); toast('MIS शीटमध्ये लिहिता आलं नाही: ' + e.message, 'err'); }
  }
  // one-tap WhatsApp update to the customer: opens WhatsApp with the number and the message filled in; the person presses Send
  const waNum = m => { let d = String(m || '').replace(/\D/g, ''); if (d.length === 11 && d[0] === '0') d = d.slice(1); if (d.length === 10) d = '91' + d; return d.length >= 11 && d.length <= 13 ? d : ''; };
  const WA_MSG = {
    draft: (n, u, pj) => `नमस्कार ${n},\n${pj} मधील ${u} च्या Agreement चा ड्राफ्ट तुम्हाला ईमेलवर पाठवला आहे. कृपया तपासून तुमची मंजुरी कळवा.\n- Second Opnion`,
    ok: (n, u, pj) => `नमस्कार ${n},\n${pj} ${u} च्या ड्राफ्टला मंजुरी दिल्याबद्दल धन्यवाद. पुढची प्रक्रिया सुरू करत आहोत.\n- Second Opnion`,
    paid: (n, u, pj) => `नमस्कार ${n},\n${pj} ${u} ची स्टॅम्प ड्युटी (e-SBTR) भरली आहे. e-SBTR ची प्रत मिळाली की कळवतो.\n- Second Opnion`,
    sd: (n, u, pj) => `नमस्कार ${n},\n${pj} ${u} ची स्टॅम्प ड्युटी मिळाली आहे. पुढची प्रक्रिया सुरू आहे.\n- Second Opnion`,
    esbtr: (n, u, pj) => `नमस्कार ${n},\n${pj} ${u} चं e-SBTR तयार झालं आहे. रजिस्ट्रेशनची तारीख लवकरच कळवतो.\n- Second Opnion`,
    lineup: (n, u, pj, d, t, o) => `नमस्कार ${n},\n\n*रजिस्ट्रेशन कन्फर्मेशन*\nप्रकल्प: ${pj}\nफ्लॅट: ${u}\nतारीख: ${d}${t ? '\nवेळ: ' + t : ''}${o && o.address ? '\nपत्ता: ' + o.address : ''}${o && o.address ? '\nनकाशा: https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(o.address) : ''}\n\n*सोबत आणायचं*\n1. सगळ्या अर्जदारांनी स्वतः हजर राहणं आवश्यक आहे.\n2. सगळ्या अर्जदारांचं मूळ PAN कार्ड आणि आधार कार्ड.${o && o.cash ? '\n3. रोख रक्कम: ' + o.cash + '.' : ''}\n\n*अटी व सूचना*\n- दिलेल्या वेळेच्या 15 मिनिटं आधी पोहोचा.\n- एखादे अर्जदार हजर नसतील किंवा मूळ कागदपत्रं नसतील तर रजिस्ट्रेशन त्या दिवशी होणार नाही आणि नवीन तारीख घ्यावी लागेल.\n- रजिस्ट्रेशनवेळी सगळ्या अर्जदारांचे फोटो आणि अंगठ्याचे ठसे घेतले जातील.\n- तारीख बदलायची असेल तर किमान एक दिवस आधी कळवा.${o && o.link ? '\n\nतुमच्या फ्लॅटचा ट्रॅकर: ' + o.link : ''}\n\nकृपया हा मेसेज मिळाल्याचं "OK" पाठवून कळवा.\n- Second Opnion`,
    review: (n, u, pj, d, t, o) => `नमस्कार ${n},\n${pj} ${u} चं रजिस्ट्रेशन आज पूर्ण झालं, अभिनंदन!\n\nSecond Opnion सोबतचा तुमचा अनुभव कसा होता? तुमचे दोन शब्द आम्हाला खूप मदत करतील.${o && o.review ? '\nGoogle वर रिव्ह्यू द्या: ' + o.review : ''}\n\nधन्यवाद!\n- Second Opnion`,
    remind: (n, u, pj, d, t, o) => `नमस्कार ${n},\n\n*आठवण: उद्या तुमचं रजिस्ट्रेशन आहे*\nप्रकल्प: ${pj}\nफ्लॅट: ${u}\nतारीख: ${d}${t ? '\nवेळ: ' + t : ''}${o && o.address ? '\nपत्ता: ' + o.address + '\nनकाशा: https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(o.address) : ''}\n\n*विसरू नका*\n1. सगळ्या अर्जदारांनी स्वतः हजर राहायचं.\n2. सगळ्या अर्जदारांचं मूळ PAN कार्ड आणि आधार कार्ड.${o && o.cash ? '\n3. रोख रक्कम: ' + o.cash + '.' : ''}\n\nकृपया वेळेच्या 15 मिनिटं आधी पोहोचा. काही अडचण असेल तर आजच कळवा.\n- Second Opnion`,
    link: (n, u, pj, d, t, o) => `नमस्कार ${n},\n${pj} मधील तुमच्या ${u} फ्लॅटच्या Agreement रजिस्ट्रेशनचं प्रत्येक पाऊल आता तुम्ही स्वतः पाहू शकता.\n\nतुमचा ट्रॅकर: ${o && o.link ? o.link : '(लिंक)'}\n\nही लिंक फक्त तुमच्यासाठी आहे. प्रत्येक टप्पा झाला की इथे आपोआप दिसेल.\n- Second Opnion`,
    reg: (n, u, pj) => `नमस्कार ${n},\n${pj} ${u} चं रजिस्ट्रेशन आज पूर्ण झालं. अभिनंदन!\n- Second Opnion`,
    copy: (n, u, pj) => `नमस्कार ${n},\n${pj} ${u} चं रजिस्टर्ड Agreement आणि Index-II तयार आहे. कृपया ऑफिसमध्ये येऊन घेऊन जा. येण्याआधी एकदा फोन करा.\n- Second Opnion`,
    handover: (n, u, pj) => `नमस्कार ${n},\n${pj} ${u} ची रजिस्टर्ड कागदपत्रं तुम्हाला दिली आहेत. धन्यवाद!\n- Second Opnion`
  };
  const STEP_WA = { draft_on: 'draft', cust_ok_on: 'ok', sd_recd_on: 'sd', esbtr_paid_on: 'paid', esbtr_recd_on: 'esbtr', registered_on: 'reg', regcopy_on: 'copy', handover_on: 'handover' };
  const WA_LABEL = { remind: 'उद्याच्या रजिस्ट्रेशनची आठवण', link: 'ट्रॅकिंग लिंक (सुरुवातीला एकदा)', status: 'सध्याचं स्टेटस (सगळे टप्पे)', draft: 'ड्राफ्ट पाठवला', ok: 'मंजुरी मिळाली', sd: 'स्टॅम्प ड्युटी आली', paid: 'e-SBTR भरलं', esbtr: 'e-SBTR मिळालं', lineup: 'रजिस्ट्रेशनची तारीख', reg: 'रजिस्ट्रेशन झालं', review: '⭐ Google रिव्ह्यू (रजिस्ट्रेशनच्या दिवशी)', copy: 'Agreement आणि Index-II तयार', handover: 'कागदपत्रं दिली' };
  // the customer's flat so far: each step done with its date, and what comes next
  function waStatus(n, u, pj, done, next, lineup) {
    return `नमस्कार ${n},\n${pj} मधील तुमच्या ${u} फ्लॅटच्या रजिस्ट्रेशनचे अपडेट्स:\n${done.length ? done.map(([t, d]) => `✅ ${t}${d ? ' - ' + d : ''}`).join('\n') : '⏳ प्रक्रिया सुरू आहे'}${lineup ? `\n📅 रजिस्ट्रेशनची तारीख: ${lineup}` : ''}${next ? `\n➡ पुढचा टप्पा: ${next}` : ''}\n- Second Opnion`;
  }
  const TRACK_BASE = location.origin + location.pathname.replace(/[^/]*$/, '') + 'track.html#';
  const normW = w => String(w || '').replace(/\s*(WING|BUILDING|BLDG|TOWER)\b.*$/i, '').trim().toUpperCase();
  async function trackLink(pj, wing, flat, name) {
    const W = normW(wing), F = String(flat || '').trim(); if (!F) return '';
    let { data } = await S.sb.from('track_links').select('token').eq('project_id', pj.id).eq('wing', W).eq('flat_no', F);
    if (data && data[0]) return TRACK_BASE + data[0].token;
    const a = new Uint8Array(18); crypto.getRandomValues(a); const tok = btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const { error } = await S.sb.from('track_links').insert({ token: tok, project_id: pj.id, wing: W, flat_no: F, customer_name: name || null });
    if (error) { const r2 = await S.sb.from('track_links').select('token').eq('project_id', pj.id).eq('wing', W).eq('flat_no', F); if (r2.data && r2.data[0]) return TRACK_BASE + r2.data[0].token; logErr('track link', error); return ''; }
    return TRACK_BASE + tok;
  }
  // own-tracker projects: keep each linked flat's page up to date from the sheet
  async function trackSnap(x, L) {
    if (!L || !L.rt || !L.rt.rows.length) return;
    const { data } = await S.sb.from('track_links').select('token,wing,flat_no').eq('project_id', x.id); if (!data || !data.length) return;
    for (const t of data) { const r = L.rt.rows.find(z => normW(z[1]) === normW(t.wing) && String(z[2]).trim() === String(t.flat_no).trim()); if (!r) continue;
      const D = c => rtDone(r[cIdx(c)]) ? 'ok' : null;
      const snap = { stages: [{ k: 'offer', d: isoOf(r[4]) || (r[4] ? 'ok' : null) }, { k: 'welcome', d: D('F') }, { k: 'acf', d: /yes/i.test(r[6] || '') ? 'ok' : null }, { k: 'draft', d: D('J') },
        { k: 'ok', d: r._ok ? isoOf(r._ok) || r._ok : null }, { k: 'paid', d: D('K') }, { k: 'lineup', d: isoOf(r[12]) && (rtDone(r[10]) || rtDone(r[18])) ? isoOf(r[12]) : null },
        { k: 'reg', d: rtDone(r[18]) ? isoOf(r[19]) || 'ok' : null }, { k: 'copy', d: rtDone(r[22]) ? 'ok' : null }, { k: 'handover', d: rtDone(r[23]) ? isoOf(r[27]) || 'ok' : null }],
        lineup: isoOf(r[12]) && !rtDone(r[18]) ? { date: isoOf(r[12]) } : null, doc_no: rtDone(r[18]) ? r[20] || null : null };
      snap.stages.forEach(z => { if (z.d === 'ok') z.d = '✓'; });
      await S.sb.from('track_links').update({ snapshot: snap, snap_at: new Date().toISOString() }).eq('token', t.token); }
  }
  async function agrFileDialog(pj, wing, flat, name) {
    const link = await trackLink(pj, wing, flat, name); if (!link) return toast('लिंक बनवता आली नाही', 'err');
    const tok = link.split('#')[1]; const { data } = await S.sb.from('track_links').select('agr_file').eq('token', tok); const cur = data && data[0] && data[0].agr_file;
    modal('📄 रजिस्टर्ड Agreement (कस्टमरच्या पेजवर डाउनलोड)', `<form class="form" id="agF"><div class="field full"><label>Drive मधल्या Agreement PDF ची लिंक</label><input class="input" name="u" value="${cur ? 'https://drive.google.com/file/d/' + esc(cur) + '/view' : ''}" placeholder="https://drive.google.com/file/d/…"></div>
      <p class="sub muted full">फाईलचं sharing बदलायची गरज नाही. फक्त ती rohidasgirange13 च्या Drive मध्ये उघडता आली पाहिजे. कस्टमरला ती फक्त त्याच्या ट्रॅकिंग लिंकवरून मिळेल.</p>
      <div class="form-actions"><button class="btn btn-gold" type="submit">Save</button></div></form>`, (w, close) => {
      const f = w.querySelector('#agF'); f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button'), async () => {
        const v = f.elements.u.value.trim(), m = v.match(/\/d\/([A-Za-z0-9_-]{20,})/) || v.match(/[?&]id=([A-Za-z0-9_-]{20,})/) || v.match(/^([A-Za-z0-9_-]{25,})$/);
        if (v && !m) return toast('ही Drive फाईलची लिंक वाटत नाही', 'err');
        const { error } = await S.sb.from('track_links').update({ agr_file: m ? m[1] : null }).eq('token', tok); if (error) return fail(error);
        close(); toast('Saved ✔ कस्टमरच्या पेजवर "Agreement डाउनलोड" दिसेल', 'ok'); }); });
    });
  }
  // remember each flat's current stage in the project's own tracker, so the morning check can see what has waited over 2 days
  const SEEN = {};
  async function seenStages(x, L) {
    if (!L || !L.rt || !L.rt.rows.length) return;
    const rows = L.rt.rows.filter(r => !rtDone(r[23])).map(r => ({ project_id: x.id, wing: normW(r[1]), flat_no: String(r[2]).trim(), customer_name: r[3] || null, stage: rtStep(r) || 'नवीन' }));
    const key = x.id + ':' + rows.map(r => r.wing + r.flat_no + r.stage).join('|'); if (SEEN[x.id] === key) return; SEEN[x.id] = key;
    for (let i = 0; i < rows.length; i += 200) await S.sb.from('stage_seen').upsert(rows.slice(i, i + 200), { onConflict: 'project_id,wing,flat_no' });
  }
  function waOffer(o) {
    o.review = o.review || C.GOOGLE_REVIEW_URL || ((PD && PD.pr.find(x => x.review_url)) || {}).review_url || '';
    const num = waNum(o.mobile), all = {}; Object.keys(WA_LABEL).forEach(k => { if (k === 'status') { if (o.status) all[k] = o.status; } else if ((k === 'link' && !o.link) || (k === 'remind' && o.kind !== 'remind')) return; else all[k] = WA_MSG[k](o.name || '', o.unit || '', o.project || '', o.date ? fmtDate(o.date) : '', o.time ? hm12(o.time) : '', o); });
    const msg = all[o.kind] || all.status || all.draft;
    modal('📲 कस्टमरला WhatsApp', `<p class="sub">${esc(o.name || '')} · ${esc(o.unit || '')}</p>
      <select class="input" id="waK" style="margin-bottom:8px">${Object.keys(all).map(k => `<option value="${k}" ${all[k] === msg ? 'selected' : ''}>${esc(WA_LABEL[k])}</option>`).join('')}</select>
      <textarea class="input" id="waTx" rows="8">${esc(msg)}</textarea>
      ${num ? `<div class="form-actions"><a class="btn btn-gold" id="waGo" href="#" target="_blank" rel="noopener">📲 WhatsApp उघडा (+${esc(num)})</a></div><p class="sub muted">WhatsApp उघडेल, मेसेज भरलेला असेल. फक्त Send दाबा.</p>`
        : '<p class="reason">या कस्टमरचा मोबाईल नंबर नाही. रजिस्ट्रेशनमध्ये नंबर टाका.</p>'}`, (w, close) => {
      w.querySelector('#waK').onchange = e => { w.querySelector('#waTx').value = all[e.target.value]; w.querySelector('#waTx').dispatchEvent(new Event('input')); };
      const a = w.querySelector('#waGo'); if (a) { const upd = () => { a.href = `https://wa.me/${num}?text=${encodeURIComponent(w.querySelector('#waTx').value)}`; }; upd(); w.querySelector('#waTx').oninput = upd; a.addEventListener('click', () => setTimeout(close, 400)); }
    });
  }
  function regDialog(r, pre) {
    const inPr = r || (P.view === 'pr' && P.pr);
    let pr = PD.pr.find(x => x.id === (r ? r.project_id : P.pr)) || {};
    const choose = inPr ? [] : PD.pr.filter(x => x.active !== false && (P.view !== 'b' || x.builder_id === P.b));
    if (!inPr && !choose.length) return toast('आधी Partner मध्ये Project टाका / Add a project first', 'err');
    if (!inPr) pr = choose[0];
    const bName = id => (PD.b.find(b => b.id === id) || {}).name || '';
    const v = (k, d = '') => esc(r && r[k] != null ? r[k] : pre && pre[k] != null ? pre[k] : d);
    modal(r ? `${flatOf(r)} · ${r.customer_name}` : `New registration${inPr ? ' · ' + (pr.name || '') : ''}`, `<form class="form" id="prF">
      ${inPr ? '' : `<div class="field full"><label>Project / प्रोजेक्ट (Compulsory)</label><select class="input" name="pid">${choose.map(x => `<option value="${x.id}">${esc(x.name)}${P.view === 'b' ? '' : ' · ' + esc(bName(x.builder_id))}</option>`).join('')}</select></div>`}
      <div class="field"><label>Wing</label><input class="input" name="wing" value="${v('wing')}" maxlength="10" placeholder="A"></div>
      <div class="field"><label>Flat no. (Compulsory)</label><input class="input" name="flat_no" required value="${v('flat_no')}" maxlength="20" placeholder="906"></div>
      <div class="field full"><label>Customer name (Compulsory)</label><input class="input" name="customer_name" required value="${v('customer_name')}"></div>
      <div class="field"><label>Mobile</label><input class="input" name="customer_mobile" value="${v('customer_mobile')}" inputmode="tel"></div>
      <div class="field"><label>Email</label><input class="input" type="email" name="customer_email" value="${v('customer_email')}"></div>
      <div class="field"><label>Type / प्रकार</label><select class="input" name="deal_type">${Object.entries(BDEAL).map(([k, t]) => `<option value="${k}" ${(r ? r.deal_type : 'agreement') === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      <div class="field"><label>Agreement value (₹)</label><input class="input" type="number" step="0.01" name="agreement_value" value="${v('agreement_value')}"></div>
      <div class="field"><label>Stamp duty (₹) <span class="muted" data-srate>· ${esc(pr.stamp_rate != null ? pr.stamp_rate : 6)}% आपोआप</span></label><input class="input" type="number" step="0.01" name="stamp_duty" value="${v('stamp_duty')}"></div>
      <div class="field"><label class="check"><input type="checkbox" name="stamp_paid" ${r && r.stamp_paid ? 'checked' : ''}> Stamp duty भरली</label></div>
      <div class="field"><label>Stamp duty date</label><input class="input" type="date" name="stamp_paid_on" value="${v('stamp_paid_on')}"></div>
      <div class="field"><label>Challan / GRN no.</label><input class="input" name="stamp_ref" value="${v('stamp_ref')}"></div>
      <div class="field"><label>Registration fee (₹)</label><input class="input" type="number" step="0.01" name="reg_fee" value="${v('reg_fee')}"></div>
      <div class="field"><label class="check"><input type="checkbox" name="reg_fee_paid" ${r && r.reg_fee_paid ? 'checked' : ''}> Registration fee भरली</label></div>
      <div class="field"><label>Registration date / लाईनअप तारीख</label><input class="input" type="date" name="reg_date" value="${v('reg_date')}"></div>
      <div class="field"><label>Time</label><input class="input" type="time" name="reg_time" value="${r && r.reg_time ? hm(r.reg_time) : ''}"></div>
      <div class="field"><label>SRO</label><input class="input" name="sro" value="${v('sro', pr.sro || '')}"></div>
      <div class="field full"><b>🧾 Steps / टप्पे</b> <span class="muted">(टिक केलं की आजची तारीख लागते; एकदा लागलेला टप्पा फक्त Admin बदलू शकतात)</span></div>
      ${(() => { const adm = isAdmin(), own = regOwner(pr, r ? r.wing : ''), me = S.me.id;
        const may = k => adm || (k === 'esbtr_paid_on' ? !(pr.esbtr_users || []).length || (pr.esbtr_users || []).includes(me) : !own || own === me);
        const who = k => k === 'esbtr_paid_on' ? ((pr.esbtr_users || []).map(personName).join(' / ') || 'कोणीही') : own ? personName(own) : 'कोणीही';
        return RSTEP.map(([k, t], i) => { const set = r && r[k], lock = !adm && (set || !may(k));
          return `<div class="field"><label class="check"><input type="checkbox" data-rs="${k}" ${set ? 'checked' : ''} ${lock ? 'disabled' : ''}> ${esc(t)}</label>
            ${adm ? `<input class="input" type="date" name="${k}" value="${v(k)}">` : `<input type="hidden" name="${k}" value="${v(k)}"><div class="sub muted">${set ? '✔ ' + esc(fmtDate(r[k])) : may(k) ? 'टिक केलं की आजची तारीख लागेल' : 'फक्त ' + esc(who(k))}</div>`}</div>`; }).join(''); })()}
      <div class="field"><label>Stamp duty screenshot</label>${r && r.sd_shot ? `<button type="button" class="btn btn-ghost btn-sm" data-attphoto="${esc(r.sd_shot)}">📷 पाहा</button> ` : ''}<input class="input" type="file" name="sd_file" accept="image/*"></div>
      <div class="field"><label>e-SBTR photo / फोटो</label>${r && r.esbtr_photo ? `<button type="button" class="btn btn-ghost btn-sm" data-attphoto="${esc(r.esbtr_photo)}">📷 पाहा</button> ` : ''}<input class="input" type="file" name="esbtr_file" accept="image/*" capture="environment"></div>
      <div class="field"><label>Status</label><select class="input" name="status">${Object.entries(REG_ST).map(([k, t]) => `<option value="${k}" ${(r ? r.status : 'lineup') === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      <div class="field"><label>Document no. (रजिस्ट्रेशननंतर)</label><input class="input" name="doc_no" value="${v('doc_no')}"></div>
      <div class="field full"><label>Remarks / शेरा</label><textarea class="input" name="remarks" rows="2">${v('remarks')}</textarea></div>
      <p class="sub muted full">PAN, आधार नंबर इथे टाकू नका.${r ? ` · शेवटचा बदल: ${esc(personName(r.updated_by || r.created_by))}, ${esc(fmtDateTime(r.updated_at))}` : ''}</p>
      <div class="form-actions">${r ? `<button class="btn btn-ghost" type="button" data-regexp>＋ Expense</button> <button class="btn btn-ghost" type="button" data-regwa>📲 WhatsApp</button> <button class="btn btn-ghost" type="button" data-regagr>📄 Agreement</button>` : ''}<button class="btn btn-gold" type="submit">Save</button></div></form>`, (w, close) => {
      const f = w.querySelector('#prF');
      { const E = f.elements, rate = () => { const q = E.pid ? PD.pr.find(x => x.id === +E.pid.value) : pr; return q && q.stamp_rate != null ? +q.stamp_rate : 6; };
        const auto = { sd: !E.stamp_duty.value, rf: !E.reg_fee.value };
        E.stamp_duty.addEventListener('input', () => { auto.sd = false; }); E.reg_fee.addEventListener('input', () => { auto.rf = false; });
        const calc = () => { const av = +E.agreement_value.value || 0; if (!av) return; if (auto.sd) E.stamp_duty.value = stampOf(av, rate()); if (auto.rf) E.reg_fee.value = regFeeOf(av); };
        E.agreement_value.addEventListener('input', calc); if (E.pid) E.pid.addEventListener('change', () => { const sp = w.querySelector('[data-srate]'); if (sp) sp.textContent = `· ${rate()}% आपोआप`; calc(); }); }
      const rsAll = [...f.querySelectorAll('[data-rs]')], base = rsAll.map(c => c.disabled);
      const seq = () => rsAll.forEach((c, i) => { c.disabled = base[i] || (i > 0 && !rsAll[i - 1].checked); });
      rsAll.forEach((cb, i) => { const dt = f.elements[cb.dataset.rs]; cb.onchange = () => { if (cb.checked && !dt.value) dt.value = today(); if (!cb.checked) { dt.value = ''; rsAll.slice(i + 1).forEach(c2 => { if (!c2.disabled || isAdmin()) { c2.checked = false; f.elements[c2.dataset.rs].value = ''; } }); } seq(); };
        if (dt.type !== 'hidden') dt.addEventListener('input', () => { cb.checked = !!dt.value; seq(); }); });
      seq();
      if (f.elements.sd_file) f.elements.sd_file.onchange = () => { const c = rsAll.find(x => x.dataset.rs === 'sd_recd_on'); if (f.elements.sd_file.files[0] && c && !c.checked && !c.disabled) { c.checked = true; c.onchange(); } };
      w.querySelectorAll('[data-attphoto]').forEach(b => b.onclick = () => openBill(b.dataset.attphoto));
      if (f.elements.pid) f.elements.pid.onchange = () => { const q = PD.pr.find(x => x.id === +f.elements.pid.value); if (q && q.sro) f.elements.sro.value = q.sro; };
      const ag = w.querySelector('[data-regagr]'); if (ag) ag.onclick = () => agrFileDialog(pr, r.wing, r.flat_no, r.customer_name);
      const wb = w.querySelector('[data-regwa]'); if (wb) wb.onclick = async () => { const link = await trackLink(pr, r.wing, r.flat_no, r.customer_name); const done = RSTEP.filter(([k]) => r[k]).map(([k, t]) => [t.split(' / ')[1] || t, fmtDate(r[k])]), nx = RSTEP.find(([k]) => !r[k]);
        waOffer({ kind: 'status', status: waStatus(r.customer_name, flatOf(r), pr.name, done, nx ? nx[1].split(' / ')[1] || nx[1] : '', r.reg_date && !r.registered_on ? fmtDate(r.reg_date) + (r.reg_time ? ' ' + hm12(r.reg_time) : '') : ''),
          mobile: r.customer_mobile, name: r.customer_name, unit: flatOf(r), project: pr.name, date: r.reg_date, time: r.reg_time, link, address: pr.address, cash: pr.lineup_note }); };
      const ex = w.querySelector('[data-regexp]'); if (ex) ex.onclick = () => { close(); expDialog(pr.builder_id, pr.id, r.id); };
      f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button[type=submit]'), async () => {
        const E = f.elements, num = k => E[k].value === '' ? null : +E[k].value, txt = k => E[k].value.trim() || null;
        const row = { wing: txt('wing'), flat_no: E.flat_no.value.trim(), customer_name: E.customer_name.value.trim(), customer_mobile: txt('customer_mobile'), customer_email: txt('customer_email'),
          deal_type: E.deal_type.value, agreement_value: num('agreement_value'), stamp_duty: num('stamp_duty'), stamp_paid: E.stamp_paid.checked, stamp_paid_on: E.stamp_paid_on.value || null, stamp_ref: txt('stamp_ref'),
          reg_fee: num('reg_fee'), reg_fee_paid: E.reg_fee_paid.checked, reg_date: E.reg_date.value || null, reg_time: E.reg_time.value || null, sro: txt('sro'), status: E.status.value, doc_no: txt('doc_no'), remarks: txt('remarks') };
        RSTEP.forEach(([k]) => { const nv = E[k].value || null; if (isAdmin() || !r || nv !== (r[k] || null)) row[k] = nv; });
        if (!isAdmin() && r) RSTEP.forEach(([k]) => { if (r[k]) delete row[k]; });
        if (row.handover_on && ['lineup', 'docs_ready', 'registered', 'index2'].includes(row.status)) row.status = 'delivered';
        else if (row.registered_on && ['lineup', 'docs_ready'].includes(row.status)) row.status = 'registered';
        else if (row.draft_on && row.status === 'lineup') row.status = 'docs_ready';
        if (E.sd_file.files[0]) { const up = await putFile(`${S.me.id}/reg-partner-sd-${Date.now()}.jpg`, E.sd_file.files[0]); if (up.error) return fail(up.error); row.sd_shot = up.path; }
        if (row.reg_date && CLOSED(row.reg_date)) return toast('26 जानेवारीला लाईनअप नाही. दुसरी तारीख निवडा.', 'err');
        for (let i = 1; i < RSTEP.length; i++) { const k = RSTEP[i][0], pk = RSTEP[i - 1][0]; const v1 = k in row ? row[k] : r && r[k], v0 = pk in row ? row[pk] : r && r[pk]; if (v1 && !v0) return toast(`आधी "${RSTEP[i - 1][1].split(' / ')[0]}" पूर्ण करा`, 'err'); }
        if (E.esbtr_file.files[0]) { const up = await putFile(`${S.me.id}/reg-partner-esbtr-${Date.now()}.jpg`, E.esbtr_file.files[0]); if (up.error) return fail(up.error); row.esbtr_photo = up.path; if (!row.esbtr_recd_on) row.esbtr_recd_on = today(); }
        if (!r) { if (E.pid) pr = PD.pr.find(x => x.id === +E.pid.value) || pr; row.project_id = pr.id; }
        const { data: sv, error } = r ? await S.sb.from('builder_regs').update(row).eq('id', r.id).select() : await S.sb.from('builder_regs').insert(row).select();
        if (error) return fail(error);
        if (sv && sv[0]) pushToMis(sv[0]);
        const nv = sv && sv[0]; let waK = null;
        if (nv) { RSTEP.forEach(([k]) => { if (nv[k] && !(r && r[k]) && STEP_WA[k]) waK = STEP_WA[k]; }); if (nv.reg_date && nv.reg_date !== (r && r.reg_date) && nv.reg_date >= today()) waK = 'lineup'; if (nv.registered_on && !(r && r.registered_on)) waK = 'review'; }
        close(); toast('Saved ✔', 'ok'); await loadPartners(); if (P.view !== 'pr') { P.view = 'pr'; P.pr = pr.id; P.b = pr.builder_id; } drawPartners();
        if (waK) { const link = await trackLink(pr, nv.wing, nv.flat_no, nv.customer_name); if (waK === 'review') toast('⭐ आज रजिस्ट्रेशन झालं: कस्टमरकडून Google रिव्ह्यू घ्या', 'ok'); waOffer({ kind: waK, mobile: nv.customer_mobile, name: nv.customer_name, unit: flatOf(nv), project: pr.name, date: nv.reg_date, time: nv.reg_time, link, address: pr.address, cash: pr.lineup_note }); } }); });
    });
  }
  function expDialog(bid, pid, rid) {
    const prs = PD.pr.filter(x => x.builder_id === bid), b = PD.b.find(x => x.id === bid) || {};
    modal(`Expense · ${b.name || ''}`, `<form class="form" id="peF">
      <div class="field"><label>Date</label><input class="input" type="date" name="d" value="${today()}" max="${today()}" required></div>
      <div class="field"><label>Amount (₹)</label><input class="input" type="number" step="0.01" min="1" name="amt" required inputmode="decimal"></div>
      <div class="field"><label>Category</label><select class="input" name="cat">${BEXP_CATS.map(c => `<option>${esc(c)}</option>`).join('')}</select></div>
      <div class="field"><label>Project</label><select class="input" name="pr"><option value="">—</option>${prs.map(x => `<option value="${x.id}" ${x.id === pid ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="field full"><label>Note</label><input class="input" name="note" placeholder="e.g. A-906 registration, SRO Haveli 12"></div>
      <div class="field full"><label>Bill photo / PDF (ऐच्छिक)</label><input class="input" type="file" name="bill" accept="image/jpeg,image/png,image/webp,application/pdf"></div>
      <div class="form-actions"><button class="btn btn-gold" type="submit">Save</button></div></form>`, (w, close) => {
      const f = w.querySelector('#peF');
      f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button'), async () => {
        let bill = null; const file = f.elements.bill.files[0];
        if (file) { const up = await putFile(`${S.me.id}/builder-${Date.now()}-${(file.name || 'bill').replace(/[^\w.]+/g, '_')}`, file); if (up.error) return fail(up.error); bill = up.path; }
        const row = { builder_id: bid, project_id: f.elements.pr.value ? +f.elements.pr.value : null, reg_id: rid || null, exp_date: f.elements.d.value, amount: +f.elements.amt.value, category: f.elements.cat.value, note: f.elements.note.value.trim() || null, bill_path: bill };
        const { error } = await S.sb.from('builder_expenses').insert(row);
        if (error) return fail(error);
        close(); toast('खर्च टाकला ✔', 'ok'); await loadPartners(); drawPartners(); }); });
    });
  }

  // =====================================================================
  //  MY DETAILS / माझी माहिती: compulsory before leave, expenses, stationery
  //  Only that person and Admin see it. Documents go to a private bucket.
  // =====================================================================
  const DOC_BUCKET = 'employee-docs';
  const epOf = uid => S.empProfiles.find(x => x.user_id === uid) || null;
  const epDone = uid => !!(epOf(uid) && epOf(uid).completed_at);
  const needsProfile = () => !!(S.me && !isAdmin() && !S.epMissing && !epDone(S.me.id));
  const GATE_HTML = `<div class="card gate"><h3>⚠ आधी "माझी माहिती" पूर्ण करा</h3>
    <p>तुमची माहिती, PAN आणि आधार अपलोड आणि इमर्जन्सी संपर्क भरल्याशिवाय हजेरी लागणार नाही (त्या दिवशी गैरहजर धरलं जाईल), आणि रजा, खर्च किंवा स्टेशनरी अर्ज करता येणार नाही.</p>
    <a class="btn btn-gold" href="#profile">माझी माहिती भरा →</a></div>`;
  function applyGate(key) {
    if (!needsProfile()) return;
    if (key === 'new-expense') { $('#view').innerHTML = GATE_HTML; return; }
    ['#lvForm', '#stForm'].forEach(sel => { const f = $(sel); if (f) f.outerHTML = GATE_HTML; });
    $$('[data-punch="in"]').forEach(b => { b.outerHTML = '<div class="reason">⚠ "माझी माहिती" पूर्ण केल्याशिवाय हजेरी लागणार नाही. <a href="#profile">माहिती भरा →</a></div>'; });
    if (key === 'dashboard') $('#view').insertAdjacentHTML('afterbegin', GATE_HTML);
  }
  const EP_FIELDS = [
    ['full_name', 'Full name / पूर्ण नाव', 'text', true], ['dob', 'Date of birth / जन्मतारीख', 'date', true],
    ['mobile', 'Mobile / मोबाईल', 'tel', true], ['alt_mobile', 'Alternate mobile / दुसरा मोबाईल (optional)', 'tel', false],
    ['email', 'Email ID / ईमेल', 'email', true],
    ['blood_group', 'Blood group / ब्लड ग्रुप', 'blood', true],
    ['pan_no', 'PAN number', 'text', true], ['aadhaar_no', 'Aadhaar number / आधार नंबर', 'text', true],
    ['emergency_name', 'Emergency contact name / इमर्जन्सी संपर्क नाव', 'text', true], ['emergency_relation', 'Relation / नातं', 'text', true],
    ['emergency_mobile', 'Emergency contact number / इमर्जन्सी नंबर', 'tel', true],
    ['joining_date', 'Joining date / जॉइनिंग तारीख', 'date', true], ['address', 'Address / पत्ता', 'textarea', true]];
  async function openDoc(path) {
    const w = window.open('', '_blank');
    try { const { data, error } = await S.sb.storage.from(DOC_BUCKET).createSignedUrl(path, 300); if (error) throw error;
      if (w) w.location.href = data.signedUrl; else location.href = data.signedUrl; } catch (e) { if (w) w.close(); fail(e); }
  }
  const maskAadhaar = a => a ? 'XXXX XXXX ' + String(a).slice(-4) : '';
  // passport photo: square, small (320 px), cut from the top-centre where the face usually is
  function squarePhoto(file) {
    return new Promise((res, rej) => {
      loadImg(file).then(src => {
        const img = { width: src.width || src.naturalWidth, height: src.height || src.naturalHeight };
        const side = Math.min(img.width, img.height), sx = (img.width - side) / 2, sy = img.height > img.width ? Math.min((img.height - side) * 0.2, img.height - side) : 0;
        const c = document.createElement('canvas'); c.width = c.height = 320;
        c.getContext('2d').drawImage(src, sx, sy, side, side, 0, 0, 320, 320);
        c.toBlob(b => b ? res(b) : rej(new Error('photo')), 'image/jpeg', 0.85);
      }, rej);
    });
  }
  async function loadPhotos() {
    S.photoUrl = S.photoUrl || {};
    const list = S.profileList.filter(p => p.photo_path && !(S.photoPath && S.photoPath[p.id] === p.photo_path));
    if (!list.length) return;
    try {
      const { data } = await S.sb.storage.from(DOC_BUCKET).createSignedUrls(list.map(p => p.photo_path), 60 * 60 * 12);
      S.photoPath = S.photoPath || {};
      (data || []).forEach(x => { const p = list.find(y => y.photo_path === x.path); if (p && x.signedUrl) { S.photoUrl[p.id] = x.signedUrl; S.photoPath[p.id] = p.photo_path; } });
    } catch (e) { /* initials are shown instead */ }
  }
  const avatarHTML = (uid, cls = '') => { const p = S.profiles[uid] || {}, u = S.photoUrl && S.photoUrl[uid];
    return u ? `<span class="avatar ph ${cls}"><img alt="" src="${esc(u)}"></span>` : `<span class="avatar ${cls}">${esc(initials(realName(p) || p.email))}</span>`; };

  function viewProfile() {
    if (S.epMissing) { setTitle('My details / माझी माहिती'); $('#view').innerHTML = '<div class="card"><p class="muted">Run employee-profile.sql in Supabase first.</p></div>'; return; }
    return isAdmin() ? adminProfiles() : myProfile(S.me.id);
  }
  function profileFormHTML(uid) {
    const e = epOf(uid) || {};
    const val = k => e[k] === null || e[k] === undefined ? '' : esc(String(e[k]));
    return `<form class="form" id="epForm">
      <div class="field full ep-photo"><div class="ep-ph" id="epPhPrev">${S.photoUrl && S.photoUrl[uid] ? `<img alt="" src="${esc(S.photoUrl[uid])}">` : '<span>👤</span>'}</div>
        <div><label>Passport size photo / पासपोर्ट फोटो <span class="badge b-pending">Compulsory</span></label>
        <input class="input" type="file" name="photo" accept="image/*"><div class="sub muted">फक्त चेहरा: समोर बघून, साध्या बॅकग्राउंडवर. फोटो चौकोनी कापला जाईल. हा फोटो टीमला दिसेल.</div></div></div>
      ${EP_FIELDS.map(([k, l, t, req]) => `<div class="field${t === 'textarea' ? ' full' : ''}"><label>${esc(l)}${req ? ' <span class="badge b-pending">Compulsory</span>' : ''}</label>${t === 'textarea' ? `<textarea class="input" name="${k}" rows="3" placeholder="घर क्रमांक, रस्ता, एरिया, शहर, पिन कोड">${val(k)}</textarea>` : t === 'office' ? `<select class="input" name="${k}"><option value="">Select…</option>${(C.OFFICES || []).map(o => `<option ${e[k] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : t === 'blood' ? `<select class="input" name="${k}"><option value="">Select…</option>${['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(b => `<option ${e[k] === b ? 'selected' : ''}>${b}</option>`).join('')}</select>` : `<input class="input" type="${t}" name="${k}" value="${k === 'full_name' && !e[k] ? esc(realName(S.profiles[uid]) || '') : k === 'email' && !e[k] ? esc((S.profiles[uid] || {}).email || '') : val(k)}" ${k === 'full_name' ? 'placeholder="First and last name / नाव आणि आडनाव"' : ''}${t === 'tel' ? 'inputmode="numeric" maxlength="10" placeholder="10 digits"' : ''} ${k === 'pan_no' ? 'placeholder="ABCDE1234F" style="text-transform:uppercase"' : ''}${k === 'aadhaar_no' ? 'placeholder="12 digits" inputmode="numeric"' : ''}>`}</div>`).join('')}
      ${(C.OFFICES || []).length ? `<div class="field"><label>Working location / कामाचं ठिकाण</label><select class="input" name="work_location">${(C.OFFICES || []).map(o => `<option ${(S.profiles[uid] || {}).work_location === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>` : ''}
      <div class="field"><label>PAN card copy / PAN कार्ड <span class="badge b-pending">Compulsory</span></label><input class="input" type="file" name="pan_doc" accept="image/*,application/pdf">${e.pan_doc_path ? '<button class="btn btn-ghost btn-sm" type="button" data-doc="pan_doc_path">📄 Uploaded, view</button>' : ''}</div>
      <div class="field"><label>Aadhaar front / आधार पुढची बाजू <span class="badge b-pending">Compulsory</span></label><input class="input" type="file" name="aadhaar_doc" accept="image/*,application/pdf">${e.aadhaar_doc_path ? '<button class="btn btn-ghost btn-sm" type="button" data-doc="aadhaar_doc_path">📄 Uploaded, view</button>' : ''}</div>
      <div class="field"><label>Aadhaar back / आधार मागची बाजू <span class="badge b-pending">Compulsory</span></label><input class="input" type="file" name="aadhaar_back" accept="image/*,application/pdf">${e.aadhaar_back_path ? '<button class="btn btn-ghost btn-sm" type="button" data-doc="aadhaar_back_path">📄 Uploaded, view</button>' : '<div class="sub muted">दोन्ही बाजू एकाच PDF मध्ये असतील तर पुढच्या बाजूत टाका.</div>'}</div>
      <div class="field full muted" style="font-size:12.5px">ही माहिती फक्त तुम्हाला आणि Admin ला दिसते. कागदपत्रं खाजगी ठिकाणी ठेवली जातात.</div>
      <div class="form-actions"><button class="btn btn-gold" type="submit">Save / सेव्ह करा</button></div></form>`;
  }
  function bindProfileForm(uid, done, asRequest) {
    const f = $('#epForm'); if (!f) return;
    $$('[data-doc]', f).forEach(b => b.onclick = () => openDoc(epOf(uid)[b.dataset.doc]));
    let photoBlob = null;
    f.elements.photo.addEventListener('change', async () => {
      const file = f.elements.photo.files[0]; if (!file) return;
      try { photoBlob = await squarePhoto(file); $('#epPhPrev', f).innerHTML = `<img alt="" src="${URL.createObjectURL(photoBlob)}">`; }
      catch (e) { photoBlob = null; f.elements.photo.value = ''; $('#epPhPrev', f).innerHTML = '<span>👤</span>'; toast('हा फोटो वाचता आला नाही. दुसरा फोटो (JPG/PNG) निवडा.', 'err'); }
    });
    f.addEventListener('submit', ev => { ev.preventDefault(); busy(f.querySelector('button[type=submit]'), async () => {
      const el = f.elements, row = { user_id: uid };
      EP_FIELDS.forEach(([k]) => { row[k] = el[k].value.trim() || null; });
      if (row.pan_no) row.pan_no = row.pan_no.toUpperCase();
      if (row.full_name && !/\S\s+\S/.test(row.full_name)) return toast('पूर्ण नाव टाका: नाव आणि आडनाव', 'err');
      if (row.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email)) return toast('Email ID बरोबर टाका', 'err');
      for (const k of ['mobile', 'alt_mobile', 'emergency_mobile']) if (row[k] && !/^\d{10}$/.test(row[k].replace(/\D/g, ''))) return toast('मोबाईल नंबर 10 अंकी टाका', 'err');
      if (!photoBlob && f.elements.photo.files[0]) { try { photoBlob = await squarePhoto(f.elements.photo.files[0]); } catch (e) { return toast('फोटो वाचता आला नाही. दुसरा फोटो (JPG/PNG) निवडा.', 'err'); } }
      if (photoBlob) {
        const path = `${uid}/photo-${Date.now()}.jpg`;
        const up = await S.sb.storage.from(DOC_BUCKET).upload(path, photoBlob, { contentType: 'image/jpeg', upsert: false });
        if (up.error) return fail(up.error);
        row.photo_path = path;
      }
      for (const [inp, col, tag] of [['pan_doc', 'pan_doc_path', 'pan'], ['aadhaar_doc', 'aadhaar_doc_path', 'aadhaar'], ['aadhaar_back', 'aadhaar_back_path', 'aadhaar-back']]) {
        let file = el[inp].files && el[inp].files[0];
        if (!file) continue;
        file = await compressImage(file);
        if (uploadTypeError(file)) return toast(uploadTypeError(file), 'err');
        if (file.size > 5 * 1024 * 1024) return toast('File 5 MB पेक्षा मोठी आहे. PDF छोटी करा किंवा फोटो टाका.', 'err');
        const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
        const path = `${uid}/${tag}-${Date.now()}.${ext}`;
        const up = await S.sb.storage.from(DOC_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
        if (up.error) return fail(up.error);
        row[col] = path;
      }
      const ex = epOf(uid);
      if (asRequest) {
        // only the fields that really changed go to Admin for approval
        const diff = {};
        Object.keys(row).forEach(k => { if (k !== 'user_id' && String(row[k] ?? '') !== String((ex || {})[k] ?? '')) diff[k] = row[k]; });
        if (el.work_location && el.work_location.value !== ((S.profiles[uid] || {}).work_location || '')) diff.work_location = el.work_location.value;
        if (!Object.keys(diff).length) return toast('काहीच बदल केलेला नाही', 'err');
        const { error: rq } = await S.sb.rpc('ep_change_request', { p_data: diff });
        if (rq) return fail(rq);
        await loadData(); toast('विनंती पाठवली ✔ Admin ने मंजूर केल्यावर माहिती बदलेल', 'ok');
        return done ? done() : route();
      }
      const save = r => ex ? S.sb.from('employee_profiles').update(r).eq('user_id', uid) : S.sb.from('employee_profiles').insert(r);
      const { error } = await save(row);
      if (!error && el.work_location && el.work_location.value !== ((S.profiles[uid] || {}).work_location || '')) {
        const wl = el.work_location.value;
        const r = uid === S.me.id ? await S.sb.rpc('set_my_work_location', { p_location: wl }) : await S.sb.from('profiles').update({ work_location: wl }).eq('id', uid);
        if (r.error) toast('कामाचं ठिकाण सेव्ह झालं नाही: ' + r.error.message, 'err');
      }
      if (error) return fail(error);
      await loadData();
      toast(epDone(uid) ? 'माहिती पूर्ण ✔ आता सगळं वापरता येईल' : 'सेव्ह झालं. Compulsory माहिती अजून बाकी आहे.', epDone(uid) ? 'ok' : 'err');
      done ? done() : route();
    }); });
  }
  // First login (or still incomplete): only this form shows, full screen, until it is saved complete.
  function profileFirst() {
    const old = $('#epFull');
    if (!needsProfile()) { if (old) old.remove(); return false; }
    if (old) return true;
    const w = document.createElement('div');
    w.id = 'epFull'; w.className = 'ep-full';
    w.innerHTML = `<div class="ep-full-in"><div class="ep-full-head">${logoHTML()}<div><h2>Welcome to ${esc(C.APP_NAME || C.BRAND)} 👋</h2>
      <p>ॲप वापरायच्या आधी तुमची माहिती भरा. सगळी माहिती compulsory आहे. ती फक्त तुम्हाला आणि Admin ला दिसते.</p></div></div>
      <div class="card">${profileFormHTML(S.me.id)}</div>
      <div class="ep-full-foot"><button class="btn btn-ghost btn-sm" type="button" id="epLogout">Logout</button></div></div>`;
    document.body.appendChild(w); fixLogos(w);
    $('#epLogout', w).onclick = () => S.sb.auth.signOut();
    bindProfileForm(S.me.id, () => { if (epDone(S.me.id)) { w.remove(); route(); popupNotices(); } else { w.remove(); profileFirst(); } });
    return true;
  }
  const EP_LABELS = { full_name: 'नाव', dob: 'जन्मतारीख', mobile: 'मोबाईल', alt_mobile: 'दुसरा मोबाईल', blood_group: 'ब्लड ग्रुप', pan_no: 'PAN', aadhaar_no: 'आधार', email: 'ईमेल', address: 'पत्ता', joining_date: 'जॉइनिंग तारीख',
    emergency_name: 'इमर्जन्सी नाव', emergency_relation: 'नातं', emergency_mobile: 'इमर्जन्सी नंबर', pan_doc_path: 'PAN कॉपी', aadhaar_doc_path: 'आधार पुढची बाजू', aadhaar_back_path: 'आधार मागची बाजू', photo_path: 'फोटो', work_location: 'कामाचं ठिकाण' };
  // one change request as a table: field, old, new
  function epDiffHTML(c) {
    const e = epOf(c.user_id) || {}, p = S.profiles[c.user_id] || {};
    const isDoc = k => /_path$/.test(k);
    const v = (k, x) => isDoc(k) ? (x ? `<button class="btn btn-ghost btn-sm" type="button" data-vdoc="${esc(x)}">📄 पाहा</button>` : '—') : esc(x || '—');
    return `<div class="table-wrap"><table class="as-tbl xl"><thead><tr><th>माहिती</th><th>आधी</th><th>नवीन</th></tr></thead><tbody>
      ${Object.keys(c.data || {}).map(k => `<tr><td>${esc(EP_LABELS[k] || k)}</td><td>${v(k, k === 'work_location' ? p.work_location : e[k])}</td><td><b>${v(k, c.data[k])}</b></td></tr>`).join('')}</tbody></table></div>`;
  }
  function myProfile(uid) {
    if (epDone(uid) && !isAdmin()) return myProfileView(uid);
    setTitle('My details / माझी माहिती', 'फक्त तुम्ही आणि Admin पाहू शकता');
    $('#view').innerHTML = `${epDone(uid) ? '<div class="notice att-strip">✔ तुमची माहिती पूर्ण आहे.</div>' : '<div class="notice att-strip" style="border-color:#f59e0b">⚠ ही माहिती पूर्ण केल्याशिवाय हजेरी लागणार नाही, आणि रजा, खर्च किंवा स्टेशनरी अर्ज करता येणार नाही.</div>'}
      <div class="card" style="max-width:820px"><div class="card-head"><h3>माझी माहिती</h3>${epOf(uid) ? '<button class="btn btn-ghost btn-sm" id="myEpView2">👁 भरलेली माहिती आणि कागदपत्रं पाहा</button>' : ''}</div>${profileFormHTML(uid)}</div>`;
    bindProfileForm(uid);
    const v2 = $('#myEpView2'); if (v2) v2.onclick = () => epViewModal(uid);
  }
  function myProfileView(uid) {
    setTitle('My details / माझी माहिती', 'फक्त तुम्ही आणि Admin पाहू शकता');
    const mine = (S.epChanges || []).filter(c => c.user_id === uid);
    const pend = mine.find(c => c.status === 'pending'), last = mine.find(c => c.status !== 'pending' && c.status !== 'cancelled');
    $('#view').innerHTML = `<div class="card" style="max-width:820px">${epViewHTML(uid)}</div>
      <div class="card" style="max-width:820px"><div class="card-head"><h3>माहितीत बदल / Change my details</h3></div>
        ${pend ? `<div class="notice" style="margin-bottom:10px">⏳ तुमची बदलाची विनंती (${fmtDate(String(pend.created_at).slice(0, 10))}) Admin कडे मंजुरीसाठी बाकी आहे.</div>${epDiffHTML(pend)}
          <div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" id="epCancel">विनंती रद्द करा</button></div>`
        : `<p class="muted" style="margin:0 0 10px">माहिती एकदा भरल्यानंतर बदलण्यासाठी Admin ची मंजुरी लागते. बदल करून विनंती पाठवा; Admin ने मंजूर केल्यावर नवी माहिती सेव्ह होईल.</p>
          ${last ? `<div class="sub" style="margin-bottom:10px">शेवटची विनंती: ${last.status === 'approved' ? '<span class="badge b-approved">✔ मंजूर</span>' : `<span class="badge b-rejected">✖ नाकारली</span> ${esc(last.reject_note || '')}`} · ${fmtDate(String(last.decided_at || last.created_at).slice(0, 10))}</div>` : ''}
          <button class="btn btn-gold" type="button" id="epReq">✏️ बदलाची विनंती / Request a change</button>`}</div>`;
    $$('[data-vdoc]').forEach(b => b.onclick = () => openDoc(b.dataset.vdoc));
    const rq = $('#epReq'); if (rq) rq.onclick = () => modal('माहितीत बदल · Admin च्या मंजुरीसाठी', profileFormHTML(uid).replace('Save / सेव्ह करा', 'Send for approval / मंजुरीसाठी पाठवा'), (w, close) => bindProfileForm(uid, () => { close(); route(); }, true));
    const cx = $('#epCancel'); if (cx) cx.onclick = e => busy(e.currentTarget, async () => { const { error } = await S.sb.rpc('ep_change_decide', { p_id: pend.id, p_ok: false, p_note: null }); if (error) return fail(error); await loadData(); route(); });
  }
  // Admin: pending change requests on Team details
  function epRequestsHTML() {
    const pend = (S.epChanges || []).filter(c => c.status === 'pending');
    if (!pend.length) return '';
    return `<div class="card ho-wait"><div class="card-head"><h3>माहिती बदलाच्या विनंत्या / Change requests (${pend.length})</h3></div>
      ${pend.map(c => `<div class="ep-req"><div class="ep-req-h"><b>${esc(personName(c.user_id))}</b> <span class="muted">${fmtDate(String(c.created_at).slice(0, 10))}</span></div>${epDiffHTML(c)}
        <div class="form-actions"><button class="btn btn-ghost btn-sm" data-epno="${c.id}">✖ Reject</button><button class="btn btn-green btn-sm" data-epok="${c.id}">✔ Approve</button></div></div>`).join('')}</div>`;
  }
  async function decideEpChange(id, ok, btn) {
    let note = null;
    if (!ok) { note = prompt('नाकारण्याचं कारण लिहा / Reason'); if (note === null) return; if (!note.trim()) return toast('कारण लिहा', 'err'); }
    busy(btn, async () => { const { error } = await S.sb.rpc('ep_change_decide', { p_id: id, p_ok: ok, p_note: note }); if (error) return fail(error); toast(ok ? 'मंजूर ✔ नवी माहिती सेव्ह झाली' : 'नाकारली', 'ok'); await loadData(); route(); });
  }
  function epEditModal(uid) {
    modal(`${personName(uid)} · माहिती भरा / बदला`, profileFormHTML(uid), (w, close) => bindProfileForm(uid, () => { close(); route(); }));
  }
  // full details of one person with their photo and documents (Admin, or the person themselves)
  function epViewHTML(uid, actions) {
    const e = epOf(uid) || {}, p = S.profiles[uid] || {};
    const row = (l, v) => `<dt>${esc(l)}</dt><dd>${v ? esc(v) : '<span class="muted">—</span>'}</dd>`;
    const doc = (col, label) => e[col] ? `<button class="btn btn-ghost btn-sm" type="button" data-vdoc="${esc(e[col])}">📄 ${esc(label)}</button>` : `<span class="badge b-rejected">${esc(label)} नाही</span>`;
    return `
      <div class="ep-view">
        <div class="ep-view-top">${S.photoUrl && S.photoUrl[uid] ? `<img class="ep-view-ph" alt="" src="${esc(S.photoUrl[uid])}">` : `<div class="ep-view-ph none">👤</div>`}
          <div><h3>${esc(e.full_name || realName(p) || p.email)}</h3><div class="sub muted">${esc(p.email || '')} · ${esc(p.role || '')}</div>
          <div style="margin-top:6px">${epDone(uid) ? '<span class="badge b-paid">माहिती पूर्ण ✔</span>' : '<span class="badge b-rejected">माहिती अपूर्ण</span>'}</div></div></div>
        <dl class="detail-grid">
          ${row('जन्मतारीख / DOB', e.dob ? fmtDate(e.dob) : '')}${row('मोबाईल', e.mobile)}${row('दुसरा मोबाईल', e.alt_mobile)}${row('ईमेल', e.email)}
          ${row('ब्लड ग्रुप', e.blood_group)}${row('PAN', e.pan_no)}${row('आधार', e.aadhaar_no ? String(e.aadhaar_no).replace(/(\d{4})(?=\d)/g, '$1 ') : '')}
          ${row('जॉइनिंग तारीख', e.joining_date ? fmtDate(e.joining_date) : '')}${row('कामाचं ऑफिस', p.work_location)}${row('पत्ता', e.address)}
          ${row('इमर्जन्सी संपर्क', e.emergency_name ? `${e.emergency_name} (${e.emergency_relation || ''}) · ${e.emergency_mobile || ''}` : '')}
        </dl>
        <div class="ep-docs"><b>कागदपत्रं:</b> ${doc('pan_doc_path', 'PAN')} ${doc('aadhaar_doc_path', 'आधार पुढची बाजू')} ${doc('aadhaar_back_path', 'आधार मागची बाजू')} ${doc('photo_path', 'फोटो')}</div>
        ${actions || ''}
      </div>`;
  }
  function epViewModal(uid) {
    const e = epOf(uid) || {}, p = S.profiles[uid] || {};
    modal(`${e.full_name || realName(p) || p.email} · माहिती`, epViewHTML(uid, `<div class="form-actions"><button class="btn btn-ghost" type="button" data-close>Close</button>${isAdmin() ? '<button class="btn btn-gold" type="button" data-vedit>✍️ माहिती बदला</button>' : ''}</div>`), (w, close) => {
      $$('[data-vdoc]', w).forEach(b => b.onclick = () => openDoc(b.dataset.vdoc));
      const ve = $('[data-vedit]', w); if (ve) ve.onclick = () => { close(); epEditModal(uid); };
    });
  }
  function adminProfiles() {
    setTitle('Team details / कर्मचारी माहिती', 'कोणी माहिती पूर्ण केली ते पाहा · आठवण पाठवा');
    const ppl = activePeople();
    const pend = ppl.filter(p => !epDone(p.id));
    $('#view').innerHTML = `<div class="card my-ep"><div><b>माझी स्वतःची माहिती</b><div class="sub muted">${epDone(S.me.id) ? '✔ तुमची माहिती पूर्ण आहे' : 'तुमची माहिती, फोटो, PAN आणि आधार अजून भरायचे आहेत'}</div></div><div class="actions">${epOf(S.me.id) ? '<button class="btn btn-ghost" id="myEpView">👁 माझी माहिती पाहा</button>' : ''}<button class="btn btn-gold" id="myEpBtn">✍️ माझी माहिती भरा</button></div></div>
      ${epRequestsHTML()}
      <div class="kpis">${kpi('Complete / पूर्ण', ppl.length - pend.length, `of ${ppl.length}`, 'green')}${kpi('Pending / बाकी', pend.length, 'हजेरी, रजा, खर्च बंद', 'red')}</div>
      <div class="card"><div class="card-head"><h3>Employees / कर्मचारी</h3>${pend.length ? `<button class="btn btn-gold btn-sm" id="epRemindAll">🔔 Remind all pending (${pend.length})</button>` : ''}</div>
      <div class="table-wrap"><table><thead><tr><th>Name</th><th>Mobile / Email</th><th>PAN</th><th>Aadhaar</th><th>Blood</th><th>Emergency contact</th><th>Status</th><th></th></tr></thead><tbody>
      ${ppl.map(p => { const e = epOf(p.id) || {}; return `<tr class="ep-row" data-epview="${p.id}"><td><div class="name-cell">${avatarHTML(p.id, 'sm')}<div><b class="ep-link">${esc(e.full_name || realName(p) || p.email)}</b>${p.role === 'admin' ? ' <span class="badge b-type">Admin</span>' : ''}${e.dob ? `<div class="sub">DOB ${esc(fmtDate(e.dob))}</div>` : ''}${e.joining_date ? `<div class="sub">Joined ${esc(fmtDate(e.joining_date))}</div>` : ''}${p.work_location ? `<div class="sub">🏢 ${esc(p.work_location)}</div>` : ''}${e.address ? `<div class="sub" style="max-width:220px">${esc(e.address)}</div>` : ''}</div></div></td>
        <td>${esc(e.mobile || '—')}${e.alt_mobile ? `<div class="sub">${esc(e.alt_mobile)}</div>` : ''}${e.email ? `<div class="sub">${esc(e.email)}</div>` : ''}</td>
        <td>${esc(e.pan_no || '—')} ${e.pan_doc_path ? `<button class="btn btn-ghost btn-sm" data-epdoc="${esc(e.pan_doc_path)}">📄</button>` : ''}</td>
        <td>${esc(e.aadhaar_no ? String(e.aadhaar_no).replace(/(\d{4})(?=\d)/g, '$1 ') : '—')} ${e.aadhaar_doc_path ? `<button class="btn btn-ghost btn-sm" data-epdoc="${esc(e.aadhaar_doc_path)}" title="Front">📄</button>` : ''}${e.aadhaar_back_path ? `<button class="btn btn-ghost btn-sm" data-epdoc="${esc(e.aadhaar_back_path)}" title="Back">📄</button>` : ''}</td>
        <td>${esc(e.blood_group || '—')}</td>
        <td>${e.emergency_name ? `${esc(e.emergency_name)} (${esc(e.emergency_relation || '')})<div class="sub">${esc(e.emergency_mobile || '')}</div>` : '—'}</td>
        <td>${epDone(p.id) ? '<span class="badge b-paid">Complete</span>' : '<span class="badge b-rejected">Pending</span>'}</td>
        <td>${epDone(p.id) ? '' : `<button class="btn btn-ghost btn-sm" data-epremind="${p.id}">🔔 Remind</button> `}<button class="btn btn-dark btn-sm" data-epview="${p.id}">Open</button></td></tr>`; }).join('') || emptyRow(8, 'No employees')}</tbody></table></div></div>`;
    const remind = async (ids, btn) => busy(btn, async () => {
      const { data, error } = await S.sb.rpc('profile_remind', { p_users: ids });
      if (error) return fail(error);
      toast(`${data || ids.length} जणांना आठवण पाठवली 🔔`, 'ok');
    });
    const ra = $('#epRemindAll'); if (ra) ra.onclick = () => remind(pend.map(p => p.id), ra);
    $('#myEpBtn').onclick = () => epEditModal(S.me.id);
    const mv = $('#myEpView'); if (mv) mv.onclick = () => epViewModal(S.me.id);
    $('#view').onclick = e => {
      const eo = e.target.closest('[data-epok]'); if (eo) return decideEpChange(+eo.dataset.epok, true, eo);
      const en = e.target.closest('[data-epno]'); if (en) return decideEpChange(+en.dataset.epno, false, en);
      const vd = e.target.closest('[data-vdoc]'); if (vd) return openDoc(vd.dataset.vdoc);
      const r = e.target.closest('[data-epremind]'); if (r) return remind([r.dataset.epremind], r);
      const d = e.target.closest('[data-epdoc]'); if (d) return openDoc(d.dataset.epdoc);
      const o = e.target.closest('[data-epview]'); if (o) epViewModal(o.dataset.epview);
    };
  }


  // =====================================================================
  //  WORK REPORT / कामांचा रिपोर्ट: everyone sees the day's site work, Pending first
  // =====================================================================
  async function viewWork() {
    setTitle('Outdoor work report / बाहेरच्या कामांचा रिपोर्ट', 'बाहेरची कामं: कोणी टाकली, कोणी सांगितली, झाली की पेंडिंग');
    let day = today();
    const draw = async () => {
      const { data, error } = await S.sb.rpc('team_work', { p_date: day });
      if (error) { $('#view').innerHTML = `<div class="card"><p class="muted">${esc(/team_work/.test(error.message || '') ? 'Run team-today.sql in Supabase first.' : error.message)}</p></div>`; return; }
      const items = data || [];
      const pend = items.filter(i => i.status === 'pending'), done = items.filter(i => i.status === 'done'), open = items.filter(i => !i.status);
      const row = i => `<tr><td><b>${esc(i.task)}</b></td><td>${esc(personName(i.user_id))}</td><td>${esc(i.assigned_by || '—')}</td>
        <td>${esc(placeText(i.place_mode, i.place_name))}</td><td>${timeLabel(i.at)}${i.status_at ? `<div class="sub">status ${timeLabel(i.status_at)}</div>` : ''}</td>
        <td>${i.photo_path ? `<button class="btn btn-ghost btn-sm" data-attphoto="${esc(i.photo_path)}">📷</button>` : ''}</td></tr>`;
      const head = '<thead><tr><th>Work / काम</th><th>Done by / कोणाकडे</th><th>Given by / कोणी सांगितलं</th><th>Place</th><th>Time</th><th></th></tr></thead>';
      const sec = (title, list, cls, emptyText) => `<div class="card ${cls}"><div class="card-head"><h3>${title} (${list.length})</h3></div>
        <div class="table-wrap"><table>${head}<tbody>${list.map(row).join('') || emptyRow(6, emptyText)}</tbody></table></div></div>`;
      $('#view').innerHTML = `<div class="card"><div class="card-head"><h3>${esc(fmtDate(day))}</h3><div class="filters"><input class="input" type="date" id="wDay" value="${day}" max="${today()}"></div></div>
          <div class="kpis">${kpi('Pending / पेंडिंग', pend.length, '', 'red')}${kpi('Done / झालं', done.length, '', 'green')}${kpi('At site now / चालू', open.length, 'status अजून नाही', 'blue')}</div></div>
        ${sec('⏳ Pending / पेंडिंग कामं', pend, 'wr-pend', 'पेंडिंग काम नाही')}
        ${open.length ? sec('🚶 At site, status not given yet / चालू कामं', open, '', '') : ''}
        ${sec('✅ Done / झालेली कामं', done, 'wr-done', 'अजून झालेलं काम नाही')}`;
      $('#wDay').addEventListener('input', e => { day = e.target.value || today(); draw(); });
      $('#view').onclick = e => { const ph = e.target.closest('[data-attphoto]'); if (ph) openBill(ph.dataset.attphoto); };
    };
    await draw();
  }

  // ---------- shell ----------
  function navItems() {
    if (isAdmin()) return [
      ['Overview', null],
      ['dashboard', 'Dashboard', 'dash'],
      ['attendance', 'Attendance / हजेरी', 'clock'],
      ['stationery', 'Stationery / स्टेशनरी', 'list'],
      ['assets', 'Company Assets / वस्तू', 'team'],
      ['work', 'Outdoor work report / बाहेरच्या कामांचा रिपोर्ट', 'report'],
      ['notices', 'Notice board / सूचना', 'list', 'notices'],
      ['gallery', 'Gallery / फोटो', 'list'],
      ['partners', 'Partners / पार्टनर्स', 'report'],
      ['calendar', 'Team calendar / कॅलेंडर', 'clock'],
      ['salary', 'Salary / पगार', 'income'],
      ['profile', 'Team details / कर्मचारी माहिती', 'team'],
      ['Office Expenses', null],
      ['income', 'Income / उत्पन्न', 'income'],
      ['approvals', 'Approvals / मंजुरी', 'check', 'approvals'],
      ['payments', 'Payments / पैसे देणे', 'income', 'payments'],
      ['expenses', 'All Expenses', 'list'],
      ['new-expense', 'Add Expense', 'add'],
      ['Admin', null],
      ['reports', 'Reports', 'report'],
      ['team', 'Team', 'team']
    ];
    return [
      ['Overview', null],
      ['dashboard', 'Dashboard', 'dash'],
      ['attendance', 'Attendance / हजेरी', 'clock'],
      ['stationery', 'Stationery / स्टेशनरी', 'list'],
      ['assets', 'Company Assets / वस्तू', 'team'],
      ['profile', 'My details / माझी माहिती', 'team'],
      ['work', 'Outdoor work report / बाहेरच्या कामांचा रिपोर्ट', 'report'],
      ['notices', 'Notice board / सूचना', 'list', 'notices'],
      ['gallery', 'Gallery / फोटो', 'list'],
      ['partners', 'Partners / पार्टनर्स', 'report'],
      ['calendar', 'Team calendar / कॅलेंडर', 'clock'],
      ['salary', 'My Salary / माझा पगार', 'income'],
      ['Expenses', null],
      ['new-expense', 'Add Expense / खर्च टाका', 'add'],
      ['expenses', 'My Expenses', 'list']
    ];
  }

  function renderShell() {
    const nav = navItems().map(it => it[1] === null
      ? `<div class="nav-label">${esc(it[0])}</div>`
      : `<a href="#${it[0]}" data-r="${it[0]}">${icon(it[2])}<span>${esc(it[1])}</span>${it[3] ? `<span class="count" data-badge="${it[3]}" hidden></span>` : ''}</a>`
    ).join('');
    $('#root').innerHTML = `
      <div class="app" id="app">
        <aside class="sidebar">
          <div class="side-brand">${logoHTML()}<div><div class="name">${esc(C.APP_NAME || C.BRAND)}</div><div class="tag">${esc(C.BRAND)}</div></div></div>
          <nav class="nav">${nav}</nav>
          <div class="userbox">
            <div class="who">${avatarHTML(S.me.id)}
              <div><div class="uname">${esc(realName(S.me) || S.me.email)}</div><div class="urole">${esc(S.me.role)}</div></div></div>
            <div class="links"><button id="pwBtn">Password</button><button id="logoutBtn">Logout</button></div>
          </div>
        </aside>
        <div class="overlay" id="overlay"></div>
        <main class="main">
          <header class="topbar">
            <button class="menu-btn" id="menuBtn" aria-label="Menu">${icon('menu')}</button>
            <div><h1 id="pageTitle"></h1><div class="sub" id="pageSub"></div></div>
            <div class="right"><button class="btn btn-ghost btn-sm bell" id="bellBtn" title="Notifications">🔔<span class="count" id="bellCount" hidden></span></button><button class="btn btn-ghost btn-sm" id="refreshBtn" title="Refresh">${icon('refresh').replace('<svg', '<svg width="16" height="16"')}<span class="t">Refresh</span></button></div>
          </header>
          <section class="view" id="view"></section>
        </main>
        <nav class="tabbar" id="tabbar">
          <a href="#dashboard" data-t="dashboard" class="tab-sq tab-home"><span>🏠</span>Home</a>
          <a href="#${isAdmin() ? 'expenses' : 'new-expense'}" data-t="${isAdmin() ? 'expenses' : 'new-expense'}" class="tab-sq tab-exp"><span>💵</span>Expenses</a>
          <a href="#attendance" data-t="attendance" class="tab-round tab-in"><span>🕘</span>Check In</a>
          <a href="#gallery" data-t="gallery" class="tab-sq tab-not"><span>📸</span>Gallery</a>
          <button type="button" id="tabMenu" class="tab-sq tab-more"><span>☰</span>More</button>
        </nav>
      </div>`;
    fixLogos();
    if (window.soBotMount) window.soBotMount({ admin: isAdmin(), first: (realName(S.me) || '').split(' ')[0] });
    $('#menuBtn').onclick = () => $('#app').classList.add('drawer-open');
    $('#tabMenu').onclick = () => $('#app').classList.add('drawer-open');
    $('#tabbar .tab-in').addEventListener('click', e => { if (e.currentTarget.classList.contains('tab-done')) { e.preventDefault(); e.stopPropagation(); return; } setTimeout(() => {
      const r0 = attRow(S.me.id, today()), want = r0 && r0.check_in ? (r0.check_out ? null : 'out') : 'in';
      const b = want && $(`#view [data-punch="${want}"]`); if (b) b.click();
    }, 350); });
    $('#overlay').onclick = closeDrawer;
    $('#logoutBtn').onclick = () => { if (window.soBotUnmount) window.soBotUnmount(); S.sb.auth.signOut(); };
    $('#pwBtn').onclick = () => changePassword(false);
    $('#refreshBtn').onclick = e => busy(e.currentTarget, async () => { if (await newVersion()) return; await refresh(); });
    $('#bellBtn').onclick = openNotes;
    $('#view').innerHTML = '<div class="boot" style="min-height:40vh"><div class="spinner"></div></div>';
  }
  function closeDrawer() { const a = $('#app'); if (a) a.classList.remove('drawer-open'); }

  function openNotes() {
    const list = S.notes;
    modal('Notifications / सूचना', list.length ? `<ul class="mini-list notes">${list.map(n => `<li class="${n.read_at ? '' : 'unread'}"><div><b>${esc(n.title)}</b>${n.body ? `<div class="sub muted">${esc(n.body)}</div>` : ''}<div class="sub">${esc(fmtDateTime(n.created_at))}</div></div>${n.link ? `<a class="btn btn-ghost btn-sm" href="${esc(n.link)}" data-close>Open</a>` : ''}</li>`).join('')}</ul>` : '<p class="muted">No notifications yet.</p>');
    const unread = list.filter(n => !n.read_at).map(n => n.id);
    if (unread.length) S.sb.from('notifications').update({ read_at: new Date().toISOString() }).in('id', unread)
      .then(() => { list.forEach(n => { if (!n.read_at) n.read_at = new Date().toISOString(); }); updateBadges(); }, () => {});
  }

  function updateBadges() {
    const nbb = $('[data-badge="notices"]'); if (nbb) { const k = unreadNotices().length; nbb.textContent = k; nbb.hidden = !k; }
    const bc = $('#bellCount');
    if (bc) { const k = S.notes.filter(n => !n.read_at).length; bc.textContent = k; bc.hidden = !k; }
    const pe = $('[data-badge="payments"]');
    if (pe) { const k = S.expenses.filter(e => e.status === 'approved' && !e.pay_status).length; pe.textContent = k; pe.hidden = !k; }
    const el = $('[data-badge="approvals"]');
    if (!el) return;
    const n = S.expenses.filter(e => e.status === 'pending').length;
    el.textContent = n; el.hidden = !n;
  }

  function setTitle(t, sub = '') { $('#pageTitle').textContent = t; $('#pageSub').textContent = sub; document.title = `${t} · ${C.APP_NAME || C.BRAND}`; }

  function route() {
    if (!S.me || !$('#view')) return;
    const h = (location.hash || '#dashboard').slice(1);
    const routes = { partners: viewPartners, gallery: viewGallery, dashboard: viewDashboard, attendance: viewAttendance, stationery: viewStationery, assets: viewAssets, salary: viewSalary, calendar: viewCalendar, notices: viewNotices, profile: viewProfile, work: viewWork, 'new-expense': viewNewExpense, expenses: viewExpenses };
    if (isAdmin()) Object.assign(routes, { payments: viewPayments, income: viewIncome, approvals: viewApprovals, reports: viewReports, team: viewTeam });
    const key = routes[h] ? h : 'dashboard';
    $$('.nav a').forEach(a => a.classList.toggle('active', a.dataset.r === key));
    $$('.tabbar a').forEach(a => a.classList.toggle('active', a.dataset.t === key));
    // centre button: Check In before check-in, Check Out after
    tabInLabel();
    closeDrawer();
    $('#view').onclick = null;
    window.scrollTo(0, 0);
    const ua = $('.userbox .avatar'); if (ua) ua.outerHTML = avatarHTML(S.me.id);
    if (needsProfile()) { setTitle('My details / माझी माहिती'); $('#view').innerHTML = ''; profileFirst(); return; }
    profileFirst();
    routes[key]();
    applyGate(key);
  }

  // ---------- shared UI pieces ----------
  const statusBadge = s => `<span class="badge b-${esc(s)}">${esc(s[0].toUpperCase() + s.slice(1))}</span>`;
  const kpi = (label, value, foot = '', cls = '', neg = false) =>
    `<div class="kpi ${cls}"><div class="label">${esc(label)}</div><div class="value ${neg ? 'neg' : ''}">${value}</div>${foot ? `<div class="foot">${foot}</div>` : ''}</div>`;
  const emptyRow = (cols, text) => `<tr><td colspan="${cols}"><div class="empty"><div class="icon">🗂️</div>${esc(text)}</div></td></tr>`;

  function paidOf(i) { return num(i.builder_paid_amount !== undefined && i.builder_paid_amount !== null ? i.builder_paid_amount : (i.builder_paid ? i.builder_share : 0)); }
  function incDone(i) { return num(i.builder_share) <= 0 || paidOf(i) >= num(i.builder_share); }
  function adminTotals(incomes = S.incomes, expenses = S.expenses) {
    const inc = incomes.filter(i => !i.is_cancelled);
    const approved = expenses.filter(e => e.status === 'approved');
    const pending = expenses.filter(e => e.status === 'pending');
    const office = sum(inc, 'office_share');
    const spent = sum(approved, 'amount');
    return {
      received: sum(inc, 'total_amount'),
      office, spent, balance: office - spent,
      builderTotal: sum(inc, 'builder_share'),
      builderDue: sum(inc, i => Math.max(0, num(i.builder_share) - paidOf(i))),
      builderDueCount: inc.filter(i => !incDone(i)).length,
      builderPaid: sum(inc, paidOf),
      pendingSum: sum(pending, 'amount'), pendingCount: pending.length,
      deals: inc.length
    };
  }

  // =====================================================================
  //  DASHBOARD
  // =====================================================================
  function viewDashboard() {
    isAdmin() ? adminDashboard() : memberDashboard();
    setTitle('Dashboard', `${C.BRAND} · ${C.TAGLINE}`);
    const askName = !realName(S.me) || !/\s/.test(realName(S.me)) ? `<div class="card gate"><h3>तुमचं पूर्ण नाव टाका</h3><p class="muted" style="margin:0 0 8px">ॲपमध्ये ईमेलऐवजी हे नाव दिसेल (पहिलं नाव आणि आडनाव).</p>
      <form class="form" id="nameForm"><div class="field"><input class="input" name="n" required placeholder="उदा. Rohidas Girange" value="${esc(realName(S.me))}"></div><div class="form-actions"><button class="btn btn-gold" type="submit">Save</button></div></form></div>` : '';
    $('#view').insertAdjacentHTML('afterbegin', askName + noticeBannerHTML() + dashTopHTML());
    const nf = $('#nameForm'); if (nf) nf.addEventListener('submit', ev => { ev.preventDefault(); busy(nf.querySelector('button'), async () => {
      const { error } = await S.sb.rpc('set_my_name', { p_name: nf.elements.n.value.trim() }); if (error) return fail(error);
      toast('नाव सेव्ह झालं ✔', 'ok'); await loadData(); renderShell(); route(); }); });
    $('#view').onclick = e => { const r = e.target.closest('[data-nbread]'); if (r) return busy(r, () => markNoticeRead(r.dataset.nbread)); punchClick(e); };
  }

  // ---------- home dashboard: greeting, four sections, what needs attention ----------
  // today's attendance for the whole team: Admin reads it from attendance, everyone else from team_today()
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-attgrp]');
    if (!t) { const ph = e.target.closest('.dash-att2 [data-attphoto]'); if (ph) { e.stopPropagation(); openBill(ph.dataset.attphoto); } return; }
    const box = t.closest('.dash-att2'), open = t.classList.contains('on');
    $$('.da-st', box).forEach(x => x.classList.remove('on')); $$('.da-list', box).forEach(x => { x.hidden = true; });
    if (!open) { t.classList.add('on'); const l = box.querySelector(`[data-attlist="${t.dataset.attgrp}"]`); if (l) l.hidden = false; }
  });
  // my own attendance row for today (phone dashboard, sits above the round Check In button)
  function myAttStripHTML() {
    if (S.attMissing) return '';
    const d = today(), r = attRow(S.me.id, d), me = S.me.id;
    const st = noAtt(me) ? '<span class="badge b-type">हजेरी लागू नाही</span>' : r ? attBadge(r.status) : isWeeklyOff(me, d) ? '<span class="badge b-type">Weekly off</span>' : '<span class="badge b-nobill">No entry</span>';
    const ev = r && r.check_in ? dayLog(me, d) : [];
    const det = ev.length ? logHTML(ev) : '<div class="muted">आज अजून हजेरीची नोंद नाही. खालच्या Check In बटणाने हजेरी लावा.</div>';
    return `<div class="my-strip"><div class="ms-card">
        <div class="ms-row ms-h"><span>Name</span><span>In</span><span>Out</span><span>Hours</span><span>Status</span></div>
        <div class="ms-row"><button type="button" class="ms-name" data-mystrip>${avatarHTML(me, 'xs')}<b>${esc((realName(S.me) || S.me.email).split(/\s+/)[0])}</b><i>▾</i></button>
          <span class="ms-in">${r ? timeLabel(r.check_in) : '—'}${r && isLate(r) ? '<em class="ms-late">Late</em>' : ''}</span><span>${r ? timeLabel(r.check_out) : '—'}</span><span>${hrsLabel(hoursOf(r))}</span><span>${st}</span></div></div>
      <div class="ms-det" hidden>${r && r.place_name ? `<div class="ms-place">📍 ${esc(placeText(r.work_mode, r.place_name))}${r.in_address ? ' · ' + esc(r.in_address) : ''}</div>` : ''}${r && r.check_out && r.out_address ? `<div class="ms-place">🏁 Out: ${esc(r.out_address)}</div>` : ''}${det}</div></div>`;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-mystrip]'); if (!b) return;
    const w = b.closest('.my-strip'), det = w.querySelector('.ms-det'); det.hidden = !det.hidden; w.classList.toggle('open', !det.hidden);
  });
  function teamAttCardHTML() {
    const admin = isAdmin(), d = today(), ppl = attPeople();
    const rows = ppl.map(p => ({ p, r: admin ? attRow(p.id, d) : (S.teamToday || []).find(x => x.user_id === p.id) }));
    const inn = rows.filter(x => x.r && x.r.check_in), late = inn.filter(x => isLate(x.r)), off = rows.filter(x => x.r && !x.r.check_in && x.r.status !== 'present');
    const out = inn.filter(x => x.r.work_mode && x.r.work_mode !== 'office');
    const gone = inn.filter(x => x.r.check_out).sort((a, b) => String(b.r.check_out).localeCompare(String(a.r.check_out)));
    const chips = (list, cls) => list.length ? `<div class="nchips">${list.map(x => `<span class="nchip ${cls}">${avatarHTML(x.p.id, 'xs')}${esc(realName(x.p) || x.p.email)}${cls === 'v' ? ` · <b>${x.wo ? '🗓 Weekly off / साप्ताहिक सुट्टी' : '🏖 ' + esc((ATT_STATUS[x.r && x.r.status] || 'रजा').split(' / ')[0]) + ' / रजा'}</b>` : cls === 'o' ? ` · Out ${timeLabel(x.r.check_out)} <span class="muted">(In ${timeLabel(x.r.check_in)})</span>` : x.r && x.r.check_in ? ` · ${timeLabel(x.r.check_in)}${x.r.check_out ? ` – Out ${timeLabel(x.r.check_out)}` : ''}` : ''}${x.r && x.r.check_in && x.r.place_name ? ` · ${esc(x.r.place_name)}` : ''}${x.r && x.r.att_photo_path ? ` <button class="nb-ph" data-attphoto="${esc(x.r.att_photo_path)}" title="Photo">📷</button>` : ''}</span>`).join('')}</div>` : '<span class="muted">—</span>';
    const wOff = rows.filter(x => !(x.r && x.r.check_in) && isWeeklyOff(x.p.id, d) && (!x.r || x.r.status === 'present'));
    const absent = rows.filter(x => (!x.r || (x.r.status === 'absent' && !x.r.check_in)) && !wOff.includes(x));
    const leaveOnly = off.filter(x => x.r.status !== 'absent');
    const pct = ppl.length ? Math.round(inn.length * 100 / ppl.length) : 0;
    const grp = [['g', 'हजर', 'Present', inn], ['a', 'उशिरा', 'Late', late], ['b', 'बाहेर', 'Outside', out], ['o', 'आउट केलं', 'Checked out', gone], ['v', 'रजा / सुट्टी', 'Leave / Weekly off', [...leaveOnly, ...wOff.map(x => ({ ...x, wo: true }))]], ['r', 'गैरहजर', 'Absent', absent]];
    return `<div class="dash-att2"><div class="card da-card"><div class="da-top">
        <div class="ring sm" style="--p:${pct}"><div><b>${inn.length}</b><span>/ ${ppl.length}</span></div></div>
        <div class="da-head"><h3>Today's attendance</h3><span class="muted">आजची हजेरी · ${pct}% हजर · नावं पाहायला आकड्यावर दाबा</span></div>
        <a class="da-enter" href="#attendance" title="Open attendance" aria-label="Open attendance"><span>⏎</span><small>Enter</small></a></div>
      <div class="da-stats">${grp.map(([c, mr, en, list]) => `<button type="button" class="da-st ${c}${list.length ? '' : ' zero'}" data-attgrp="${c}"><b>${list.length}</b><span>${mr}</span><small>${en}</small></button>`).join('')}</div></div>
      ${grp.map(([c, mr, en, list]) => `<div class="da-list" data-attlist="${c}" hidden><div class="da-lh">${mr} / ${en}</div>${chips(list, c)}</div>`).join('')}</div>`;
  }

  function dashTopHTML() {
    const admin = isAdmin(), d = today(), hr = +new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
    const hello = hr < 12 ? 'Good Morning' : hr < 17 ? 'Good Afternoon' : 'Good Evening';
    const openSt = S.stationery.filter(r => r.status === 'requested');
    const app = (href, ic, label, n = 0) => `<a class="app-ic" href="#${href}"><span class="ai">${ic}${n ? `<i>${n}</i>` : ''}</span><b>${label}</b></a>`;
    const tiles = `<div class="app-grid">
      ${app(admin ? 'expenses' : 'new-expense', '💵', 'Expenses')}
      ${app('attendance', '🕘', 'Attendance')}
      ${app('stationery', '✏️', 'Stationery', isPurchaser() ? openSt.length : 0)}
      ${app('assets', '💼', 'Assets')}
      ${app('work', '📋', 'Outdoor work')}
      ${app('notices', '📢', 'Notices', unreadNotices().length)}
      ${app('calendar', '📅', 'Calendar')}
      ${app(admin ? 'income' : 'salary', admin ? '💰' : '🧾', admin ? 'Income' : 'Salary')}</div>`;
    const hero = `<div class="dash-hero">${logoHTML()}<div style="min-width:0"><div class="dh-hello">${hello}, ${esc((realName(S.me) || '').split(/\s+/)[0] || 'there')}</div>
      <div class="dh-date">${esc(new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }))} · Office 10:00–7:00</div></div><a class="dh-me" href="#profile" title="My details">${avatarHTML(S.me.id, 'lg')}</a></div>`;
    const pill = (n, label, href, tone) => `<a class="pill pill-${tone}" href="${href}"><b>${n}</b><span>${esc(label)}</span></a>`;
    if (admin) {
      const ppl = attPeople();
      const rows = ppl.map(p => ({ p, r: attRow(p.id, d) }));
      const inn = rows.filter(x => x.r && x.r.check_in), late = inn.filter(x => isLate(x.r)), off = rows.filter(x => x.r && !x.r.check_in && x.r.status !== 'present'), none = rows.filter(x => !x.r);
      const out = inn.filter(x => x.r.work_mode && x.r.work_mode !== 'office');
      const pendExp = S.expenses.filter(e => e.status === 'pending'), toPay = S.expenses.filter(e => e.status === 'approved' && !e.pay_status);
      const pendLv = S.leaves.filter(l => l.status === 'pending');
      const chips = (list, cls) => list.length ? `<div class="nchips">${list.map(x => `<span class="nchip ${cls}">${esc(realName(x.p) || x.p.email)}${x.r && x.r.check_in ? ` · ${timeLabel(x.r.check_in)}` : ''}</span>`).join('')}</div>` : '<span class="muted">—</span>';
      const wOff = rows.filter(x => !(x.r && x.r.check_in) && isWeeklyOff(x.p.id, d) && (!x.r || x.r.status === 'present'));
      const absent = rows.filter(x => (!x.r || (x.r.status === 'absent' && !x.r.check_in)) && !wOff.includes(x));
      const leaveOnly = off.filter(x => x.r.status !== 'absent');
      const pct = ppl.length ? Math.round(inn.length * 100 / ppl.length) : 0;
      return `<div class="dash-first">${hero + tiles + teamAttCardHTML() + myAttStripHTML()}</div>
        <div class="dash-grid">
          <div class="card"><div class="card-head"><h3>Needs you / तुमच्याकडे बाकी</h3></div>
            <div class="pills">
              ${pill(pendExp.length, `Expenses to approve · ${inr(sum(pendExp, 'amount'))}`, '#approvals', 'amber')}
              ${pill(toPay.length, `To pay · ${inr(sum(toPay, 'amount'))}`, '#payments', 'brown')}
              ${pill(pendLv.filter(l => l.handover_status === 'accepted').length, `Leave to approve${pendLv.length ? ' · ' + pendLv.length + ' in process' : ''}${pendLv.some(l => l.is_late) ? ' · ' + pendLv.filter(l => l.is_late).length + ' late' : ''}`, '#attendance', 'violet')}
              ${pill(openSt.length, 'Stationery requests', '#stationery', 'green')}
              ${pill((S.epChanges || []).filter(x => x.status === 'pending').length, 'Details change requests / माहिती बदल', '#profile', 'violet')}
              ${pill(S.attendance.filter(r => r.out_review === 'pending').length, 'Out from another place / Out मंजुरी', '#attendance', 'amber')}
              ${pill((S.attFixes || []).filter(f => f.status === 'pending' && f.user_id !== S.me.id).length, 'Missed punch / वेळ दुरुस्ती', '#attendance', 'amber')}
              ${pill(S.leaves.filter(finalDue).length, 'Leave final approval / फायनल मंजुरी', '#attendance', 'violet')}
              ${pill(S.leaves.filter(reportDue).length, 'Handover reports pending / रिपोर्ट बाकी', '#attendance', 'amber')}
            </div></div>
        </div>`;
    }
    const cyc = cycleRange(0), sm = S.attMissing ? null : attSummary(S.me.id, cyc.from, cyc.to);
    const mine = S.expenses.filter(e => e.submitted_by === S.me.id);
    const toAccept = mine.filter(e => e.pay_status === 'paid'), pend = mine.filter(e => e.status === 'pending');
    const myLv = S.leaves.filter(l => l.user_id === S.me.id && l.status === 'pending');
    const myAs = S.assets.filter(a => a.holder_user === S.me.id && a.status === 'active');
    const mySt = S.stationery.filter(r => r.requested_by === S.me.id && r.status === 'requested');
    return `<div class="dash-first">${hero + tiles + (S.attMissing ? '' : teamAttCardHTML()) + myAttStripHTML()}</div>` + (S.attMissing ? '' : myTodayCard()) + `
      ${toAccept.length ? `<div class="notice att-strip">💰 ${toAccept.length} खर्चाचे पैसे दिले आहेत (${inr(sum(toAccept, 'amount'))}). <a href="#expenses">मिळाले असतील तर Accept करा →</a></div>` : ''}
      <div class="card"><div class="card-head"><h3>My summary / माझं</h3><span class="hint">Pay cycle ${esc(cyc.label)}</span></div>
        <div class="pills">
          ${sm ? pill(sm.present, 'Days present', '#attendance', 'green') + pill(sm.late, 'Late marks', '#attendance', 'amber') + pill(sm.paid + sm.unpaid, 'Leave taken', '#attendance', 'violet') : ''}
          ${pill(pend.length, 'Expenses waiting', '#expenses', 'brown')}
          ${pill(myLv.length, 'Leave waiting', '#attendance', 'violet')}
          ${pill(S.leaves.filter(l => l.alternate_user === S.me.id && l.status === 'pending' && l.handover_status === 'waiting').length, 'Handover for me / माझ्याकडे काम', '#attendance', 'amber')}
          ${pill(S.leaves.filter(l => l.alternate_user === S.me.id && l.handover_status === 'accepted' && ['pending', 'approved'].includes(l.status) && !l.final_approved_at && !l.report_at && !reportDue(l)).length, 'Accepted handovers / स्वीकारलेली कामं', '#attendance', 'violet')}
          ${pill(S.leaves.filter(l => l.alternate_user === S.me.id && reportDue(l)).length, 'Handover report due / रिपोर्ट द्यायचा', '#attendance', 'red')}
          ${pill(S.leaves.filter(l => l.user_id === S.me.id && confirmDue(l)).length, 'Confirm work status / status confirm करा', '#attendance', 'red')}
          ${pill(myAs.length, 'Assets with me', '#assets', 'blue')}
          ${pill(mySt.length, 'Stationery asked', '#stationery', 'green')}
        </div></div>`;
  }

  function adminDashboard() {
    setTitle('Dashboard', 'Office money at a glance · ऑफिसचा हिशोब');
    const t = adminTotals();
    const m = today().slice(0, 7);
    const tm = adminTotals(S.incomes.filter(i => monthKey(i.entry_date) === m), S.expenses.filter(e => monthKey(e.expense_date) === m));

    // last 6 months chart
    const months = [];
    const d = new Date(); d.setDate(1);
    for (let k = 5; k >= 0; k--) { const x = new Date(d.getFullYear(), d.getMonth() - k, 1); months.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`); }
    const series = months.map(mo => ({
      mo,
      inc: sum(S.incomes.filter(i => !i.is_cancelled && monthKey(i.entry_date) === mo), 'office_share'),
      exp: sum(S.expenses.filter(e => e.status === 'approved' && monthKey(e.expense_date) === mo), 'amount')
    }));
    const max = Math.max(1, ...series.map(s => Math.max(s.inc, s.exp)));

    const pending = S.expenses.filter(e => e.status === 'pending').slice(0, 6);
    const dues = S.incomes.filter(i => !i.is_cancelled && !incDone(i)).slice(0, 6);

    $('#view').innerHTML = `
      <div class="kpis">
        ${kpi('Balance / शिल्लक', inr(t.balance), 'Office income − approved expenses', 'hero', t.balance < 0)}
        ${kpi('Office income', inr(t.office), `${t.deals} deals · received ${inr(t.received)}`, 'green')}
        ${kpi('Approved expenses', inr(t.spent), 'Only approved are deducted', 'red')}
        ${kpi('Builder payable', inr(t.builderDue), `${t.builderDueCount} pending payments`, 'blue')}
        ${kpi('Pending approval', inr(t.pendingSum), `${t.pendingCount} expense(s) waiting`, 'amber')}
      </div>
      <div class="kpis">
        ${kpi('This month · income', inr(tm.office), monthLabel(m))}
        ${kpi('This month · expenses', inr(tm.spent), monthLabel(m))}
        ${kpi('This month · net', inr(tm.balance), monthLabel(m), '', tm.balance < 0)}
      </div>
      <div class="card">
        <div class="card-head"><h3>Last 6 months</h3>
          <div class="legend"><span><i style="background:var(--gold)"></i>Office income</span><span><i style="background:var(--brown-700)"></i>Approved expenses</span></div></div>
        <div class="chart">${series.map(s => `<div class="col"><div class="bars">
            <div class="bar inc" style="height:${(s.inc / max) * 100}%" title="Income ${inr(s.inc)}"></div>
            <div class="bar exp" style="height:${(s.exp / max) * 100}%" title="Expenses ${inr(s.exp)}"></div></div></div>`).join('')}</div>
        <div class="chart-x">${series.map(s => `<span>${esc(monthLabel(s.mo))}</span>`).join('')}</div>
      </div>
      <div class="grid-2">
        <div class="card">
          <div class="card-head"><h3>Waiting for approval</h3><a class="btn btn-ghost btn-sm" href="#approvals">Open approvals</a></div>
          ${pending.length ? `<ul class="mini-list">${pending.map(e => `<li><div><b>${esc(personName(e.submitted_by))}</b> · ${esc(e.category)}<div class="sub muted">${esc(fmtDate(e.expense_date))} · ${esc(e.description)}</div></div><div class="amt">${inr(e.amount)}</div></li>`).join('')}</ul>`
            : '<div class="empty">No pending expenses 🎉</div>'}
        </div>
        <div class="card">
          <div class="card-head"><h3>To pay builder</h3><a class="btn btn-ghost btn-sm" href="#income">Open income</a></div>
          ${dues.length ? `<ul class="mini-list">${dues.map(i => `<li><div><b>${esc(i.client_name)}</b><div class="sub muted">${esc(fmtDate(i.entry_date))} · ${esc(dealLabel(i.deal_type))}${i.project ? ' · ' + esc(i.project) : ''}</div></div><div class="amt">${inr(i.builder_share)}</div></li>`).join('')}</ul>`
            : '<div class="empty">Nothing due to builders</div>'}
        </div>
      </div>`;
  }

  function memberDashboard() {
    setTitle('Dashboard', `Welcome, ${realName(S.me)}`);
    const mine = S.expenses.filter(e => e.submitted_by === S.me.id);
    const by = s => mine.filter(e => e.status === s);
    $('#view').innerHTML = `
      <div class="kpis">
        ${kpi('Total submitted', inr(sum(mine, 'amount')), `${mine.length} entries`, 'hero')}
        ${kpi('Approved', inr(sum(by('approved'), 'amount')), `${by('approved').length} entries`, 'green')}
        ${kpi('Pending', inr(sum(by('pending'), 'amount')), `${by('pending').length} entries`, 'amber')}
        ${kpi('Rejected', inr(sum(by('rejected'), 'amount')), `${by('rejected').length} entries`, 'red')}
      </div>
      <div class="card">
        <div class="card-head"><h3>My recent expenses</h3><a class="btn btn-gold btn-sm" href="#new-expense">+ Add expense</a></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Date</th><th>Category</th><th>Description</th><th class="num">Amount</th><th>Status</th></tr></thead>
          <tbody>${mine.slice(0, 10).map(e => `<tr><td>${esc(fmtDate(e.expense_date))}</td><td>${esc(e.category)}</td>
            <td>${esc(e.description)}${e.status === 'rejected' && e.reject_reason ? `<div class="reason">Reason: ${esc(e.reject_reason)}</div>` : ''}</td>
            <td class="num">${inr(e.amount)}</td><td>${statusBadge(e.status)}</td></tr>`).join('') || emptyRow(5, 'No expenses yet. Click “Add expense”.')}</tbody>
        </table></div>
      </div>`;
  }

  // =====================================================================
  //  INCOME (admin)
  // =====================================================================
  function viewIncome() {
    setTitle('Income / उत्पन्न', 'Agreement receipts, office share & builder payable');
    const t = adminTotals();
    const dealOpts = Object.entries(DEAL).map(([k, v]) => `<option value="${k}">${esc(v.label)}${v.office != null ? ` — office ${inr(v.office)}` : ''}</option>`).join('');
    $('#view').innerHTML = `
      <div class="grid-2" style="margin-bottom:20px">
        <div class="card">
          <div class="card-head"><h3>New entry / नवीन नोंद</h3></div>
          <form id="incForm" class="form" autocomplete="off">
            <div class="field full"><label>Type <span class="mr">/ प्रकार</span></label><select class="input" name="deal_type" required>${dealOpts}</select></div>
            <div class="field full" id="incOther" hidden><label>Kind of work / कामाचा प्रकार</label><input class="input" name="work_type" placeholder="e.g. Rent agreement, MHADA form, NOC"></div>
            <div class="field"><label>Client name <span class="mr">/ ग्राहक</span></label><input class="input" name="client_name" required></div>
            <div class="field"><label>Project</label><input class="input" name="project" placeholder="e.g. project name"></div>
            <div class="field"><label>Flat / Unit no.</label><input class="input" name="flat_no"></div>
            <div class="field"><label>Amount (₹) <span class="mr">/ रक्कम</span></label><input class="input" type="number" name="total_amount" min="1" step="0.01" required inputmode="decimal"></div>
            <div class="field full"><label>Notes</label><input class="input" name="notes" placeholder="Optional"></div>
            <div class="field"><label>Total income (₹) <span class="mr">/ आपलं उत्पन्न</span></label><input class="input" type="number" name="office_share" min="0" step="0.01" required inputmode="decimal"></div>
            <div class="field"><label>Builder share (₹) <span class="mr">/ बिल्डरचा हिस्सा</span></label><div class="input calc-box" id="calcBuilder">₹0</div></div>
            <div class="field full"><label>Builder share paid? / बिल्डरला दिले का?</label><div class="seg">
              <label><input type="radio" name="bp" value="no" checked> नाही</label><label><input type="radio" name="bp" value="full"> हो, पूर्ण</label><label><input type="radio" name="bp" value="part"> थोडे</label></div></div>
            <div class="field" id="incPaidBox" hidden><label>Paid to builder (₹) / किती दिले</label><input class="input" type="number" name="paid_amount" min="0" step="0.01" inputmode="decimal"></div>
            <div class="field" id="incPaidOn" hidden><label>Paid on / कधी</label><input class="input" type="date" name="paid_on" value="${today()}" max="${today()}"></div>
            <div class="field full"><label>Status</label><div id="incStatusBox"></div></div>
            <div class="field"><label>Date</label><input class="input" type="date" name="entry_date" value="${today()}" max="${today()}" required></div>
            <div class="form-actions"><button class="btn btn-gold" type="submit">Save / सेव्ह करा</button></div>
          </form>
        </div>
        <div class="stack">
          ${kpi('आपल्याकडे (Office income)', inr(t.office), `${t.deals} entries`, 'green')}
          ${kpi('Builder share', inr(t.builderTotal), `paid ${inr(t.builderPaid)} · pending ${inr(t.builderDue)}`, 'blue')}
          ${kpi('Total (दोन्ही मिळून)', inr(t.received), 'आपलं + बिल्डरचं', '')}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>All receipts</h3>
          <div class="filters">
            <select class="input" id="incStatus"><option value="all">All</option><option value="due">Pending</option><option value="paid">Complete</option><option value="cancelled">Cancelled</option></select>
            <input class="input" type="month" id="incMonth" title="Month">
            <input class="input" type="search" id="incSearch" placeholder="Search client / project">
          </div></div>
        <div class="table-wrap" id="incTable"></div>
      </div>`;

    const f = $('#incForm');
    const bpv = () => (f.querySelector('[name=bp]:checked') || {}).value || 'no';
    const calc = () => {
      const type = f.elements.deal_type.value;
      $('#incOther').hidden = type !== 'other';
      const fixed = DEAL[type] && DEAL[type].office;
      f.elements.office_share.readOnly = fixed != null;
      if (fixed != null) f.elements.office_share.value = fixed;
      const total = num(f.elements.total_amount.value), off = num(f.elements.office_share.value);
      const b = total ? total - off : 0;
      const el = $('#calcBuilder');
      el.textContent = inr(b);
      el.classList.toggle('neg', b < 0);
      $('#incPaidBox').hidden = bpv() !== 'part'; $('#incPaidOn').hidden = bpv() === 'no';
      const paid = bpv() === 'full' ? b : bpv() === 'part' ? num(f.elements.paid_amount.value) : 0;
      $('#incStatusBox').innerHTML = b <= 0 ? '<span class="badge b-paid">Complete</span> <span class="muted">बिल्डरला द्यायचे नाहीत</span>'
        : paid >= b ? '<span class="badge b-paid">Complete</span> <span class="muted">बिल्डरला पूर्ण दिले</span>'
        : `<span class="badge b-due">Pending</span> <span class="muted">${inr(paid)} दिले · ${inr(b - paid)} बाकी</span>`;
    };
    ['input', 'change'].forEach(ev => f.addEventListener(ev, calc));
    calc();

    f.addEventListener('submit', e => {
      e.preventDefault();
      const total = num(f.elements.total_amount.value), off = num(f.elements.office_share.value);
      if (off > total) return toast('Our income cannot be more than the amount / आपलं उत्पन्न रकमेपेक्षा जास्त नको', 'err');
      if (f.elements.deal_type.value === 'other' && !f.elements.work_type.value.trim()) return toast('Write the kind of work / कामाचा प्रकार लिहा', 'err');
      const share = total - off, paid = bpv() === 'full' ? share : bpv() === 'part' ? num(f.elements.paid_amount.value) : 0;
      if (paid > share) return toast('Paid to builder is more than the builder share', 'err');
      busy(f.querySelector('button[type=submit]'), async () => {
        const row = {
          entry_date: f.elements.entry_date.value, client_name: f.elements.client_name.value.trim(), project: f.elements.project.value.trim() || null,
          flat_no: f.elements.flat_no.value.trim() || null, deal_type: f.elements.deal_type.value, total_amount: total, office_share: off,
          work_type: f.elements.deal_type.value === 'other' ? f.elements.work_type.value.trim() : null,
          builder_paid_amount: paid, builder_paid_on: paid > 0 ? (f.elements.paid_on.value || today()) : null,
          notes: f.elements.notes.value.trim() || null
        };
        const { error } = await S.sb.from('incomes').insert(row);
        if (error) return fail(error);
        toast('Receipt saved', 'ok');
        await refresh();
      });
    });

    const draw = () => {
      const st = $('#incStatus').value, mo = $('#incMonth').value, q = $('#incSearch').value.trim().toLowerCase();
      const rows = S.incomes.filter(i => {
        if (st === 'due' && (i.is_cancelled || incDone(i))) return false;
        if (st === 'paid' && (i.is_cancelled || !incDone(i))) return false;
        if (st === 'cancelled' && !i.is_cancelled) return false;
        if (mo && monthKey(i.entry_date) !== mo) return false;
        if (q && !`${i.client_name} ${i.project || ''} ${i.flat_no || ''}`.toLowerCase().includes(q)) return false;
        return true;
      });
      const live = rows.filter(i => !i.is_cancelled);
      $('#incTable').innerHTML = `<table>
        <thead><tr><th>Date</th><th>Client / Project</th><th>Type</th><th class="num">Amount</th><th class="num">Our income</th><th class="num">Builder share</th><th class="num">Paid to builder</th><th>Status</th><th></th></tr></thead>
        <tbody>${rows.map(i => `<tr class="${i.is_cancelled ? 'cancelled' : ''}">
          <td>${esc(fmtDate(i.entry_date))}</td>
          <td><b>${esc(i.client_name)}</b><div class="sub">${esc([i.project, i.flat_no].filter(Boolean).join(' · '))}${i.notes ? ' · ' + esc(i.notes) : ''}</div></td>
          <td><span class="badge b-type">${esc(dealLabel(i.deal_type))}</span>${i.work_type ? `<div class="sub">${esc(i.work_type)}</div>` : ''}</td>
          <td class="num">${inr(i.total_amount)}</td><td class="num">${inr(i.office_share)}</td><td class="num"><b>${inr(i.builder_share)}</b></td>
          <td class="num">${inr(paidOf(i))}${paidOf(i) > 0 && i.builder_paid_on ? `<div class="sub">${esc(fmtDate(i.builder_paid_on))}${i.builder_paid_ref ? ' · ' + esc(i.builder_paid_ref) : ''}</div>` : ''}</td>
          <td>${i.is_cancelled ? `<span class="badge b-cancelled">Cancelled</span><div class="reason">${esc(i.cancel_reason)}</div>`
            : incDone(i) ? '<span class="badge b-paid">Complete</span>'
            : `<span class="badge b-due">Pending</span><div class="sub">${inr(num(i.builder_share) - paidOf(i))} बाकी</div>`}</td>
          <td><div class="actions">${i.is_cancelled ? '' : (!incDone(i) ? `<button class="btn btn-green btn-sm" data-paid="${i.id}">Pay builder</button>` : '')
            + (paidOf(i) > 0 ? `<button class="btn btn-ghost btn-sm" data-unpaid="${i.id}">Undo paid</button>` : '')
            + `<button class="btn btn-red btn-sm" data-cancel="${i.id}">Cancel</button>`}</div></td>
        </tr>`).join('') || emptyRow(9, 'No entries found')}</tbody>
        ${rows.length ? `<tfoot><tr><td colspan="3">${live.length} active</td><td class="num">${inr(sum(live, 'total_amount'))}</td><td class="num">${inr(sum(live, 'office_share'))}</td><td class="num">${inr(sum(live, 'builder_share'))}</td><td class="num">${inr(sum(live, paidOf))}</td><td colspan="2"></td></tr></tfoot>` : ''}
      </table>`;
    };
    ['#incStatus', '#incMonth', '#incSearch'].forEach(s => $(s).addEventListener('input', draw));
    draw();

    $('#incTable').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const find = id => S.incomes.find(i => String(i.id) === id);
      if (b.dataset.paid) markPaid(find(b.dataset.paid));
      if (b.dataset.unpaid) {
        const i = find(b.dataset.unpaid);
        if (!confirm(`Undo "Paid" for ${i.client_name}?`)) return;
        busy(b, async () => {
          const { error } = await S.sb.from('incomes').update({ builder_paid_amount: 0 }).eq('id', i.id);
          if (error) return fail(error);
          toast('Marked as due again'); await refresh();
        });
      }
      if (b.dataset.cancel) cancelIncome(find(b.dataset.cancel));
    });
  }

  function markPaid(i) {
    const left = Math.max(0, num(i.builder_share) - paidOf(i));
    modal('Pay builder / बिल्डरला दिले', `
      <dl class="detail-grid"><dt>Client</dt><dd>${esc(i.client_name)}</dd><dt>Builder share</dt><dd><b>${inr(i.builder_share)}</b></dd><dt>Already paid</dt><dd>${inr(paidOf(i))}</dd></dl>
      <form class="form" id="paidForm">
        <div class="field"><label>Amount paid now (₹) / आता किती दिले</label><input class="input" type="number" name="amt" min="0.01" max="${left}" step="0.01" value="${left}" required></div>
        <div class="field"><label>Paid on</label><input class="input" type="date" name="d" value="${today()}" max="${today()}" required></div>
        <div class="field"><label>Reference (Cheque / UTR / Cash)</label><input class="input" name="ref" placeholder="Optional"></div>
        <div class="form-actions"><button class="btn btn-ghost" type="button" data-close>Close</button><button class="btn btn-green" type="submit">Mark paid</button></div>
      </form>`, (w, close) => {
      const f = $('#paidForm', w);
      f.addEventListener('submit', e => {
        e.preventDefault();
        busy(f.querySelector('button[type=submit]'), async () => {
          const amt = num(f.elements.amt.value);
          if (amt <= 0 || amt > left) return toast(`Enter up to ${inr(left)}`, 'err');
          const { error } = await S.sb.from('incomes').update({ builder_paid_amount: paidOf(i) + amt, builder_paid_on: f.elements.d.value, builder_paid_ref: f.elements.ref.value.trim() || null }).eq('id', i.id);
          if (error) return fail(error);
          toast('Builder payment recorded', 'ok'); close(); await refresh();
        });
      });
    });
  }

  function cancelIncome(i) {
    modal('Cancel receipt', `
      <p class="notice">The entry is not deleted — it stays in records as <b>Cancelled</b> for audit. / नोंद डिलीट होत नाही.</p>
      <dl class="detail-grid"><dt>Client</dt><dd>${esc(i.client_name)}</dd><dt>Total</dt><dd>${inr(i.total_amount)}</dd></dl>
      <form class="form" id="cForm">
        <div class="field"><label>Reason <span class="mr">/ कारण</span></label><textarea class="input" name="r" required></textarea></div>
        <div class="form-actions"><button class="btn btn-ghost" type="button" data-close>Close</button><button class="btn btn-red" type="submit">Cancel receipt</button></div>
      </form>`, (w, close) => {
      const f = $('#cForm', w);
      f.addEventListener('submit', e => {
        e.preventDefault();
        busy(f.querySelector('button[type=submit]'), async () => {
          const { error } = await S.sb.from('incomes').update({ is_cancelled: true, cancel_reason: f.r.value.trim() }).eq('id', i.id);
          if (error) return fail(error);
          toast('Receipt cancelled'); close(); await refresh();
        });
      });
    });
  }

  // =====================================================================
  //  NEW EXPENSE
  // =====================================================================
  // decode any phone photo (JPG, PNG, WEBP, iPhone HEIC where the browser can read it)
  async function loadImg(file) {
    try { return await createImageBitmap(file); } catch (_) { /* older phones: fall back to <img> */ }
    return await new Promise((res, rej) => { const im = new Image(); const t = setTimeout(() => rej(new Error('image')), 10000);
      im.onload = () => { clearTimeout(t); res(im); }; im.onerror = () => { clearTimeout(t); rej(new Error('image')); }; im.src = URL.createObjectURL(file); });
  }
  const OK_TYPES = /^(image\/(jpeg|png|webp)|application\/pdf)$/;
  // phone photos are big (3-8 MB) and sometimes HEIC or without a type: turn them into a JPEG of at most 1800 px
  async function compressImage(file) {
    const okType = /^image\/(jpeg|png|webp)$/.test(file.type);
    const isImg = /^image\//.test(file.type) || (!file.type && /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || ''));
    if (!isImg || (okType && file.size < 900 * 1024)) return file;
    try {
      const bmp = await loadImg(file);
      const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight;
      const scale = Math.min(1, 1800 / Math.max(w, h));
      const cv = document.createElement('canvas');
      cv.width = Math.round(w * scale); cv.height = Math.round(h * scale);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.82));
      if (!blob || (okType && blob.size >= file.size)) return file;
      return new File([blob], (file.name || 'photo').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
    } catch (_) { return file; }
  }
  const uploadTypeError = f => OK_TYPES.test(f.type) ? '' : 'हा फोटो/फाईल वाचता आली नाही. JPG, PNG किंवा PDF टाका (iPhone: Settings → Camera → Formats → Most Compatible).';

  function viewNewExpense() {
    setTitle('Add Expense / खर्च टाका', 'Submit an office expense with its bill');
    const cats = (C.CATEGORIES || []).map(c => `<option>${esc(c)}</option>`).join('');
    $('#view').innerHTML = `
      <div class="card" style="max-width:760px">
        <div class="card-head"><h3>New expense</h3><span class="hint">Admin मंजुरीनंतरच बॅलन्समधून वजा होईल</span></div>
        <form id="expForm" class="form" autocomplete="off">
          <div class="field"><label>Date <span class="mr">/ तारीख</span></label><input class="input" type="date" name="expense_date" value="${today()}" max="${today()}" required></div>
          <div class="field"><label>Category <span class="mr">/ कॅटेगरी</span></label><select class="input" name="category" required><option value="">Select…</option>${cats}</select></div>
          <div class="field full"><label>What was it for? <span class="mr">/ खर्च कशासाठी</span></label>
            <div class="seg">
              <label><input type="radio" name="etype" value="product" checked> 📦 Product purchase <span class="mr">/ वस्तू खरेदी</span></label>
              <label><input type="radio" name="etype" value="service"> 🛠️ Service / charges <span class="mr">/ सेवा, चार्जेस</span></label>
            </div></div>
          <div class="field full"><label>Items <span class="mr">/ काय काय घेतलं (नाव, नग, रक्कम)</span></label>
            <div id="items"></div>
            <button class="btn btn-ghost btn-sm" type="button" id="addItem">+ Add item / आणखी</button></div>
          <div class="field"><label>Total amount (₹) <span class="mr">/ एकूण रक्कम</span></label><input class="input" type="number" name="amount" min="1" step="0.01" required inputmode="decimal" readonly></div>
          <div class="field"><label>Note <span class="mr">/ टीप (ऐच्छिक)</span></label><input class="input" name="description" placeholder="e.g. For Flat B-504 registration"></div>
          <div class="field full" id="photoField">
            <label>Product photo <span class="mr">/ वस्तूचा फोटो</span> <span id="photoReq" class="badge b-pending">Required for products</span></label>
            <label class="file-drop">
              <input type="file" name="photo" accept="image/jpeg,image/png,image/webp">
              <div class="big">📦 Tap to take photo of the product</div>
              <div class="small">वस्तू खरेदी असेल तर फोटो compulsory · सेवा / चार्जेसला गरज नाही</div>
            </label>
            <div class="file-preview" id="photoPreview"></div>
          </div>
          <div class="field full">
            <label>Bill photo / PDF <span class="mr">/ बिल</span></label>
            <label class="file-drop" id="drop">
              <input type="file" name="bill" accept="image/jpeg,image/png,image/webp,application/pdf">
              <div class="big">📷 Tap to take photo or choose file</div>
              <div class="small">JPG, PNG or PDF · max 10 MB</div>
            </label>
            <div class="file-preview" id="preview"></div>
          </div>
          <div class="field full"><label class="check"><input type="checkbox" name="nobill"> No bill available / बिल उपलब्ध नाही</label></div>
          <div class="form-actions"><button class="btn btn-ghost" type="reset">Clear</button><button class="btn btn-gold" type="submit">Submit for approval</button></div>
        </form>
      </div>`;
    const f = $('#expForm');
    const itemRow = () => `<div class="item-row"><input class="input" data-k="name" placeholder="Item / वस्तूचं नाव" required>
      <input class="input" data-k="qty" type="number" min="1" step="1" value="1" inputmode="numeric" title="Qty / नग">
      <input class="input" data-k="amt" type="number" min="0.01" step="0.01" placeholder="दर ₹" inputmode="decimal" required title="Rate per item / एका नगाची किंमत">
      <div class="line-total" data-k="tot">₹0</div>
      <button class="btn btn-ghost btn-sm" type="button" data-del title="Remove">✕</button></div>`;
    const items = $('#items');
    items.insertAdjacentHTML('beforebegin', '<div class="item-head"><span>Item / वस्तू</span><span>नग</span><span>दर ₹</span><span>Total</span><span></span></div>');
    const lineOf = r => Math.round(Math.max(1, num($('[data-k=qty]', r).value)) * num($('[data-k=amt]', r).value) * 100) / 100;
    const recalc = () => { $$('.item-row', items).forEach(r => { $('[data-k=tot]', r).textContent = inr(lineOf(r)); }); f.elements.amount.value = sum($$('.item-row', items), lineOf) || ''; };
    const addItem = () => { items.insertAdjacentHTML('beforeend', itemRow()); };
    addItem();
    $('#addItem').onclick = addItem;
    items.addEventListener('input', recalc);
    items.addEventListener('click', e => { const d = e.target.closest('[data-del]'); if (d && $$('.item-row', items).length > 1) { d.closest('.item-row').remove(); recalc(); } });
    const etype = () => (f.querySelector('[name=etype]:checked') || {}).value || 'product';
    const syncType = () => { const prod = etype() === 'product'; $('#photoReq').textContent = prod ? 'Required / compulsory' : 'Optional / ऐच्छिक'; $('#photoReq').className = 'badge ' + (prod ? 'b-pending' : 'b-nobill'); };
    $$('[name=etype]', f).forEach(r => r.addEventListener('change', syncType)); syncType();
    if (S.stationeryDraft) {
      const d = S.stationeryDraft;
      if ((C.CATEGORIES || []).includes('Stationery')) f.elements.category.value = 'Stationery';
      items.innerHTML = '';
      d.items.forEach(x => { addItem(); const r = $$('.item-row', items).pop(); $('[data-k=name]', r).value = x.name; $('[data-k=qty]', r).value = x.qty; });
      f.elements.description.value = `Stationery requests #${d.ids.join(', #')}`;
      $('#expForm').insertAdjacentHTML('beforebegin', `<div class="notice" style="margin-bottom:12px">✏️ ${d.ids.length} stationery request(s): रक्कम भरा, वस्तूंचा फोटो आणि बिल टाका. Submit केल्यावर मागण्या "Bought" होतील.</div>`);
    }
    f.elements.photo.addEventListener('change', () => { const ph = f.elements.photo.files[0];
      $('#photoPreview').innerHTML = ph ? `<img alt="" src="${URL.createObjectURL(ph)}"><div><b>${esc(ph.name)}</b></div>` : ''; });
    const showPreview = () => {
      const file = f.elements.bill.files[0];
      const p = $('#preview');
      if (!file) { p.innerHTML = ''; return; }
      const isImg = file.type.startsWith('image/');
      p.innerHTML = `${isImg ? `<img alt="" src="${URL.createObjectURL(file)}">` : '<span class="badge b-rejected">PDF</span>'}
        <div><b>${esc(file.name)}</b><div class="sub muted">${(file.size / 1024 / 1024).toFixed(2)} MB</div></div>`;
      f.elements.nobill.checked = false;
    };
    f.elements.bill.addEventListener('change', showPreview);
    f.addEventListener('reset', () => setTimeout(() => { $('#preview').innerHTML = ''; $('#photoPreview').innerHTML = ''; items.innerHTML = ''; addItem(); f.elements.expense_date.value = today(); syncType(); }, 0));

    f.addEventListener('submit', e => {
      e.preventDefault();
      let file = f.elements.bill.files[0];
      let photo = f.elements.photo.files[0];
      const list = $$('.item-row', items).map(r => ({ name: $('[data-k=name]', r).value.trim(), qty: Math.max(1, num($('[data-k=qty]', r).value)), rate: num($('[data-k=amt]', r).value), amount: lineOf(r) })).filter(x => x.name);
      if (!list.length) return toast('Please add at least one item / किमान एक वस्तू टाका.', 'err');
      if (etype() === 'product' && !photo) return toast('Product photo is required for a product purchase / वस्तूचा फोटो टाका.', 'err');
      if (!file && !f.elements.nobill.checked) return toast('Please attach the bill, or tick “No bill available”.', 'err');
      if (file && file.type === 'application/pdf' && file.size > 10 * 1024 * 1024) return toast('PDF is larger than 10 MB', 'err');
      busy(f.querySelector('button[type=submit]'), async () => {
        let bill_path = null, bill_name = null;
        if (file) {
          file = await compressImage(file);
          const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-60);
          bill_path = `${S.me.id}/${Date.now()}-${safe}`;
          bill_name = file.name;
          const up = await putFile(bill_path, file);
          if (up.error) return fail(up.error);
          bill_path = up.path;
        }
        let photo_path = null;
        if (photo) {
          photo = await compressImage(photo);
          photo_path = `${S.me.id}/${Date.now()}-product-${photo.name.replace(/[^\w.\-]+/g, '_').slice(-50)}`;
          const up2 = await putFile(photo_path, photo);
          if (up2.error) return fail(up2.error);
          photo_path = up2.path;
        }
        const itemText = list.map(x => `${x.name}${x.qty > 1 ? ' ×' + x.qty : ''} ₹${x.amount}`).join('; ');
        const note = f.elements.description.value.trim();
        const { data: ins, error } = await S.sb.from('expenses').insert({
          expense_date: f.elements.expense_date.value, category: f.elements.category.value, description: note ? `${itemText} — ${note}` : itemText,
          amount: num(f.elements.amount.value), bill_path, bill_name, submitted_by: S.me.id,
          expense_type: etype(), items: list, photo_path
        }).select('id');
        if (error) return fail(error);
        if (S.stationeryDraft) await linkStationery(ins && ins[0] && ins[0].id);
        toast('Expense submitted for approval ✔', 'ok');
        await loadData();
        location.hash = '#expenses';
        route();
      });
    });
  }

  // =====================================================================
  //  EXPENSES LIST
  // =====================================================================
  function viewExpenses() {
    const admin = isAdmin();
    setTitle(admin ? 'All Expenses' : 'My Expenses', admin ? 'Every expense entered by the team' : 'Expenses you have submitted');
    const people = S.profileList.map(p => `<option value="${p.id}">${esc(realName(p) || p.email)}</option>`).join('');
    const cats = (C.CATEGORIES || []).map(c => `<option>${esc(c)}</option>`).join('');
    $('#view').innerHTML = `
      <div class="card">
        <div class="card-head">
          <div class="filters">
            <select class="input" id="fStatus"><option value="">All status</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select>
            ${admin ? `<select class="input" id="fPerson"><option value="">All people</option>${people}</select>` : ''}
            <select class="input" id="fCat"><option value="">All categories</option>${cats}</select>
            <input class="input" type="month" id="fMonth">
            <input class="input" type="search" id="fSearch" placeholder="Search">
          </div>
          <a class="btn btn-gold btn-sm" href="#new-expense">+ Add expense</a>
        </div>
        <div class="table-wrap" id="expTable"></div>
      </div>`;
    const draw = () => {
      const st = $('#fStatus').value, pe = admin ? $('#fPerson').value : '', ca = $('#fCat').value, mo = $('#fMonth').value, q = $('#fSearch').value.trim().toLowerCase();
      const rows = S.expenses.filter(e => (!st || e.status === st) && (!pe || e.submitted_by === pe) && (!ca || e.category === ca)
        && (!mo || monthKey(e.expense_date) === mo) && (!q || `${e.description} ${e.category} ${personName(e.submitted_by)}`.toLowerCase().includes(q)));
      const cols = admin ? 9 : 8;
      $('#expTable').innerHTML = `<table>
        <thead><tr><th>Date</th>${admin ? '<th>Person</th>' : ''}<th>Category</th><th>Description</th><th class="num">Amount</th><th>Bill</th><th>Status</th><th>Payment</th><th></th></tr></thead>
        <tbody>${rows.map(e => `<tr>
          <td>${esc(fmtDate(e.expense_date))}<div class="sub">#${e.id}</div></td>
          ${admin ? `<td>${esc(personName(e.submitted_by))}</td>` : ''}
          <td>${esc(e.category)}</td>
          <td>${esc(e.description)}${e.status === 'rejected' && e.reject_reason ? `<div class="reason">Reason: ${esc(e.reject_reason)}</div>` : ''}</td>
          <td class="num"><b>${inr(e.amount)}</b></td>
          <td>${e.bill_path ? `<button class="btn btn-ghost btn-sm" data-bill="${esc(e.bill_path)}">View</button>` : '<span class="badge b-nobill">No bill</span>'}</td>
          <td>${statusBadge(e.status)}${e.reviewed_at ? `<div class="sub">${esc(fmtDate(e.reviewed_at))}</div>` : ''}</td>
          <td>${payBadge(e)}</td>
          <td>${admin ? `<button class="btn btn-dark btn-sm" data-review="${e.id}">Review</button>` : (e.pay_status === 'paid' && e.submitted_by === S.me.id ? `<button class="btn btn-green btn-sm" data-recv="${e.id}">✔ Received / मिळाले</button>` : (e.status === 'approved' ? `<button class="btn btn-ghost btn-sm" data-review="${e.id}">View</button>` : ''))}</td>
        </tr>`).join('') || emptyRow(cols, 'No expenses found')}</tbody>
        ${rows.length ? `<tfoot><tr><td colspan="${admin ? 4 : 3}">${rows.length} entries · approved ${inr(sum(rows.filter(r => r.status === 'approved'), 'amount'))}</td><td class="num">${inr(sum(rows, 'amount'))}</td><td colspan="4"></td></tr></tfoot>` : ''}
      </table>`;
    };
    $$('.filters .input').forEach(el => el.addEventListener('input', draw));
    draw();
    $('#expTable').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.bill) openBill(b.dataset.bill);
      if (b.dataset.review) reviewExpense(S.expenses.find(x => String(x.id) === b.dataset.review));
      if (b.dataset.recv) confirmReceived(S.expenses.find(x => String(x.id) === b.dataset.recv), b);
    });
  }

  // =====================================================================
  //  APPROVALS (admin)
  // =====================================================================
  async function setStatus(exp, status, reason) {
    const patch = { status };
    if (status === 'rejected') patch.reject_reason = reason;
    const { error } = await S.sb.from('expenses').update(patch).eq('id', exp.id);
    if (error) throw error;
  }

  function rejectDialog(exp) {
    modal('Reject expense', `
      <dl class="detail-grid"><dt>By</dt><dd>${esc(personName(exp.submitted_by))}</dd><dt>Amount</dt><dd><b>${inr(exp.amount)}</b></dd><dt>For</dt><dd>${esc(exp.description)}</dd></dl>
      <form class="form" id="rjForm">
        <div class="field"><label>Reason for rejection <span class="mr">/ नाकारण्याचं कारण</span></label><textarea class="input" name="r" required></textarea></div>
        <div class="form-actions"><button class="btn btn-ghost" type="button" data-close>Close</button><button class="btn btn-red" type="submit">Reject</button></div>
      </form>`, (w, close) => {
      const f = $('#rjForm', w);
      f.addEventListener('submit', e => {
        e.preventDefault();
        busy(f.querySelector('button[type=submit]'), async () => {
          try { await setStatus(exp, 'rejected', f.r.value.trim()); toast('Expense rejected'); close(); await refresh(); } catch (err) { fail(err); }
        });
      });
    });
  }

  function reviewExpense(exp) {
    modal(`Expense #${exp.id}`, `
      <dl class="detail-grid">
        <dt>Person</dt><dd>${esc(personName(exp.submitted_by))}</dd>
        <dt>Date</dt><dd>${esc(fmtDate(exp.expense_date))}</dd>
        <dt>Category</dt><dd>${esc(exp.category)}</dd>
        <dt>Description</dt><dd>${esc(exp.description)}</dd>
        <dt>Amount</dt><dd><b>${inr(exp.amount)}</b></dd>
        <dt>Status</dt><dd>${statusBadge(exp.status)}${exp.reject_reason ? `<div class="reason">${esc(exp.reject_reason)}</div>` : ''}</dd>
        ${exp.reviewed_by ? `<dt>Reviewed</dt><dd>${esc(personName(exp.reviewed_by))} · ${esc(fmtDateTime(exp.reviewed_at))}</dd>` : ''}
        <dt>Submitted</dt><dd>${esc(fmtDateTime(exp.created_at))}</dd>
        ${exp.expense_type ? `<dt>Type</dt><dd>${exp.expense_type === 'service' ? 'Service / charges' : 'Product purchase'}</dd>` : ''}
        ${Array.isArray(exp.items) && exp.items.length ? `<dt>Items</dt><dd>${exp.items.map(x => `${esc(x.name)}${x.qty > 1 ? ' ×' + esc(x.qty) : ''} · ${inr(x.amount)}`).join('<br>')}</dd>` : ''}
        <dt>Bill</dt><dd>${exp.bill_path ? `<button class="btn btn-ghost btn-sm" data-bill>Open bill</button>` : '<span class="badge b-nobill">No bill</span>'}</dd>
        ${exp.photo_path ? `<dt>Product photo</dt><dd><button class="btn btn-ghost btn-sm" data-photo>Open photo</button></dd>` : ''}
        ${exp.status === 'approved' ? `<dt>Payment</dt><dd>${payBadge(exp)}${payDetails(exp)}</dd>` : ''}
      </dl>
      <div class="form-actions">
        ${isAdmin() && exp.status !== 'approved' ? '<button class="btn btn-green" data-ap>Approve</button>' : ''}
        ${isAdmin() && exp.status !== 'rejected' && !exp.pay_status ? '<button class="btn btn-red" data-rj>Reject</button>' : ''}
        ${isAdmin() && exp.status === 'approved' && !exp.pay_status ? '<button class="btn btn-gold" data-pay>💰 Mark paid / पैसे दिले</button>' : ''}
      </div>
      <p class="muted" style="font-size:12.5px;margin:12px 0 0">Every status change is saved in the audit log.</p>`, (w, close) => {
      const bb = $('[data-bill]', w); if (bb) bb.onclick = () => openBill(exp.bill_path);
      const pb = $('[data-photo]', w); if (pb) pb.onclick = () => openBill(exp.photo_path);
      const pp = $('[data-proof]', w); if (pp) pp.onclick = () => openBill(exp.pay_proof_path);
      const py = $('[data-pay]', w); if (py) py.onclick = () => { close(); markPaidDialog(exp); };
      const ap = $('[data-ap]', w);
      if (ap) ap.onclick = () => busy(ap, async () => { try { await setStatus(exp, 'approved'); toast('Approved ✔', 'ok'); close(); await refresh(); } catch (e) { fail(e); } });
      const rj = $('[data-rj]', w);
      if (rj) rj.onclick = () => { close(); rejectDialog(exp); };
    });
  }

  async function viewApprovals() {
    setTitle('Approvals / मंजुरी', 'Check the bill, then approve or reject');
    const list = S.expenses.filter(e => e.status === 'pending').sort((a, b) => a.id - b.id);
    if (!list.length) {
      $('#view').innerHTML = '<div class="card"><div class="empty"><div class="icon">✅</div>All caught up — no pending expenses.</div></div>';
      return;
    }
    $('#view').innerHTML = `
      <div class="notice" style="margin-bottom:16px">${list.length} expense(s) waiting · total <b>${inr(sum(list, 'amount'))}</b>. Only approved expenses are deducted from balance.</div>
      <div class="approval-list">${list.map(e => {
        const isPdf = /\.pdf$/i.test(e.bill_path || '');
        return `<div class="ap-card">
          <div class="ap-bill" ${e.bill_path ? `data-bill="${esc(e.bill_path)}"` : ''}>
            ${!e.bill_path ? '<span class="badge b-nobill">No bill attached</span>'
              : isPdf ? '<div class="pdf"><b>PDF</b>Tap to open bill</div>'
              : `<img alt="Bill" data-thumb="${esc(e.bill_path)}" style="opacity:.2"><span class="open">Open full</span>`}
          </div>
          <div class="ap-body">
            <div class="ap-amt">${inr(e.amount)}</div>
            <div class="ap-meta"><b>${esc(personName(e.submitted_by))}</b> · ${esc(fmtDate(e.expense_date))} · ${esc(e.category)}</div>
            <div class="ap-desc">${esc(e.description)}</div>
            ${e.photo_path ? `<button class="btn btn-ghost btn-sm" data-photo="${esc(e.photo_path)}">📦 Product photo</button>` : ''}
          </div>
          <div class="ap-actions"><button class="btn btn-red" data-rj="${e.id}">Reject</button><button class="btn btn-green" data-ap="${e.id}">Approve</button></div>
        </div>`;
      }).join('')}</div>`;

    const view = $('#view');
    view.onclick = e => {
      const bill = e.target.closest('[data-bill]');
      const b = e.target.closest('button');
      if (b && b.dataset.ap) {
        const exp = S.expenses.find(x => String(x.id) === b.dataset.ap);
        return busy(b, async () => { try { await setStatus(exp, 'approved'); toast(`Approved ${inr(exp.amount)} ✔`, 'ok'); await refresh(); } catch (err) { fail(err); } });
      }
      if (b && b.dataset.rj) return rejectDialog(S.expenses.find(x => String(x.id) === b.dataset.rj));
      if (b && b.dataset.photo) return openBill(b.dataset.photo);
      if (bill) openBill(bill.dataset.bill);
    };

    // load thumbnails
    const imgs = $$('img[data-thumb]');
    if (imgs.length) {
      const show = (img, url) => { if (url && img) { img.src = url; img.style.opacity = 1; } };
      imgs.filter(i => isDrive(i.dataset.thumb)).forEach(i => signedUrl(i.dataset.thumb).then(u => show(i, u)).catch(() => {}));
      const sbImgs = imgs.filter(i => !isDrive(i.dataset.thumb));
      if (sbImgs.length) {
        const { data, error } = await S.sb.storage.from(BUCKET).createSignedUrls(sbImgs.map(i => i.dataset.thumb), 3600);
        if (!error && data) data.forEach((d, k) => show(sbImgs[k], d.signedUrl));
      }
    }
  }

  // =====================================================================
  //  REPORTS (admin)
  // =====================================================================
  function viewReports() {
    setTitle('Reports', 'Month-wise, category-wise and person-wise · Audit export');
    $('#view').innerHTML = `
      <div class="card">
        <div class="card-head"><h3>Period</h3>
          <div class="filters">
            <label class="muted">From</label><input class="input" type="date" id="rFrom" value="${fyStart()}">
            <label class="muted">To</label><input class="input" type="date" id="rTo" value="${today()}">
            <select class="input" id="rPreset"><option value="">Quick select…</option><option value="fy">This financial year</option><option value="month">This month</option><option value="last">Last month</option><option value="all">All time</option></select>
          </div></div>
        <div class="export-row">
          <button class="btn btn-dark" id="exExp">⬇ Expenses (Excel/CSV)</button>
          <button class="btn btn-dark" id="exInc">⬇ Income (Excel/CSV)</button>
          <button class="btn btn-ghost" id="exSum">⬇ Summary (CSV)</button>
          <button class="btn btn-ghost" id="exAudit">⬇ Audit trail (CSV)</button>
        </div>
        <p class="muted" style="font-size:12.5px;margin:10px 0 0">Expense export includes a bill link for every entry (link valid ${C.BILL_LINK_DAYS || 90} days) and the permanent file path. Records are never deleted.</p>
      </div>
      <div id="rBody"></div>`;

    const range = () => [$('#rFrom').value || '0000-01-01', $('#rTo').value || '9999-12-31'];
    const inRange = (d, [a, b]) => { const x = String(d).slice(0, 10); return x >= a && x <= b; };
    const data = () => {
      const r = range();
      return { r, inc: S.incomes.filter(i => inRange(i.entry_date, r)), exp: S.expenses.filter(e => inRange(e.expense_date, r)) };
    };

    const draw = () => {
      const { inc, exp } = data();
      const t = adminTotals(inc, exp);
      const live = inc.filter(i => !i.is_cancelled);
      const appr = exp.filter(e => e.status === 'approved');

      const months = Array.from(new Set([...live.map(i => monthKey(i.entry_date)), ...exp.map(e => monthKey(e.expense_date))])).sort().reverse();
      const byMonth = months.map(m => {
        const mi = live.filter(i => monthKey(i.entry_date) === m), me = appr.filter(e => monthKey(e.expense_date) === m);
        const o = sum(mi, 'office_share'), x = sum(me, 'amount');
        return { m, deals: mi.length, total: sum(mi, 'total_amount'), office: o, builder: sum(mi, 'builder_share'), exp: x, net: o - x };
      });
      const cats = Array.from(new Set(exp.map(e => e.category))).map(c => {
        const ce = exp.filter(e => e.category === c);
        return { c, n: ce.length, appr: sum(ce.filter(e => e.status === 'approved'), 'amount'), pend: sum(ce.filter(e => e.status === 'pending'), 'amount') };
      }).sort((a, b) => b.appr - a.appr);
      const people = Array.from(new Set(exp.map(e => e.submitted_by))).map(p => {
        const pe = exp.filter(e => e.submitted_by === p), f = s => pe.filter(e => e.status === s);
        return { p, n: pe.length, appr: sum(f('approved'), 'amount'), pend: sum(f('pending'), 'amount'), rej: sum(f('rejected'), 'amount'), total: sum(pe, 'amount') };
      }).sort((a, b) => b.appr - a.appr);
      const catMax = Math.max(1, ...cats.map(c => c.appr));

      S.report = { byMonth, cats, people, t };

      $('#rBody').innerHTML = `
        <div class="kpis">
          ${kpi('Office income', inr(t.office), `${t.deals} deals`, 'green')}
          ${kpi('Approved expenses', inr(t.spent), `${appr.length} entries`, 'red')}
          ${kpi('Net', inr(t.balance), 'for selected period', 'hero', t.balance < 0)}
          ${kpi('Builder due', inr(t.builderDue), 'from this period', 'blue')}
        </div>
        <div class="card"><div class="card-head"><h3>Month-wise / महिन्यानुसार</h3></div><div class="table-wrap"><table>
          <thead><tr><th>Month</th><th class="num">Deals</th><th class="num">Received</th><th class="num">Office income</th><th class="num">Builder share</th><th class="num">Approved expenses</th><th class="num">Net</th></tr></thead>
          <tbody>${byMonth.map(r => `<tr><td><b>${esc(monthLabel(r.m))}</b></td><td class="num">${r.deals}</td><td class="num">${inr(r.total)}</td><td class="num">${inr(r.office)}</td><td class="num">${inr(r.builder)}</td><td class="num">${inr(r.exp)}</td><td class="num"><b style="color:${r.net < 0 ? 'var(--red)' : 'var(--green)'}">${inr(r.net)}</b></td></tr>`).join('') || emptyRow(7, 'No data in this period')}</tbody>
          ${byMonth.length ? `<tfoot><tr><td>Total</td><td class="num">${sum(byMonth, 'deals')}</td><td class="num">${inr(sum(byMonth, 'total'))}</td><td class="num">${inr(sum(byMonth, 'office'))}</td><td class="num">${inr(sum(byMonth, 'builder'))}</td><td class="num">${inr(sum(byMonth, 'exp'))}</td><td class="num">${inr(sum(byMonth, 'net'))}</td></tr></tfoot>` : ''}
        </table></div></div>
        <div class="grid-2">
          <div class="card"><div class="card-head"><h3>Category-wise / कॅटेगरीनुसार</h3></div><div class="table-wrap"><table>
            <thead><tr><th>Category</th><th class="num">Entries</th><th class="num">Approved</th><th class="num">Pending</th></tr></thead>
            <tbody>${cats.map(c => `<tr><td>${esc(c.c)}<div class="pct-bar"><span style="width:${(c.appr / catMax) * 100}%"></span></div></td><td class="num">${c.n}</td><td class="num"><b>${inr(c.appr)}</b></td><td class="num">${inr(c.pend)}</td></tr>`).join('') || emptyRow(4, 'No expenses')}</tbody>
          </table></div></div>
          <div class="card"><div class="card-head"><h3>Person-wise / व्यक्तीनुसार</h3></div><div class="table-wrap"><table>
            <thead><tr><th>Person</th><th class="num">Entries</th><th class="num">Approved</th><th class="num">Pending</th><th class="num">Rejected</th></tr></thead>
            <tbody>${people.map(p => `<tr><td>${esc(personName(p.p))}</td><td class="num">${p.n}</td><td class="num"><b>${inr(p.appr)}</b></td><td class="num">${inr(p.pend)}</td><td class="num">${inr(p.rej)}</td></tr>`).join('') || emptyRow(5, 'No expenses')}</tbody>
          </table></div></div>
        </div>`;
    };

    $('#rPreset').addEventListener('change', e => {
      const v = e.target.value, d = new Date();
      const iso = x => { x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
      if (v === 'fy') { $('#rFrom').value = fyStart(); $('#rTo').value = today(); }
      if (v === 'month') { $('#rFrom').value = iso(new Date(d.getFullYear(), d.getMonth(), 1)); $('#rTo').value = today(); }
      if (v === 'last') { $('#rFrom').value = iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)); $('#rTo').value = iso(new Date(d.getFullYear(), d.getMonth(), 0)); }
      if (v === 'all') { $('#rFrom').value = ''; $('#rTo').value = ''; }
      e.target.value = '';
      draw();
    });
    ['#rFrom', '#rTo'].forEach(s => $(s).addEventListener('change', draw));
    draw();

    const tag = () => { const [a, b] = range(); return `${a === '0000-01-01' ? 'start' : a}_to_${b === '9999-12-31' ? 'today' : b}`; };

    $('#exExp').onclick = e => busy(e.currentTarget, async () => {
      const { exp } = data();
      const paths = exp.map(x => x.bill_path).filter(p => p && !isDrive(p));
      const links = {};
      exp.forEach(x => { if (isDrive(x.bill_path)) links[x.bill_path] = 'https://drive.google.com/file/d/' + x.bill_path.slice(7) + '/view'; });
      const secs = (C.BILL_LINK_DAYS || 90) * 86400;
      for (let k = 0; k < paths.length; k += 100) {
        const chunk = paths.slice(k, k + 100); if (!chunk.length) break;
        const { data: d, error } = await S.sb.storage.from(BUCKET).createSignedUrls(chunk, secs);
        if (error) return fail(error);
        d.forEach(x => { if (x.signedUrl) links[x.path] = x.signedUrl; });
      }
      const rows = [['ID', 'Expense date', 'Person', 'Category', 'Description', 'Amount', 'Status', 'Reject reason', 'Reviewed by', 'Reviewed at', 'Submitted at', 'Bill file', 'Bill link']];
      exp.slice().sort((a, b) => String(a.expense_date).localeCompare(String(b.expense_date)) || a.id - b.id).forEach(x => rows.push([
        x.id, x.expense_date, personName(x.submitted_by), x.category, x.description, num(x.amount), x.status, x.reject_reason || '',
        x.reviewed_by ? personName(x.reviewed_by) : '', fmtDateTime(x.reviewed_at), fmtDateTime(x.created_at), x.bill_path || 'NO BILL', x.bill_path ? (links[x.bill_path] || '') : ''
      ]));
      downloadCSV(`expenses_${tag()}.csv`, rows);
    });

    $('#exInc').onclick = () => {
      const { inc } = data();
      const rows = [['ID', 'Date', 'Client', 'Project', 'Flat', 'Type', 'Total received', 'Office share', 'Builder share', 'Builder paid', 'Paid on', 'Payment ref', 'Cancelled', 'Cancel reason', 'Notes', 'Entered at']];
      inc.slice().sort((a, b) => String(a.entry_date).localeCompare(String(b.entry_date)) || a.id - b.id).forEach(i => rows.push([
        i.id, i.entry_date, i.client_name, i.project || '', i.flat_no || '', dealLabel(i.deal_type), num(i.total_amount), num(i.office_share), num(i.builder_share),
        i.builder_paid ? 'Yes' : 'No', i.builder_paid_on || '', i.builder_paid_ref || '', i.is_cancelled ? 'Yes' : 'No', i.cancel_reason || '', i.notes || '', fmtDateTime(i.created_at)
      ]));
      downloadCSV(`income_${tag()}.csv`, rows);
    };

    $('#exSum').onclick = () => {
      const R = S.report;
      const rows = [['SUMMARY', tag()], ['Office income', R.t.office], ['Approved expenses', R.t.spent], ['Net', R.t.balance], ['Builder due', R.t.builderDue], ['Pending approval', R.t.pendingSum], [],
        ['MONTH-WISE'], ['Month', 'Deals', 'Received', 'Office income', 'Builder share', 'Approved expenses', 'Net']];
      R.byMonth.forEach(r => rows.push([monthLabel(r.m), r.deals, r.total, r.office, r.builder, r.exp, r.net]));
      rows.push([], ['CATEGORY-WISE'], ['Category', 'Entries', 'Approved', 'Pending']);
      R.cats.forEach(c => rows.push([c.c, c.n, c.appr, c.pend]));
      rows.push([], ['PERSON-WISE'], ['Person', 'Entries', 'Approved', 'Pending', 'Rejected']);
      R.people.forEach(p => rows.push([personName(p.p), p.n, p.appr, p.pend, p.rej]));
      downloadCSV(`summary_${tag()}.csv`, rows);
    };

    $('#exAudit').onclick = e => busy(e.currentTarget, async () => {
      const [a, b] = range();
      let out = [], from = 0;
      for (;;) {
        const { data: d, error } = await S.sb.from('audit_log').select('*')
          .gte('changed_at', a === '0000-01-01' ? '1970-01-01' : a)
          .lte('changed_at', (b === '9999-12-31' ? '2999-12-31' : b) + 'T23:59:59.999')
          .order('id', { ascending: true }).range(from, from + 999);
        if (error) return fail(error);
        out = out.concat(d); if (d.length < 1000) break; from += 1000;
      }
      const rows = [['Log ID', 'When', 'Table', 'Record ID', 'Action', 'By', 'Changed fields', 'Old values', 'New values']];
      out.forEach(l => {
        const o = l.old_data || {}, n = l.new_data || {};
        const keys = Object.keys(n).filter(k => k !== 'updated_at' && JSON.stringify(o[k]) !== JSON.stringify(n[k]));
        rows.push([l.id, fmtDateTime(l.changed_at), l.table_name, l.record_id, l.action, l.changed_by ? personName(l.changed_by) : 'system',
          keys.join(', '), l.action === 'INSERT' ? '' : keys.map(k => `${k}=${o[k]}`).join('; '), keys.map(k => `${k}=${n[k]}`).join('; ')]);
      });
      downloadCSV(`audit_trail_${tag()}.csv`, rows);
    });
  }

  function downloadCSV(name, rows) {
    const cell = c => {
      if (c === null || c === undefined) return '';
      let s = typeof c === 'number' ? String(c) : String(c);
      if (typeof c === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;   // block spreadsheet formula injection
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const csv = '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Downloaded ' + name, 'ok');
  }

  // =====================================================================
  //  TEAM (admin)
  // =====================================================================
  function viewTeam() {
    setTitle('Team', 'Names, roles and access');
    $('#view').innerHTML = `
      <div class="notice" style="margin-bottom:16px">
        <b>नवीन मेंबर जोडायचा?</b> Supabase → Authentication → Users → <b>Add user</b> → Create new user (email + password, tick “Auto Confirm User”).
        Then click Refresh here and set the name. Members are never deleted — untick <b>Active</b> to stop someone's login.
      </div>
      <div class="card"><div class="table-wrap"><table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Active</th><th>Access</th><th class="num">Expenses</th><th></th></tr></thead>
        <tbody>${S.profileList.map(p => {
          const self = p.id === S.me.id;
          const cnt = S.expenses.filter(e => e.submitted_by === p.id).length;
          return `<tr data-id="${p.id}">
            <td><div class="name-cell">${avatarHTML(p.id, 'sm')}<input class="input" name="full_name" value="${esc(p.full_name)}" style="min-width:160px"></div></td>
            <td>${esc(p.email)}</td>
            <td><select class="input" name="role" ${self ? 'disabled' : ''}><option value="member" ${p.role === 'member' ? 'selected' : ''}>Member</option><option value="admin" ${p.role === 'admin' ? 'selected' : ''}>Admin</option></select></td>
            <td><label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''} ${self ? 'disabled' : ''}> Active</label></td>
            <td><label class="check"><input type="checkbox" name="can_buy_stationery" ${p.can_buy_stationery ? 'checked' : ''}> ✏️ Buyer</label>
              <label class="check" title="Owner, HR head: never marked absent or late, no pay cut, no check-in"><input type="checkbox" name="no_attendance" ${p.no_attendance ? 'checked' : ''}> 🚫 No attendance</label>
              <label class="check" title="Never marked late${p.no_late_from ? ' (from ' + esc(fmtDate(p.no_late_from)) + ')' : ''}"><input type="checkbox" name="no_late" ${p.no_late_from ? 'checked' : ''}> ⏰ No late mark${p.no_late_from ? ` <span class="muted">(${esc(fmtDate(p.no_late_from))} पासून)</span>` : ''}</label>
              <select class="input" name="work_location" title="Working office / कामाचं ऑफिस" style="margin-top:6px">${(C.OFFICES || []).map(o => `<option ${p.work_location === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></td>
            <td class="num">${cnt}</td>
            <td><button class="btn btn-gold btn-sm" data-save>Save</button></td></tr>`;
        }).join('') || emptyRow(7, 'No users yet')}</tbody>
      </table></div></div>`;
    $('#view').onclick = e => {
      const b = e.target.closest('[data-save]'); if (!b) return;
      const tr = b.closest('tr'), id = tr.dataset.id;
      const patch = { full_name: tr.querySelector('[name=full_name]').value.trim(), can_buy_stationery: tr.querySelector('[name=can_buy_stationery]').checked, no_attendance: tr.querySelector('[name=no_attendance]').checked, no_late_from: tr.querySelector('[name=no_late]').checked ? ((S.profiles[id] && S.profiles[id].no_late_from) || today()) : null, work_location: tr.querySelector('[name=work_location]').value || null };
      if (id !== S.me.id) { patch.role = tr.querySelector('[name=role]').value; patch.active = tr.querySelector('[name=active]').checked; }
      busy(b, async () => {
        const { error } = await S.sb.from('profiles').update(patch).eq('id', id);
        if (error) return fail(error);
        toast('Saved', 'ok'); await loadData();
      });
    };
  }

  // =====================================================================
  //  LEAVE / रजा: apply before taking leave → Admin approves
  // =====================================================================
  const LV_TYPES = { paid_leave: 'Paid leave / पगारी रजा', unpaid_leave: 'Unpaid leave / बिनपगारी रजा', half_day: 'Half day / अर्धा दिवस' };
  const hoBadge = r => r.status !== 'pending' ? '' : r.handover_status === 'accepted' ? ` <span class="badge b-paid">✔ ${esc(personName(r.alternate_user))} ने काम स्वीकारलं</span>` : r.handover_status === 'waiting' ? ` <span class="badge b-due">${esc(personName(r.alternate_user))} च्या स्वीकृतीची वाट</span>` : '';
  const lvBadge = r => `<span class="badge b-${{ pending: 'pending', approved: 'approved', rejected: 'rejected' }[r.status]}">${esc({ pending: 'Waiting / प्रलंबित', approved: 'Approved / मंजूर', rejected: 'Rejected / नामंजूर' }[r.status] || r.status)}</span>${r.is_late ? ' <span class="badge b-rejected">उशिरा अर्ज</span>' : ''}${hoBadge(r)}${repBadge(r)}`;
  const lvDays = r => { let n = 0; for (let d = new Date(r.from_date + 'T00:00:00'); isoLocal(d) <= r.to_date; d.setDate(d.getDate() + 1)) if (d.getDay() !== weeklyOffOf(r.user_id)) n++; return r.leave_type === 'half_day' ? n / 2 : n; };
  const workList = r => String((r && r.pending_work) || '').split(/\n|;/).map(x => x.trim()).filter(Boolean);
  const workListHTML = r => `<ol class="ho-list">${workList(r).map(t => `<li>${esc(t)}</li>`).join('')}</ol>`;
  const reportDue = r => r.status === 'approved' && !r.final_approved_at && !!r.alternate_user && !r.report_at && r.from_date <= today();
  const confirmDue = r => r.status === 'approved' && r.report_at && !r.report_confirmed_at;
  const finalDue = r => r.status === 'approved' && r.report_confirmed_at && !r.final_approved_at;
  const STEPS = ['अर्ज', 'सहकाऱ्याची स्वीकृती', 'Admin मंजुरी', 'कामांचा status', 'तुमचं confirm', 'Admin फायनल मंजुरी'];
  const stepNo = r => r.status === 'rejected' ? -1 : r.final_approved_at ? 6 : r.report_confirmed_at ? 5 : r.report_at ? 4 : r.status === 'approved' ? 3 : r.handover_status === 'accepted' ? 2 : 1;
  const stepsHTML = r => stepNo(r) < 0 ? '' : `<div class="lv-steps">${STEPS.map((t, i) => `<span class="${i < stepNo(r) ? 'ok' : i === stepNo(r) ? 'now' : ''}">${i < stepNo(r) ? '✓' : i + 1} ${esc(t)}</span>`).join('')}</div>`;
  const reportHTML = r => !r.report_at ? '' : `<ol class="ho-list">${(r.report_items || []).map(x => `<li>${x.done ? '✅ डन' : '⏳ पेंडिंग'} ${esc(x.task)}${x.extra ? ' <span class="badge b-type">नवीन काम</span>' : ''}${x.remark ? ` <span class="muted">· ${esc(x.remark)}</span>` : ''}</li>`).join('')}</ol>`;
  const repBadge = r => r.status !== 'approved' ? '' : r.final_approved_at ? ' <span class="badge b-paid">✔ फायनल मंजूर</span>'
    : r.report_confirmed_at ? ' <span class="badge b-due">Admin फायनल मंजुरी बाकी</span>'
    : r.report_at ? ` <span class="badge b-due">${esc(personName(r.user_id))} चं confirm बाकी</span>`
    : ` <span class="badge b-due">${esc(personName(r.alternate_user))} चा status बाकी</span>`;
  const LATE_WARN = 'हा उशिरा अर्ज आहे (रजा आधीच घेतली). याची प्रक्रिया जास्त वेळ घेते, आणि मंजुरी होईपर्यंत त्या दिवसांचा पगार थांबू शकतो.';

  function leaveCardHTML() {
    const mine = S.leaves.filter(l => l.user_id === S.me.id).sort((a, b) => b.from_date.localeCompare(a.from_date));
    return `<div class="card">
      <div class="card-head"><h3>Leave / रजा</h3></div>
      <div class="notice" style="margin-bottom:12px"><b>सगळ्या मंजुरी मिळवून घेण्याची पूर्ण जबाबदारी रजा घेणाऱ्या व्यक्तीची.</b> प्रक्रिया: अर्ज → सहकाऱ्याची स्वीकृती → Admin मंजुरी → रजेच्या दिवशी संध्याकाळी सहकारी प्रत्येक कामाचा status (डन / पेंडिंग) टाकतो → तुम्ही confirm करता → Admin फायनल मंजुरी. फायनल मंजुरीपर्यंत रजा हजेरीत "प्रलंबित" राहते; त्यानंतरच पगारावर परिणाम न करणारी मंजूर रजा धरली जाते.<br><b>नियम:</b> रजा घेण्याआधीच ॲपमध्ये अर्ज टाकायचा आणि मंजुरी घ्यायची. रजा घेतल्यानंतर टाकलेला अर्ज "उशिरा अर्ज" म्हणून वेगळा दिसतो, त्याची प्रक्रिया जास्त वेळ घेते आणि पगार थांबू शकतो.</div>
      <form class="form" id="lvForm">
        <div class="field"><label>From / पासून</label><input class="input" type="date" name="from" value="${today()}" required></div>
        <div class="field"><label>To / पर्यंत</label><input class="input" type="date" name="to" value="${today()}" required></div>
        <div class="field"><label>Type / प्रकार</label><select class="input" name="type">${Object.entries(LV_TYPES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></div>
        <div class="field"><label>Reason / कारण</label><input class="input" name="reason" required placeholder="e.g. family function"></div>
        <div class="field"><label>My work will be handled by / माझं काम कोण पाहणार</label><select class="input" name="alt" ${S.me.is_owner ? '' : 'required'}><option value="">${S.me.is_owner ? '(ऐच्छिक)' : 'Select…'}</option>${activePeople().filter(p => p.id !== S.me.id).map(p => `<option value="${p.id}">${esc(realName(p) || p.email)}</option>`).join('')}</select></div>
        <div class="field full"><label>Pending work list / बाकी कामांची यादी <span class="muted">(एका ओळीत एक काम)</span></label><textarea class="input" name="work" rows="4" ${S.me.is_owner ? '' : 'required'} placeholder="A-906 registration file on 31 Dec&#10;B-607 bank NOC follow-up"></textarea></div>
        <div class="field full muted" style="font-size:12.5px">अर्ज आधी तुम्ही निवडलेल्या सहकाऱ्याकडे जातो. त्यांनी बाकी कामं वाचून स्वीकारलं की तो Admin कडे मंजुरीसाठी जातो. त्यांनी नाकारलं किंवा रजेच्या दिवसापर्यंत स्वीकारलं नाही, तर रजा होणार नाही. रजेनंतर त्यांनी प्रत्येक कामाचा status टाकून रिपोर्ट दिल्यावरच रजा हजेरीत पक्की होते.</div>
        <div class="field full reason" id="lvLate" hidden>⚠ ${esc(LATE_WARN)}</div>
        <div class="form-actions"><button class="btn btn-gold" type="submit">Apply for leave / अर्ज पाठवा</button></div>
      </form>
      <div class="table-wrap" style="margin-top:14px"><table><thead><tr><th>Dates</th><th>Type</th><th class="num">Days</th><th>Reason</th><th>Status</th></tr></thead>
      <tbody>${mine.map(l => `<tr><td>${esc(fmtDate(l.from_date))}${l.to_date !== l.from_date ? ' – ' + esc(fmtDate(l.to_date)) : ''}</td><td>${esc((LV_TYPES[l.leave_type] || '').split(' / ')[0])}</td>
        <td class="num">${lvDays(l)}</td><td>${esc(l.reason)}${l.reject_reason ? `<div class="reason">${esc(l.reject_reason)}</div>` : ''}${l.approve_note ? `<div class="sub muted">${esc(l.approve_note)}</div>` : ''}${stepsHTML(l)}</td><td>${lvBadge(l)}</td></tr>`).join('') || emptyRow(5, 'No leave applications')}</tbody></table></div>
    </div>`;
  }
  function handoverCardHTML() {
    const mine = S.leaves.filter(l => l.alternate_user === S.me.id && l.status === 'pending' && l.handover_status === 'waiting');
    const due = S.leaves.filter(l => l.alternate_user === S.me.id && reportDue(l));
    const conf = S.leaves.filter(l => l.user_id === S.me.id && confirmDue(l));
    const confHTML = conf.length ? `<div class="card handover"><div class="card-head"><h3>✅ Confirm the work status / कामांचा status confirm करा (${conf.length})</h3></div>
      ${conf.map(l => `<div class="ho-item"><div style="flex:1">${esc(fmtDate(l.from_date))}${l.to_date !== l.from_date ? ' – ' + esc(fmtDate(l.to_date)) : ''} · <b>${esc(personName(l.alternate_user))}</b> ने दिलेला status:${reportHTML(l)}</div>
        <div class="ho-act"><button class="btn btn-green btn-sm" data-conf="${l.id}" data-ok="1">✔ Confirm</button><button class="btn btn-ghost btn-sm" data-conf="${l.id}" data-ok="0">परत पाठवा</button></div></div>`).join('')}</div>` : '';
    const dueHTML = confHTML + (due.length ? `<div class="card handover"><div class="card-head"><h3>📝 Handover report due / हँडओव्हर रिपोर्ट (${due.length})</h3></div>
      <p class="muted" style="margin:0 0 10px">रजेच्या दिवशी संध्याकाळी प्रत्येक कामाचा status (डन / पेंडिंग) टाका. रजेच्या काळात आलेली आणि तुम्ही केलेली इतर कामंही "+ नवीन काम" ने जोडा. रिपोर्ट त्यांच्याकडे confirm साठी जातो, मग Admin कडे.</p>
      ${due.map(l => `<form class="ho-item ho-report" data-rep="${l.id}"><div style="flex:1"><b>${esc(personName(l.user_id))}</b> रजेवर: ${esc(fmtDate(l.from_date))}${l.to_date !== l.from_date ? ' – ' + esc(fmtDate(l.to_date)) : ''}
        ${l.report_back_note ? `<div class="reason">त्यांनी रिपोर्ट परत पाठवला: ${esc(l.report_back_note)}</div>` : ''}
        ${workList(l).map((t, i) => repRow(i, esc(t), (l.report_items || [])[i])).join('')}
        <div class="rep-extra"></div><button class="btn btn-ghost btn-sm" type="button" data-addx>+ नवीन काम / Extra task</button></div>
        <div class="ho-act"><button class="btn btn-gold btn-sm" type="submit">Submit report / सबमिट</button></div></form>`).join('')}</div>` : '');
    // work I already accepted: stays visible until my report for it is in
    const acc = S.leaves.filter(l => l.alternate_user === S.me.id && l.handover_status === 'accepted' && ['pending', 'approved'].includes(l.status) && !l.final_approved_at && !l.report_at && !reportDue(l));
    const accHTML = acc.length ? `<div class="card handover"><div class="card-head"><h3>📌 मी स्वीकारलेली कामं / Accepted handovers (${acc.length})</h3></div>
      ${acc.map(l => `<div class="ho-item"><div style="flex:1"><b>${esc(personName(l.user_id))}</b> रजेवर: ${esc(fmtDate(l.from_date))}${l.to_date !== l.from_date ? ' – ' + esc(fmtDate(l.to_date)) : ''}
        <span class="badge ${l.status === 'approved' ? 'b-approved' : 'b-pending'}">${l.status === 'approved' ? 'रजा मंजूर' : 'Admin मंजुरी बाकी'}</span>
        <div class="ho-work">${workListHTML(l)}</div>
        <div class="sub muted">रजेच्या पहिल्या दिवशी संध्याकाळपासून इथे प्रत्येक कामाचा status (डन / पेंडिंग) टाकायचा रिपोर्ट येईल.</div></div></div>`).join('')}</div>` : '';
    if (!mine.length) return dueHTML + accHTML;
    return dueHTML + accHTML + `<div class="card handover"><div class="card-head"><h3>🤝 Work handover for you / तुमच्याकडे काम (${mine.length})</h3></div>
      ${mine.map(l => `<div class="ho-item"><div><b>${esc(personName(l.user_id))}</b> रजेवर: ${esc(fmtDate(l.from_date))}${l.to_date !== l.from_date ? ' – ' + esc(fmtDate(l.to_date)) : ''} ${l.is_late ? '<span class="badge b-rejected">उशिरा अर्ज</span>' : ''}
        <div class="ho-work">${workListHTML(l)}</div></div>
        <div class="ho-act"><button class="btn btn-green btn-sm" data-hook="${l.id}">✔ Accept / स्वीकारतो</button><button class="btn btn-ghost btn-sm" data-hono="${l.id}">Can't take / नाही</button></div></div>`).join('')}</div>`;
  }
  function handoverClick(e) {
    const ok = e.target.closest('[data-hook]'), no = e.target.closest('[data-hono]');
    if (!ok && !no) return false;
    const id = (ok || no).dataset[ok ? 'hook' : 'hono'];
    modal(ok ? 'काम स्वीकारायचं?' : 'काम घेता येत नाही', `<form class="form" id="hof"><div class="field full"><label>${ok ? 'Note (optional)' : 'Reason / कारण'}</label><input class="input" name="n" ${ok ? '' : 'required'}></div>
      <div class="form-actions"><button class="btn ${ok ? 'btn-green' : 'btn-red'}" type="submit">${ok ? 'Accept handover' : 'Decline'}</button></div></form>`, (w, close) => {
      const f = $('#hof', w); f.addEventListener('submit', ev => { ev.preventDefault(); busy(f.querySelector('button'), async () => {
        const { error } = await S.sb.rpc('leave_handover', { p_id: Number(id), p_accept: !!ok, p_note: f.elements.n.value.trim() || null });
        if (error) return fail(error);
        toast(ok ? 'स्वीकारलं ✔ अर्ज आता Admin कडे गेला' : 'नाकारलं. त्यांची रजा होणार नाही असं त्यांना कळवलं.', 'ok'); close(); await loadData(); route(); }); });
    });
    return true;
  }

  const repRow = (i, label, prev) => `<div class="rep-row"><div class="rep-task">${label === null ? `<input class="input" name="x${i}" placeholder="नवीन काम (रजेच्या काळात आलेलं)">` : `${i + 1}. ${label}`}</div>
    <div class="seg"><label><input type="radio" name="d${i}" value="1" ${prev && prev.done ? 'checked' : ''}> ✅ डन</label><label><input type="radio" name="d${i}" value="0" ${prev && !prev.done ? 'checked' : ''}> ⏳ पेंडिंग</label></div>
    <input class="input" name="r${i}" placeholder="Remark / शेरा (पेंडिंग असेल तर compulsory)" value="${esc((prev && prev.remark) || '')}"></div>`;
  function bindReports() {
    $$('form[data-rep]').forEach(f => {
      f.querySelector('[data-addx]').onclick = () => { const n = f.querySelectorAll('.rep-row').length; f.querySelector('.rep-extra').insertAdjacentHTML('beforeend', repRow(n, null)); };
    });
    $$('[data-conf]').forEach(b => b.onclick = () => confirmReport(b.dataset.conf, b.dataset.ok === '1'));
    $$('form[data-rep]').forEach(f => f.addEventListener('submit', e => {
      e.preventDefault();
      const l = S.leaves.find(x => String(x.id) === f.dataset.rep);
      const items = [];
      const n = f.querySelectorAll('.rep-row').length, base = workList(l);
      for (let i = 0; i < n; i++) {
        const extra = i >= base.length, t = extra ? f.elements['x' + i].value.trim() : base[i];
        if (extra && !t) continue;
        const d = f.querySelector(`[name=d${i}]:checked`), rm = f.elements['r' + i].value.trim();
        if (!d) return toast(`काम ${i + 1}: डन / पेंडिंग निवडा`, 'err');
        if (d.value === '0' && !rm) return toast(`काम ${i + 1}: पेंडिंग असेल तर शेरा लिहा`, 'err');
        items.push(extra ? { task: t, done: d.value === '1', remark: rm || null, extra: true } : { task: t, done: d.value === '1', remark: rm || null });
      }
      busy(f.querySelector('button[type=submit]'), async () => {
        const { error } = await S.sb.rpc('leave_report', { p_id: l.id, p_items: items });
        if (error) return fail(error);
        toast('रिपोर्ट सबमिट ✔ आता तो confirm साठी त्यांच्याकडे गेला', 'ok'); await loadData(); route();
      });
    }));
  }

  function confirmReport(id, ok) {
    modal(ok ? 'Status confirm करायचा?' : 'रिपोर्ट परत पाठवा', `<form class="form" id="crf">${ok ? '<p>Confirm केल्यावर रजा Admin कडे फायनल मंजुरीसाठी जाईल.</p>' : '<div class="field full"><label>काय दुरुस्त करायचं / What to correct</label><input class="input" name="n" required></div>'}
      <div class="form-actions"><button class="btn ${ok ? 'btn-green' : 'btn-red'}" type="submit">${ok ? 'Confirm' : 'Send back'}</button></div></form>`, (w, close) => {
      const f = $('#crf', w); f.addEventListener('submit', ev => { ev.preventDefault(); busy(f.querySelector('button'), async () => {
        const { error } = await S.sb.rpc('leave_report_confirm', { p_id: Number(id), p_ok: ok, p_note: ok ? null : f.elements.n.value.trim() });
        if (error) return fail(error);
        toast(ok ? 'Confirm ✔ आता Admin कडे फायनल मंजुरीसाठी' : 'रिपोर्ट परत पाठवला', 'ok'); close(); await loadData(); route(); }); });
    });
  }

  function bindLeaveForm() {
    const f = $('#lvForm'); if (!f) return;
    const el = f.elements;
    const chk = () => { $('#lvLate').hidden = !(el.from.value && el.from.value < today()); if (el.to.value < el.from.value) el.to.value = el.from.value; };
    el.from.addEventListener('input', chk); el.to.addEventListener('input', chk); chk();
    f.addEventListener('submit', e => {
      e.preventDefault();
      if (el.to.value < el.from.value) return toast('To date is before From date', 'err');
      if (!S.me.is_owner && !el.alt.value) return toast('Choose who will handle your work / काम कोण पाहणार ते निवडा', 'err');
      if (!S.me.is_owner && !el.work.value.trim()) return toast('Write the pending work list / बाकी कामं लिहा', 'err');
      const late = el.from.value < today();
      const go = () => busy(f.querySelector('button[type=submit]'), async () => {
        const { error } = await S.sb.from('leave_requests').insert({ user_id: S.me.id, from_date: el.from.value, to_date: el.to.value, leave_type: el.type.value, reason: el.reason.value.trim(), alternate_user: el.alt.value || null, pending_work: el.work.value.trim() || null });
        if (error) return fail(error);
        toast(late ? 'उशिरा अर्ज पाठवला. आधी सहकाऱ्याकडे, मग Admin कडे वेगळा दिसेल.' : 'अर्ज पाठवला ✔ आधी सहकाऱ्याकडे स्वीकृतीसाठी गेला', 'ok'); await loadData(); route();
      });
      if (!late) return go();
      modal('उशिरा अर्ज', `<p class="reason" style="font-size:15px">⚠ ${esc(LATE_WARN)}</p><div class="form-actions"><button class="btn btn-ghost" data-close>Back</button><button class="btn btn-gold" data-ok>तरीही पाठवा</button></div>`,
        (w, close) => { $('[data-ok]', w).onclick = () => { close(); go(); }; });
    });
  }

  function adminLeaveHTML() {
    const pend = S.leaves.filter(l => l.status === 'pending').sort((a, b) => (b.is_late - a.is_late) || a.from_date.localeCompare(b.from_date));
    const done = S.leaves.filter(l => l.status !== 'pending').sort((a, b) => b.from_date.localeCompare(a.from_date)).slice(0, 40);
    const row = (l, act) => `<tr><td><b>${esc(personName(l.user_id))}</b></td><td>${esc(fmtDate(l.from_date))}${l.to_date !== l.from_date ? ' – ' + esc(fmtDate(l.to_date)) : ''}<div class="sub">applied ${esc(fmtDate(l.created_at))}</div></td>
      <td>${esc((LV_TYPES[l.leave_type] || '').split(' / ')[0])}</td><td class="num">${lvDays(l)}</td><td>${esc(l.reason)}${l.alternate_user ? `<div class="ho-admin"><div><b>Covering / काम पाहणार:</b> ${esc(personName(l.alternate_user))}</div><div class="sub">Handed-over work / दिलेली कामं:</div>${workListHTML(l)}${l.report_at ? `<div class="sub"><b>Handover report</b> (${esc(fmtDateTime(l.report_at))}):</div>${reportHTML(l)}` : ''}</div>` : ''}${l.reject_reason ? `<div class="reason">${esc(l.reject_reason)}</div>` : ''}${l.approve_note ? `<div class="sub muted">${esc(l.approve_note)}</div>` : ''}</td>
      <td>${lvBadge(l)}${stepsHTML(l)}</td><td>${act === 'final' ? `<button class="btn btn-green btn-sm" data-lvfinal="${l.id}">Final approve</button>` : act ? (l.handover_status === 'accepted' ? `<button class="btn btn-green btn-sm" data-lvok="${l.id}">Approve</button> ` : '<span class="sub muted">सहकाऱ्याची वाट</span> ') + `<button class="btn btn-red btn-sm" data-lvno="${l.id}">Reject</button>` : ''}</td></tr>`;
    const head = '<thead><tr><th>On leave / रजेवर</th><th>Dates</th><th>Type</th><th class="num">Days</th><th>Reason</th><th>Status</th><th></th></tr></thead>';
    return `${pend.some(l => l.is_late) ? `<div class="notice" style="margin-bottom:12px">⚠ ${pend.filter(l => l.is_late).length} उशिरा अर्ज: रजा आधीच घेतली गेली. मंजुरी देताना टीप लिहावी लागते. मंजुरी होईपर्यंत त्या दिवसांचा पगार थांबवता येतो.</div>` : ''}
      ${(() => { const rp = S.leaves.filter(reportDue); return rp.length ? `<div class="notice" style="margin-bottom:12px">📝 ${rp.length} हँडओव्हर रिपोर्ट बाकी: ${rp.map(l => `${esc(personName(l.alternate_user))} (${esc(personName(l.user_id))} च्या रजेचा)`).join(', ')}. रिपोर्ट येईपर्यंत ती रजा हजेरीत "रिपोर्ट बाकी" दिसते.</div>` : ''; })()}
      ${(() => { const fd = S.leaves.filter(finalDue); return fd.length ? `<h3 style="margin:0 0 8px">Final approval / फायनल मंजुरी (${fd.length})</h3><div class="table-wrap" style="margin-bottom:16px"><table>${head}<tbody>${fd.map(l => row(l, 'final')).join('')}</tbody></table></div>` : ''; })()}
      <h3 style="margin:0 0 8px">Waiting for approval (${pend.length})</h3>
      <div class="table-wrap"><table>${head}<tbody>${pend.map(l => row(l, true)).join('') || emptyRow(7, 'No pending leave')}</tbody></table></div>
      <h3 style="margin:18px 0 8px">Recent decisions</h3>
      <div class="table-wrap"><table>${head}<tbody>${done.map(l => row(l, false)).join('') || emptyRow(7, 'Nothing yet')}</tbody></table></div>`;
  }
  function decideLeave(id, ok) {
    const l = S.leaves.find(x => String(x.id) === String(id));
    modal(`${ok ? 'Approve' : 'Reject'} leave · ${personName(l.user_id)}`, `<form class="form" id="lvd">
      ${l.is_late ? `<div class="field full reason">⚠ उशिरा अर्ज (रजा ${esc(fmtDate(l.from_date))} पासून, अर्ज ${esc(fmtDate(l.created_at))} ला).</div>` : ''}
      <div class="field full"><label>${ok ? 'Note' + (l.is_late ? ' (compulsory for late application)' : ' (optional)') : 'Reason for rejecting'}</label><input class="input" name="n" ${!ok || l.is_late ? 'required' : ''}></div>
      <div class="form-actions"><button class="btn ${ok ? 'btn-green' : 'btn-red'}" type="submit">${ok ? 'Approve' : 'Reject'}</button></div></form>`, (w, close) => {
      const f = $('#lvd', w);
      f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button'), async () => {
        const n = f.elements.n.value.trim();
        const { error } = await S.sb.from('leave_requests').update(ok ? { status: 'approved', approve_note: n || null } : { status: 'rejected', reject_reason: n }).eq('id', l.id);
        if (error) return fail(error);
        toast(ok ? 'Leave approved ✔ फायनल मंजुरीपर्यंत हजेरीत "प्रलंबित" दिसेल' : 'Leave rejected', 'ok'); close(); await loadData(); route();
      }); });
    });
  }
  function finalApproveLeave(id) {
    const l = S.leaves.find(x => String(x.id) === String(id));
    modal(`Final approval · ${personName(l.user_id)}`, `<p>${esc(fmtDate(l.from_date))}${l.to_date !== l.from_date ? ' – ' + esc(fmtDate(l.to_date)) : ''} · ${esc((LV_TYPES[l.leave_type] || '').split(' / ')[0])} · काम पाहणार: <b>${esc(personName(l.alternate_user))}</b></p>
      <div class="sub">कामांचा status (${esc(personName(l.user_id))} ने confirm केला):</div>${reportHTML(l)}
      <p class="muted">फायनल मंजुरीनंतर ही रजा हजेरीत मंजूर रजा धरली जाईल, पगारावर परिणाम नाही.</p>
      <div class="form-actions"><button class="btn btn-ghost" data-close>Back</button><button class="btn btn-green" data-ok>Final approve</button></div>`, (w, close) => {
      $('[data-ok]', w).onclick = e => busy(e.currentTarget, async () => {
        const { error } = await S.sb.from('leave_requests').update({ final_approved_at: new Date().toISOString() }).eq('id', l.id);
        if (error) return fail(error);
        toast('फायनल मंजुरी ✔ रजा हजेरीत पक्की झाली', 'ok'); close(); await loadData(); route();
      });
    });
  }
  // late leave still pending, or leave whose process is not complete, in a pay cycle → pay may be held
  const payHold = (uid, from, to) => S.leaves.some(l => l.user_id === uid && l.from_date <= to && l.to_date >= from && ((l.is_late && l.status === 'pending') || (l.status === 'approved' && !l.final_approved_at)));

  // =====================================================================
  //  STATIONERY REQUESTS / स्टेशनरी
  // =====================================================================
  const isPurchaser = () => isAdmin() || !!(S.me && S.me.can_buy_stationery && S.me.active);
  const itemsText = items => (Array.isArray(items) ? items : []).map(x => `${x.name}${num(x.qty) > 1 ? ' ×' + x.qty : ''}`).join(', ');
  const stBadge = s => `<span class="badge b-${{ requested: 'pending', purchased: 'approved', cancelled: 'rejected' }[s] || 'type'}">${esc({ requested: 'Requested / मागितलं', purchased: 'Bought / आणलं', cancelled: 'Cancelled' }[s] || s)}</span>`;

  function viewStationery() {
    setTitle('Stationery / स्टेशनरी', 'Ask for stationery; the buyer sees everyone\u2019s list');
    if (S.statMissing) { $('#view').innerHTML = '<div class="card setup"><h3>Setup pending</h3><p>Supabase मध्ये <code>stationery-assets.sql</code> एकदा Run करा.</p></div>'; return; }
    const mine = S.stationery.filter(r => r.requested_by === S.me.id);
    const open = S.stationery.filter(r => r.status === 'requested');
    const buyer = isPurchaser();
    const buyers = S.profileList.filter(p => p.active && (p.role === 'admin' || p.can_buy_stationery)).map(p => realName(p) || p.email).join(', ') || 'Admin';
    // combine same items for the buyer
    const combined = {};
    open.forEach(r => (r.items || []).forEach(x => {
      const k = String(x.name || '').trim().toLowerCase(); if (!k) return;
      const c = combined[k] || (combined[k] = { name: String(x.name).trim(), qty: 0, who: [] });
      c.qty += Math.max(1, num(x.qty)); c.who.push(`${personName(r.requested_by)} (${Math.max(1, num(x.qty))})`);
    }));
    $('#view').innerHTML = `
      <div class="card" style="max-width:760px">
        <div class="card-head"><h3>New request / नवीन मागणी</h3><span class="hint">आणणारे: ${esc(buyers)}</span></div>
        <form class="form" id="stForm" autocomplete="off">
          <div class="field full"><label>Items / काय हवं (नाव, नग)</label><div id="stItems"></div>
            <button class="btn btn-ghost btn-sm" type="button" id="stAdd">+ Add item / आणखी</button></div>
          <div class="field full"><label>Note / टीप</label><input class="input" name="note" placeholder="e.g. needed for registration desk"></div>
          <div class="form-actions"><button class="btn btn-gold" type="submit">Submit request / मागणी पाठवा</button></div>
        </form>
      </div>
      ${buyer ? `<div class="card">
        <div class="card-head"><h3>All open requests / सगळ्या मागण्या (${open.length})</h3>
          <button class="btn btn-gold btn-sm" id="stBought" ${open.length ? '' : 'disabled'}>🛒 Bought selected, add bill / आणलं, बिल टाका</button></div>
        ${Object.keys(combined).length ? `<div class="notice" style="margin-bottom:12px"><b>Shopping list / खरेदी यादी:</b><ul class="mini-list">${Object.values(combined).map(c => `<li><div><b>${esc(c.name)}</b><div class="sub muted">${esc(c.who.join(', '))}</div></div><div class="amt">× ${c.qty}</div></li>`).join('')}</ul></div>` : ''}
        <div class="table-wrap"><table><thead><tr><th></th><th>Date</th><th>Person</th><th>Items</th><th>Note</th><th></th></tr></thead>
        <tbody>${open.map(r => `<tr><td><input type="checkbox" data-pick="${r.id}" checked></td><td>${esc(fmtDate(r.req_date))}</td><td>${esc(personName(r.requested_by))}</td>
          <td>${esc(itemsText(r.items))}</td><td>${esc(r.note || '')}</td><td><button class="btn btn-ghost btn-sm" data-cancel="${r.id}">Cancel</button></td></tr>`).join('') || emptyRow(6, 'No open requests')}</tbody></table></div>
      </div>` : ''}
      <div class="card"><div class="card-head"><h3>${buyer ? 'All requests' : 'My requests / माझ्या मागण्या'}</h3></div>
        <div class="table-wrap"><table><thead><tr><th>Date</th>${buyer ? '<th>Person</th>' : ''}<th>Items</th><th>Status</th><th>Bill</th></tr></thead>
        <tbody>${(buyer ? S.stationery : mine).slice(0, 60).map(r => `<tr><td>${esc(fmtDate(r.req_date))}<div class="sub">#${r.id}</div></td>${buyer ? `<td>${esc(personName(r.requested_by))}</td>` : ''}
          <td>${esc(itemsText(r.items))}${r.cancel_reason ? `<div class="reason">${esc(r.cancel_reason)}</div>` : ''}</td><td>${stBadge(r.status)}${r.purchased_at ? `<div class="sub">${esc(fmtDate(r.purchased_at))}</div>` : ''}</td>
          <td>${r.expense_id ? `Expense #${r.expense_id}` : ''}</td></tr>`).join('') || emptyRow(buyer ? 5 : 4, 'No requests yet')}</tbody></table></div></div>`;
    const f = $('#stForm'), box = $('#stItems');
    const row = () => box.insertAdjacentHTML('beforeend', `<div class="item-row st-row"><input class="input" data-k="name" placeholder="Item / वस्तू" list="stList"><input class="input" data-k="qty" type="number" min="1" value="1" inputmode="numeric"><button class="btn btn-ghost btn-sm" type="button" data-del>✕</button></div>`);
    box.insertAdjacentHTML('beforebegin', `<datalist id="stList">${(C.STATIONERY_ITEMS || []).map(x => `<option>${esc(x)}</option>`).join('')}</datalist>`);
    row(); $('#stAdd').onclick = row;
    box.onclick = e => { const d = e.target.closest('[data-del]'); if (d && $$('.st-row', box).length > 1) d.closest('.st-row').remove(); };
    f.addEventListener('submit', e => {
      e.preventDefault();
      const items = $$('.st-row', box).map(r => ({ name: $('[data-k=name]', r).value.trim(), qty: Math.max(1, num($('[data-k=qty]', r).value)) })).filter(x => x.name);
      if (!items.length) return toast('Add at least one item / किमान एक वस्तू टाका', 'err');
      busy(f.querySelector('button[type=submit]'), async () => {
        const { error } = await S.sb.from('stationery_requests').insert({ items, note: f.elements.note.value.trim() || null, requested_by: S.me.id });
        if (error) return fail(error);
        toast('Request sent ✔ मागणी पाठवली', 'ok'); await loadData(); route();
      });
    });
    if (!buyer) return;
    $('#view').onclick = e => {
      const c = e.target.closest('[data-cancel]');
      if (c) return modal('Cancel request', `<form class="form" id="scf"><div class="field full"><label>Reason / कारण</label><input class="input" name="r" required></div><div class="form-actions"><button class="btn btn-red" type="submit">Cancel request</button></div></form>`, (w, close) => {
        const ff = $('#scf', w); ff.addEventListener('submit', ev => { ev.preventDefault(); busy(ff.querySelector('button'), async () => {
          const { error } = await S.sb.from('stationery_requests').update({ status: 'cancelled', cancel_reason: ff.elements.r.value.trim() }).eq('id', c.dataset.cancel);
          if (error) return fail(error); toast('Cancelled'); close(); await loadData(); route(); }); });
      });
      if (e.target.closest('#stBought')) {
        const ids = $$('[data-pick]').filter(x => x.checked).map(x => x.dataset.pick);
        if (!ids.length) return toast('Tick the requests you bought / आणलेल्या मागण्या टिक करा', 'err');
        const agg = {};
        S.stationery.filter(r => ids.includes(String(r.id))).forEach(r => (r.items || []).forEach(x => {
          const k = String(x.name).trim().toLowerCase(); (agg[k] = agg[k] || { name: String(x.name).trim(), qty: 0 }).qty += Math.max(1, num(x.qty)); }));
        S.stationeryDraft = { ids, items: Object.values(agg) };
        location.hash = '#new-expense';
      }
    };
  }

  // after the buyer's bill is saved as an expense
  async function linkStationery(expenseId) {
    const d = S.stationeryDraft; S.stationeryDraft = null;
    if (!d || !expenseId) return;
    const { error } = await S.sb.from('stationery_requests').update({ status: 'purchased', expense_id: expenseId }).in('id', d.ids.map(Number));
    if (error) fail(error); else toast(`${d.ids.length} stationery request(s) marked bought ✔`, 'ok');
  }

  // =====================================================================
  //  COMPANY ASSETS / कंपनीच्या वस्तू
  // =====================================================================
  const asBadge = s => `<span class="badge b-${{ active: 'approved', available: 'pending', returned: 'type', lost: 'rejected', damaged: 'due' }[s] || 'type'}">${esc({ active: 'With holder', available: 'With company', returned: 'Returned', lost: 'Lost', damaged: 'Damaged' }[s] || s)}</span>`;
  const holderText = a => a.status === 'available' || (!a.holder_user && a.holder_type !== 'site') ? '🏢 Company / कंपनीकडे' : a.holder_type === 'site' ? `📍 ${a.site_name || ''}` : `👤 ${personName(a.holder_user)}`;
  const hoPending = id => (S.handovers || []).find(h => h.asset_id === id && h.status === 'pending');
  const hoTo = h => h.to_user ? personName(h.to_user) : 'Company / Admin';
  // the Return / Handover cell: a button for the holder (or Admin), or where a pending handover stands
  function hoCell(a) {
    const h = hoPending(a.id);
    if (h) return `<span class="badge b-pending">⏳ ${esc(hoTo(h))} कडे स्वीकृती बाकी</span>`;
    const can = isAdmin() ? ['active', 'returned'].includes(a.status) : a.holder_user === S.me.id && a.status === 'active';
    return can ? `<button class="btn btn-gold btn-sm" data-ashand="${a.id}">↩ Return / Handover</button>` : '';
  }

  function assetForm(a) {
    const admin = isAdmin();
    const catList = (C.ASSET_CATEGORIES || []).slice(); if (a && a.category && !catList.includes(a.category)) catList.push(a.category);
    const cats = catList.map(c => `<option ${a && a.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('');
    const v = k => esc(a && a[k] != null ? a[k] : '');
    const people = S.profileList.filter(p => p.active).map(p => `<option value="${p.id}" ${(a ? a.holder_user : S.me.id) === p.id ? 'selected' : ''}>${esc(realName(p) || p.email)}</option>`).join('');
    return `<form class="form" id="asForm" autocomplete="off">
      <div class="field full"><label>Product / वस्तू निवडा <span class="req">*</span></label><select class="input" name="category" required><option value="">Select…</option>${cats}</select></div>
      <div class="as-more" id="asMore" ${a ? '' : 'hidden'}>
      <div class="field"><label><span data-lbl="name">Product name</span> <span class="req">*</span></label><input class="input" name="asset_name" required value="${v('asset_name')}" placeholder="e.g. Dell Latitude 3420"></div>
      <div class="field"><label><span data-lbl="company">Company name</span> <span class="req">*</span></label><input class="input" name="company_name" value="${v('company_name')}" placeholder="Brand"></div>
      <div class="field" data-for="model"><label>Model number</label><input class="input" name="model_no" value="${v('model_no')}"></div>
      <div class="field" data-for="serial"><label data-lbl="serial">Serial no.</label><input class="input" name="serial_no" value="${v('serial_no')}"></div>
      <div class="field" data-for="mobile"><label>Mobile / SIM number <span class="req" data-req="mobile">*</span></label><input class="input" name="mobile_no" value="${v('mobile_no')}" inputmode="tel" maxlength="13" placeholder="10 digit"></div>
      <div class="field full" data-for="charger"><label>Given with / सोबत दिलं</label><div class="seg">
        <label data-for="charger"><input type="checkbox" name="with_charger" ${!a || a.with_charger !== false ? 'checked' : ''}> 🔌 Charger</label>
        <label data-for="mouse"><input type="checkbox" name="with_mouse" ${!a || a.with_mouse !== false ? 'checked' : ''}> 🖱️ Mouse</label></div></div>
      <div class="field full" data-for="device"><label>Device info / डिव्हाइस माहिती</label><textarea class="input" name="device_info" rows="4" placeholder="Settings → About मधली माहिती इथे copy-paste करा (Processor, RAM, Windows, Device ID…)">${v('device_info')}</textarea></div>
      <div class="field"><label>Price (₹) / किंमत</label><input class="input" type="number" min="0" step="0.01" name="price" value="${v('price')}" inputmode="decimal"></div>
      <div class="field"><label>Qty / नग</label><input class="input" type="number" min="1" name="qty" value="${a ? a.qty : 1}"></div>
      <div class="field"><label>Condition / स्थिती</label><input class="input" name="condition" value="${v('condition')}" placeholder="New / good / repair needed"></div>
      </div>
      <div class="field"><label>Received on / कधी मिळालं</label><input class="input" type="date" name="received_on" value="${a ? a.received_on || '' : today()}" max="${today()}"></div>
      ${admin ? `<div class="field full"><label>Where is it? / कुठे आहे</label><div class="seg">
          <label><input type="radio" name="ht" value="employee" ${!a || a.holder_type === 'employee' ? 'checked' : ''}> 👤 With an employee</label>
          <label><input type="radio" name="ht" value="site" ${a && a.holder_type === 'site' ? 'checked' : ''}> 📍 At a site / office</label></div></div>
        <div class="field" data-ht="employee"><label>Employee</label><select class="input" name="holder_user">${people}</select></div>
        <div class="field" data-ht="site"><label>Site / office name</label><input class="input" name="site_name" value="${esc(a ? a.site_name || '' : '')}" placeholder="e.g. project site office" list="siteList"><datalist id="siteList">${[...new Set(S.assets.map(x => x.site_name).filter(Boolean))].map(x => `<option>${esc(x)}</option>`).join('')}</datalist></div>
        ${a ? `<div class="field"><label>Status</label><select class="input" name="status">${['active', 'returned', 'lost', 'damaged'].map(s => `<option value="${s}" ${a.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>` : ''}` : ''}
      ${a ? '' : `<div class="field full"><label>Photo / फोटो <span class="badge b-pending" id="asPhotoReq">Compulsory</span></label>
        <label class="file-drop"><input type="file" name="photo" accept="image/*"><div class="big">📷 Take a photo or choose from gallery</div></label>
        <div class="file-preview" id="asPrev"></div></div>`}
      <div class="field full"><label>Note / टीप</label><input class="input" name="note" value="${esc(a ? a.note || '' : '')}"></div>
      <div class="form-actions"><button class="btn btn-gold" type="submit">${a ? 'Save' : 'Add asset / वस्तू जोडा'}</button></div>
    </form>`;
  }

  function assetKind(cat) {
    const c = String(cat || '').toLowerCase();
    if (c.startsWith('laptop') || c.startsWith('desktop')) return 'laptop';
    if (c.startsWith('mobile')) return 'mobile';
    if (c.startsWith('sim')) return 'sim';
    if (c === 'other' || !c) return 'other';
    return 'device';
  }
  function assetDetails(a) {
    return [a.company_name, a.model_no, a.mobile_no ? '📱 ' + a.mobile_no : '', a.with_charger ? '🔌 charger' : '', a.with_mouse ? '🖱️ mouse' : '', a.price ? inr(a.price) : ''].filter(Boolean).join(' · ');
  }
  function bindAssetForm(root, a, done) {
    const f = $('#asForm', root), el = f.elements;
    const ht = () => (f.querySelector('[name=ht]:checked') || {}).value || 'employee';
    const sync = () => $$('[data-ht]', f).forEach(x => { x.hidden = x.dataset.ht !== ht(); });
    $$('[name=ht]', f).forEach(r => r.addEventListener('change', sync)); sync();
    const kind = () => assetKind(el.category.value);
    const syncKind = () => {
      const k = kind(), on = !!el.category.value;
      $('#asMore', root).hidden = !on;
      const show = { model: k !== 'sim', serial: k !== 'sim', mobile: k === 'sim' || k === 'mobile', charger: k === 'mobile' || k === 'laptop', mouse: k === 'laptop', device: k === 'laptop' };
      $$('[data-for]', f).forEach(x => { x.hidden = !show[x.dataset.for]; });
      $('[data-lbl=company]', f).textContent = k === 'sim' ? 'SIM company / operator' : 'Company name';
      $('[data-lbl=serial]', f).textContent = k === 'mobile' ? 'IMEI / serial no.' : 'Serial no.';
      $('[data-lbl=name]', f).textContent = k === 'other' ? 'Product name (कोणती वस्तू)' : 'Product name';
      $('[data-req=mobile]', f).hidden = k !== 'sim';
      el.asset_name.placeholder = { laptop: 'e.g. Dell Latitude 3420', mobile: 'e.g. Redmi 12', sim: 'e.g. Office SIM 1', other: 'वस्तूचं नाव' }[k] || 'e.g. HP LaserJet';
      if (!a && k === 'sim' && !el.asset_name.value) el.asset_name.value = 'SIM card';
      const pr = $('#asPhotoReq', root); if (pr) { pr.textContent = k === 'sim' ? 'Optional / ऐच्छिक' : 'Compulsory'; pr.className = 'badge ' + (k === 'sim' ? 'b-nobill' : 'b-pending'); }
    };
    el.category.addEventListener('change', syncKind); syncKind();
    if (el.photo) el.photo.addEventListener('change', () => { const p = el.photo.files[0]; $('#asPrev', root).innerHTML = p ? `<img alt="" src="${URL.createObjectURL(p)}"><div><b>${esc(p.name)}</b></div>` : ''; });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const admin = isAdmin();
      const k = kind(), shown = n => !el[n].closest('[data-for]') || !el[n].closest('[data-for]').hidden;
      const txt = n => (shown(n) && el[n].value.trim()) || null;
      const row = { asset_name: el.asset_name.value.trim(), category: el.category.value || null, serial_no: txt('serial_no'),
        company_name: el.company_name.value.trim() || null, model_no: txt('model_no'), mobile_no: txt('mobile_no'), device_info: txt('device_info'),
        with_charger: shown('with_charger') ? el.with_charger.checked : null, with_mouse: shown('with_mouse') ? el.with_mouse.checked : null,
        price: el.price.value === '' ? null : num(el.price.value),
        qty: Math.max(1, num(el.qty.value)), condition: el.condition.value.trim() || null, received_on: el.received_on.value || null, note: el.note.value.trim() || null };
      if (!row.category) return toast('Select the product / वस्तू निवडा', 'err');
      if (!row.company_name) return toast(k === 'sim' ? 'SIM company लिहा' : 'Company name लिहा', 'err');
      if (k === 'sim' && !/^\+?\d{10,12}$/.test(row.mobile_no || '')) return toast('SIM चा 10 अंकी नंबर टाका', 'err');
      if (row.mobile_no && !/^\+?\d{10,12}$/.test(row.mobile_no)) return toast('Mobile number 10 digits', 'err');
      if (admin) {
        row.holder_type = ht();
        row.holder_user = row.holder_type === 'employee' ? el.holder_user.value : null;
        row.site_name = row.holder_type === 'site' ? el.site_name.value.trim() : null;
        if (row.holder_type === 'site' && !row.site_name) return toast('Type the site name / साईटचं नाव लिहा', 'err');
        if (a && el.status) row.status = el.status.value;
      } else Object.assign(row, { holder_type: 'employee', holder_user: S.me.id, site_name: null });
      if (!row.asset_name) return toast('Type the item name', 'err');
      let photo = el.photo ? el.photo.files[0] : null;
      if (!a && !photo && k !== 'sim') return toast('Photo is compulsory / फोटो टाका', 'err');   // SIM: photo optional
      busy(f.querySelector('button[type=submit]'), async () => {
        if (!a && photo) {
          photo = await compressImage(photo);
          const up = await putFile(`${row.holder_user || S.me.id}/${Date.now()}-asset-${photo.name.replace(/[^\w.\-]+/g, '_').slice(-50)}`, photo);
          if (up.error) return fail(up.error);
          row.photo_path = up.path;
        }
        const { error } = a ? await S.sb.from('company_assets').update(row).eq('id', a.id) : await S.sb.from('company_assets').insert(row);
        if (error) return fail(error);
        toast(a ? 'Saved ✔' : 'Asset added ✔ वस्तू जोडली', 'ok'); done && done(); await loadData(); route();
      });
    });
  }

  function viewAssets() {
    const admin = isAdmin();
    setTitle('Company Assets / कंपनीच्या वस्तू', admin ? 'Who and which site has which company item' : 'Company items you have');
    if (S.statMissing) { $('#view').innerHTML = '<div class="card setup"><h3>Setup pending</h3><p>Supabase मध्ये <code>stationery-assets.sql</code> एकदा Run करा.</p></div>'; return; }
    const list = admin ? S.assets : S.assets.filter(a => a.holder_user === S.me.id);
    const yn = v => v === true ? 'Yes' : v === false ? 'No' : '—';
    const table = rows => `<div class="table-wrap"><table class="as-tbl xl"><thead><tr><th class="num">Sr.</th><th>Item</th><th>Type</th><th>Company</th><th>Model</th><th>Mobile no.</th><th>Serial / IMEI</th><th>Charger</th><th>Mouse</th><th>Condition</th><th class="num">Qty</th><th class="num">Price</th>${admin ? '<th>Where</th>' : ''}<th>Status</th><th>Return / Handover</th><th></th></tr></thead>
      <tbody>${rows.map((a, i) => `<tr><td class="num">${i + 1}</td><td><b>${esc(a.asset_name)}</b></td><td>${esc(a.category || '')}</td><td>${esc(a.company_name || '—')}</td><td>${esc(a.model_no || '—')}</td><td>${esc(a.mobile_no || '—')}</td><td>${esc(a.serial_no || '—')}</td>
        <td>${yn(a.with_charger)}</td><td>${yn(a.with_mouse)}</td><td>${esc(a.condition || '—')}</td><td class="num">${a.qty}</td><td class="num">${a.price ? inr(a.price) : '—'}</td>${admin ? `<td>${esc(holderText(a))}</td>` : ''}<td>${asBadge(a.status)}</td><td>${hoCell(a)}</td>
        <td>${a.photo_path ? `<button class="btn btn-ghost btn-sm" data-asphoto="${esc(a.photo_path)}">📷</button> ` : ''}${admin ? `<button class="btn btn-dark btn-sm" data-asedit="${a.id}">Edit</button>` : ''}</td></tr>`).join('') || emptyRow(admin ? 16 : 15, 'No assets yet')}</tbody></table></div>`;
    let groups = '';
    if (admin) {
      const by = {};
      list.forEach(a => { const k = a.holder_type === 'site' ? '📍 ' + (a.site_name || '') : '👤 ' + personName(a.holder_user); (by[k] = by[k] || []).push(a); });
      groups = Object.keys(by).sort().map(k => `<div class="card"><div class="card-head"><h3>${esc(k)}</h3><span class="hint">${by[k].length} item(s)</span></div>${table(by[k])}</div>`).join('');
    }
    $('#view').innerHTML = `
      <div class="card" style="max-width:860px"><div class="card-head"><h3>${admin ? 'Add asset (employee or site)' : 'Add an item I have / माझ्याकडची वस्तू'}</h3></div>${assetForm(null)}</div>
      ${hoWaitingHTML()}
      ${admin ? (groups || '<div class="card"><div class="empty">No assets yet</div></div>') : `<div class="card"><div class="card-head"><h3>My assets / माझ्याकडच्या वस्तू</h3></div>${table(list)}</div>`}
      ${hoHistoryHTML()}`;
    bindAssetForm($('#view'), null);
    $('#view').onclick = e => {
      const ph = e.target.closest('[data-asphoto]'); if (ph) return openBill(ph.dataset.asphoto);
      const ed = e.target.closest('[data-asedit]');
      if (ed) { const a = S.assets.find(x => String(x.id) === ed.dataset.asedit); modal(`Edit · ${a.asset_name}`, assetForm(a), (w, close) => bindAssetForm(w, a, close)); return; }
      const hb = e.target.closest('[data-ashand]'); if (hb) return handoverDialog(S.assets.find(x => String(x.id) === hb.dataset.ashand));
      const ok = e.target.closest('[data-hook]'); if (ok) return decideHandover(+ok.dataset.hook, true, ok);
      const no = e.target.closest('[data-hono]'); if (no) return decideHandover(+no.dataset.hono, false, no);
      const cx = e.target.closest('[data-hocancel]'); if (cx) return decideHandover(+cx.dataset.hocancel, false, cx, true);
    };
  }

  // handovers I have to accept (to me, or back to the company for Admin)
  function hoWaitingHTML() {
    const mine = (S.handovers || []).filter(h => h.status === 'pending' && (h.to_user === S.me.id || (!h.to_user && isAdmin())));
    if (!mine.length) return '';
    return `<div class="card ho-wait"><div class="card-head"><h3>स्वीकारायच्या वस्तू / To accept</h3><span class="hint">${mine.length}</span></div>
      ${mine.map(h => `<div class="ho-row"><div><b>${esc(h.asset_name)}</b> <span class="muted">${esc(h.category || '')}</span>
        <div class="sub">${esc(personName(h.from_user || h.created_by))} → ${esc(hoTo(h))} · ${fmtDate(String(h.created_at).slice(0, 10))}${h.note ? ' · ' + esc(h.note) : ''}</div></div>
        <div class="ho-btns"><button class="btn btn-green btn-sm" data-hook="${h.id}">✔ Accept / मिळाली</button><button class="btn btn-ghost btn-sm" data-hono="${h.id}">✖ Reject</button></div></div>`).join('')}</div>`;
  }
  // every Return / Handover I am part of, with its acceptance status
  function hoHistoryHTML() {
    const list = (S.handovers || []).slice(0, 50);
    if (!list.length) return '';
    const st = h => h.status === 'pending' ? `<span class="badge b-pending">⏳ ${esc(hoTo(h))} कडे स्वीकृती बाकी</span>`
      : h.status === 'accepted' ? `<span class="badge b-approved">✔ ${h.to_user ? 'स्वीकारली' : 'परत घेतली'} · ${esc(personName(h.decided_by))} · ${fmtDate(String(h.decided_at).slice(0, 10))}</span>`
      : h.status === 'rejected' ? `<span class="badge b-rejected">✖ नाकारली${h.reply_note ? ': ' + esc(h.reply_note) : ''}</span>` : '<span class="badge b-type">रद्द</span>';
    return `<div class="card"><div class="card-head"><h3>Return / Handover history</h3></div><div class="table-wrap"><table class="as-tbl xl"><thead><tr><th class="num">Sr.</th><th>Item</th><th>From</th><th>To</th><th>Date</th><th>Note</th><th>Status</th><th></th></tr></thead>
      <tbody>${list.map((h, i) => `<tr><td class="num">${i + 1}</td><td><b>${esc(h.asset_name)}</b></td><td>${esc(personName(h.from_user || h.created_by))}</td><td>${esc(hoTo(h))}</td><td>${fmtDate(String(h.created_at).slice(0, 10))}</td><td>${esc(h.note || '')}</td><td>${st(h)}</td>
        <td>${h.status === 'pending' && (h.created_by === S.me.id || isAdmin()) && !(h.to_user === S.me.id || (!h.to_user && isAdmin())) ? `<button class="btn btn-ghost btn-sm" data-hocancel="${h.id}">Cancel</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>`;
  }
  function handoverDialog(a) {
    if (!a) return;
    const others = activePeople().filter(p => p.id !== a.holder_user).map(p => `<option value="${p.id}">${esc(realName(p) || p.email)}</option>`).join('');
    modal(`Return / Handover · ${a.asset_name}`, `<form class="form" id="hoForm">
        <div class="field full"><label>कोणाला द्यायची? / Give to</label>
          <div class="seg seg-col"><label><input type="radio" name="to" value="company" checked> 🏢 कंपनीला परत (Return to company / Admin)</label>
          <label><input type="radio" name="to" value="person"> 👤 दुसऱ्या कर्मचाऱ्याला (Handover to a colleague)</label></div></div>
        <div class="field full" data-hop hidden><label>Employee</label><select class="input" name="person"><option value="">Select…</option>${others}</select></div>
        <div class="field full"><label>Note / टीप (optional)</label><input class="input" name="note" placeholder="उदा. charger सकट दिला"></div>
        <div class="muted full">घेणाऱ्याने Accept केल्यावरच वस्तू त्याच्या नावावर जाते. तोपर्यंत ती तुमच्याच नावावर राहते.</div>
        <div class="form-actions"><button class="btn btn-gold" type="submit">Send / पाठवा</button></div></form>`, (w, close) => {
      const f = $('#hoForm', w), el = f.elements;
      const sync = () => { $('[data-hop]', f).hidden = (f.querySelector('[name=to]:checked') || {}).value !== 'person'; };
      $$('[name=to]', f).forEach(r => r.addEventListener('change', sync));
      f.addEventListener('submit', e => {
        e.preventDefault();
        const person = (f.querySelector('[name=to]:checked') || {}).value === 'person';
        if (person && !el.person.value) return toast('Employee निवडा', 'err');
        busy(f.querySelector('button[type=submit]'), async () => {
          const { error } = await S.sb.rpc('asset_handover_start', { p_asset: a.id, p_to: person ? el.person.value : null, p_note: el.note.value.trim() || null });
          if (error) return fail(error);
          toast(person ? 'पाठवलं ✔ घेणाऱ्याने Accept केल्यावर वस्तू त्याच्या नावावर जाईल' : (isAdmin() ? 'कंपनीकडे परत घेतली ✔' : 'पाठवलं ✔ Admin ने Accept केल्यावर वस्तू परत गेली असं दिसेल'), 'ok');
          close(); await loadData(); route();
        });
      });
    });
  }
  async function decideHandover(id, ok, btn, cancel) {
    let note = null;
    if (!ok && !cancel) { note = prompt('नाकारण्याचं कारण लिहा / Reason'); if (note === null) return; if (!note.trim()) return toast('कारण लिहा', 'err'); }
    busy(btn, async () => {
      const { error } = await S.sb.rpc('asset_handover_decide', { p_id: id, p_ok: ok, p_note: note });
      if (error) return fail(error);
      toast(ok ? 'Accepted ✔ स्वीकारली' : cancel ? 'Cancelled' : 'Rejected', 'ok'); await loadData(); route();
    });
  }

  // =====================================================================
  //  PAYMENTS: admin pays approved expense → employee confirms received
  // =====================================================================
  function payBadge(e) {
    if (e.status !== 'approved') return '<span class="muted">—</span>';
    if (e.pay_status === 'received') return '<span class="badge b-approved">✔ Completed / पूर्ण</span>';
    if (e.pay_status === 'paid') return `<span class="badge b-paid">Paid · ${e.pay_method === 'cash' ? 'Cash' : 'Online'}</span><div class="sub">waiting for employee OK</div>`;
    return '<span class="badge b-due">To pay / द्यायचे</span>';
  }
  function payDetails(e) {
    if (!e.pay_status) return '';
    const bits = [`<div class="sub">${e.pay_method === 'cash' ? 'Cash' : 'Online'} · ${esc(fmtDate(e.paid_on))}${e.paid_by ? ' · by ' + esc(personName(e.paid_by)) : ''}</div>`];
    if (e.pay_method === 'cash' && e.cash_handed_to) bits.push(`<div class="sub">Cash given to: ${esc(e.cash_handed_to)}</div>`);
    if (e.pay_ref) bits.push(`<div class="sub">Txn: ${esc(e.pay_ref)}</div>`);
    if (e.pay_proof_path) bits.push('<button class="btn btn-ghost btn-sm" data-proof>Payment screenshot</button>');
    if (e.received_at) bits.push(`<div class="sub">Accepted by employee · ${esc(fmtDateTime(e.received_at))}</div>`);
    return bits.join('');
  }

  function markPaidDialog(exp) {
    modal(`Pay ${inr(exp.amount)} · ${personName(exp.submitted_by)}`, `
      <form class="form" id="payForm">
        <div class="field full"><label>How was it paid? / कसे दिले</label>
          <div class="seg"><label><input type="radio" name="pm" value="online" checked> 📱 Online</label><label><input type="radio" name="pm" value="cash"> 💵 Cash / रोख</label></div></div>
        <div class="field"><label>Paid on / तारीख</label><input class="input" type="date" name="pdate" value="${today()}" max="${today()}" required></div>
        <div class="field" data-for="online"><label>Transaction ID / UTR</label><input class="input" name="pref" placeholder="UPI / bank reference"></div>
        <div class="field" data-for="cash" hidden><label>Cash given to / कोणाकडे दिले</label><input class="input" name="pto" value="${esc(personName(exp.submitted_by))}"></div>
        <div class="field full" data-for="online"><label>Payment screenshot / स्क्रीनशॉट</label>
          <label class="file-drop"><input type="file" name="proof" accept="image/jpeg,image/png,image/webp,application/pdf"><div class="big">📷 Attach screenshot</div><div class="small">Online payment असेल तर screenshot किंवा transaction ID लागेल</div></label></div>
        <div class="field full"><label>Note / टीप</label><input class="input" name="pnote" placeholder="optional"></div>
        <div class="field full muted" style="font-size:12.5px">Save केल्यावर ${esc(personName(exp.submitted_by))} यांना "पैसे मिळाले" हे accept करायला दिसेल. त्यांनी accept केलं की व्यवहार पूर्ण.</div>
        <div class="form-actions"><button class="btn btn-gold" type="submit">Save payment</button></div>
      </form>`, (w, close) => {
      const f = $('#payForm', w);
      const method = () => (f.querySelector('[name=pm]:checked') || {}).value;
      const sync = () => $$('[data-for]', f).forEach(el => { el.hidden = el.dataset.for !== method(); });
      $$('[name=pm]', f).forEach(r => r.addEventListener('change', sync)); sync();
      f.addEventListener('submit', e => {
        e.preventDefault();
        const m = method(), el = f.elements;
        let proof = m === 'online' ? el.proof.files[0] : null;
        if (m === 'online' && !proof && !el.pref.value.trim()) return toast('Attach the screenshot or type the transaction ID / स्क्रीनशॉट किंवा Txn ID टाका', 'err');
        if (m === 'cash' && !el.pto.value.trim()) return toast('Type who received the cash / रोख कोणाकडे दिली ते लिहा', 'err');
        busy(f.querySelector('button[type=submit]'), async () => {
          let pay_proof_path = null;
          if (proof) {
            proof = await compressImage(proof);
            pay_proof_path = `${exp.submitted_by}/${Date.now()}-payment-${proof.name.replace(/[^\w.\-]+/g, '_').slice(-50)}`;
            const up = await putFile(pay_proof_path, proof);
            if (up.error) return fail(up.error);
            pay_proof_path = up.path;
          }
          const { error } = await S.sb.from('expenses').update({
            pay_status: 'paid', pay_method: m, paid_on: el.pdate.value, paid_by: S.me.id,
            pay_ref: m === 'online' ? (el.pref.value.trim() || null) : null,
            cash_handed_to: m === 'cash' ? el.pto.value.trim() : null,
            pay_note: el.pnote.value.trim() || null, pay_proof_path
          }).eq('id', exp.id);
          if (error) return fail(error);
          toast('Payment saved. Waiting for employee to accept ✔', 'ok'); close(); await refresh();
        });
      });
    });
  }

  function confirmReceived(exp, btn) {
    modal('पैसे मिळाले का?', `
      <dl class="detail-grid"><dt>Expense</dt><dd>${esc(exp.description)}</dd><dt>Amount</dt><dd><b>${inr(exp.amount)}</b></dd>
      <dt>Paid</dt><dd>${payDetails(exp)}</dd></dl>
      <div class="form-actions"><button class="btn btn-ghost" data-close>Not yet</button><button class="btn btn-green" data-ok>✔ Yes, received / हो, मिळाले</button></div>`, (w, close) => {
      const pp = $('[data-proof]', w); if (pp) pp.onclick = () => openBill(exp.pay_proof_path);
      $('[data-ok]', w).onclick = e => busy(e.currentTarget, async () => {
        const { error } = await S.sb.rpc('expense_confirm_received', { p_id: exp.id });
        if (error) return fail(error);
        toast('Done ✔ व्यवहार पूर्ण झाला', 'ok'); close(); await refresh();
      });
    });
  }

  function viewPayments() {
    setTitle('Payments / पैसे देणे', 'Approved expenses to pay, and employee acceptance');
    const appr = S.expenses.filter(e => e.status === 'approved');
    const toPay = appr.filter(e => !e.pay_status), waiting = appr.filter(e => e.pay_status === 'paid'), done = appr.filter(e => e.pay_status === 'received');
    const table = (rows, btn) => `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Person</th><th>Expense</th><th class="num">Amount</th><th>Payment</th><th></th></tr></thead>
      <tbody>${rows.map(e => `<tr><td>${esc(fmtDate(e.expense_date))}<div class="sub">#${e.id}</div></td><td>${esc(personName(e.submitted_by))}</td><td>${esc(e.description)}</td>
        <td class="num"><b>${inr(e.amount)}</b></td><td>${payBadge(e)}</td><td>${btn(e)}</td></tr>`).join('') || emptyRow(6, 'Nothing here')}</tbody></table></div>`;
    $('#view').innerHTML = `
      <div class="kpis">${kpi('To pay / द्यायचे', inr(sum(toPay, 'amount')), `${toPay.length} expenses`, 'amber')}
        ${kpi('Paid, waiting OK', inr(sum(waiting, 'amount')), `${waiting.length} expenses`, 'blue')}
        ${kpi('Completed / पूर्ण', inr(sum(done, 'amount')), `${done.length} expenses`, 'green')}</div>
      <div class="card"><div class="card-head"><h3>1. Approved, to pay</h3><span class="hint">Cash किंवा Online दिल्यावर Mark paid करा</span></div>
        ${table(toPay, e => `<button class="btn btn-gold btn-sm" data-pay="${e.id}">💰 Mark paid</button>`)}</div>
      <div class="card"><div class="card-head"><h3>2. Paid, waiting for employee to accept</h3></div>
        ${table(waiting, e => `<button class="btn btn-ghost btn-sm" data-review="${e.id}">View</button>`)}</div>
      <div class="card"><div class="card-head"><h3>3. Completed</h3></div>
        ${table(done.slice(0, 30), e => `<button class="btn btn-ghost btn-sm" data-review="${e.id}">View</button>`)}</div>`;
    $('#view').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      const find = id => S.expenses.find(x => String(x.id) === id);
      if (b.dataset.pay) markPaidDialog(find(b.dataset.pay));
      if (b.dataset.review) reviewExpense(find(b.dataset.review));
    };
  }

  // =====================================================================
  //  ATTENDANCE / हजेरी
  // =====================================================================
  const ATT = Object.assign({ OFFICE_START: '10:00', OFFICE_END: '19:00', LATE_FROM: '10:15:00', HALF_DAY_HOURS: 4, WEEKLY_OFF: [0], CYCLE_START_DAY: 26, ASK_LOCATION: true }, C.ATTENDANCE || {});
  const DAYS_MR = ['Sunday / रविवार', 'Monday / सोमवार', 'Tuesday / मंगळवार', 'Wednesday / बुधवार', 'Thursday / गुरुवार', 'Friday / शुक्रवार', 'Saturday / शनिवार'];
  const weeklyOffOf = uid => { const p = S.profiles[uid]; return p && p.weekly_off !== null && p.weekly_off !== undefined ? Number(p.weekly_off) : (ATT.WEEKLY_OFF[0] || 0); };
  const isWeeklyOff = (uid, d) => new Date(d + 'T00:00:00').getDay() === weeklyOffOf(uid);
  const ATT_STATUS = {
    present: 'Present / हजर', half_day: 'Half day / अर्धा दिवस', paid_leave: 'Paid leave / पगारी रजा',
    unpaid_leave: 'Unpaid leave / बिनपगारी रजा', absent: 'Absent / गैरहजर', holiday: 'Holiday / सुट्टी',
    leave_pending: 'Leave, process pending / रजा (प्रलंबित)'
  };
  const ATT_BADGE = { present: 'approved', half_day: 'pending', paid_leave: 'paid', unpaid_leave: 'due', absent: 'rejected', holiday: 'type', leave_pending: 'due' };
  const attBadge = s => `<span class="badge b-${ATT_BADGE[s] || 'type'}">${esc((ATT_STATUS[s] || s).split(' / ')[0])}</span>`;
  const isoLocal = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
  const hhmm = ts => ts ? new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }) : '';
  const timeLabel = ts => ts ? new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—';
  const hoursOf = r => (r && r.check_in && r.check_out) ? (new Date(r.check_out) - new Date(r.check_in)) / 3600000 : null;
  const hrsLabel = h => (h === null || h < 0) ? '—' : `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}m`;
  const hms = ts => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
  // a person with no_late_from is never marked late from that date
  const noLate = r => { const p = r && S.profiles && S.profiles[r.user_id]; return !!(p && p.no_late_from && r.att_date >= p.no_late_from); };
  const isLate = r => !!(r && r.check_in && hms(r.check_in) >= ATT.LATE_FROM && !noLate(r));            // 10:14:59 ok, 10:15:00 late
  const isEarly = r => !!(r && r.check_out && hms(r.check_out) < ATT.OFFICE_END + ':00');
  const PLACES = { office: '🏢 Office / ऑफिस', reg_office: '🏛️ Registration office / रजिस्ट्रेशन ऑफिस', outside: '📍 Outside / बाहेर' };
  const placeShort = { office: 'Office', reg_office: 'Reg. office', outside: 'Outside' };
  // where the person checked out, shown the same way as the check-in place
  const outTag = r => (r && r.check_out && r.out_address) ? ` <span class="badge b-type">📍 ${esc(r.out_address)}</span>${r.out_photo_path ? ` <button class="btn btn-ghost btn-sm" data-attphoto="${esc(r.out_photo_path)}">📷</button>` : ''}` : '';
  const fixTag = r => (r && r.fixed_at) ? ' <span class="badge b-type" title="Admin ने मंजूर केलेली दुरुस्ती">✎ दुरुस्ती</span>' : '';
  const wfhTag = r => (r && r.check_in && r.work_mode) ? ` <span class="badge b-type">${esc(placeShort[r.work_mode] || r.work_mode)}${r.place_name ? ' · ' + esc(r.place_name) : ''}</span>${r.att_photo_path ? ` <button class="btn btn-ghost btn-sm" data-attphoto="${esc(r.att_photo_path)}">📷</button>` : ''}${photoMismatch(r) ? ' <span class="badge b-rejected" title="Photo time and check-in time differ by more than 10 minutes">⚠ time</span>' : ''}` : '';
  const photoMismatch = r => !!(r && r.photo_taken_at && r.check_in && Math.abs(new Date(r.photo_taken_at) - new Date(r.check_in)) > 10 * 60000);
  const earlyTag = r => (isEarly(r) ? ' <span class="badge b-due">Early</span>' : '') + outReviewTag(r);
  const mapLink = (lat, lng) => (lat != null && lng != null) ? `<a href="https://maps.google.com/?q=${Number(lat)},${Number(lng)}" target="_blank" rel="noopener">📍</a>` : '';
  const attRow = (uid, d) => S.attendance.find(a => a.user_id === uid && a.att_date === d);
  const activePeople = () => S.profileList.filter(p => p.active);
  // people with "No attendance" (e.g. the owner, the HR head) are left out of attendance, late marks and pay cuts
  const noAtt = uid => !!(S.profiles[uid] && S.profiles[uid].no_attendance);
  const attPeople = () => activePeople().filter(p => !p.no_attendance);

  function cycleRange(back = 0) {
    const t = new Date(today() + 'T00:00:00');
    let y = t.getFullYear(), m = t.getMonth();
    if (t.getDate() < ATT.CYCLE_START_DAY) m -= 1;          // cycle started last month
    m -= back;
    const start = new Date(y, m, ATT.CYCLE_START_DAY);
    const end = new Date(y, m + 1, ATT.CYCLE_START_DAY - 1);
    const lab = d => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    return { from: isoLocal(start), to: isoLocal(end), label: `${lab(start)} – ${lab(end)}` };
  }
  function workingDays(from, to, uid) {
    const out = [], last = to < today() ? to : today(), off = uid ? weeklyOffOf(uid) : (ATT.WEEKLY_OFF[0] || 0);
    for (let d = new Date(from + 'T00:00:00'); isoLocal(d) <= last; d.setDate(d.getDate() + 1))
      if (d.getDay() !== off) out.push(isoLocal(d));
    return out;
  }
  function attSummary(uid, from, to) {
    if (noAtt(uid)) { const w = workingDays(from, to, uid).length;
      return { rows: [], working: w, present: w, half: 0, paid: 0, unpaid: 0, lvRep: 0, absent: 0, holiday: 0, outside: 0, regoff: 0, noEntry: 0, missedOut: 0, late: 0, noAtt: true }; }
    const rows = S.attendance.filter(a => a.user_id === uid && a.att_date >= from && a.att_date <= to);
    const c = s => rows.filter(r => r.status === s).length;
    const wd = workingDays(from, to, uid);
    const seen = new Set(rows.map(r => r.att_date));
    return {
      rows, working: wd.length, present: c('present'), half: c('half_day'), paid: c('paid_leave'), unpaid: c('unpaid_leave'), lvRep: c('leave_pending'),
      absent: c('absent'), holiday: c('holiday'), outside: rows.filter(r => r.check_in && r.work_mode === 'outside').length, regoff: rows.filter(r => r.check_in && r.work_mode === 'reg_office').length, late: rows.filter(r => r.status === 'present' && isLate(r)).length,
      noEntry: wd.filter(d => !seen.has(d)).length, missedOut: rows.filter(r => r.check_in && !r.check_out && r.att_date < today()).length
    };
  }

  function getPos(force) {
    const none = () => (C.DEMO ? { lat: 18.52043, lng: 73.85674 } : { lat: null, lng: null });
    return new Promise(res => {
      if ((!ATT.ASK_LOCATION && !force) || !navigator.geolocation) return res(none());
      navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => res(none()), { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 });
    });
  }
  function punch(kind) { attActionDialog(kind); }

  async function reverseAddress(lat, lng) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000);
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${lat}&lon=${lng}`, { signal: ctl.signal, headers: { 'Accept-Language': 'en' } });
      clearTimeout(t); if (!r.ok) return '';
      const j = await r.json(), a = j.address || {};
      // like a GPS-camera stamp: road, area, city, pincode, state
      const parts = [a.road || a.building, a.neighbourhood || a.suburb || a.quarter, a.city || a.town || a.village || a.county, a.postcode, a.state]
        .filter((v, i, arr) => v && arr.indexOf(v) === i);
      return parts.length >= 2 ? parts.join(', ') : String(j.display_name || '').split(',').slice(0, 5).join(',').trim();
    } catch (e) { return ''; }
  }

  // live photo with name, place, time and location printed at the bottom
  const photoLink = p => !p ? '' : String(p).startsWith('gdrive:') ? `https://drive.google.com/file/d/${String(p).slice(7)}/view` : p;
  async function stampPhoto(file, lines) {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const fs = Math.max(16, Math.round(w / 34)), pad = Math.round(fs * .7), band = lines.length * fs * 1.35 + pad * 2;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'); g.drawImage(bmp, 0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.62)'; g.fillRect(0, h - band, w, band);
    g.fillStyle = '#fff'; g.font = `600 ${fs}px Inter, "Noto Sans Devanagari", sans-serif`; g.textBaseline = 'top';
    lines.forEach((t, i) => g.fillText(t, pad, h - band + pad + i * fs * 1.35, w - pad * 2));
    return new Promise(res => cv.toBlob(b => res(new File([b], 'attendance.jpg', { type: 'image/jpeg' })), 'image/jpeg', 0.85));
  }

  const myMoves = (uid, d) => S.moves.filter(m => m.user_id === uid && m.att_date === d).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const inTransit = (uid, d) => { const m = myMoves(uid, d); return m.length && m[m.length - 1].kind === 'leave'; };
  const placeText = (mode, name) => `${(PLACES[mode] || mode || '').split(' / ')[0]}${name ? ' · ' + name : ''}`;
  const FAR_M = 500;   // Check Out farther than this from the last place, without a site change, needs a reason
  const distM = (a, b) => { const R = 6371000, t = x => x * Math.PI / 180, dLa = t(b.lat - a.lat), dLo = t(b.lng - a.lng);
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  function lastPlace(uid, d) {
    const r = attRow(uid, d), mv = myMoves(uid, d).filter(m => m.kind === 'reach' && m.lat != null).pop();
    if (mv) return { lat: mv.lat, lng: mv.lng, label: mv.place_name || 'नवीन साईट' };
    return r && r.in_lat != null ? { lat: r.in_lat, lng: r.in_lng, label: r.place_name || 'Check In चं ठिकाण' } : null;
  }
  const outReviewTag = r => !r || !r.out_review ? '' : r.out_review === 'pending' ? ' <span class="badge b-pending">Out: मंजुरी बाकी</span>'
    : r.out_review === 'approved' ? ' <span class="badge b-approved">Out: मंजूर</span>' : ` <span class="badge b-rejected" title="${esc(r.out_review_note || '')}">Out: नाकारलं</span>`;

  // one dialog for: in (check in), leave (going to another place), reach (reached), out (check out)
  function attActionDialog(kind) {
    const T = { in: 'Check In / हजेरी लावा', leave: '🔄 साईट बदल / Site change', reach: 'नवीन साईटवर In / Reached', out: 'Check Out / निघताना' }[kind];
    const needPlace = kind === 'in' || kind === 'leave';
    const lastLeave = kind === 'reach' ? myMoves(S.me.id, today()).filter(m => m.kind === 'leave').pop() : null;
    const openItems = (kind === 'leave' || kind === 'out') ? (S.visitItems || []).filter(v => v.user_id === S.me.id && v.att_date === today() && !v.status) : [];
    const sros = (C.REG_OFFICES || []).map(o => `<option>${esc(o)}</option>`).join('');
    const ofcs = (C.OFFICES || []).map(o => `<option>${esc(o)}</option>`).join('');
    const people = activePeople().filter(p => p.id !== S.me.id).map(p => `<option>${esc(realName(p) || p.email)}</option>`).join('');
    modal(T, `
      <form class="form" id="ciForm">
        ${needPlace ? `<div class="field full"><label>${kind === 'leave' ? 'नवीन साईट / Going to' : 'Where are you working from? / कुठून काम'}</label>
          <div class="seg seg-row">${Object.entries(PLACES).map(([k, v], i) => `<label><input type="radio" name="place" value="${k}" ${i === (kind === 'leave' ? 1 : 0) ? 'checked' : ''}> ${esc(v)}</label>`).join('')}</div></div>
        ${ofcs ? `<div class="field full" data-show="office"><label>Which office? / कोणतं ऑफिस</label><div class="seg seg-row">${(C.OFFICES || []).map((o, i, all) => `<label><input type="radio" name="ofc" value="${esc(o)}" ${((S.profiles[S.me.id] || S.me).work_location === o || (all.length === 1)) ? 'checked' : ''}> 🏢 ${esc(o)}</label>`).join('')}</div></div>` : ''}
        <div class="field full" data-show="reg_office"><label>Which registration office? / कुठलं ऑफिस</label><select class="input" name="sro"><option value="">Select…</option>${sros}</select></div>
        <div class="field full" data-show="outside"><label>Place / site name / ठिकाण</label><input class="input" name="site" placeholder="e.g. project site, bank, client's home"></div>
        <div class="field" data-show="away"><label>${kind === 'leave' ? 'साईट बदलण्याचं कारण / कामं <span class="badge b-pending">Compulsory</span>' : 'Purpose / कामं'} <span class="muted">(एका ओळीत एक काम)</span></label><textarea class="input" name="purpose" rows="2" placeholder="A-101 Kulkarni agreement&#10;B-202 Patil index copy"></textarea></div>
        <div class="field" data-show="away"><label>Work given by / कोणी काम सांगितलं</label><input class="input" name="assigned" list="ppl" placeholder="Name"><datalist id="ppl">${people}</datalist></div>`
        : lastLeave ? `<div class="notice full">Going to: <b>${esc(placeText(lastLeave.place_mode, lastLeave.place_name))}</b>${lastLeave.purpose ? ` · ${esc(lastLeave.purpose)}` : ''}</div>` : ''}
        ${kind === 'reach' ? `<div class="field full"><label>इथली कामं / कशासाठी आलात <span class="badge b-pending">Compulsory</span> <span class="muted">(एका ओळीत एक काम)</span></label><textarea class="input" name="why" rows="3" placeholder="A-101 Kulkarni agreement&#10;B-202 Patil index copy">${lastLeave && lastLeave.purpose ? esc(lastLeave.purpose) : ''}</textarea></div>` : ''}
        ${openItems.length ? `<div class="field full visit-exit"><label>इथली कामं: डन की पेंडिंग? <span class="badge b-pending">Compulsory</span></label>
          ${openItems.map(it => `<div class="vi-row"><div class="vi-task">${esc(it.task)}${it.place_name ? ` <span class="muted">· ${esc(it.place_name)}</span>` : ''}</div>
            <div class="seg"><label><input type="radio" name="vi${it.id}" value="done"> ✅ डन</label><label><input type="radio" name="vi${it.id}" value="pending"> ⏳ पेंडिंग</label></div></div>`).join('')}</div>` : ''}
        ${kind === 'out' ? `<div class="field full reason-box" id="outFar" hidden><div class="reason" id="outFarMsg"></div>
          <label>दुसऱ्या ठिकाणाहून Out का करताय? / Reason and details ${S.me.is_owner ? '<span class="muted">(ऐच्छिक)</span>' : '<span class="badge b-pending">Compulsory</span>'}</label>
          <textarea class="input" name="oreason" rows="2" placeholder="उदा. SRO मधून थेट घरी, काम उशिरा संपलं"></textarea>
          <div class="sub muted">${S.me.is_owner ? 'फक्त नोंदीसाठी. मंजुरीची गरज नाही.' : 'हे Abhijeet Mohite सरांकडे मंजुरीसाठी जाईल.'}</div></div>` : ''}
        <div class="field full"><label>Live photo / लाईव्ह फोटो <span class="badge b-pending">Compulsory</span></label>
          <label class="file-drop"><input type="file" name="shot" accept="image/*" capture="user">
            <div class="big">📷 Tap to take photo now</div><div class="small">फोटोच्या खाली नाव, ठिकाण, वेळ आणि location आपोआप छापलं जाईल</div></label>
          <div class="ci-preview" id="ciPrev"></div></div>
        <div class="form-actions"><button class="btn btn-gold" type="submit" disabled>${kind === 'out' ? '🏁 Check Out' : kind === 'leave' ? '🔄 Save site change' : kind === 'reach' ? '📍 In at new site' : '✅ Check In'}</button></div>
      </form>`, (w, close) => {
      const f = $('#ciForm', w), el = f.elements, sub = f.querySelector('button[type=submit]');
      let ready = null;
      const mode = () => needPlace ? (f.querySelector('[name=place]:checked') || {}).value : (lastLeave ? lastLeave.place_mode : (attRow(S.me.id, today()) || {}).work_mode);
      const pname = () => needPlace ? (mode() === 'reg_office' ? el.sro.value : mode() === 'outside' ? el.site.value.trim() : mode() === 'office' && el.ofc ? el.ofc.value : '') : (lastLeave ? lastLeave.place_name : '');
      const sync = () => $$('[data-show]', f).forEach(x => { x.hidden = x.dataset.show === 'away' ? !(mode() === 'reg_office' || mode() === 'outside' || kind === 'leave') : x.dataset.show !== mode(); });
      if (needPlace) { $$('[name=place]', f).forEach(r => r.addEventListener('change', () => { sync(); if (el.shot.files[0]) make().catch(fail); })); sync(); }
      const label = { in: 'IN', leave: 'LEFT FOR WORK', reach: 'REACHED', out: 'OUT' }[kind];
      // the stamp: name, IN/OUT, office or place, date + time (IST), Google-style address, Lat/Long
      const stampLines = at => {
        const { pos, addr } = ready;
        const lines = [`${realName(S.me) || S.me.email} · ${label} · ${placeText(mode(), pname()).replace(/^\S+\s/, '')}`,
          at.toLocaleString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST',
          addr || `Lat ${pos.lat.toFixed(5)}, Long ${pos.lng.toFixed(5)}`];
        if (addr) lines.push(`Lat ${pos.lat.toFixed(5)}, Long ${pos.lng.toFixed(5)}`);
        return lines;
      };
      const make = async () => {
        const raw = el.shot.files[0]; if (!raw) return;
        sub.disabled = true; $('#ciPrev', w).innerHTML = '<div class="muted">Getting location… / location घेत आहे</div>';
        const pos = await getPos(true);
        if (pos.lat == null) { ready = null; $('#ciPrev', w).innerHTML = '<div class="reason">Location मिळालं नाही. फोनचं Location चालू करून आणि परवानगी देऊन परत फोटो काढा.</div>'; return; }
        const at = new Date(), addr = await reverseAddress(pos.lat, pos.lng);
        ready = { pos, at, addr };
        ready.file = await stampPhoto(raw, stampLines(at));
        if (kind === 'out') {
          const lp = lastPlace(S.me.id, today()), far = lp ? distM(lp, pos) : 0;
          ready.far = far > FAR_M ? Math.round(far) : 0;
          $('#outFar', w).hidden = !ready.far;
          if (ready.far) $('#outFarMsg', w).textContent = `तुम्ही शेवटच्या ठिकाणापासून (${lp.label}) सुमारे ${(ready.far / 1000).toFixed(1)} km दूर आहात, आणि साईट बदल केलेला नाही.`;
        }
        $('#ciPrev', w).innerHTML = `<img alt="Attendance photo" src="${URL.createObjectURL(ready.file)}">`;
        sub.disabled = false;
      };
      el.shot.addEventListener('change', () => make().catch(fail));
      f.querySelectorAll('[name=ofc],[name=sro]').forEach(x => x.addEventListener('change', () => { if (el.shot.files[0]) make().catch(fail); }));
      if (el.site) el.site.addEventListener('change', () => { if (el.shot.files[0]) make().catch(fail); });
      f.addEventListener('submit', e => {
        e.preventDefault();
        if (!ready) return toast('Please take the live photo first / आधी फोटो काढा', 'err');
        if (needPlace && mode() === 'reg_office' && !el.sro.value) return toast('Select the registration office / ऑफिस निवडा', 'err');
        if (needPlace && mode() === 'office' && el.ofc && !el.ofc.value) return toast('Select which office / कोणतं ऑफिस ते निवडा', 'err');
        if (needPlace && mode() === 'outside' && !el.site.value.trim()) return toast('Type the place name / ठिकाण लिहा', 'err');
        const away = needPlace && (mode() !== 'office' || kind === 'leave');
        if (away && (!el.purpose.value.trim() || !el.assigned.value.trim())) return toast('Fill purpose and who gave the work / कशासाठी आणि कोणी सांगितलं ते लिहा', 'err');
        if (kind === 'reach' && !el.why.value.trim()) return toast('इथली कामं लिहा, मगच फोटो सेव्ह होईल', 'err');
        if (kind === 'out' && ready.far && !S.me.is_owner && !el.oreason.value.trim()) return toast('दुसऱ्या ठिकाणाहून Out का करताय ते लिहा', 'err');
        const vis = openItems.map(it => ({ id: it.id, status: (f.querySelector(`[name=vi${it.id}]:checked`) || {}).value }));
        if (vis.some(v => !v.status)) return toast('प्रत्येक कामाचं डन की पेंडिंग निवडा', 'err');
        busy(sub, async () => {
          if (vis.length) { const vs = await S.sb.rpc('att_visit_status', { p_items: vis }); if (vs.error) return fail(vs.error); }
          // stamp again at the moment of saving, so the time on the photo is the attendance time
          ready.at = new Date(); ready.file = await stampPhoto(el.shot.files[0], stampLines(ready.at));
          const up = await putFile(`${S.me.id}/${today()}-${kind}-${Date.now()}.jpg`, ready.file);
          if (up.error) return fail(up.error);
          const path = up.path;
          const base = { p_lat: ready.pos.lat, p_lng: ready.pos.lng, p_photo: path, p_photo_at: ready.at.toISOString() };
          const extra = { p_mode: mode(), p_place: pname() || null, p_purpose: kind === 'reach' ? el.why.value.trim() : away ? el.purpose.value.trim() : null, p_assigned: away ? el.assigned.value.trim() : null };
          const call = kind === 'in' ? S.sb.rpc('att_check_in', Object.assign(base, extra))
            : kind === 'out' ? S.sb.rpc('att_check_out', base)
            : S.sb.rpc('att_move', Object.assign(base, extra, { p_kind: kind }));
          const { error } = await call;
          if (error) return fail(error);
          if (ready.addr) await S.sb.rpc('att_set_address', { p_kind: kind, p_address: ready.addr }).then(() => {}, () => {});   // address for the Excel report
          if (kind === 'out' && ready.far) {
            const rr = await S.sb.rpc('att_out_review_request', { p_reason: el.oreason.value.trim(), p_distance_m: ready.far });
            if (rr.error) toast('Out झालं, पण मंजुरीची विनंती गेली नाही: ' + rr.error.message, 'err');
          }
          toast({ in: 'Checked in ✔ हजेरी लागली', leave: 'Saved ✔ प्रवास सुरू', reach: 'Reached ✔', out: 'Checked out ✔' }[kind], 'ok');
          close(); await loadData(); route();
        });
      });
    });
  }

  function dayLog(uid, d) {
    const r = attRow(uid, d), ev = [];
    const vi = (S.visitItems || []).filter(v => v.user_id === uid && v.att_date === d);
    if (r && r.check_in) ev.push({ at: r.check_in, t: 'IN', place: placeText(r.work_mode, r.place_name), purpose: r.purpose, by: r.assigned_by, photo: r.att_photo_path, lat: r.in_lat, lng: r.in_lng, pAt: r.photo_taken_at, items: vi.filter(v => !v.move_id) });
    myMoves(uid, d).forEach(m => ev.push({ at: m.at, t: m.kind === 'leave' ? 'LEFT' : 'REACHED', place: placeText(m.place_mode, m.place_name), purpose: m.kind === 'reach' ? '' : m.purpose, by: m.assigned_by, photo: m.photo_path, lat: m.lat, lng: m.lng, pAt: m.photo_at, items: vi.filter(v => String(v.move_id) === String(m.id)) }));
    if (r && r.check_out) ev.push({ at: r.check_out, t: 'OUT', place: r.out_address || '', photo: r.out_photo_path, lat: r.out_lat, lng: r.out_lng, pAt: r.out_photo_at });
    ev.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    return ev;
  }
  const logHTML = ev => ev.length ? `<ul class="mini-list">${ev.map(x => `<li><div><b>${timeLabel(x.at)} · ${esc(x.t)}</b> ${esc(x.place)}
      ${x.purpose && !(x.items && x.items.length) ? `<div class="sub muted">${esc(x.purpose)}${x.by ? ' · work by ' + esc(x.by) : ''}</div>` : ''}
      ${x.items && x.items.length ? `<div class="vi-list">${x.items.map(v => `<div>${v.status === 'done' ? '✅' : v.status === 'pending' ? '⏳' : '•'} ${esc(v.task)} <span class="badge b-${v.status === 'done' ? 'paid' : v.status === 'pending' ? 'due' : 'nobill'}">${v.status === 'done' ? 'Done' : v.status === 'pending' ? 'Pending' : 'Open'}</span></div>`).join('')}${x.by ? `<div class="sub muted">work by ${esc(x.by)}</div>` : ''}</div>` : ''}
      ${x.pAt && Math.abs(new Date(x.pAt) - new Date(x.at)) > 10 * 60000 ? '<span class="badge b-rejected">⚠ photo time differs</span>' : ''}</div>
      <div>${mapLink(x.lat, x.lng)} ${x.photo ? `<button class="btn btn-ghost btn-sm" data-attphoto="${esc(x.photo)}">📷</button>` : ''}</div></li>`).join('')}</ul>` : '<p class="muted">No entries</p>';

  function myTodayCard() {
    if (noAtt(S.me.id)) return '<div class="card att-today"><div><b>हजेरी लागू नाही</b><div class="sub muted">तुमच्यासाठी हजेरी, उशीर आणि पगार कट लागू नाहीत. बाकी ॲप नेहमीप्रमाणे वापरा.</div></div></div>';
    const r = attRow(S.me.id, today());
    const leaveLike = r && !r.check_in && r.status !== 'present';
    let state, btn = '';
    if (leaveLike) state = `आज: ${attBadge(r.status)}${r.note ? ` <span class="muted">${esc(r.note)}</span>` : ''}`;
    else if ((!r || !r.check_in) && isWeeklyOff(S.me.id, today())) { state = '<span class="badge b-type">आज तुमचा Weekly off / साप्ताहिक सुट्टी</span>'; btn = `<button class="btn btn-ghost att-big" data-punch="in">काम करताय? Check In</button>`; }
    else if (!r || !r.check_in) { state = '<span class="muted">आज अजून हजेरी लावलेली नाही</span>'; btn = `<button class="btn btn-gold att-big" data-punch="in">✅ Check In / हजेरी लावा</button>`; }
    else if (!r.check_out) {
      const tr = inTransit(S.me.id, today());
      state = `In: <b>${timeLabel(r.check_in)}</b>${wfhTag(r)} ${isLate(r) ? '<span class="badge b-pending">Late</span>' : ''}${tr ? ' · <span class="badge b-pending">🚶 On the way</span>' : ''}`;
      btn = `<div class="att-btns">${tr ? '<button class="btn btn-gold att-big" data-punch="reach">📍 नवीन साईटवर In / Reached</button>'
        : '<button class="btn btn-ghost att-big" data-punch="leave">🔄 साईट बदल / Site change</button>'}
        <button class="btn btn-dark att-big" data-punch="out">🏁 Check Out / निघताना</button></div>`; }
    else {
      state = `In <b>${timeLabel(r.check_in)}</b>${wfhTag(r)} · Out <b>${timeLabel(r.check_out)}</b>${outTag(r)} · ${hrsLabel(hoursOf(r))} ${isLate(r) ? '<span class="badge b-pending">Late</span>' : ''}`;
      btn = `<div class="att-outdone">${r.out_photo_path ? `<img class="att-outph" alt="Out photo" data-outph="${esc(r.out_photo_path)}" data-attphoto="${esc(r.out_photo_path)}" hidden>` : ''}
        <div><b>✅ आजचं Out झालं</b> · ${timeLabel(r.check_out)}<div class="sub muted">आता आजच्या हजेरीत काही बदल करता येणार नाही. पुढची हजेरी रात्री 12 नंतर.</div></div></div>`;
    }
    const ev = r && r.check_in ? dayLog(S.me.id, today()) : [];
    return `<div class="card att-today">
      <div><div class="att-date">${esc(fmtDate(today()))}</div><div class="att-state">${state}</div>
      <div class="sub muted">प्रत्येक नोंदीला लाईव्ह फोटो लागतो. फोटोवर वेळ आणि location छापलं जातं.</div></div>
      ${btn}${ev.length > 1 ? `<div class="att-log">${logHTML(ev)}</div>` : ''}</div>`;
  }

  function attStripHTML() {
    if (S.attMissing) return '';
    if (!isAdmin()) return myTodayCard();
    const ppl = attPeople(), d = today();
    const inNow = ppl.filter(p => { const r = attRow(p.id, d); return r && r.check_in; }).length;
    const leave = ppl.filter(p => { const r = attRow(p.id, d); return r && !r.check_in && r.status !== 'present'; }).length;
    const pl = S.leaves.filter(l => l.status === 'pending').length;
    return `<div class="notice att-strip">🕘 आजची हजेरी: <b>${inNow}/${ppl.length}</b> हजर${leave ? ` · ${leave} रजेवर` : ''}${pl ? ` · <b>${pl} रजा अर्ज मंजुरीसाठी</b>` : ''} · <a href="#attendance">Attendance पहा →</a></div>`;
  }
  const punchClick = e => {
    const ph = e.target.closest('[data-attphoto]'); if (ph) { openBill(ph.dataset.attphoto); return true; }
    const b = e.target.closest('[data-punch]'); if (b) { punch(b.dataset.punch, b); return true; } return false; };
  function bindPunch(root) { root.onclick = punchClick; }

  function viewAttendance() {
    setTitle('Attendance / हजेरी', isAdmin() ? 'Team attendance, corrections and monthly report' : 'Check in, check out and your days');
    if (S.attMissing) {
      $('#view').innerHTML = `<div class="card setup"><h3>Attendance setup pending</h3>
        <p>Supabase → SQL Editor मध्ये <code>attendance.sql</code> एकदा Run करा, मग Refresh करा.</p></div>`;
      return;
    }
    return isAdmin() ? adminAttendance() : memberAttendance();
  }

  function cycleOptions() {
    return [0, 1, 2].map(b => { const c = cycleRange(b); return `<option value="${b}">${esc(c.label)}${b === 0 ? ' (चालू)' : ''}</option>`; }).join('');
  }

  function weeklyOffCardHTML() {
    const me = S.me, req = me.weekly_off_requested;
    return `<div class="card"><div class="card-head"><h3>Weekly off / साप्ताहिक सुट्टी</h3><span class="hint">Admin मंजूर केल्यावर पक्की</span></div>
      <p style="margin:0 0 10px">तुमचा weekly off: <b>${esc(DAYS_MR[weeklyOffOf(me.id)])}</b>${me.weekly_off === null || me.weekly_off === undefined ? ' <span class="muted">(अजून निवडलेला नाही, म्हणून रविवार धरला आहे)</span>' : ''}</p>
      ${req !== null && req !== undefined ? `<div class="notice" style="margin-bottom:10px">⏳ ${esc(DAYS_MR[req])} साठी विनंती Admin कडे मंजुरीसाठी आहे.</div>` : ''}
      <form class="form" id="woForm"><div class="field"><label>हवा असलेला दिवस</label><select class="input" name="day">${DAYS_MR.map((d, i) => `<option value="${i}" ${i === weeklyOffOf(me.id) ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select></div>
        <div class="form-actions"><button class="btn btn-ghost" type="submit">Request / मंजुरीसाठी पाठवा</button></div></form></div>`;
  }
  function bindWeeklyOff() {
    const f = $('#woForm'); if (!f) return;
    f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button'), async () => {
      const { error } = await S.sb.rpc('request_weekly_off', { p_day: Number(f.elements.day.value) });
      if (error) return fail(error);
      toast('विनंती पाठवली ✔ Admin मंजूर करेल', 'ok'); await loadData(); route();
    }); });
  }
  // ---------- missed punch / time adjust: the employee asks, Admin approves ----------
  const hm = t => t ? String(t).slice(0, 5) : '';
  const hm12 = t => { if (!t) return ''; const [h, m] = String(t).split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const FIX_ST = { pending: '<span class="badge b-pending">मंजुरी बाकी</span>', approved: '<span class="badge b-paid">मंजूर ✔</span>', rejected: '<span class="badge b-rejected">नाकारली</span>', cancelled: '<span class="badge b-nobill">रद्द</span>' };
  function myFixCardHTML() {
    if (noAtt(S.me.id)) return '';
    const mine = (S.attFixes || []).filter(f => f.user_id === S.me.id).slice(0, 6);
    return `<div class="card"><div class="card-head"><h3>⏱ Missed punch / वेळ दुरुस्ती</h3><button class="btn btn-gold btn-sm" data-fixnew>＋ विनंती टाका</button></div>
      <p class="sub muted" style="margin:0 0 8px">In किंवा Out करायचं राहिलं, किंवा वेळ चुकली असेल तर विनंती टाका. Admin मंजूर केल्यावरच हजेरी बदलते.</p>
      ${mine.length ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>In</th><th>Out</th><th>कारण</th><th>Status</th><th></th></tr></thead><tbody>
        ${mine.map(f => `<tr><td>${esc(fmtDate(f.att_date))}</td><td>${esc(hm12(f.req_in)) || '—'}</td><td>${esc(hm12(f.req_out)) || '—'}</td><td>${esc(f.reason)}${f.decide_note ? `<div class="sub muted">Admin: ${esc(f.decide_note)}</div>` : ''}</td><td>${FIX_ST[f.status] || esc(f.status)}</td>
          <td>${f.status === 'pending' ? `<button class="btn btn-ghost btn-sm" data-fixcancel="${f.id}">रद्द करा</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`;
  }
  function fixDialog() {
    const min = (() => { const z = new Date(today() + 'T00:00:00'); z.setDate(z.getDate() - 31); return z.toISOString().slice(0, 10); })();
    modal('⏱ Missed punch / वेळ दुरुस्ती', `<form class="form" id="fixForm">
      <div class="field full"><label>Date / तारीख</label><input class="input" type="date" name="d" value="${today()}" min="${min}" max="${today()}" required></div>
      <div class="field"><label>In ची वेळ (राहिलं / चुकलं असेल तर)</label><input class="input" type="time" name="tin"></div>
      <div class="field"><label>Out ची वेळ (राहिलं / चुकलं असेल तर)</label><input class="input" type="time" name="tout"></div>
      <div class="field full" id="fixNow"></div>
      <div class="field full"><label>कारण (Compulsory)</label><textarea class="input" name="why" rows="2" required placeholder="e.g. साईटवर नेटवर्क नव्हतं, Out करायला विसरलो"></textarea></div>
      <div class="form-actions"><button class="btn btn-gold" type="submit">Send to Admin / मंजुरीसाठी पाठवा</button></div></form>`, (w, close) => {
      const f = w.querySelector('#fixForm');
      const showNow = () => { const r = attRow(S.me.id, f.elements.d.value);
        w.querySelector('#fixNow').innerHTML = `<div class="sub muted">त्या दिवशी आत्ता: ${r && r.check_in ? `In ${timeLabel(r.check_in)} · Out ${r.check_out ? timeLabel(r.check_out) : '—'}` : 'हजेरी नाही'} · फक्त जी बदलायची ती वेळ लिहा.</div>`; };
      f.elements.d.addEventListener('input', showNow); showNow();
      f.addEventListener('submit', e => { e.preventDefault(); busy(f.querySelector('button'), async () => {
        const tin = f.elements.tin.value, tout = f.elements.tout.value;
        if (!tin && !tout) return toast('In किंवा Out ची वेळ लिहा', 'err');
        const { error } = await S.sb.rpc('att_fix_request', { p_date: f.elements.d.value, p_in: tin || null, p_out: tout || null, p_reason: f.elements.why.value.trim() });
        if (error) return fail(error);
        close(); toast('विनंती पाठवली ✔ Admin मंजूर करेल', 'ok'); await loadData(); route();
      }); });
    });
  }
  function fixApprovalsHTML() {
    const pend = (S.attFixes || []).filter(f => f.status === 'pending' && f.user_id !== S.me.id);
    if (!pend.length) return '';
    return `<div class="card ho-wait"><div class="card-head"><h3>⏱ Missed punch / वेळ दुरुस्ती · मंजुरी (${pend.length})</h3></div>
      ${pend.map(f => { const r = attRow(f.user_id, f.att_date);
        return `<div class="ho-row"><div><b>${esc(personName(f.user_id))}</b> · ${esc(fmtDate(f.att_date))}
          <div class="sub">आत्ता: ${r && r.check_in ? `In ${timeLabel(r.check_in)} · Out ${r.check_out ? timeLabel(r.check_out) : '—'}` : 'हजेरी नाही'} → हवी: ${f.req_in ? 'In <b>' + esc(hm12(f.req_in)) + '</b>' : ''}${f.req_in && f.req_out ? ' · ' : ''}${f.req_out ? 'Out <b>' + esc(hm12(f.req_out)) + '</b>' : ''}</div>
          <div class="sub">कारण: ${esc(f.reason)}</div></div>
          <div class="ho-btns"><button class="btn btn-green btn-sm" data-fixok="${f.id}">✔ Approve</button><button class="btn btn-ghost btn-sm" data-fixno="${f.id}">✖ Reject</button></div></div>`; }).join('')}</div>`;
  }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-fixnew]')) return fixDialog();
    const b = e.target.closest('[data-fixok],[data-fixno],[data-fixcancel]'); if (!b) return;
    const ok = !!b.dataset.fixok, id = Number(b.dataset.fixok || b.dataset.fixno || b.dataset.fixcancel);
    let note = null;
    if (b.dataset.fixno) { note = prompt('नाकारण्याचं कारण लिहा / Reason'); if (note === null) return; if (!note.trim()) return toast('कारण लिहा', 'err'); }
    if (b.dataset.fixcancel && !confirm('ही विनंती रद्द करायची?')) return;
    busy(b, async () => { const { error } = await S.sb.rpc('att_fix_decide', { p_id: id, p_ok: ok, p_note: note }); if (error) return fail(error);
      toast(ok ? 'मंजूर ✔ हजेरी बदलली' : b.dataset.fixcancel ? 'रद्द केली' : 'नाकारली', 'ok'); await loadData(); route(); });
  });

  // Check Outs from another place, waiting for the owner's / Admin's OK
  function outApprovalsHTML() {
    const pend = S.attendance.filter(r => r.out_review === 'pending').sort((a, b) => b.att_date.localeCompare(a.att_date));
    if (!pend.length) return '';
    return `<div class="card ho-wait"><div class="card-head"><h3>दुसऱ्या ठिकाणाहून Out · मंजुरी (${pend.length})</h3></div>
      ${pend.map(r => `<div class="ho-row"><div><b>${esc(personName(r.user_id))}</b> · ${esc(fmtDate(r.att_date))} · In ${timeLabel(r.check_in)} ${esc(r.place_name || '')} → Out ${timeLabel(r.check_out)}${r.out_distance_m ? ` · सुमारे ${(r.out_distance_m / 1000).toFixed(1)} km दूर` : ''}
        <div class="sub">${r.out_address ? '📍 ' + esc(r.out_address) + ' · ' : ''}कारण: ${esc(r.out_reason || '')}</div>
        ${r.out_photo_path ? `<button class="btn btn-ghost btn-sm" data-attphoto="${esc(r.out_photo_path)}">📷 Out फोटो</button>` : ''}</div>
        <div class="ho-btns"><button class="btn btn-green btn-sm" data-orok="${r.id}">✔ Approve</button><button class="btn btn-ghost btn-sm" data-orno="${r.id}">✖ Reject</button></div></div>`).join('')}</div>`;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-orok],[data-orno]'); if (!b) return;
    const ok = !!b.dataset.orok, id = Number(b.dataset.orok || b.dataset.orno);
    let note = null;
    if (!ok) { note = prompt('नाकारण्याचं कारण लिहा / Reason'); if (note === null) return; if (!note.trim()) return toast('कारण लिहा', 'err'); }
    busy(b, async () => { const { error } = await S.sb.rpc('att_out_review_decide', { p_id: id, p_ok: ok, p_note: note }); if (error) return fail(error); toast(ok ? 'मंजूर ✔' : 'नाकारलं', 'ok'); await loadData(); route(); });
  });
  function adminWeeklyOffHTML() {
    const ppl = activePeople(), pend = ppl.filter(p => p.weekly_off_requested !== null && p.weekly_off_requested !== undefined);
    return `${pend.length ? `<h3 style="margin:0 0 8px">Requests / विनंत्या (${pend.length})</h3><div class="table-wrap" style="margin-bottom:16px"><table><thead><tr><th>Name</th><th>Now</th><th>Wants</th><th></th></tr></thead><tbody>
      ${pend.map(p => `<tr><td><b>${esc(realName(p) || p.email)}</b></td><td>${esc(DAYS_MR[weeklyOffOf(p.id)])}</td><td><b>${esc(DAYS_MR[p.weekly_off_requested])}</b></td>
        <td><button class="btn btn-green btn-sm" data-wook="${p.id}">Approve</button> <button class="btn btn-red btn-sm" data-wono="${p.id}">Reject</button></td></tr>`).join('')}</tbody></table></div>` : ''}
      <h3 style="margin:0 0 8px">Everyone's weekly off / सगळ्यांचा weekly off</h3>
      <div class="table-wrap"><table><thead><tr><th>Name</th><th>Weekly off</th><th></th></tr></thead><tbody>
      ${ppl.map(p => `<tr><td><b>${esc(realName(p) || p.email)}</b></td><td>${esc(DAYS_MR[weeklyOffOf(p.id)])}${p.weekly_off === null || p.weekly_off === undefined ? ' <span class="badge b-nobill">default</span>' : ''}</td>
        <td><select class="input" data-woset="${p.id}" style="max-width:180px"><option value="">Change…</option>${DAYS_MR.map((d, i) => `<option value="${i}">${esc(d)}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>`;
  }
  async function decideWeeklyOff(uid, ok, day) {
    const { error } = await S.sb.rpc('decide_weekly_off', { p_user: uid, p_ok: ok, p_day: day === undefined ? null : day });
    if (error) return fail(error);
    toast(ok ? 'Weekly off मंजूर ✔' : 'Weekly off विनंती नामंजूर', 'ok'); await loadData(); route();
  }

  function memberAttendance() {
    $('#view').innerHTML = `${myTodayCard()}${myFixCardHTML()}
      <div class="card">
        <div class="card-head"><h3>My attendance</h3><select class="input" id="aCycle" style="max-width:260px">${cycleOptions()}</select></div>
        <div id="aKpis"></div>
        <div class="table-wrap" id="aTable"></div>
      </div>`;
    const draw = () => {
      const c = cycleRange(+$('#aCycle').value);
      const s = attSummary(S.me.id, c.from, c.to);
      $('#aKpis').innerHTML = `<div class="kpis">
        ${kpi('Present', s.present + (s.half ? ` + ${s.half}×½` : ''), `${s.working} working days${s.outside ? ` · ${s.outside} outside` : ''}`, 'green')}
        ${kpi('Leave', s.paid + s.unpaid, `paid ${s.paid} · unpaid ${s.unpaid}`, 'blue')}
        ${kpi('Late marks', s.late, `from ${ATT.LATE_FROM.slice(0, 5)}`, 'amber')}
        ${kpi('No entry', s.noEntry, 'days with no attendance', 'red')}</div>`;
      const rows = s.rows.slice().sort((a, b) => b.att_date.localeCompare(a.att_date));
      $('#aTable').innerHTML = `<table><thead><tr><th>Date</th><th>In</th><th>Out</th><th>Hours</th><th>Status</th><th>Note</th></tr></thead>
        <tbody>${rows.map(r => `<tr><td>${esc(fmtDate(r.att_date))}</td><td>${timeLabel(r.check_in)}${wfhTag(r)}${fixTag(r)} ${isLate(r) ? '<span class="badge b-pending">Late</span>' : ''}</td>
          <td>${timeLabel(r.check_out)}${outTag(r)}${earlyTag(r)}</td><td>${hrsLabel(hoursOf(r))}</td><td>${attBadge(r.status)}</td><td>${esc(r.note || '')}</td></tr>`).join('') || emptyRow(6, 'No attendance in this period')}</tbody></table>`;
    };
    $('#aCycle').addEventListener('input', draw);
    draw();
    if (!S.statMissing) { $('#view').insertAdjacentHTML('afterbegin', handoverCardHTML()); $('#view').insertAdjacentHTML('beforeend', leaveCardHTML() + weeklyOffCardHTML()); bindLeaveForm(); bindReports(); bindWeeklyOff(); }
    $('#view').onclick = e => { if (handoverClick(e)) return; punchClick(e); };
  }

  function adminAttendance() {
    $('#view').innerHTML = `${myTodayCard()}${noAtt(S.me.id) ? '' : myFixCardHTML()}
      <div class="card">
        <div class="card-head">
          <div class="filters"><button class="btn btn-gold btn-sm" data-tab="day">Day view / दिवस</button><button class="btn btn-ghost btn-sm" data-tab="month">Monthly report / महिना</button><button class="btn btn-ghost btn-sm" data-tab="leave">Leave / रजा${S.leaves.filter(l => l.status === 'pending').length ? ' (' + S.leaves.filter(l => l.status === 'pending').length + ')' : ''}</button><button class="btn btn-ghost btn-sm" data-tab="woff">Weekly off${S.profileList.filter(p => p.active && p.weekly_off_requested !== null && p.weekly_off_requested !== undefined).length ? ' (' + S.profileList.filter(p => p.active && p.weekly_off_requested !== null && p.weekly_off_requested !== undefined).length + ')' : ''}</button></div>
          <div class="filters" id="aCtl"></div>
        </div>
        <div id="aBody"></div>
      </div>`;
    let tab = 'day', day = today(), back = 0;
    const draw = () => {
      $$('[data-tab]').forEach(b => { b.className = 'btn btn-sm ' + (b.dataset.tab === tab ? 'btn-gold' : 'btn-ghost'); });
      if (tab === 'woff') { $('#aCtl').innerHTML = ''; $('#aBody').innerHTML = adminWeeklyOffHTML();
        $$('[data-woset]').forEach(sel => sel.addEventListener('change', () => { if (sel.value !== '') decideWeeklyOff(sel.dataset.woset, true, Number(sel.value)); }));
        return; }
      if (tab === 'leave') {
        $('#aCtl').innerHTML = '';
        $('#aBody').innerHTML = S.statMissing ? '<p class="muted">Run stationery-assets.sql first.</p>' : adminLeaveHTML();
        return;
      }
      if (tab === 'day') {
        $('#aCtl').innerHTML = `<input class="input" type="date" id="aDay" value="${day}" max="${today()}">`;
        const ppl = attPeople();
        const rows = ppl.map(p => ({ p, r: attRow(p.id, day) }));
        const cnt = f => rows.filter(f).length;
        $('#aBody').innerHTML = `<div class="kpis">
          ${kpi('Present', cnt(x => x.r && x.r.check_in), `of ${ppl.length} · ${cnt(x => x.r && x.r.check_in && x.r.work_mode === 'reg_office')} reg. office · ${cnt(x => x.r && x.r.check_in && x.r.work_mode === 'outside')} outside`, 'green')}
          ${kpi('Late', cnt(x => isLate(x.r)), `from ${ATT.LATE_FROM.slice(0, 5)}`, 'amber')}
          ${kpi('Leave / off', cnt(x => x.r && !x.r.check_in && x.r.status !== 'present'), '', 'blue')}
          ${kpi('No entry', cnt(x => !x.r && !isWeeklyOff(x.p.id, day)), `not marked yet · ${cnt(x => !x.r && isWeeklyOff(x.p.id, day))} weekly off`, 'red')}</div>
          <div class="table-wrap"><table><thead><tr><th>Name</th><th>In</th><th>Out</th><th>Hours</th><th>Status</th><th>Note</th><th></th></tr></thead>
          <tbody>${rows.map(({ p, r }) => `<tr>
            <td><b>${esc(realName(p) || p.email)}</b></td>
            <td>${r ? `${timeLabel(r.check_in)}${wfhTag(r)}${fixTag(r)} ${mapLink(r.in_lat, r.in_lng)} ${isLate(r) ? '<span class="badge b-pending">Late</span>' : ''}` : '—'}</td>
            <td>${r ? `${timeLabel(r.check_out)}${outTag(r)} ${mapLink(r.out_lat, r.out_lng)}${earlyTag(r)}` : '—'}</td>
            <td>${hrsLabel(hoursOf(r))}</td>
            <td>${r ? attBadge(r.status) : isWeeklyOff(p.id, day) ? '<span class="badge b-type">Weekly off</span>' : '<span class="badge b-nobill">No entry</span>'}</td>
            <td>${esc((r && r.note) || '')}</td>
            <td>${r && r.check_in ? `<button class="btn btn-ghost btn-sm" data-log="${p.id}">Day log${myMoves(p.id, day).length ? ' · ' + myMoves(p.id, day).length : ''}</button> ` : ''}<button class="btn btn-dark btn-sm" data-edit="${p.id}">Edit</button></td></tr>`).join('') || emptyRow(7, 'No team members')}</tbody></table></div>`;
        $('#aDay').addEventListener('input', e => { day = e.target.value || today(); draw(); });
      } else {
        $('#aCtl').innerHTML = `<select class="input" id="aCycle">${cycleOptions()}</select><button class="btn btn-ghost btn-sm" id="aCsv">⬇ Excel/CSV</button><button class="btn btn-ghost btn-sm" id="aCsvDays">⬇ Day-wise CSV</button>`;
        $('#aCycle').value = String(back);
        const c = cycleRange(back);
        const list = attPeople().map(p => ({ p, s: attSummary(p.id, c.from, c.to) }));
        $('#aBody').innerHTML = `<p class="muted" style="margin:0 0 10px">Pay cycle ${esc(c.label)} · weekly off: Sunday · office ${ATT.OFFICE_START}–${ATT.OFFICE_END} · late mark from ${ATT.LATE_FROM.slice(0, 5)} · पगार स्लिपसाठी हेच आकडे वापरता येतील.</p>
          <div class="table-wrap"><table><thead><tr><th>Name</th><th class="num">Working days</th><th class="num">Present</th><th class="num">Reg. office</th><th class="num">Outside</th><th class="num">Half day</th><th class="num">Paid leave</th><th class="num">Unpaid leave</th><th class="num">Leave pending</th><th class="num">Absent</th><th class="num">Holiday</th><th class="num">Late marks</th><th class="num">No entry</th></tr></thead>
          <tbody>${list.map(({ p, s }) => `<tr><td><b>${esc(realName(p) || p.email)}</b>${s.missedOut ? `<div class="reason">${s.missedOut} day(s) without check-out</div>` : ''}${payHold(p.id, c.from, c.to) ? '<div class="reason">⚠ रजा प्रक्रिया अपूर्ण (उशिरा अर्ज / फायनल मंजुरी बाकी): पगार थांबवा</div>' : ''}</td>
            <td class="num">${s.working}</td><td class="num">${s.present}</td><td class="num">${s.regoff}</td><td class="num">${s.outside}</td><td class="num">${s.half}</td><td class="num">${s.paid}</td><td class="num">${s.unpaid}</td><td class="num">${s.lvRep}</td>
            <td class="num">${s.absent}</td><td class="num">${s.holiday}</td><td class="num">${s.late}</td><td class="num">${s.noEntry ? `<b style="color:var(--red)">${s.noEntry}</b>` : 0}</td></tr>`).join('') || emptyRow(12, 'No team members')}</tbody></table></div>`;
        $('#aCycle').addEventListener('input', e => { back = +e.target.value; draw(); });
        $('#aCsv').onclick = () => downloadCSV(`attendance_summary_${c.from}_to_${c.to}.csv`, [
          ['Name', 'Email', 'Cycle from', 'Cycle to', 'Working days', 'Present', 'Reg. office days', 'Outside days', 'Half day', 'Paid leave', 'Unpaid leave', 'Leave pending', 'Absent', 'Holiday', 'Late marks', 'No entry'],
          ...list.map(({ p, s }) => [p.full_name, p.email, c.from, c.to, s.working, s.present, s.regoff, s.outside, s.half, s.paid, s.unpaid, s.lvRep, s.absent, s.holiday, s.late, s.noEntry])]);
        $('#aCsvDays').onclick = () => downloadCSV(`attendance_days_${c.from}_to_${c.to}.csv`, [
          ['Date', 'Name', 'Check in', 'Check out', 'Hours', 'Late', 'Early leave', 'Place', 'Photo time', 'Photo/time mismatch', 'Status', 'Note', 'In location', 'Out location', 'In address', 'Out address', 'In photo', 'Out photo'],
          ...S.attendance.filter(a => a.att_date >= c.from && a.att_date <= c.to).sort((a, b) => a.att_date.localeCompare(b.att_date))
            .map(r => [r.att_date, personName(r.user_id), hhmm(r.check_in), hhmm(r.check_out), hoursOf(r) === null ? '' : +hoursOf(r).toFixed(2), isLate(r) ? 'Yes' : '', isEarly(r) ? 'Yes' : '', [placeShort[r.work_mode], r.place_name, r.purpose, r.assigned_by ? 'by ' + r.assigned_by : ''].filter(Boolean).join(' · '), r.photo_taken_at ? hhmm(r.photo_taken_at) : '', photoMismatch(r) ? 'Yes' : '',
              ATT_STATUS[r.status] || r.status, r.note || '', r.in_lat != null ? `${r.in_lat},${r.in_lng}` : '', r.out_lat != null ? `${r.out_lat},${r.out_lng}` : '',
              r.in_address || '', r.out_address || '', photoLink(r.att_photo_path), photoLink(r.out_photo_path)])]);
      }
    };
    if (!S.statMissing) { $('#view').insertAdjacentHTML('afterbegin', handoverCardHTML()); bindReports(); }
    $('#view').insertAdjacentHTML('afterbegin', outApprovalsHTML() + fixApprovalsHTML());
    $('#view').onclick = e => {
      if (punchClick(e) || handoverClick(e)) return;
      const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); return; }
      const ed = e.target.closest('[data-edit]'); if (ed) editAttendance(ed.dataset.edit, day);
      const lo = e.target.closest('[data-lvok]'); if (lo) decideLeave(lo.dataset.lvok, true);
      const ln = e.target.closest('[data-lvno]'); if (ln) decideLeave(ln.dataset.lvno, false);
      const lf = e.target.closest('[data-lvfinal]'); if (lf) finalApproveLeave(lf.dataset.lvfinal);
      const wo = e.target.closest('[data-wook]'); if (wo) decideWeeklyOff(wo.dataset.wook, true);
      const wn = e.target.closest('[data-wono]'); if (wn) decideWeeklyOff(wn.dataset.wono, false);
      const lg = e.target.closest('[data-log]'); if (lg) modal(`${personName(lg.dataset.log)} · ${fmtDate(day)}`, logHTML(dayLog(lg.dataset.log, day)), mw => { mw.onclick = ev2 => { const ph = ev2.target.closest('[data-attphoto]'); if (ph) openBill(ph.dataset.attphoto); }; });
    };
    draw();
  }

  function editAttendance(uid, d) {
    const r = attRow(uid, d);
    const opts = Object.entries(ATT_STATUS).map(([k, v]) => `<option value="${k}" ${(r ? r.status : 'present') === k ? 'selected' : ''}>${esc(v)}</option>`).join('');
    modal(`${personName(uid)} · ${fmtDate(d)}`, `
      <form class="form" id="attForm">
        <div class="field full"><label>Status / स्थिती</label><select class="input" name="status">${opts}</select></div>
        <div class="field full"><label>Where / कुठून</label><select class="input" name="mode">${Object.entries(PLACES).map(([k, v]) => `<option value="${k}" ${r && r.work_mode === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
        <div class="field"><label>Check in</label><input class="input" type="time" name="tin" value="${r ? hhmm(r.check_in) : ''}"></div>
        <div class="field"><label>Check out</label><input class="input" type="time" name="tout" value="${r ? hhmm(r.check_out) : ''}"></div>
        <div class="field full"><label>Note / कारण</label><input class="input" name="note" value="${esc((r && r.note) || '')}" placeholder="e.g. Registration office visit, sick leave"></div>
        <div class="field full muted" style="font-size:12.5px">प्रत्येक बदल audit log मध्ये कोणी, कधी केला यासह राहतो.</div>
        <div class="form-actions"><button class="btn btn-gold" type="submit">Save</button></div>
      </form>`, (w, close) => {
      const f = $('#attForm', w);
      f.addEventListener('submit', e => {
        e.preventDefault();
        const ts = v => v ? new Date(`${d}T${v}:00+05:30`).toISOString() : null;
        const row = { status: f.elements.status.value, check_in: ts(f.elements.tin.value), check_out: ts(f.elements.tout.value), note: f.elements.note.value.trim() || null, work_mode: f.elements.mode.value, marked_by: S.me.id };
        busy(f.querySelector('button'), async () => {
          const q = r ? S.sb.from('attendance').update(row).eq('id', r.id) : S.sb.from('attendance').insert(Object.assign({ user_id: uid, att_date: d }, row));
          const { error } = await q;
          if (error) return fail(error);
          toast('Saved', 'ok'); close(); await loadData(); route();
        });
      });
    });
  }

  // go
  init().catch(fail);
})();
