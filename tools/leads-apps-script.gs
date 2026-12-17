// LOX – website orders → Google Sheet + email alert.
// Paste into the sheet: Extensions → Apps Script, then Deploy → New deployment → Web app
// (Execute as: Me, Who has access: Anyone). Put the web-app URL in build.py as 'leadsUrl'.
const ALERT_EMAILS = ''; // e.g. 'omer@example.com,tal@example.com' – empty = the sheet owner only
const HEADERS = ['תאריך','מספר הזמנה','שם','טלפון','אימייל','רחוב','עיר','הערות','חבילה','צבע','כמות','סה"כ ₪','עמוד','סטטוס'];

function doPost(e) {
  const p = (e && e.parameter) || {};
  const sh = SpreadsheetApp.getActive().getSheets()[0];
  if (sh.getLastRow() === 0) sh.appendRow(HEADERS);
  const clean = v => String(v || '').slice(0, 500).replace(/^[=+\-@]/, "'$&"); // no formulas from the web
  sh.appendRow([new Date(), clean(p.order), clean(p.name), "'" + clean(p.phone), clean(p.email), clean(p.street),
    clean(p.city), clean(p.notes), clean(p.package), clean(p.color), clean(p.qty), clean(p.total), clean(p.page), 'חדש']);
  const to = ALERT_EMAILS || Session.getEffectiveUser().getEmail();
  MailApp.sendEmail(to, 'LOX – הזמנה חדשה ' + clean(p.order) + ' · ' + clean(p.name),
    'שם: ' + clean(p.name) + '\nטלפון: ' + clean(p.phone) + '\nעיר: ' + clean(p.city) +
    '\nחבילה: ' + clean(p.package) + ' · ' + clean(p.color) + ' × ' + clean(p.qty) + '\nסה"כ: ₪' + clean(p.total) +
    '\n\nכל ההזמנות: ' + SpreadsheetApp.getActive().getUrl());
  return ContentService.createTextOutput('ok');
}
