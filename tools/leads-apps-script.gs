// LOX – website orders → "טופס לידים" sheet + email alert + discount codes ("קודי הנחה" tab).
const SHEET_ID = '1u26eN1PNxgIpTsSVjHL6TCeLPiDWFTUx4GDt5IkURkY';
const ALERT_EMAILS = ''; // empty = this Google account (loxsmartlock@gmail.com). Add more, comma-separated.
const HEADERS = ['תאריך','מספר הזמנה','שם','טלפון','אימייל','רחוב','עיר','הערות','חבילה','צבע','כמות','סה"כ ₪','עמוד','סטטוס','קוד הנחה','הנחה ₪'];
const COUPON_TAB = 'קודי הנחה';
const COUPON_HEADERS = ['קוד','סוג (% או ₪)','ערך','פעיל (כן/לא)','בתוקף עד','מקסימום שימושים','שימושים','הערות'];

function sheet_() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ss.getSheets()[0];
  if (sh.getLastRow() === 0) { sh.appendRow(HEADERS); sh.setFrozenRows(1); sh.getRange(1,1,1,HEADERS.length).setFontWeight('bold'); sh.setRightToLeft(true); }
  return [ss, sh];
}

// Run from the editor: approves permissions, header row, status dropdown, discount-codes tab.
function setup() {
  const [ss, sh] = sheet_();
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
  statusDropdown_();
  coupons_();
}

// Status column (N): dropdown + colours. חדש = new lead from the site.
const STATUSES = ['חדש','שיחה ראשונה','המנעול הותקן','לא רלוונטי'];
function statusDropdown_() {
  const [ss, sh] = sheet_();
  const col = 14, rng = sh.getRange(2, col, 1999, 1);
  rng.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(false).build());
  const colors = {'חדש':'#dbe7ff','שיחה ראשונה':'#fff1c2','המנעול הותקן':'#c9f2d4','לא רלוונטי':'#e6e6e6'};
  const keep = sh.getConditionalFormatRules().filter(r => !r.getRanges().some(x => x.getColumn() === col));
  const rules = STATUSES.map(s => SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(s).setBackground(colors[s]).setRanges([rng]).build());
  sh.setConditionalFormatRules(keep.concat(rules));
}

function coupons_() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let c = ss.getSheetByName(COUPON_TAB);
  if (!c) {
    c = ss.insertSheet(COUPON_TAB);
    c.appendRow(COUPON_HEADERS); c.setFrozenRows(1); c.setRightToLeft(true);
    c.getRange(1,1,1,COUPON_HEADERS.length).setFontWeight('bold');
    c.appendRow(['LOX10', '%', 10, 'לא', '', '', 0, 'דוגמה – לשנות ל"כן" כדי להפעיל']);
  }
  c.getRange(2,2,999,1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['%','₪'], true).build());
  c.getRange(2,4,999,1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['כן','לא'], true).build());
  c.getRange(2,5,999,1).setNumberFormat('dd/mm/yyyy');
  return c;
}

// Finds an active, valid code. Returns null if not usable.
function findCoupon_(raw) {
  const code = String(raw || '').trim().toUpperCase();
  if (!code) return null;
  const c = coupons_();
  const rows = c.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (String(r[0]).trim().toUpperCase() !== code) continue;
    if (String(r[3]).trim() !== 'כן') return null;
    if (r[4] instanceof Date) { const end = new Date(r[4]); end.setHours(23,59,59,999); if (new Date() > end) return null; }
    const max = Number(r[5]), used = Number(r[6]) || 0;
    if (max > 0 && used >= max) return null;
    const type = String(r[1]).trim() === '₪' ? '₪' : '%', value = Number(r[2]) || 0;
    if (value <= 0) return null;
    return { row: i + 1, code: code, type: type, value: value, sheet: c };
  }
  return null;
}
function discountFor_(cp, subtotal) {
  if (!cp) return 0;
  return cp.type === '%' ? Math.round(subtotal * Math.min(cp.value, 100) / 100) : Math.min(cp.value, subtotal);
}

// Website checks a code: GET ?coupon=CODE
function doGet(e) {
  const p = (e && e.parameter) || {};
  let out = { ok: false };
  if (p.coupon) {
    const cp = findCoupon_(p.coupon);
    out = cp ? { ok: true, code: cp.code, type: cp.type, value: cp.value } : { ok: false, msg: 'הקוד לא תקף' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const p = (e && e.parameter) || {};
  const [ss, sh] = sheet_();
  const clean = v => String(v || '').slice(0, 500).replace(/^[=+\-@]/, "'$&"); // no formulas from the web
  let code = '', disc = '';
  if (p.coupon) {
    const lock = LockService.getScriptLock(); lock.waitLock(10000);
    try {
      const cp = findCoupon_(p.coupon);
      if (cp) {
        code = cp.code; disc = discountFor_(cp, Number(p.subtotal) || 0);
        cp.sheet.getRange(cp.row, 7).setValue((Number(cp.sheet.getRange(cp.row, 7).getValue()) || 0) + 1);
      } else { code = clean(p.coupon) + ' (לא תקף)'; }
    } finally { lock.releaseLock(); }
  }
  sh.appendRow([new Date(), clean(p.order), clean(p.name), "'" + clean(p.phone), clean(p.email), clean(p.street),
    clean(p.city), clean(p.notes), clean(p.package), clean(p.color), clean(p.qty), clean(p.total), clean(p.page), 'חדש', code, disc]);
  const to = ALERT_EMAILS || Session.getEffectiveUser().getEmail();
  MailApp.sendEmail(to, 'LOX – הזמנה חדשה ' + clean(p.order) + ' · ' + clean(p.name),
    'שם: ' + clean(p.name) + '\nטלפון: ' + clean(p.phone) + '\nעיר: ' + clean(p.city) +
    '\nחבילה: ' + clean(p.package) + ' · ' + clean(p.color) + ' × ' + clean(p.qty) +
    (code ? '\nקוד הנחה: ' + code + (disc !== '' ? ' (−₪' + disc + ')' : '') : '') +
    '\nסה"כ: ₪' + clean(p.total) + '\n\nכל ההזמנות: ' + ss.getUrl());
  return ContentService.createTextOutput('ok');
}
