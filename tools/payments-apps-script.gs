// LOX – Morning (חשבונית ירוקה) payments for loxsmartlock.com.
// A separate Apps Script project ("LOX - תשלומים") in loxsmartlock@gmail.com, next to the orders script.
//
// Flow: site → doPost(action=create) → price is computed HERE (package + discount code from the sheet,
// never the price the browser shows) → Morning POST /payments/form → payment page URL back to the site
// (shown inside the page) → customer pays → Morning issues חשבונית מס-קבלה and emails it →
// Morning calls notifyUrl (doPost?notify=KEY) → we check the document with Morning → "שולם" in the sheet.
//
// Secrets live ONLY in Project Settings → Script Properties (never in this file / the public repo):
//   MORNING_ID      API key ID      (Morning → הגדרות → כלים למפתחים → מפתחות API)
//   MORNING_SECRET  API key secret
//   MORNING_ENV     prod | sandbox  (default prod)
//   NOTIFY_KEY      created by setup()
//   WEB_APP_URL     this web app's /exec URL (paste after Deploy)

const SHEET_ID = '1u26eN1PNxgIpTsSVjHL6TCeLPiDWFTUx4GDt5IkURkY';
const SITE = 'https://loxsmartlock.com';
// Only one package for now (Tal, 17 Dec): installed, ₪1,350. Keep in step with KITS.install in src/app.js.
const PLANS = { install: ['מנעול חכם LOX + התקנה ע״י מנעולן מקצועי + משלוח עד הבית', 1350] };
const COLORS = { black: 'שחור', silver: 'כסוף' };
const PAY_TAB = 'תשלומים';
const PAY_HEADERS = ['תאריך', 'מספר הזמנה', 'שם', 'טלפון', 'אימייל', 'חבילה', 'צבע', 'כמות', 'קוד הנחה', 'הנחה ₪', 'לתשלום ₪', 'סטטוס תשלום', 'מספר חשבונית', 'מזהה מסמך', 'עודכן'];
const STATUS_COL = 14; // סטטוס in the orders tab (column N)
const ALL_STATUSES = ['חדש', 'שולם', 'שיחה ראשונה', 'המנעול הותקן', 'לא רלוונטי'];

const props_ = () => PropertiesService.getScriptProperties();
const env_ = () => (props_().getProperty('MORNING_ENV') || 'prod').trim();
const api_ = () => env_() === 'sandbox' ? 'https://sandbox.d.greeninvoice.co.il/api/v1' : 'https://api.greeninvoice.co.il/api/v1';
const idp_ = () => env_() === 'sandbox' ? 'https://api.sandbox.morning.dev/idp/v1/oauth/token' : 'https://api.morning.co/idp/v1/oauth/token';
const json_ = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

// Run once from the editor (▶ setup): approves permissions, creates the payments tab, adds "שולם" to the status list.
function setup() {
  const p = props_();
  if (!p.getProperty('NOTIFY_KEY')) p.setProperty('NOTIFY_KEY', Utilities.getUuid().replace(/-/g, ''));
  payTab_();
  const ct = SpreadsheetApp.openById(SHEET_ID).getSheetByName('קודי הנחה');
  if (ct && !String(ct.getRange(1, 9).getValue()).trim()) ct.getRange(1, 9).setValue('הודעה ללקוח').setFontWeight('bold');
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheets()[0];
  const rng = sh.getRange(2, STATUS_COL, 1999, 1);
  rng.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(ALL_STATUSES, true).setAllowInvalid(false).build());
  const keep = sh.getConditionalFormatRules().filter(r => !r.getRanges().some(x => x.getColumn() === STATUS_COL));
  const colors = { 'חדש': '#dbe7ff', 'שולם': '#9be3b0', 'שיחה ראשונה': '#fff1c2', 'המנעול הותקן': '#c9f2d4', 'לא רלוונטי': '#e6e6e6' };
  sh.setConditionalFormatRules(keep.concat(ALL_STATUSES.map(s => SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(s).setBackground(colors[s]).setRanges([rng]).build())));
  Logger.log('OK. Morning: ' + env_() + ', key set: ' + !!p.getProperty('MORNING_ID'));
}

// Run from the editor to check the API key + card processing: lists Morning's payment plugins.
function checkMorning() {
  Logger.log(JSON.stringify(morning_('get', '/documents/info?type=320'), null, 1));
}

function payTab_() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let t = ss.getSheetByName(PAY_TAB);
  if (!t) { t = ss.insertSheet(PAY_TAB); t.appendRow(PAY_HEADERS); t.setFrozenRows(1); t.setRightToLeft(true); t.getRange(1, 1, 1, PAY_HEADERS.length).setFontWeight('bold'); }
  return t;
}

// ---- Morning API ----
function token_() {
  const cache = CacheService.getScriptCache(), key = 'tok_' + env_();
  const hit = cache.get(key); if (hit) return hit;
  const p = props_(), id = (p.getProperty('MORNING_ID') || '').trim(), secret = (p.getProperty('MORNING_SECRET') || '').trim();
  if (!id || !secret) throw new Error('no-key');
  let r = UrlFetchApp.fetch(idp_(), { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ grant_type: 'client_credentials', client_id: id, client_secret: secret }) });
  let j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  let tok = j.accessToken || j.access_token;
  if (!tok && env_() !== 'sandbox') { // older accounts: legacy token route
    r = UrlFetchApp.fetch(api_() + '/account/token', { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ id: id, secret: secret }) });
    try { j = JSON.parse(r.getContentText()); } catch (e) { j = {}; }
    tok = j.token;
  }
  if (!tok) throw new Error('auth ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
  cache.put(key, tok, 50 * 60);
  return tok;
}
function morning_(method, path, body) {
  const r = UrlFetchApp.fetch(api_() + path, { method: method, contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token_() }, payload: body ? JSON.stringify(body) : undefined });
  let j; try { j = JSON.parse(r.getContentText()); } catch (e) { j = { raw: r.getContentText().slice(0, 300) }; }
  j._http = r.getResponseCode();
  return j;
}

// ---- discount codes (same rules as the orders script; read only, the orders script counts uses) ----
function coupon_(raw, subtotal) {
  const code = String(raw || '').trim().toUpperCase();
  if (!code) return null;
  const c = SpreadsheetApp.openById(SHEET_ID).getSheetByName('קודי הנחה');
  if (!c) return null;
  const rows = c.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (String(r[0]).trim().toUpperCase() !== code) continue;
    if (String(r[3]).trim() !== 'כן') return null;
    if (r[4] instanceof Date) { const end = new Date(r[4]); end.setHours(23, 59, 59, 999); if (new Date() > end) return null; }
    const max = Number(r[5]), used = Number(r[6]) || 0;
    if (max > 0 && used > max) return null; // the orders script may already have counted this order
    const value = Number(r[2]) || 0; if (value <= 0) return null;
    const off = String(r[1]).trim() === '₪' ? Math.min(value, subtotal) : Math.round(subtotal * Math.min(value, 100) / 100);
    return { code: code, off: off, note: String(r[8] || '').trim().slice(0, 200) };
  }
  return null;
}

// ---- web app ----
// GET ?coupon=CODE → the customer message for a valid code (column I "הודעה ללקוח" in 'קודי הנחה'), shown under the total.
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.coupon) { const cp = coupon_(p.coupon, PLANS.install[1]); return json_({ ok: !!cp, note: cp ? cp.note : '' }); }
  return json_({ ok: true, service: 'lox-payments' });
}

function doPost(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.notify !== undefined) return notify_(e, p);
    if (p.action === 'create') return create_(p);
    return json_({ ok: false, msg: 'bad request' });
  } catch (err) {
    console.error(err && err.stack || err);
    return json_({ ok: false, msg: String(err && err.message || err).slice(0, 200) });
  }
}

function create_(p) {
  const clean = (v, n) => String(v || '').trim().slice(0, n || 120);
  const plan = PLANS[p.plan];
  const qty = Math.round(Number(p.qty));
  const order = clean(p.order, 20);
  if (!plan || !(qty >= 1 && qty <= 5) || !/^LOX-[A-Z0-9]{4,10}$/.test(order)) return json_({ ok: false, msg: 'bad order' });
  const name = clean(p.name), phone = clean(p.phone, 30), email = clean(p.email);
  if (!name || !phone) return json_({ ok: false, msg: 'missing details' });
  const sub = plan[1] * qty, cp = coupon_(p.coupon, sub), off = cp ? cp.off : 0, amount = sub - off;
  if (amount < 1) return json_({ ok: false, msg: 'bad amount' });
  const color = COLORS[p.color] || '';
  const key = props_().getProperty('NOTIFY_KEY'), self = props_().getProperty('WEB_APP_URL') || ScriptApp.getService().getUrl();
  const back = (SITE + '/pay.html?o=' + encodeURIComponent(order));
  const desc = plan[0] + (color ? ' · ' + color : '');
  const body = {
    description: 'הזמנה ' + order, type: 320, lang: 'he', currency: 'ILS', amount: amount, maxPayments: 1,
    client: { name: name, phone: phone, emails: email ? [email] : [], address: clean(p.street), city: clean(p.city, 60), country: 'IL', add: true },
    // one line for the whole order (prices include VAT); a discount is already in the price, so the invoice equals what was paid
    income: [{ description: (qty > 1 ? qty + ' × ' : '') + desc + (cp ? ' (קוד הנחה ' + cp.code + ', −₪' + off + ')' : ''), quantity: 1, price: amount, currency: 'ILS', vatType: 1 }],
    successUrl: back + '&s=ok', failureUrl: back + '&s=fail',
    notifyUrl: self + '?notify=' + key, custom: order
  };
  const pid = props_().getProperty('MORNING_PLUGIN_ID'); if (pid) body.pluginId = pid;
  const r = morning_('post', '/payments/form', body);
  const url = r.url || r.paymentUrl;
  const t = payTab_();
  t.appendRow([new Date(), order, name, "'" + phone, email, plan[0], color, qty, cp ? cp.code : '', off, amount,
    url ? 'ממתין לתשלום' : 'שגיאה ' + (r.errorCode || r._http) + ' ' + (r.errorMessage || ''), '', '', new Date()]);
  if (!url) return json_({ ok: false, msg: 'morning', code: r.errorCode || r._http });
  return json_({ ok: true, url: url, amount: amount });
}

function notify_(e, p) {
  if (!p.notify || p.notify !== props_().getProperty('NOTIFY_KEY')) return json_({ ok: false });
  let b = {}; try { b = JSON.parse(e.postData && e.postData.contents || '{}'); } catch (x) { b = p; }
  const data = b.data || b; // webhook envelopes wrap the document in "data"
  const docId = data.id || data.documentId || (data.document && data.document.id);
  let order = String(data.custom || (data.payment && data.payment.custom) || '');
  if (!docId) { console.warn('notify without document id', JSON.stringify(b).slice(0, 500)); return json_({ ok: true }); }
  const doc = morning_('get', '/documents/' + encodeURIComponent(docId)); // never trust the call itself: ask Morning
  if (!doc.id) { console.warn('document not found', docId); return json_({ ok: true }); }
  const t = payTab_(), rows = t.getDataRange().getValues();
  if (!order) { const m = String(doc.description || '').match(/LOX-[A-Z0-9]+/); order = m ? m[0] : ''; }
  let row = -1;
  for (let i = rows.length - 1; i >= 1; i--) if (String(rows[i][1]) === order) { row = i + 1; break; }
  const paid = Number(doc.amount), due = row > 0 ? Number(rows[row - 1][10]) : NaN;
  const ok = doc.type === 320 && Math.abs(paid - due) < 0.01;
  const status = ok ? 'שולם' : 'לבדיקה: שולם ₪' + paid + (row > 0 ? ' במקום ₪' + due : ' (הזמנה לא נמצאה)');
  if (row > 0) t.getRange(row, 12, 1, 4).setValues([[status, doc.number || '', doc.id, new Date()]]);
  else t.appendRow([new Date(), order, (doc.client && doc.client.name) || '', '', '', '', '', '', '', '', '', status, doc.number || '', doc.id, new Date()]);
  if (ok) markOrder_(order);
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'LOX – ' + (ok ? 'תשלום התקבל' : 'תשלום לבדיקה') + ' · ' + order + ' · ₪' + paid,
    status + '\nחשבונית: ' + (doc.number || '') + '\nלקוח: ' + ((doc.client && doc.client.name) || '') + '\n\n' + SpreadsheetApp.openById(SHEET_ID).getUrl());
  return json_({ ok: true });
}

// Orders tab: find the order's row (column B) and set סטטוס = שולם. The row may land a moment after the payment.
function markOrder_(order) {
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheets()[0];
  for (let tries = 0; tries < 3; tries++) {
    const ids = sh.getRange(1, 2, sh.getLastRow(), 1).getValues();
    for (let i = ids.length - 1; i >= 1; i--) if (String(ids[i][0]) === order) { sh.getRange(i + 1, STATUS_COL).setValue('שולם'); return true; }
    Utilities.sleep(3000);
  }
  return false;
}
