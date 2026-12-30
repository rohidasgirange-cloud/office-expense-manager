/**********************************************************************
 * Second Opnion – Office Expense & Attendance : DAILY SHEET BACKUP
 * --------------------------------------------------------------------
 * Twice a day (2:00 PM and 9:00 PM India time) this copies all the app's
 * records (expenses, income, attendance, leave, stationery, assets, salary,
 * notices...) into a Google Sheet in THIS Google account's Drive, and keeps
 * a dated copy of each run.
 * Employees' private details (PAN, Aadhaar, address, documents) are NOT copied.
 *
 * Put the same script in BOTH accounts, so the backup is saved in two
 * places at once:  rohidasgirange13@gmail.com  and  secondopnion@gmail.com
 *
 * SETUP (once in each account, about 5 minutes):
 *  1) script.google.com → New project → name it "SO Daily Backup"
 *     (in rohidasgirange13 you can add this as a second file in the
 *      "SO Photos" project instead: + → Script → paste)
 *  2) Paste this whole file → Save
 *  3) Project Settings (⚙) → Script properties → Add property
 *        Name:  SUPABASE_SERVICE_KEY
 *        Value: Supabase → Project Settings → API Keys → service_role (secret)
 *     This key can read everything. Keep it ONLY here. Never put it in the
 *     app, in GitHub or in WhatsApp.
 *  4) At the top choose the function  setupBackup  → Run → Allow permissions
 *     (this makes the 2 PM and 9 PM timers and runs the first backup now)
 *     Already set up earlier? Paste this new version, Save, and run setupBackup once again.
 * To take a backup any time: choose  nightlyBackup  → Run.
 **********************************************************************/

const BK_SUPABASE_URL = 'https://pxeyrsaymmvsxyxphydx.supabase.co';
const BK_SHEET_NAME = 'SO Expense & Attendance Backup';
const BK_FOLDER = 'SO Expense & Attendance Backup - daily copies';
const BK_TIMES = [[14, 0], [21, 0]];   // 2:00 PM and 9:00 PM every day (India time)

const BK_TABLES = [
  { tab: 'Team', table: 'profiles', order: 'full_name.asc' },
  { tab: 'Expenses', table: 'expenses', order: 'expense_date.asc,id.asc' },
  { tab: 'Income', table: 'incomes', order: 'entry_date.asc,id.asc' },
  { tab: 'Attendance', table: 'attendance', order: 'att_date.asc,id.asc' },
  { tab: 'Movements', table: 'attendance_moves', order: 'at.asc,id.asc' },
  { tab: 'Site work', table: 'visit_items', order: 'att_date.asc,id.asc' },
  { tab: 'Leave', table: 'leave_requests', order: 'from_date.asc,id.asc' },
  { tab: 'Stationery', table: 'stationery_requests', order: 'id.asc' },
  { tab: 'Company Assets', table: 'company_assets', order: 'id.asc' },
  { tab: 'Salary', table: 'salary_slips', order: 'cycle_from.asc,id.asc' },
  { tab: 'Monthly Salary', table: 'employee_salary', order: 'user_id.asc' },
  { tab: 'Notices', table: 'notices', order: 'id.asc' },
  { tab: 'Notice reads', table: 'notice_reads', order: 'notice_id.asc' }
];

function setupBackup() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'nightlyBackup')
    .forEach(t => ScriptApp.deleteTrigger(t));
  BK_TIMES.forEach(([h, m]) => ScriptApp.newTrigger('nightlyBackup').timeBased().everyDays(1)
    .atHour(h).nearMinute(m).inTimezone('Asia/Kolkata').create());
  nightlyBackup();
}

function nightlyBackup() {
  const key = PropertiesService.getScriptProperties().getProperty('SUPABASE_SERVICE_KEY');
  if (!key) throw new Error('Add SUPABASE_SERVICE_KEY in Project Settings → Script properties');
  const people = {};
  const data = BK_TABLES.map(t => {
    const rows = bkFetchAll_(key, t.table, t.order);
    if (t.table === 'profiles') rows.forEach(p => { people[p.id] = p.full_name || p.email; });
    return { tab: t.tab, rows: rows };
  });
  const ss = bkSheet_();
  data.forEach(d => bkWriteTab_(ss, d.tab, d.rows, people));
  const info = ss.getSheetByName('Info') || ss.insertSheet('Info', 0);
  info.clear();
  info.getRange(1, 1, 3, 2).setValues([
    ['Last backup (India time)', Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd MMM yyyy, hh:mm a')],
    ['Records', data.map(d => d.tab + ': ' + d.rows.length).join(' · ')],
    ['Photos', 'Photo columns hold Google Drive file IDs (gdrive:...) from the rohidasgirange13 Drive']
  ]);
  SpreadsheetApp.flush();
  // dated copy for this run (one for the afternoon, one for the night)
  const now = new Date(), hr = Number(Utilities.formatDate(now, 'Asia/Kolkata', 'H'));
  const day = Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM-dd') + (hr < 17 ? ' 2PM' : ' 9PM');
  const folder = bkFolder_();
  const old = folder.getFilesByName(BK_SHEET_NAME + ' ' + day);
  while (old.hasNext()) old.next().setTrashed(true);   // re-run same day: keep only the latest copy
  DriveApp.getFileById(ss.getId()).makeCopy(BK_SHEET_NAME + ' ' + day, folder);
}

function bkFetchAll_(key, table, order) {
  const out = [], size = 1000;
  for (let from = 0; ; from += size) {
    const res = UrlFetchApp.fetch(BK_SUPABASE_URL + '/rest/v1/' + table + '?select=*&order=' + order, {
      headers: { apikey: key, Authorization: 'Bearer ' + key, Range: from + '-' + (from + size - 1), 'Range-Unit': 'items' },
      muteHttpExceptions: true
    });
    const code = res.getResponseCode();
    if (code === 404 || code === 400) return out;         // table not created yet
    if (code >= 300) throw new Error(table + ': ' + res.getContentText());
    const rows = JSON.parse(res.getContentText());
    out.push.apply(out, rows);
    if (rows.length < size) return out;
  }
}

function bkWriteTab_(ss, tab, rows, people) {
  const sh = ss.getSheetByName(tab) || ss.insertSheet(tab);
  sh.clear();
  if (!rows.length) { sh.getRange(1, 1).setValue('No records yet'); return; }
  const cols = Object.keys(rows[0]);
  const idCols = ['user_id', 'submitted_by', 'reviewed_by', 'paid_by', 'marked_by', 'created_by'];
  const header = cols.concat(cols.filter(c => idCols.indexOf(c) >= 0).map(c => c + '_name'));
  const values = rows.map(r => cols.map(c => {
    const v = r[c];
    if (v === null || v === undefined) return '';
    if (typeof v === 'object') return JSON.stringify(v);
    const s = String(v);
    return /^[=+\-@]/.test(s) ? "'" + s : v;              // no formulas from typed text
  }).concat(cols.filter(c => idCols.indexOf(c) >= 0).map(c => people[r[c]] || '')));
  sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
  sh.getRange(2, 1, values.length, header.length).setValues(values);
  sh.setFrozenRows(1);
}

function bkSheet_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('BACKUP_SHEET_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) {} }
  const ss = SpreadsheetApp.create(BK_SHEET_NAME);
  props.setProperty('BACKUP_SHEET_ID', ss.getId());
  return ss;
}
function bkFolder_() {
  const it = DriveApp.getFoldersByName(BK_FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(BK_FOLDER);
}
