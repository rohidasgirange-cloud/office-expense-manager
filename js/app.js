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

  const S = { sb: null, user: null, me: null, profiles: {}, profileList: [], incomes: [], expenses: [], attendance: [], attMissing: false };
  const isAdmin = () => !!(S.me && S.me.role === 'admin' && S.me.active);
  const personName = id => (S.profiles[id] && (S.profiles[id].full_name || S.profiles[id].email)) || '—';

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
    if (S.profiles[S.me.id]) S.me = S.profiles[S.me.id];
    updateBadges();
  }

  async function refresh() {
    try { await loadData(); route(); } catch (e) { fail(e); }
  }

  async function signedUrl(path, seconds = 3600) {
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
      if (evt === 'SIGNED_OUT') { S.user = null; S.me = null; renderLogin(); }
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

  // ---------- shell ----------
  function navItems() {
    if (isAdmin()) return [
      ['Overview', null],
      ['dashboard', 'Dashboard', 'dash'],
      ['attendance', 'Attendance / हजेरी', 'clock'],
      ['Money', null],
      ['income', 'Income / उत्पन्न', 'income'],
      ['approvals', 'Approvals / मंजुरी', 'check', 'approvals'],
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
          <div class="side-brand">${logoHTML()}<div><div class="name">${esc(C.BRAND)}</div><div class="tag">${esc(C.TAGLINE)}</div></div></div>
          <nav class="nav">${nav}</nav>
          <div class="userbox">
            <div class="who"><div class="avatar">${esc(initials(S.me.full_name || S.me.email))}</div>
              <div><div class="uname">${esc(S.me.full_name || S.me.email)}</div><div class="urole">${esc(S.me.role)}</div></div></div>
            <div class="links"><button id="pwBtn">Password</button><button id="logoutBtn">Logout</button></div>
          </div>
        </aside>
        <div class="overlay" id="overlay"></div>
        <main class="main">
          <header class="topbar">
            <button class="menu-btn" id="menuBtn" aria-label="Menu">${icon('menu')}</button>
            <div><h1 id="pageTitle"></h1><div class="sub" id="pageSub"></div></div>
            <div class="right"><button class="btn btn-ghost btn-sm" id="refreshBtn" title="Refresh">${icon('refresh').replace('<svg', '<svg width="16" height="16"')}<span class="t">Refresh</span></button></div>
          </header>
          <section class="view" id="view"></section>
        </main>
      </div>`;
    fixLogos();
    $('#menuBtn').onclick = () => $('#app').classList.add('drawer-open');
    $('#overlay').onclick = closeDrawer;
    $('#logoutBtn').onclick = () => S.sb.auth.signOut();
    $('#pwBtn').onclick = () => changePassword(false);
    $('#refreshBtn').onclick = e => busy(e.currentTarget, refresh);
    $('#view').innerHTML = '<div class="boot" style="min-height:40vh"><div class="spinner"></div></div>';
  }
  function closeDrawer() { const a = $('#app'); if (a) a.classList.remove('drawer-open'); }

  function updateBadges() {
    const el = $('[data-badge="approvals"]');
    if (!el) return;
    const n = S.expenses.filter(e => e.status === 'pending').length;
    el.textContent = n; el.hidden = !n;
  }

  function setTitle(t, sub = '') { $('#pageTitle').textContent = t; $('#pageSub').textContent = sub; document.title = `${t} · ${C.BRAND}`; }

  function route() {
    if (!S.me || !$('#view')) return;
    const h = (location.hash || '#dashboard').slice(1);
    const routes = { dashboard: viewDashboard, attendance: viewAttendance, 'new-expense': viewNewExpense, expenses: viewExpenses };
    if (isAdmin()) Object.assign(routes, { income: viewIncome, approvals: viewApprovals, reports: viewReports, team: viewTeam });
    const key = routes[h] ? h : 'dashboard';
    $$('.nav a').forEach(a => a.classList.toggle('active', a.dataset.r === key));
    closeDrawer();
    $('#view').onclick = null;
    window.scrollTo(0, 0);
    routes[key]();
  }

  // ---------- shared UI pieces ----------
  const statusBadge = s => `<span class="badge b-${esc(s)}">${esc(s[0].toUpperCase() + s.slice(1))}</span>`;
  const kpi = (label, value, foot = '', cls = '', neg = false) =>
    `<div class="kpi ${cls}"><div class="label">${esc(label)}</div><div class="value ${neg ? 'neg' : ''}">${value}</div>${foot ? `<div class="foot">${foot}</div>` : ''}</div>`;
  const emptyRow = (cols, text) => `<tr><td colspan="${cols}"><div class="empty"><div class="icon">🗂️</div>${esc(text)}</div></td></tr>`;

  function adminTotals(incomes = S.incomes, expenses = S.expenses) {
    const inc = incomes.filter(i => !i.is_cancelled);
    const approved = expenses.filter(e => e.status === 'approved');
    const pending = expenses.filter(e => e.status === 'pending');
    const office = sum(inc, 'office_share');
    const spent = sum(approved, 'amount');
    return {
      received: sum(inc, 'total_amount'),
      office, spent, balance: office - spent,
      builderDue: sum(inc.filter(i => !i.builder_paid), 'builder_share'),
      builderDueCount: inc.filter(i => !i.builder_paid && num(i.builder_share) > 0).length,
      builderPaid: sum(inc.filter(i => i.builder_paid), 'builder_share'),
      pendingSum: sum(pending, 'amount'), pendingCount: pending.length,
      deals: inc.length
    };
  }

  // =====================================================================
  //  DASHBOARD
  // =====================================================================
  function viewDashboard() {
    isAdmin() ? adminDashboard() : memberDashboard();
    const strip = attStripHTML();
    if (strip) { $('#view').insertAdjacentHTML('afterbegin', strip); bindPunch($('#view')); }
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
    const dues = S.incomes.filter(i => !i.is_cancelled && !i.builder_paid && num(i.builder_share) > 0).slice(0, 6);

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
    setTitle('Dashboard', `Welcome, ${S.me.full_name || ''}`);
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
          <div class="card-head"><h3>New receipt</h3><span class="hint">ॲग्रीमेंटनंतर मिळालेली रक्कम</span></div>
          <form id="incForm" class="form" autocomplete="off">
            <div class="field"><label>Date</label><input class="input" type="date" name="entry_date" value="${today()}" max="${today()}" required></div>
            <div class="field"><label>Client name <span class="mr">/ ग्राहक</span></label><input class="input" name="client_name" required></div>
            <div class="field"><label>Project</label><input class="input" name="project" placeholder="e.g. Le Skylark"></div>
            <div class="field"><label>Flat / Unit no.</label><input class="input" name="flat_no"></div>
            <div class="field full"><label>Type <span class="mr">/ प्रकार</span></label><select class="input" name="deal_type" required>${dealOpts}</select></div>
            <div class="field"><label>Total received (₹) <span class="mr">/ एकूण रक्कम</span></label><input class="input" type="number" name="total_amount" min="1" step="0.01" required inputmode="decimal"></div>
            <div class="field"><label>Office keeps (₹)</label><input class="input" type="number" name="office_share" min="0" step="0.01" required inputmode="decimal"></div>
            <div class="split-box">
              <div><div class="lbl">Office share</div><div class="amt" id="calcOffice">₹0</div></div>
              <div><div class="lbl">To pay builder</div><div class="amt" id="calcBuilder">₹0</div></div>
            </div>
            <div class="field full"><label>Notes</label><input class="input" name="notes" placeholder="Optional"></div>
            <div class="form-actions"><button class="btn btn-gold" type="submit">Save receipt</button></div>
          </form>
        </div>
        <div class="stack">
          ${kpi('Total office income', inr(t.office), `${t.deals} deals`, 'green')}
          ${kpi('Builder payable (due)', inr(t.builderDue), `${t.builderDueCount} pending`, 'blue')}
          ${kpi('Builder paid so far', inr(t.builderPaid), '', '')}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>All receipts</h3>
          <div class="filters">
            <select class="input" id="incStatus"><option value="all">All</option><option value="due">Builder due</option><option value="paid">Builder paid</option><option value="cancelled">Cancelled</option></select>
            <input class="input" type="month" id="incMonth" title="Month">
            <input class="input" type="search" id="incSearch" placeholder="Search client / project">
          </div></div>
        <div class="table-wrap" id="incTable"></div>
      </div>`;

    const f = $('#incForm');
    const calc = () => {
      const type = f.deal_type.value;
      const fixed = DEAL[type] && DEAL[type].office;
      f.office_share.readOnly = fixed != null;
      if (fixed != null) f.office_share.value = fixed;
      const total = num(f.total_amount.value), off = num(f.office_share.value);
      $('#calcOffice').textContent = inr(off);
      const b = total ? total - off : 0;
      const el = $('#calcBuilder');
      el.textContent = inr(b);
      el.classList.toggle('neg', b < 0);
    };
    ['input', 'change'].forEach(ev => f.addEventListener(ev, calc));
    calc();

    f.addEventListener('submit', e => {
      e.preventDefault();
      const total = num(f.total_amount.value), off = num(f.office_share.value);
      if (off > total) return toast('Office share cannot be more than total amount', 'err');
      busy(f.querySelector('button[type=submit]'), async () => {
        const row = {
          entry_date: f.entry_date.value, client_name: f.client_name.value.trim(), project: f.project.value.trim() || null,
          flat_no: f.flat_no.value.trim() || null, deal_type: f.deal_type.value, total_amount: total, office_share: off,
          notes: f.notes.value.trim() || null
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
        if (st === 'due' && (i.is_cancelled || i.builder_paid)) return false;
        if (st === 'paid' && (i.is_cancelled || !i.builder_paid)) return false;
        if (st === 'cancelled' && !i.is_cancelled) return false;
        if (mo && monthKey(i.entry_date) !== mo) return false;
        if (q && !`${i.client_name} ${i.project || ''} ${i.flat_no || ''}`.toLowerCase().includes(q)) return false;
        return true;
      });
      const live = rows.filter(i => !i.is_cancelled);
      $('#incTable').innerHTML = `<table>
        <thead><tr><th>Date</th><th>Client / Project</th><th>Type</th><th class="num">Total</th><th class="num">Office</th><th class="num">Builder</th><th>Builder status</th><th></th></tr></thead>
        <tbody>${rows.map(i => `<tr class="${i.is_cancelled ? 'cancelled' : ''}">
          <td>${esc(fmtDate(i.entry_date))}</td>
          <td><b>${esc(i.client_name)}</b><div class="sub">${esc([i.project, i.flat_no].filter(Boolean).join(' · '))}${i.notes ? ' · ' + esc(i.notes) : ''}</div></td>
          <td><span class="badge b-type">${esc(dealLabel(i.deal_type))}</span></td>
          <td class="num">${inr(i.total_amount)}</td><td class="num">${inr(i.office_share)}</td><td class="num"><b>${inr(i.builder_share)}</b></td>
          <td>${i.is_cancelled ? `<span class="badge b-cancelled">Cancelled</span><div class="reason">${esc(i.cancel_reason)}</div>`
            : i.builder_paid ? `<span class="badge b-paid">Paid</span><div class="sub">${esc(fmtDate(i.builder_paid_on))}${i.builder_paid_ref ? ' · ' + esc(i.builder_paid_ref) : ''}</div>`
            : num(i.builder_share) > 0 ? '<span class="badge b-due">Due</span>' : '<span class="sub">—</span>'}</td>
          <td><div class="actions">${i.is_cancelled ? '' : (i.builder_paid
            ? `<button class="btn btn-ghost btn-sm" data-unpaid="${i.id}">Undo paid</button>`
            : (num(i.builder_share) > 0 ? `<button class="btn btn-green btn-sm" data-paid="${i.id}">Mark paid</button>` : ''))
            + `<button class="btn btn-red btn-sm" data-cancel="${i.id}">Cancel</button>`}</div></td>
        </tr>`).join('') || emptyRow(8, 'No receipts found')}</tbody>
        ${rows.length ? `<tfoot><tr><td colspan="3">${live.length} active</td><td class="num">${inr(sum(live, 'total_amount'))}</td><td class="num">${inr(sum(live, 'office_share'))}</td><td class="num">${inr(sum(live, 'builder_share'))}</td><td colspan="2"></td></tr></tfoot>` : ''}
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
          const { error } = await S.sb.from('incomes').update({ builder_paid: false }).eq('id', i.id);
          if (error) return fail(error);
          toast('Marked as due again'); await refresh();
        });
      }
      if (b.dataset.cancel) cancelIncome(find(b.dataset.cancel));
    });
  }

  function markPaid(i) {
    modal('Mark builder as paid', `
      <dl class="detail-grid"><dt>Client</dt><dd>${esc(i.client_name)}</dd><dt>Builder amount</dt><dd><b>${inr(i.builder_share)}</b></dd></dl>
      <form class="form" id="paidForm">
        <div class="field"><label>Paid on</label><input class="input" type="date" name="d" value="${today()}" max="${today()}" required></div>
        <div class="field"><label>Reference (Cheque / UTR / Cash)</label><input class="input" name="ref" placeholder="Optional"></div>
        <div class="form-actions"><button class="btn btn-ghost" type="button" data-close>Close</button><button class="btn btn-green" type="submit">Mark paid</button></div>
      </form>`, (w, close) => {
      const f = $('#paidForm', w);
      f.addEventListener('submit', e => {
        e.preventDefault();
        busy(f.querySelector('button[type=submit]'), async () => {
          const { error } = await S.sb.from('incomes').update({ builder_paid: true, builder_paid_on: f.d.value, builder_paid_ref: f.ref.value.trim() || null }).eq('id', i.id);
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
  async function compressImage(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 900 * 1024) return file;
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.82));
      if (!blob || blob.size >= file.size) return file;
      return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
    } catch (_) { return file; }
  }

  function viewNewExpense() {
    setTitle('Add Expense / खर्च टाका', 'Submit an office expense with its bill');
    const cats = (C.CATEGORIES || []).map(c => `<option>${esc(c)}</option>`).join('');
    $('#view').innerHTML = `
      <div class="card" style="max-width:760px">
        <div class="card-head"><h3>New expense</h3><span class="hint">Admin मंजुरीनंतरच बॅलन्समधून वजा होईल</span></div>
        <form id="expForm" class="form" autocomplete="off">
          <div class="field"><label>Date <span class="mr">/ तारीख</span></label><input class="input" type="date" name="expense_date" value="${today()}" max="${today()}" required></div>
          <div class="field"><label>Category <span class="mr">/ कॅटेगरी</span></label><select class="input" name="category" required><option value="">Select…</option>${cats}</select></div>
          <div class="field full"><label>Work description <span class="mr">/ कामाचं वर्णन</span></label><textarea class="input" name="description" required placeholder="e.g. Courier of agreement copy to client, Flat B-504"></textarea></div>
          <div class="field"><label>Amount (₹) <span class="mr">/ रक्कम</span></label><input class="input" type="number" name="amount" min="1" step="0.01" required inputmode="decimal"></div>
          <div class="field"></div>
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
    const showPreview = () => {
      const file = f.bill.files[0];
      const p = $('#preview');
      if (!file) { p.innerHTML = ''; return; }
      const isImg = file.type.startsWith('image/');
      p.innerHTML = `${isImg ? `<img alt="" src="${URL.createObjectURL(file)}">` : '<span class="badge b-rejected">PDF</span>'}
        <div><b>${esc(file.name)}</b><div class="sub muted">${(file.size / 1024 / 1024).toFixed(2)} MB</div></div>`;
      f.nobill.checked = false;
    };
    f.bill.addEventListener('change', showPreview);
    f.addEventListener('reset', () => setTimeout(() => { $('#preview').innerHTML = ''; f.expense_date.value = today(); }, 0));

    f.addEventListener('submit', e => {
      e.preventDefault();
      let file = f.bill.files[0];
      if (!file && !f.nobill.checked) return toast('Please attach the bill, or tick “No bill available”.', 'err');
      if (file && file.size > 10 * 1024 * 1024) return toast('File is larger than 10 MB', 'err');
      busy(f.querySelector('button[type=submit]'), async () => {
        let bill_path = null, bill_name = null;
        if (file) {
          file = await compressImage(file);
          const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-60);
          bill_path = `${S.me.id}/${Date.now()}-${safe}`;
          bill_name = file.name;
          const up = await S.sb.storage.from(BUCKET).upload(bill_path, file, { contentType: file.type, upsert: false });
          if (up.error) return fail(up.error);
        }
        const { error } = await S.sb.from('expenses').insert({
          expense_date: f.expense_date.value, category: f.category.value, description: f.description.value.trim(),
          amount: num(f.amount.value), bill_path, bill_name, submitted_by: S.me.id
        });
        if (error) return fail(error);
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
    const people = S.profileList.map(p => `<option value="${p.id}">${esc(p.full_name || p.email)}</option>`).join('');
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
      const cols = admin ? 8 : 7;
      $('#expTable').innerHTML = `<table>
        <thead><tr><th>Date</th>${admin ? '<th>Person</th>' : ''}<th>Category</th><th>Description</th><th class="num">Amount</th><th>Bill</th><th>Status</th><th></th></tr></thead>
        <tbody>${rows.map(e => `<tr>
          <td>${esc(fmtDate(e.expense_date))}<div class="sub">#${e.id}</div></td>
          ${admin ? `<td>${esc(personName(e.submitted_by))}</td>` : ''}
          <td>${esc(e.category)}</td>
          <td>${esc(e.description)}${e.status === 'rejected' && e.reject_reason ? `<div class="reason">Reason: ${esc(e.reject_reason)}</div>` : ''}</td>
          <td class="num"><b>${inr(e.amount)}</b></td>
          <td>${e.bill_path ? `<button class="btn btn-ghost btn-sm" data-bill="${esc(e.bill_path)}">View</button>` : '<span class="badge b-nobill">No bill</span>'}</td>
          <td>${statusBadge(e.status)}${e.reviewed_at ? `<div class="sub">${esc(fmtDate(e.reviewed_at))}</div>` : ''}</td>
          <td>${admin ? `<button class="btn btn-dark btn-sm" data-review="${e.id}">Review</button>` : ''}</td>
        </tr>`).join('') || emptyRow(cols, 'No expenses found')}</tbody>
        ${rows.length ? `<tfoot><tr><td colspan="${admin ? 4 : 3}">${rows.length} entries · approved ${inr(sum(rows.filter(r => r.status === 'approved'), 'amount'))}</td><td class="num">${inr(sum(rows, 'amount'))}</td><td colspan="3"></td></tr></tfoot>` : ''}
      </table>`;
    };
    $$('.filters .input').forEach(el => el.addEventListener('input', draw));
    draw();
    $('#expTable').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.bill) openBill(b.dataset.bill);
      if (b.dataset.review) reviewExpense(S.expenses.find(x => String(x.id) === b.dataset.review));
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
        <dt>Bill</dt><dd>${exp.bill_path ? `<button class="btn btn-ghost btn-sm" data-bill>Open bill</button>` : '<span class="badge b-nobill">No bill</span>'}</dd>
      </dl>
      <div class="form-actions">
        ${exp.status !== 'approved' ? '<button class="btn btn-green" data-ap>Approve</button>' : ''}
        ${exp.status !== 'rejected' ? '<button class="btn btn-red" data-rj>Reject</button>' : ''}
      </div>
      <p class="muted" style="font-size:12.5px;margin:12px 0 0">Every status change is saved in the audit log.</p>`, (w, close) => {
      const bb = $('[data-bill]', w); if (bb) bb.onclick = () => openBill(exp.bill_path);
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
      if (bill) openBill(bill.dataset.bill);
    };

    // load thumbnails
    const imgs = $$('img[data-thumb]');
    if (imgs.length) {
      const paths = imgs.map(i => i.dataset.thumb);
      const { data, error } = await S.sb.storage.from(BUCKET).createSignedUrls(paths, 3600);
      if (!error && data) data.forEach((d, k) => { if (d.signedUrl && imgs[k]) { imgs[k].src = d.signedUrl; imgs[k].style.opacity = 1; } });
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
      const paths = exp.map(x => x.bill_path).filter(Boolean);
      const links = {};
      const secs = (C.BILL_LINK_DAYS || 90) * 86400;
      for (let k = 0; k < paths.length; k += 100) {
        const chunk = paths.slice(k, k + 100);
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
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Active</th><th class="num">Expenses</th><th></th></tr></thead>
        <tbody>${S.profileList.map(p => {
          const self = p.id === S.me.id;
          const cnt = S.expenses.filter(e => e.submitted_by === p.id).length;
          return `<tr data-id="${p.id}">
            <td><input class="input" name="full_name" value="${esc(p.full_name)}" style="min-width:160px"></td>
            <td>${esc(p.email)}</td>
            <td><select class="input" name="role" ${self ? 'disabled' : ''}><option value="member" ${p.role === 'member' ? 'selected' : ''}>Member</option><option value="admin" ${p.role === 'admin' ? 'selected' : ''}>Admin</option></select></td>
            <td><label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''} ${self ? 'disabled' : ''}> Active</label></td>
            <td class="num">${cnt}</td>
            <td><button class="btn btn-gold btn-sm" data-save>Save</button></td></tr>`;
        }).join('') || emptyRow(6, 'No users yet')}</tbody>
      </table></div></div>`;
    $('#view').onclick = e => {
      const b = e.target.closest('[data-save]'); if (!b) return;
      const tr = b.closest('tr'), id = tr.dataset.id;
      const patch = { full_name: tr.querySelector('[name=full_name]').value.trim() };
      if (id !== S.me.id) { patch.role = tr.querySelector('[name=role]').value; patch.active = tr.querySelector('[name=active]').checked; }
      busy(b, async () => {
        const { error } = await S.sb.from('profiles').update(patch).eq('id', id);
        if (error) return fail(error);
        toast('Saved', 'ok'); await loadData();
      });
    };
  }

  // =====================================================================
  //  ATTENDANCE / हजेरी
  // =====================================================================
  const ATT = Object.assign({ LATE_AFTER: '10:15', HALF_DAY_HOURS: 4, WEEKLY_OFF: [0], CYCLE_START_DAY: 26, ASK_LOCATION: true }, C.ATTENDANCE || {});
  const ATT_STATUS = {
    present: 'Present / हजर', half_day: 'Half day / अर्धा दिवस', paid_leave: 'Paid leave / पगारी रजा',
    unpaid_leave: 'Unpaid leave / बिनपगारी रजा', absent: 'Absent / गैरहजर', holiday: 'Holiday / सुट्टी'
  };
  const ATT_BADGE = { present: 'approved', half_day: 'pending', paid_leave: 'paid', unpaid_leave: 'due', absent: 'rejected', holiday: 'type' };
  const attBadge = s => `<span class="badge b-${ATT_BADGE[s] || 'type'}">${esc((ATT_STATUS[s] || s).split(' / ')[0])}</span>`;
  const isoLocal = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
  const hhmm = ts => ts ? new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }) : '';
  const timeLabel = ts => ts ? new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—';
  const hoursOf = r => (r && r.check_in && r.check_out) ? (new Date(r.check_out) - new Date(r.check_in)) / 3600000 : null;
  const hrsLabel = h => (h === null || h < 0) ? '—' : `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}m`;
  const isLate = r => !!(r && r.check_in && hhmm(r.check_in) > ATT.LATE_AFTER);
  const mapLink = (lat, lng) => (lat != null && lng != null) ? `<a href="https://maps.google.com/?q=${Number(lat)},${Number(lng)}" target="_blank" rel="noopener">📍</a>` : '';
  const attRow = (uid, d) => S.attendance.find(a => a.user_id === uid && a.att_date === d);
  const activePeople = () => S.profileList.filter(p => p.active);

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
  function workingDays(from, to) {
    const out = [], last = to < today() ? to : today();
    for (let d = new Date(from + 'T00:00:00'); isoLocal(d) <= last; d.setDate(d.getDate() + 1))
      if (!ATT.WEEKLY_OFF.includes(d.getDay())) out.push(isoLocal(d));
    return out;
  }
  function attSummary(uid, from, to) {
    const rows = S.attendance.filter(a => a.user_id === uid && a.att_date >= from && a.att_date <= to);
    const c = s => rows.filter(r => r.status === s).length;
    const wd = workingDays(from, to);
    const seen = new Set(rows.map(r => r.att_date));
    return {
      rows, working: wd.length, present: c('present'), half: c('half_day'), paid: c('paid_leave'), unpaid: c('unpaid_leave'),
      absent: c('absent'), holiday: c('holiday'), late: rows.filter(r => r.status === 'present' && isLate(r)).length,
      noEntry: wd.filter(d => !seen.has(d)).length, missedOut: rows.filter(r => r.check_in && !r.check_out && r.att_date < today()).length
    };
  }

  function getPos() {
    return new Promise(res => {
      if (!ATT.ASK_LOCATION || !navigator.geolocation) return res({ lat: null, lng: null });
      navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => res({ lat: null, lng: null }), { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
    });
  }
  async function punch(kind, btn) {
    await busy(btn, async () => {
      const pos = await getPos();
      const { error } = await S.sb.rpc(kind === 'in' ? 'att_check_in' : 'att_check_out', { p_lat: pos.lat, p_lng: pos.lng });
      if (error) return fail(error);
      toast(kind === 'in' ? 'Checked in ✔ हजेरी लागली' : 'Checked out ✔', 'ok');
      await loadData(); route();
    });
  }

  function myTodayCard() {
    const r = attRow(S.me.id, today());
    const leaveLike = r && !r.check_in && r.status !== 'present';
    let state, btn = '';
    if (leaveLike) state = `आज: ${attBadge(r.status)}${r.note ? ` <span class="muted">${esc(r.note)}</span>` : ''}`;
    else if (!r || !r.check_in) { state = '<span class="muted">आज अजून हजेरी लावलेली नाही</span>'; btn = `<button class="btn btn-gold att-big" data-punch="in">✅ Check In / हजेरी लावा</button>`; }
    else if (!r.check_out) { state = `In: <b>${timeLabel(r.check_in)}</b> ${isLate(r) ? '<span class="badge b-pending">Late</span>' : ''}`; btn = `<button class="btn btn-dark att-big" data-punch="out">🏁 Check Out / निघताना</button>`; }
    else state = `In <b>${timeLabel(r.check_in)}</b> · Out <b>${timeLabel(r.check_out)}</b> · ${hrsLabel(hoursOf(r))} ${isLate(r) ? '<span class="badge b-pending">Late</span>' : ''}`;
    return `<div class="card att-today">
      <div><div class="att-date">${esc(fmtDate(today()))}</div><div class="att-state">${state}</div>
      ${ATT.ASK_LOCATION ? '<div class="sub muted">Check in करताना फोनचं location सोबत save होतं.</div>' : ''}</div>
      ${btn}</div>`;
  }

  function attStripHTML() {
    if (S.attMissing) return '';
    if (!isAdmin()) return myTodayCard();
    const ppl = activePeople(), d = today();
    const inNow = ppl.filter(p => { const r = attRow(p.id, d); return r && r.check_in; }).length;
    const leave = ppl.filter(p => { const r = attRow(p.id, d); return r && !r.check_in && r.status !== 'present'; }).length;
    return `<div class="notice att-strip">🕘 आजची हजेरी: <b>${inNow}/${ppl.length}</b> हजर${leave ? ` · ${leave} रजेवर` : ''} · <a href="#attendance">Attendance पहा →</a></div>`;
  }
  const punchClick = e => { const b = e.target.closest('[data-punch]'); if (b) { punch(b.dataset.punch, b); return true; } return false; };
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

  function memberAttendance() {
    $('#view').innerHTML = `${myTodayCard()}
      <div class="card">
        <div class="card-head"><h3>My attendance</h3><select class="input" id="aCycle" style="max-width:260px">${cycleOptions()}</select></div>
        <div id="aKpis"></div>
        <div class="table-wrap" id="aTable"></div>
      </div>`;
    const draw = () => {
      const c = cycleRange(+$('#aCycle').value);
      const s = attSummary(S.me.id, c.from, c.to);
      $('#aKpis').innerHTML = `<div class="kpis">
        ${kpi('Present', s.present + (s.half ? ` + ${s.half}×½` : ''), `${s.working} working days`, 'green')}
        ${kpi('Leave', s.paid + s.unpaid, `paid ${s.paid} · unpaid ${s.unpaid}`, 'blue')}
        ${kpi('Late marks', s.late, `after ${ATT.LATE_AFTER}`, 'amber')}
        ${kpi('No entry', s.noEntry, 'days with no attendance', 'red')}</div>`;
      const rows = s.rows.slice().sort((a, b) => b.att_date.localeCompare(a.att_date));
      $('#aTable').innerHTML = `<table><thead><tr><th>Date</th><th>In</th><th>Out</th><th>Hours</th><th>Status</th><th>Note</th></tr></thead>
        <tbody>${rows.map(r => `<tr><td>${esc(fmtDate(r.att_date))}</td><td>${timeLabel(r.check_in)} ${isLate(r) ? '<span class="badge b-pending">Late</span>' : ''}</td>
          <td>${timeLabel(r.check_out)}</td><td>${hrsLabel(hoursOf(r))}</td><td>${attBadge(r.status)}</td><td>${esc(r.note || '')}</td></tr>`).join('') || emptyRow(6, 'No attendance in this period')}</tbody></table>`;
    };
    $('#aCycle').addEventListener('input', draw);
    draw();
    bindPunch($('#view'));
  }

  function adminAttendance() {
    $('#view').innerHTML = `${myTodayCard()}
      <div class="card">
        <div class="card-head">
          <div class="filters"><button class="btn btn-gold btn-sm" data-tab="day">Day view / दिवस</button><button class="btn btn-ghost btn-sm" data-tab="month">Monthly report / महिना</button></div>
          <div class="filters" id="aCtl"></div>
        </div>
        <div id="aBody"></div>
      </div>`;
    let tab = 'day', day = today(), back = 0;
    const draw = () => {
      $$('[data-tab]').forEach(b => { b.className = 'btn btn-sm ' + (b.dataset.tab === tab ? 'btn-gold' : 'btn-ghost'); });
      if (tab === 'day') {
        $('#aCtl').innerHTML = `<input class="input" type="date" id="aDay" value="${day}" max="${today()}">`;
        const ppl = activePeople();
        const rows = ppl.map(p => ({ p, r: attRow(p.id, day) }));
        const cnt = f => rows.filter(f).length;
        $('#aBody').innerHTML = `<div class="kpis">
          ${kpi('Present', cnt(x => x.r && x.r.check_in), `of ${ppl.length}`, 'green')}
          ${kpi('Late', cnt(x => isLate(x.r)), `after ${ATT.LATE_AFTER}`, 'amber')}
          ${kpi('Leave / off', cnt(x => x.r && !x.r.check_in && x.r.status !== 'present'), '', 'blue')}
          ${kpi('No entry', cnt(x => !x.r), 'not marked yet', 'red')}</div>
          <div class="table-wrap"><table><thead><tr><th>Name</th><th>In</th><th>Out</th><th>Hours</th><th>Status</th><th>Note</th><th></th></tr></thead>
          <tbody>${rows.map(({ p, r }) => `<tr>
            <td><b>${esc(p.full_name || p.email)}</b></td>
            <td>${r ? `${timeLabel(r.check_in)} ${mapLink(r.in_lat, r.in_lng)} ${isLate(r) ? '<span class="badge b-pending">Late</span>' : ''}` : '—'}</td>
            <td>${r ? `${timeLabel(r.check_out)} ${mapLink(r.out_lat, r.out_lng)}` : '—'}</td>
            <td>${hrsLabel(hoursOf(r))}</td>
            <td>${r ? attBadge(r.status) : '<span class="badge b-nobill">No entry</span>'}</td>
            <td>${esc((r && r.note) || '')}</td>
            <td><button class="btn btn-dark btn-sm" data-edit="${p.id}">Edit</button></td></tr>`).join('') || emptyRow(7, 'No team members')}</tbody></table></div>`;
        $('#aDay').addEventListener('input', e => { day = e.target.value || today(); draw(); });
      } else {
        $('#aCtl').innerHTML = `<select class="input" id="aCycle">${cycleOptions()}</select><button class="btn btn-ghost btn-sm" id="aCsv">⬇ Excel/CSV</button><button class="btn btn-ghost btn-sm" id="aCsvDays">⬇ Day-wise CSV</button>`;
        $('#aCycle').value = String(back);
        const c = cycleRange(back);
        const list = activePeople().map(p => ({ p, s: attSummary(p.id, c.from, c.to) }));
        $('#aBody').innerHTML = `<p class="muted" style="margin:0 0 10px">Pay cycle ${esc(c.label)} · weekly off: Sunday · late after ${ATT.LATE_AFTER} · पगार स्लिपसाठी हेच आकडे वापरता येतील.</p>
          <div class="table-wrap"><table><thead><tr><th>Name</th><th class="num">Working days</th><th class="num">Present</th><th class="num">Half day</th><th class="num">Paid leave</th><th class="num">Unpaid leave</th><th class="num">Absent</th><th class="num">Holiday</th><th class="num">Late marks</th><th class="num">No entry</th></tr></thead>
          <tbody>${list.map(({ p, s }) => `<tr><td><b>${esc(p.full_name || p.email)}</b>${s.missedOut ? `<div class="reason">${s.missedOut} day(s) without check-out</div>` : ''}</td>
            <td class="num">${s.working}</td><td class="num">${s.present}</td><td class="num">${s.half}</td><td class="num">${s.paid}</td><td class="num">${s.unpaid}</td>
            <td class="num">${s.absent}</td><td class="num">${s.holiday}</td><td class="num">${s.late}</td><td class="num">${s.noEntry ? `<b style="color:var(--red)">${s.noEntry}</b>` : 0}</td></tr>`).join('') || emptyRow(10, 'No team members')}</tbody></table></div>`;
        $('#aCycle').addEventListener('input', e => { back = +e.target.value; draw(); });
        $('#aCsv').onclick = () => downloadCSV(`attendance_summary_${c.from}_to_${c.to}.csv`, [
          ['Name', 'Email', 'Cycle from', 'Cycle to', 'Working days', 'Present', 'Half day', 'Paid leave', 'Unpaid leave', 'Absent', 'Holiday', 'Late marks', 'No entry'],
          ...list.map(({ p, s }) => [p.full_name, p.email, c.from, c.to, s.working, s.present, s.half, s.paid, s.unpaid, s.absent, s.holiday, s.late, s.noEntry])]);
        $('#aCsvDays').onclick = () => downloadCSV(`attendance_days_${c.from}_to_${c.to}.csv`, [
          ['Date', 'Name', 'Check in', 'Check out', 'Hours', 'Late', 'Status', 'Note', 'In location', 'Out location'],
          ...S.attendance.filter(a => a.att_date >= c.from && a.att_date <= c.to).sort((a, b) => a.att_date.localeCompare(b.att_date))
            .map(r => [r.att_date, personName(r.user_id), hhmm(r.check_in), hhmm(r.check_out), hoursOf(r) === null ? '' : +hoursOf(r).toFixed(2), isLate(r) ? 'Yes' : '',
              ATT_STATUS[r.status] || r.status, r.note || '', r.in_lat != null ? `${r.in_lat},${r.in_lng}` : '', r.out_lat != null ? `${r.out_lat},${r.out_lng}` : ''])]);
      }
    };
    $('#view').onclick = e => {
      if (punchClick(e)) return;
      const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); return; }
      const ed = e.target.closest('[data-edit]'); if (ed) editAttendance(ed.dataset.edit, day);
    };
    draw();
  }

  function editAttendance(uid, d) {
    const r = attRow(uid, d);
    const opts = Object.entries(ATT_STATUS).map(([k, v]) => `<option value="${k}" ${(r ? r.status : 'present') === k ? 'selected' : ''}>${esc(v)}</option>`).join('');
    modal(`${personName(uid)} · ${fmtDate(d)}`, `
      <form class="form" id="attForm">
        <div class="field full"><label>Status / स्थिती</label><select class="input" name="status">${opts}</select></div>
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
        const row = { status: f.elements.status.value, check_in: ts(f.elements.tin.value), check_out: ts(f.elements.tout.value), note: f.elements.note.value.trim() || null, marked_by: S.me.id };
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
