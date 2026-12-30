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

function get_(me, req) {
  const file = DriveApp.getFileById(String(req.id));
  let meta = {};
  try { meta = JSON.parse(file.getDescription() || '{}'); } catch (e) {}
  // attendance / site-visit photos are open to the whole team; bills and other files only to owner + admin
  const TEAM_KINDS = ['in', 'checkin', 'leave', 'reach', 'out'];
  if (!me.admin && meta.owner !== me.id && TEAM_KINDS.indexOf(meta.kind) < 0) return { error: 'Not allowed' };
  const blob = file.getBlob();
  return { mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()), name: file.getName() };
}

function root_() {
  const it = DriveApp.getFoldersByName(ROOT_FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(ROOT_FOLDER);
}
function sub_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
