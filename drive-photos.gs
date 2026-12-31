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
  const p = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/profiles?select=id,role,active&id=eq.' + encodeURIComponent(id),
    { headers: h, muteHttpExceptions: true });
  const rows = p.getResponseCode() === 200 ? JSON.parse(p.getContentText()) : [];
  return rows[0] ? { id: id, admin: rows[0].role === 'admin', active: rows[0].active } : null;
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
  const TEAM_KINDS = ['in', 'checkin', 'leave', 'reach', 'out', 'gallery'];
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
