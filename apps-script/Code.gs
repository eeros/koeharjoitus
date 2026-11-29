/**
 * Koeharjoitus – harjoituslokin vastaanotto Google Sheetsiin.
 *
 * Käyttöönotto:
 * 1. Luo Google Sheet (esim. "Koeharjoitus-loki") → Laajennukset → Apps Script.
 * 2. Liitä tämä tiedosto Code.gs:n tilalle ja tallenna.
 * 3. Valitse funktio `setup` ja paina Suorita. Hyväksy oikeudet. Lokiin tulostuu vanhempien avain.
 * 4. Käyttöönotto → Uusi käyttöönotto → tyyppi Verkkosovellus.
 *    Suorita käyttäjänä: Minä. Käyttöoikeus: Kuka tahansa. → Ota käyttöön.
 * 5. Kopioi verkkosovelluksen URL (päättyy /exec) sovelluksen config.js-tiedostoon.
 *
 * Kirjoittaminen ei vaadi avainta (lapsen sovellus). Lukeminen vaatii vanhempien avaimen.
 */
const SHEET = "log";
const HEAD = ["ts", "child", "exam", "session", "kind", "qid", "correct", "answer", "score", "total"];
const KINDS = ["open", "quiz_start", "quiz", "quiz_end", "translation"];

function setup() {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty("PARENT_KEY");
  if (!key) { key = Utilities.getUuid().slice(0, 8); props.setProperty("PARENT_KEY", key); }
  sheet_();
  Logger.log("Vanhempien avain: " + key);
}

function sheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) { sh = ss.insertSheet(SHEET); sh.appendRow(HEAD); sh.setFrozenRows(1); }
  return sh;
}

function clean_(v, n) { return String(v == null ? "" : v).slice(0, n); }

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({error: "bad json"}); }

  if (body && body.action === "read") {
    const key = PropertiesService.getScriptProperties().getProperty("PARENT_KEY");
    if (!key || body.key !== key) return json_({error: "unauthorized"});
    const values = sheet_().getDataRange().getValues();
    const head = values.shift();
    const rows = values.map(r => {
      const o = {};
      head.forEach((h, i) => { o[h] = r[i] instanceof Date ? r[i].toISOString() : r[i]; });
      return o;
    });
    return json_({rows: rows});
  }

  const list = (Array.isArray(body) ? body : [body]).slice(0, 500).filter(r =>
    r && KINDS.indexOf(r.kind) >= 0 && /^[a-z0-9-]{1,30}$/.test(String(r.child || "")));
  if (!list.length) return json_({ok: true, saved: 0});
  const rows = list.map(r => [
    new Date(r.ts || Date.now()), clean_(r.child, 30), clean_(r.exam, 80), clean_(r.session, 30),
    clean_(r.kind, 20), clean_(r.qid, 20), r.correct === 0 || r.correct === 1 ? r.correct : "",
    clean_(r.answer, 300), typeof r.score === "number" ? r.score : "", typeof r.total === "number" ? r.total : ""
  ]);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_();
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, HEAD.length).setValues(rows);
  } finally { lock.releaseLock(); }
  return json_({ok: true, saved: rows.length});
}

function doGet() { return json_({ok: true, app: "koeharjoitus"}); }

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
