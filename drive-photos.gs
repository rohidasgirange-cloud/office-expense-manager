/**********************************************************************
 * Second Opnion – Office Expense & Attendance : PHOTO STORAGE ON GOOGLE DRIVE
 * --------------------------------------------------------------------
 * Bills, product photos, payment screenshots and attendance photos are
 * saved in Google Drive (lots of free space) instead of Supabase (1 GB).
 *
 * SETUP (once, about 5 minutes) — in the Google account that should hold
 * the photos:
 *  1) script.google.com → New project → name it "SO Photos"
 *  2) Delete the sample code, paste this whole file, Save
 *  3) Deploy → New deployment → type: Web app
 *       Execute as: Me      Who has access: Anyone
 *     → Deploy → Allow the permissions
 *  4) Copy the Web app URL (https://script.google.com/macros/s/.../exec)
 *     and paste it in js/config.js → DRIVE_UPLOAD_URL
 *
 * Safety: the script accepts a file only with a valid login token from
 * the app (it asks Supabase who the user is). Each person can read only
 * their own photos; Admin can read all. Nothing is ever deleted.
 *
 * GALLERY (photos and videos, original HD quality, no size cut): sent in
 * 8 MB parts and saved in "<root>/Gallery/<yyyy-MM>". Everyone in the team
 * can see them. Only Admin can make albums, move files into album folders,
 * or delete (the file goes to Drive Trash, restorable for 30 days).
 *
 * UPDATE AFTER CHANGING THIS CODE: Deploy → Manage deployments → ✏ Edit →
 * Version: New version → Deploy. The Web app URL stays the same.
 **********************************************************************/

const SUPABASE_URL = 'https://pxeyrsaymmvsxyxphydx.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_SCJfAFuWDA2ZeaqfuBmEZg_fo3MmOl8';
const ROOT_FOLDER = 'SO Expense & Attendance Photos';
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents || '{}');
    // a customer's own tracking page: only the one file saved for that flat's link, no login
    if (req.action === 'trackfile') return out_(trackFile_(req));
    const me = whoAmI_(req.token);
    if (!me || !me.active) return out_({ error: 'Not logged in' });
    if (req.action === 'upload') return out_(upload_(me, req));
    if (req.action === 'get') return out_(get_(me, req));
    if (req.action === 'gstart') return out_(gStart_(me, req));
    if (req.action === 'gchunk') return out_(gChunk_(me, req));
    if (req.action === 'thumb') return out_(thumb_(me, req));
    if (req.action === 'getpart') return out_(getPart_(me, req));
    if (req.action === 'gmove') return out_(gMove_(me, req));
    if (req.action === 'gtrash') return out_(gTrash_(me, req));
    if (req.action === 'sheetget') return out_(sheetGet_(me, req));
    if (req.action === 'sheetset') return out_(sheetSet_(me, req));
    if (req.action === 'sheetadd') return out_(sheetAdd_(me, req));
    return out_({ error: 'Unknown action' });
  } catch (err) {
    return out_({ error: String(err && err.message || err) });
  }
}

function whoAmI_(token) {
  if (!token) return null;
  const h = { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token };
  const u = UrlFetchApp.fetch(SUPABASE_URL + '/auth/v1/user', { headers: h, muteHttpExceptions: true });
  if (u.getResponseCode() !== 200) return null;
  const id = JSON.parse(u.getContentText()).id;
  const p = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/profiles?select=id,role,active,full_name,email&id=eq.' + encodeURIComponent(id),
    { headers: h, muteHttpExceptions: true });
  const rows = p.getResponseCode() === 200 ? JSON.parse(p.getContentText()) : [];
  return rows[0] ? { id: id, admin: rows[0].role === 'admin', active: rows[0].active, token: token, name: rows[0].full_name || rows[0].email } : null;
}

function upload_(me, req) {
  // owner = whose folder: yourself, or (admin only) the employee for a payment screenshot
  const owner = (me.admin && req.owner) ? String(req.owner) : me.id;
  if (ALLOWED.indexOf(req.mime) < 0) return { error: 'File type not allowed' };
  const bytes = Utilities.base64Decode(req.data || '');
  if (!bytes.length || bytes.length > MAX_BYTES) return { error: 'File is empty or larger than 10 MB' };
  const month = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM');
  const folder = sub_(sub_(root_(), month), String(req.kind || 'files').replace(/[^\w-]/g, ''));
  const name = String(req.name || 'file').replace(/[^\w.\-]+/g, '_').slice(-80);
  const file = folder.createFile(Utilities.newBlob(bytes, req.mime, name));
  file.setDescription(JSON.stringify({ owner: owner, by: me.id, kind: String(req.kind || ''), at: new Date().toISOString() }));
  return { id: file.getId() };
}

// attendance / site-visit photos and the gallery are open to the whole team; bills and other files only to owner + admin.
// Only files that this script saved (they carry its description) can be read.
function allowed_(me, id) {
  const file = DriveApp.getFileById(String(id));
  let meta = {};
  try { meta = JSON.parse(file.getDescription() || '{}'); } catch (e) {}
  if (!meta.by) return null;
  const TEAM_KINDS = ['in', 'checkin', 'leave', 'reach', 'out', 'gallery', 'partner'];
  if (!me.admin && meta.owner !== me.id && TEAM_KINDS.indexOf(meta.kind) < 0) return null;
  return file;
}

function get_(me, req) {
  const file = allowed_(me, req.id);
  if (!file) return { error: 'Not allowed' };
  const blob = file.getBlob();
  return { mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()), name: file.getName() };
}

// ---------- gallery: resumable upload in parts, original quality ----------
const GAL_MAX = 2 * 1024 * 1024 * 1024;   // 2 GB per file
function gStart_(me, req) {
  const mime = String(req.mime || '');
  if (!/^(image|video)\//.test(mime)) return { error: 'Only photos and videos' };
  const size = Number(req.size || 0);
  if (!(size > 0) || size > GAL_MAX) return { error: 'File is empty or larger than 2 GB' };
  const month = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM');
  const folder = sub_(sub_(root_(), 'Gallery'), month);
  const name = String(req.name || 'file').replace(/[^\w.\-]+/g, '_').slice(-80);
  const desc = JSON.stringify({ owner: me.id, by: me.id, kind: 'gallery', at: new Date().toISOString() });
  const r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
    method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) },
    payload: JSON.stringify({ name: name, parents: [folder.getId()], description: desc })
  });
  const loc = r.getHeaders()['Location'] || r.getHeaders()['location'];
  if (r.getResponseCode() !== 200 || !loc) return { error: 'Drive did not start the upload (' + r.getResponseCode() + ')' };
  const key = Utilities.getUuid();
  CacheService.getScriptCache().put('up_' + key, JSON.stringify({ loc: loc, by: me.id, size: size }), 21600);
  return { up: key };
}
function gChunk_(me, req) {
  const raw = CacheService.getScriptCache().get('up_' + String(req.up || ''));
  if (!raw) return { error: 'Upload expired, please add the file again' };
  const u = JSON.parse(raw);
  if (u.by !== me.id) return { error: 'Not allowed' };
  const bytes = Utilities.base64Decode(req.data || '');
  const from = Number(req.offset || 0), to = from + bytes.length - 1;
  const r = UrlFetchApp.fetch(u.loc, { method: 'put', muteHttpExceptions: true, payload: bytes, contentType: 'application/octet-stream',
    headers: { 'Content-Range': 'bytes ' + from + '-' + to + '/' + u.size } });
  const c = r.getResponseCode();
  if (c === 308) return { next: to + 1 };
  if (c === 200 || c === 201) { CacheService.getScriptCache().remove('up_' + req.up); return { id: JSON.parse(r.getContentText()).id }; }
  return { error: 'Drive upload failed (' + c + ')' };
}
function thumb_(me, req) {
  const file = allowed_(me, req.id);
  if (!file) return { error: 'Not allowed' };
  let t = null;
  try { t = file.getThumbnail(); } catch (e) {}
  return t ? { mime: t.getContentType() || 'image/png', data: Utilities.base64Encode(t.getBytes()) } : { none: true };
}
function getPart_(me, req) {
  const file = allowed_(me, req.id);
  if (!file) return { error: 'Not allowed' };
  const size = file.getSize(), from = Math.max(0, Number(req.from || 0)), len = Math.min(Number(req.len || 8388608), 20971520);
  if (from >= size) return { size: size, mime: file.getMimeType(), data: '' };
  const to = Math.min(size, from + len) - 1;
  const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + file.getId() + '?alt=media', { muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), Range: 'bytes=' + from + '-' + to } });
  if (r.getResponseCode() !== 206 && r.getResponseCode() !== 200) return { error: 'Drive read failed (' + r.getResponseCode() + ')' };
  return { size: size, mime: file.getMimeType(), data: Utilities.base64Encode(r.getContent()) };
}

// Admin moves gallery files into "<root>/Gallery/Albums/<album name>" (nothing is deleted)
function gMove_(me, req) {
  if (!me.admin) return { error: 'Only Admin can move photos' };
  const name = String(req.album || '').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80);
  const albums = sub_(sub_(root_(), 'Gallery'), 'Albums');
  const target = name ? sub_(albums, name) : sub_(root_(), 'Gallery');
  let moved = 0;
  (req.ids || []).forEach(function (id) {
    const f = allowed_(me, id); if (!f) return;
    let meta = {}; try { meta = JSON.parse(f.getDescription() || '{}'); } catch (e) {}
    if (meta.kind !== 'gallery') return;
    f.moveTo(target); moved++;
  });
  return { moved: moved };
}

// Admin removes gallery files: they go to Drive Trash (can be restored there for 30 days)
function gTrash_(me, req) {
  if (!me.admin) return { error: 'Only Admin can delete photos' };
  let n = 0;
  (req.ids || []).forEach(function (id) {
    const f = allowed_(me, id); if (!f) return;
    let meta = {}; try { meta = JSON.parse(f.getDescription() || '{}'); } catch (e) {}
    if (meta.kind !== 'gallery') return;
    f.setTrashed(true); n++;
  });
  return { trashed: n };
}

// ---------- Partners: read and update a project's MIS sheet (the data stays in Drive) ----------
// Only a sheet whose link is saved on a Partners project can be used, and only these columns can be written.
const SHEET_WRITE = {
  'E-REG TRACKER': { key: ['C', 'D'], first: 6, cols: { F: 'date', G: 'date', H: 'date', I: 'date', J: 'date', R: 'text' } },
  'E REGISTRATION DETAILS': { key: ['B', 'C'], first: 2, cols: { Q: 'text', R: 'text', S: 'text', T: 'text', U: 'text', V: 'text', W: 'text', X: 'text', Y: 'text', Z: 'text' } },
  // a project's own registration tracker: status dropdowns and dates only (formula columns are left alone)
  'REGISTRATION TRACKER': { key: ['B', 'C'], first: 2, cols: { F: 'text', I: 'text', J: 'text', K: 'text', L: 'text', M: 'date', N: 'text', O: 'text', P: 'text', Q: 'text', R: 'text', S: 'text', T: 'date', U: 'text', V: 'text', W: 'text', X: 'text', AB: 'date' } },
  // the app's own step tab, added to the sheet the first time a step is saved
  'APP TRACKER': { key: ['A', 'B'], first: 2, upsert: true, cols: { C: 'text', D: 'date', E: 'date', F: 'date', G: 'text', H: 'date', I: 'date', J: 'text', K: 'date', L: 'text', O: 'date', P: 'date', Q: 'date', R: 'text' },
    header: ['Wing', 'Unit No.', 'Applicant Name', 'Registration Date', 'Draft Ready', 'Stamp Duty Received', 'Stamp Duty Screenshot', 'e-SBTR Paid', 'e-SBTR Hard Copy Received', 'e-SBTR Photo', 'Registration Done', 'Remarks', 'Updated By', 'Updated At', 'Registration Copy Received', 'Hard Copy Handed Over', 'Customer Approval', 'Customer Approval (tracker)'] }
};
function projectSheet_(me, id) {
  id = String(id || '').replace(/[^\w-]/g, '');
  if (!id) return null;
  const h = { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + me.token };
  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/builder_projects?select=id&mis_url=like.*' + encodeURIComponent(id) + '*', { headers: h, muteHttpExceptions: true });
  const rows = r.getResponseCode() === 200 ? JSON.parse(r.getContentText()) : [];
  return rows.length ? SpreadsheetApp.openById(id) : null;
}
function colNum_(c) { let n = 0; String(c).toUpperCase().split('').forEach(function (ch) { n = n * 26 + ch.charCodeAt(0) - 64; }); return n; }
function sheetGet_(me, req) {
  const ss = projectSheet_(me, req.sheet); if (!ss) return { error: 'This sheet is not linked to a project, or it is not shared with the app account' };
  const out = { tabs: ss.getSheets().map(function (x) { return x.getName(); }), data: {} };
  if (req.tabFull) {
    // one whole tab with its look: values, colours, bold, alignment, merged cells, column widths
    const sh = ss.getSheetByName(String(req.tabFull)); if (!sh) return { error: 'Tab not found' };
    const nr = Math.min(Math.max(sh.getLastRow(), 1), 1500), nc = Math.min(Math.max(sh.getLastColumn(), 1), 60), rg = sh.getRange(1, 1, nr, nc);
    out.full = { tab: sh.getName(), v: rg.getDisplayValues(), bg: rg.getBackgrounds(), fc: rg.getFontColors(), fw: rg.getFontWeights(), ha: rg.getHorizontalAlignments(),
      m: rg.getMergedRanges().map(function (x) { return [x.getRow() - 1, x.getColumn() - 1, x.getNumRows(), x.getNumColumns()]; }),
      w: Array.from({ length: nc }, function (_, i) { return sh.getColumnWidth(i + 1); }), frozen: sh.getFrozenRows() };
    return out;
  }
  (req.ranges || []).slice(0, 8).forEach(function (a1) {
    try { out.data[a1] = ss.getRange(String(a1)).getDisplayValues(); } catch (e) { out.data[a1] = null; }
  });
  return out;
}
function findRow_(sh, conf, wing, unit) {
  const last = sh.getLastRow(); if (last < conf.first) return 0;
  const a = colNum_(conf.key[0]), b = colNum_(conf.key[1]);
  const w = sh.getRange(conf.first, a, last - conf.first + 1, 1).getDisplayValues(), u = sh.getRange(conf.first, b, last - conf.first + 1, 1).getDisplayValues();
  const W = String(wing).trim().toUpperCase(), U = String(unit).trim();
  for (let i = 0; i < w.length; i++) if (String(w[i][0]).trim().toUpperCase() === W && String(u[i][0]).trim() === U) return conf.first + i;
  return 0;
}
function parseDate_(v) {
  if (v === '' || v === null || v === undefined) return '';
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) throw new Error('Date must be YYYY-MM-DD');
  return new Date(+m[1], +m[2] - 1, +m[3]);
}
function sheetSet_(me, req) {
  const conf = SHEET_WRITE[req.tab]; if (!conf) return { error: 'This tab cannot be updated from the app' };
  const ss = projectSheet_(me, req.sheet); if (!ss) return { error: 'This sheet is not linked to a project, or it is not shared with the app account' };
  let sh = ss.getSheetByName(req.tab);
  if (!sh && conf.header) { sh = ss.insertSheet(req.tab); sh.getRange(1, 1, 1, conf.header.length).setValues([conf.header]).setFontWeight('bold'); sh.setFrozenRows(1); }
  if (!sh) return { error: 'Tab not found: ' + req.tab };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    let row = findRow_(sh, conf, req.wing, req.unit);
    if (!row && conf.upsert) { row = Math.max(sh.getLastRow() + 1, conf.first); sh.getRange(row, colNum_(conf.key[0]), 1, 1).setValue(String(req.wing).toUpperCase()); sh.getRange(row, colNum_(conf.key[1]), 1, 1).setValue(String(req.unit)); }
    if (!row) return { error: 'Unit not found in ' + req.tab };
    let n = 0;
    Object.keys(req.set || {}).forEach(function (c) {
      const t = conf.cols[c]; if (!t) return;
      const v = req.set[c];
      sh.getRange(row, colNum_(c)).setValue(t === 'date' ? parseDate_(v) : String(v == null ? '' : v).slice(0, 500)); n++;
    });
    if (conf.header) { sh.getRange(row, 13).setValue(me.name || me.id); sh.getRange(row, 14).setValue(new Date()); }
    return { row: row, updated: n };
  } finally { lock.releaseLock(); }
}
// add a new case at the end of the tracker, copying the formulas of the row above
function sheetAdd_(me, req) {
  if (req.tab !== 'E-REG TRACKER') return { error: 'Only the tracker takes new cases' };
  const conf = SHEET_WRITE[req.tab];
  const ss = projectSheet_(me, req.sheet); if (!ss) return { error: 'This sheet is not linked to a project, or it is not shared with the app account' };
  const sh = ss.getSheetByName(req.tab); if (!sh) return { error: 'Tab not found' };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (findRow_(sh, conf, req.wing, req.unit)) return { error: 'This unit is already in the tracker' };
    const keyCol = colNum_('D'); const vals = sh.getRange(conf.first, keyCol, Math.max(1, sh.getLastRow() - conf.first + 1), 1).getDisplayValues();
    let lastUsed = conf.first - 1; vals.forEach(function (r, i) { if (String(r[0]).trim()) lastUsed = conf.first + i; });
    const row = lastUsed + 1;
    const prevSr = Number(sh.getRange(lastUsed, 2).getValue()) || 0;
    sh.getRange(row, 2, 1, 4).setValues([[prevSr + 1, String(req.wing).toUpperCase(), String(req.unit), String(req.name || '').slice(0, 120)]]);
    if (req.kyc) sh.getRange(row, colNum_('F')).setValue(parseDate_(req.kyc));
    if (lastUsed >= conf.first) sh.getRange(lastUsed, colNum_('K'), 1, 7).copyTo(sh.getRange(row, colNum_('K'), 1, 7), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
    return { row: row };
  } finally { lock.releaseLock(); }
}

function root_() {
  const it = DriveApp.getFoldersByName(ROOT_FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(ROOT_FOLDER);
}
function sub_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
// Run once from the editor (▶ Run → authorizeDrive) if Drive asks for permission again after the update.
function authorizeDrive() { DriveApp.getRootFolder(); UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }); }
function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function trackFile_(req) {
  const tk = String(req.track || '');
  if (!/^[A-Za-z0-9_-]{20,}$/.test(tk)) return { error: 'Bad link' };
  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/track_file', { method: 'post', contentType: 'application/json',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY }, payload: JSON.stringify({ p_token: tk }), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return { error: 'Not available' };
  const id = JSON.parse(r.getContentText() || 'null');
  if (!id || !/^[A-Za-z0-9_-]{20,}$/.test(id)) return { error: 'No file yet' };
  const f = DriveApp.getFileById(id), b = f.getBlob();
  if (b.getBytes().length > 30 * 1024 * 1024) return { error: 'File too large' };
  return { name: f.getName(), mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) };
}
