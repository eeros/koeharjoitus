{
const {esc, store, json, today, parseDate, fiDate, relDay, lamps, log, ai, speak, canSpeak, stopSpeak} = KH;
const $ = s => document.querySelector(s);
const view = $("#view"), titleEl = $("#title"), subEl = $("#sub"), backBtn = $("#back"), whoBtn = $("#who");
const OK = ["Oikein!", "Hienoa!", "Juuri niin!", "Kyllä vain!", "Täsmälleen!", "Hyvin meni!"];
const NO = ["Ei ihan.", "Melkein!", "Ei vielä.", "Lähellä!"];
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuf = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
let children = [], exams = [], examCache = {};

lamps($("#lamps"));
backBtn.onclick = () => history.back();
whoBtn.onclick = () => { store.set("child", null); location.hash = ""; };

function header(t, s, back, who) {
  titleEl.textContent = t; subEl.textContent = s;
  backBtn.hidden = !back; whoBtn.hidden = !who; if (who) whoBtn.textContent = "Vaihda: " + who;
  document.title = t + " · Koeharjoitus";
}

async function boot() {
  try { [children, exams] = await Promise.all([json("data/children.json"), json("data/exams.json")]); }
  catch (e) { view.innerHTML = '<div class="card lift empty">Tietojen lataus ei onnistunut. Tarkista verkkoyhteys ja päivitä sivu.</div>'; return; }
  addEventListener("hashchange", route); route();
}

function route() {
  stopSpeak();
  const [cid, eid, mode] = decodeURIComponent(location.hash.slice(1)).split("/");
  const child = children.find(c => c.id === cid);
  if (!child) {
    const last = store.get("child", null);
    if (last && children.some(c => c.id === last) && !location.hash) { location.replace("#" + last); return; }
    return showChildren();
  }
  store.set("child", child.id);
  if (!eid) return showExams(child);
  openExam(child, eid, mode || "");
}

function showChildren() {
  header("Kuka harjoittelee?", "Valitse oma nimesi", false, null);
  view.innerHTML = `<div class="card lift"><div class="pick">${children.map(c => `<button data-c="${esc(c.id)}">${esc(c.name)}</button>`).join("")}</div></div>`;
  view.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { log({child: b.dataset.c, kind: "open"}); location.hash = b.dataset.c; });
}

/* ---------- Harjoiteltavat kohteet ja kertausrytmi ---------- */

// Sanat ja lauseet: prompt = suomeksi, answer = kohdekielellä.
function itemsOf(ex) {
  const out = [], seen = new Set();
  (ex.words || []).forEach(g => g.items.forEach(([t, p]) => {
    const id = "w:" + t; if (seen.has(id)) return; seen.add(id);
    out.push({id, type: "word", group: g.title, prompt: p, answer: t});
  }));
  (ex.translations || []).forEach(t => {
    const id = "t:" + t.id; if (seen.has(id)) return; seen.add(id);
    out.push({id, type: "sentence", group: (ex.labels || [])[1] || "Lauseet", prompt: t.fi, answer: t.en});
  });
  return out;
}
const isLang = ex => !!ex.lang;
// Laatikot 0–5; seuraava kertaus (minuutteina) laatikon mukaan. Hallussa = laatikko 3+.
const GAP = [0, 5, 30, 240, 1440, 4320];
const ltKey = (c, e) => `lt-${c}-${e}`;
const ltGet = (c, e) => store.get(ltKey(c, e), {});
function ltUpdate(c, e, id, result) { // result: 2 osasi, 1 melkein, 0 ei
  const all = ltGet(c, e), s = all[id] || {b: 0, n: 0, ok: 0};
  s.n++; if (result === 2) { s.ok++; s.b = Math.min(5, s.b + 1); } else if (result === 0) s.b = 0;
  s.due = Date.now() + GAP[s.b] * 6e4; all[id] = s; store.set(ltKey(c, e), all);
}
function mastery(child, ex) {
  const lt = ltGet(child.id, ex.id), items = itemsOf(ex);
  const m = arr => arr.filter(i => (lt[i.id] || {}).b >= 3).length;
  const words = items.filter(i => i.type === "word"), sents = items.filter(i => i.type === "sentence");
  const best = store.get(`best-${child.id}-${ex.id}`, null);
  return {words: [m(words), words.length], sents: [m(sents), sents.length], all: [m(items), items.length], best,
    started: Object.keys(lt).length};
}
function pickSession(child, ex, pool, size) {
  const lt = ltGet(child.id, ex.id), now = Date.now();
  const due = pool.filter(i => lt[i.id] && lt[i.id].due <= now).sort((a, b) => lt[a.id].b - lt[b.id].b);
  const fresh = shuf(pool.filter(i => !lt[i.id]));
  const later = pool.filter(i => lt[i.id] && lt[i.id].due > now).sort((a, b) => lt[a.id].b - lt[b.id].b || lt[a.id].due - lt[b.id].due);
  return [...due, ...fresh.slice(0, 8), ...later, ...fresh.slice(8)].slice(0, size);
}

/* ---------- Vastausten vertailu ---------- */

const norm = s => String(s).toLowerCase().replace(/[’`´]/g, "'").replace(/\s+/g, " ").replace(/^[\s"'“”]+|[\s.!?"'“”]+$/g, "").trim();
const fold = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
function check(answer, target) {
  const a = norm(answer), t = norm(target);
  if (!a) return {res: "empty"};
  if (a === t) return {res: "ok"};
  const parts = t.split(/\s*,\s*/);
  if (parts.length > 1 && parts.includes(a)) return {res: "part"};
  if (fold(a) === fold(t)) return {res: "accent"};
  return {res: "wrong"};
}
// Matematiikka: luvut muodossa "3", "3/4" tai "2 3/4". Yksiköt ja sanat ohitetaan.
function parseNum(s) {
  s = String(s).replace(/[−–]/g, "-").replace(/[a-zåäö.]+/gi, " ").replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ").trim();
  let m = s.match(/^(-?\d+) (\d+)\/(\d+)$/);
  if (m) { const w = +m[1], n = +m[2], d = +m[3]; return d ? {n: (w < 0 ? -1 : 1) * (Math.abs(w) * d + n), d, s} : null; }
  m = s.match(/^(-?\d+)\/(\d+)$/); if (m) return +m[2] ? {n: +m[1], d: +m[2], s} : null;
  m = s.match(/^-?\d+$/); return m ? {n: +s, d: 1, s} : null;
}
function mathCheck(answer, target) {
  if (!String(answer).trim()) return {res: "empty"};
  const a = parseNum(answer), t = parseNum(target);
  if (!t) return check(answer, target);
  if (!a) return {res: "wrong"};
  if (a.n * t.d !== t.n * a.d) return {res: "wrong"};
  return a.s === t.s ? {res: "ok"} : {res: "form"};
}
// Kirjaintason ero: merkitsee puuttuvat (ins) ja ylimääräiset (del) kirjaimet.
function similarity(a, b) {
  a = [...norm(a)]; b = [...norm(b)]; const n = a.length, m = b.length; if (!m) return 0;
  const L = Array.from({length: n + 1}, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  return L[0][0] / Math.max(n, m);
}
function diffHtml(answer, target) {
  const a = [...String(answer).trim()], t = [...String(target).trim()], n = a.length, m = t.length;
  const L = Array.from({length: n + 1}, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i][j] = a[i].toLowerCase() === t[j].toLowerCase() ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let i = 0, j = 0, out = "";
  while (i < n && j < m) {
    if (a[i].toLowerCase() === t[j].toLowerCase()) { out += esc(t[j]); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) { out += `<del>${esc(a[i])}</del>`; i++; }
    else { out += `<ins>${esc(t[j])}</ins>`; j++; }
  }
  while (i < n) out += `<del>${esc(a[i++])}</del>`;
  while (j < m) out += `<ins>${esc(t[j++])}</ins>`;
  return out;
}

/* ---------- Kokeiden lista ---------- */

function examCard(e, child) {
  const best = store.get(`best-${child.id}-${e.id}`, null), lt = ltGet(child.id, e.id);
  const mastered = Object.values(lt).filter(s => s.b >= 3).length;
  const days = Math.round((parseDate(e.date) - today()) / 864e5);
  return `<button class="exam" data-e="${esc(e.id)}"><span class="chip ${days >= 0 && days <= 2 ? "soon" : ""}">${esc(e.subject)}</span>
    <span class="t">${esc(e.title)}</span>
    <span class="m"><span>Koe ${esc(days >= 0 ? relDay(e.date) : fiDate(e.date))}</span>${mastered ? `<span>${mastered} opittu</span>` : ""}${best ? `<span>Visan paras ${best.score}/${best.total}</span>` : ""}</span></button>`;
}

function showExams(child) {
  header("Hei " + child.name + "!", "Mihin kokeeseen harjoitellaan?", false, child.name);
  const mine = exams.filter(e => e.child === child.id).sort((a, b) => a.date.localeCompare(b.date));
  const t = today(), up = mine.filter(e => parseDate(e.date) >= t), past = mine.filter(e => parseDate(e.date) < t).reverse();
  view.innerHTML = `<div class="card lift stack">${up.length ? up.map(e => examCard(e, child)).join("") : '<p class="empty">Ei tulevia kokeita. Pyydä vanhempia lisäämään koe.</p>'}</div>
    ${past.length ? `<details class="card" style="margin-top:16px"><summary style="cursor:pointer;font-weight:600;min-height:32px">Menneet kokeet (${past.length})</summary><div class="stack" style="margin-top:12px">${past.map(e => examCard(e, child)).join("")}</div></details>` : ""}`;
  view.querySelectorAll("[data-e]").forEach(b => b.onclick = () => location.hash = child.id + "/" + b.dataset.e);
}

/* ---------- Kokeen etusivu ---------- */

const MODES = [
  {id: "learn", t: "Opettele", d: "Kortit: katso, muista, kerro osasitko. Vaikeat tulevat useammin.", need: "items", mathD: "Käsitteet ja laskutavat korteilla. Vaikeat tulevat useammin."},
  {id: "write", t: "Kirjoita", d: "Kirjoita itse. Näet tarkalleen, mikä kirjain meni väärin.", need: "items", mathD: "Laske ja kirjoita vastaus. Väärästä saat tekoälyopettajan vinkin."},
  {id: "build", t: "Rakenna lause", d: "Napauta sanat oikeaan järjestykseen.", need: "build"},
  {id: "listen", t: "Kuuntele ja kirjoita", d: "Kuuntele ääntäminen ja kirjoita, mitä kuulit.", need: "lang"},
  {id: "quiz", t: "Visa", d: "Monivalinnat. Väärät kysytään lopuksi uudelleen.", need: "quiz"},
  {id: "words", t: "Sanalista", d: "Kaikki sanat, käännökset piilossa.", need: "words", mathT: "Käsitelista", mathD: "Kaikki käsitteet, vastaukset piilossa."},
  {id: "scope", t: "Koealue", d: "Mitä kokeessa kysytään.", need: "scope"}
];
// Kokeen data voi nimetä tilat uudelleen: "modes": {"words": {"t": "Käsitelista", "d": "..."}}.
const modeT = (ex, x) => ((ex.modes || {})[x.id] || {}).t || (ex.math && x.mathT) || x.t;
const modeD = (ex, x) => ((ex.modes || {})[x.id] || {}).d || (ex.math && x.mathD) || x.d;
function available(ex, need) {
  if (need === "items") return itemsOf(ex).length > 0;
  if (need === "build") return isLang(ex) && buildable(ex).length > 0;
  if (need === "lang") return isLang(ex) && canSpeak(ex.lang) && itemsOf(ex).length > 0;
  return ex[need] && ex[need].length;
}
const buildable = ex => itemsOf(ex).filter(i => i.type === "sentence" && i.answer.trim().split(/\s+/).length >= 3);

async function openExam(child, eid, mode) {
  const meta = exams.find(e => e.id === eid && e.child === child.id);
  if (!meta) { location.hash = child.id; return; }
  let ex = examCache[eid];
  if (!ex) {
    header(meta.title, meta.subject, true, child.name);
    view.innerHTML = '<div class="card lift empty">Ladataan koetta…</div>';
    try { ex = examCache[eid] = await json("data/exams/" + eid + ".json"); }
    catch (e) { view.innerHTML = '<div class="card lift empty">Kokeen lataus ei onnistunut.</div>'; return; }
  }
  const m = MODES.find(x => x.id === mode && available(ex, x.need));
  header(m ? modeT(ex, m) : meta.title, m ? meta.title : meta.subject + " · koe " + relDay(meta.date), true, child.name);
  const ctx = {child, ex, go: md => location.hash = child.id + "/" + eid + (md ? "/" + md : "")};
  if (!m) return hub(ctx);
  view.innerHTML = '<div id="pane" class="lift" style="position:relative"></div>';
  ctx.pane = $("#pane");
  ({learn, write, build, listen, quiz, words, scope})[m.id](ctx);
}

function hub({child, ex, go}) {
  const s = mastery(child, ex), pct = s.all[1] ? Math.round(s.all[0] / s.all[1] * 100) : 0;
  const bestPct = s.best ? Math.round(s.best.score / s.best.total * 100) : 0;
  const ready = pct >= 80 && bestPct >= 80 ? "Olet valmis kokeeseen! Kertaa silti vielä Opettele-tilassa."
    : s.started === 0 ? "Aloita Opettele-tilasta. Sovellus muistaa, mitkä osaat ja mitkä pitää kerrata."
    : pct < 40 ? "Hyvä alku! Jatka Opettele- ja Kirjoita-tiloilla, kunnes mittari on yli 80 %."
    : "Hyvin menee! Kun mittari on yli 80 % ja visa menee hyvin, olet valmis.";
  const lt = ltGet(child.id, ex.id), dueN = itemsOf(ex).filter(i => lt[i.id] && lt[i.id].due <= Date.now()).length;
  view.innerHTML = `<div class="card lift">
      <div class="meter"><div class="big">${pct} %</div><div><b>hallussa</b><span class="muted">${s.started ? `Harjoiteltu ${s.started}/${s.all[1]} · ` : ""}${esc((ex.labels || ["Sanat"])[0])} ${s.words[0]}/${s.words[1]} · ${esc((ex.labels || [, "Lauseet"])[1])} ${s.sents[0]}/${s.sents[1]}${s.best ? ` · Visan paras ${s.best.score}/${s.best.total}` : ""}</span></div></div>
      <div class="bar" style="margin:12px 0 10px"><i style="width:${pct}%"></i></div>
      <p style="margin:0">${esc(ready)}${dueN ? ` <b>${dueN} kerrattavaa odottaa.</b>` : ""}</p>
    </div>
    <div class="modes">${MODES.filter(x => available(ex, x.need)).map(x => `<button class="mode" data-m="${x.id}"><b>${esc(modeT(ex, x))}</b><span>${esc(modeD(ex, x))}</span></button>`).join("")}</div>`;
  view.querySelectorAll("[data-m]").forEach(b => b.onclick = () => go(b.dataset.m));
}

/* ---------- Yhteinen harjoituskierros ---------- */

// Kierros: väärin mennyt palaa jonoon kolmen kohteen päähän (enintään kaksi kertaa).
function session({child, ex, pane, go}, mode, pool, step, size) {
  const list = pickSession(child, ex, pool, size || 12), sess = sid();
  if (!list.length) { pane.innerHTML = '<div class="card empty">Ei harjoiteltavaa tässä tilassa.</div>'; return; }
  const queue = list.slice(), tries = {}, before = mastery(child, ex).all[0];
  let done = 0, okN = 0;
  const next = () => {
    if (!queue.length) return end();
    const item = queue.shift();
    pane.innerHTML = `<div class="card"><div class="top"><span>${done + 1} / ${done + 1 + queue.length}</span><span>${esc(item.group)}</span></div>
      <div class="bar"><i style="width:${done / (done + 1 + queue.length) * 100}%"></i></div><div id="stage"></div></div>`;
    step(item, pane.querySelector("#stage"), (result, answer) => {
      ltUpdate(child.id, ex.id, item.id, result);
      log({child: child.id, exam: ex.id, session: sess, kind: mode, qid: item.id, correct: result === 2 ? 1 : 0, answer: answer || ""});
      if (result === 2) okN++;
      if (result < 2) { tries[item.id] = (tries[item.id] || 0) + 1; if (tries[item.id] <= 2) queue.splice(Math.min(3, queue.length), 0, item); }
      done++;
    }, next);
  };
  const end = () => {
    const after = mastery(child, ex);
    pane.innerHTML = `<div class="card"><div class="score"><div class="big">${okN} / ${done}</div>
      <p>${after.all[0] > before ? `Opit ${after.all[0] - before} uutta. ` : ""}Hallussa nyt ${after.all[0]}/${after.all[1]}.</p></div>
      <div class="row"><button class="main" id="more">Jatka harjoittelua</button><button class="ghost" id="home">Kokeen etusivulle</button></div></div>`;
    pane.querySelector("#more").onclick = () => session({child, ex, pane, go}, mode, pool, step, size);
    pane.querySelector("#home").onclick = () => go("");
    scrollTo({top: 0, behavior: "smooth"});
  };
  next();
}
const sayBtn = (ex, text) => isLang(ex) && canSpeak(ex.lang) ? `<button class="ghost say" data-say="${esc(text)}" aria-label="Kuuntele">🔊 Kuuntele</button>` : "";
function wireSay(root, ex) { root.querySelectorAll("[data-say]").forEach(b => b.onclick = () => speak(b.dataset.say, ex.lang, 0.85)); }

/* ---------- Opettele (kortit) ---------- */

function learn(ctx) {
  const {ex} = ctx;
  // Matematiikassa Opettele-kortit ovat käsitteitä ja laskutapoja; laskut harjoitellaan Kirjoita-tilassa.
  const pool = ex.math ? itemsOf(ex).filter(i => i.type === "word") : itemsOf(ex);
  session(ctx, "card", pool, (item, stage, record, next) => {
    stage.innerHTML = `<p class="lead" style="margin:0 0 6px">${esc((ex.prompts || {}).learn || `Mitä tämä on ${ex.translateTo || "kohdekielellä"}?`)}</p>
      <p class="q prompt">${esc(item.prompt)}</p><div id="back"></div>
      <div class="row" id="ctl"><button class="main" id="show">Näytä vastaus</button></div>`;
    stage.querySelector("#show").onclick = () => {
      stage.querySelector("#back").innerHTML = `<p class="answer">${esc(item.answer)}</p>${sayBtn(ex, item.answer)}`;
      wireSay(stage, ex); if (isLang(ex)) speak(item.answer, ex.lang, 0.85);
      stage.querySelector("#ctl").innerHTML = `<button class="ghost" data-r="0">En osannut</button><button class="ghost" data-r="1">Melkein</button><button class="main" data-r="2">Osasin</button>`;
      stage.querySelectorAll("[data-r]").forEach(b => b.onclick = () => { const r = +b.dataset.r; record(r, ["ei", "melkein", "osasi"][r]); next(); });
    };
  }, 15);
}

/* ---------- Kirjoita ja Kuuntele ---------- */

function typed(ctx, mode) {
  const {child, ex} = ctx, listenMode = mode === "listen", math = !!ex.math;
  // Matematiikassa käsitekortit vain Opettele-tilassa; Kirjoita-tilassa lasketaan tehtäviä.
  const pool = math ? itemsOf(ex).filter(i => i.type === "sentence") : itemsOf(ex);
  session(ctx, mode, pool, (item, stage, record, next) => {
    stage.innerHTML = listenMode
      ? `<p class="lead" style="margin:0 0 10px">Kuuntele ja kirjoita, mitä kuulit.</p>
         <div class="row" style="margin:0 0 12px"><button class="main" id="play">🔊 Kuuntele</button><button class="ghost" id="slow">Hitaasti</button></div>`
      : `<p class="lead" style="margin:0 0 6px">${esc((ex.prompts || {}).write || `Kirjoita ${ex.translateTo || "kohdekielellä"}:`)}</p><p class="q prompt">${esc(item.prompt)}</p>`;
    stage.innerHTML += `<form id="f"><input id="a" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Vastaus" lang="${esc(ex.lang || "fi")}"${math ? ' inputmode="numeric"' : ""}>
      ${math ? `<div class="row keys"><button type="button" class="ghost" data-k="/">/  murtoviiva</button><button type="button" class="ghost" data-k=" ">välilyönti</button><button type="button" class="ghost" data-k="⌫">⌫</button></div>` : ""}
      <div class="row"><button class="main">Tarkista</button><button type="button" class="ghost" id="skip">En tiedä</button></div></form><div id="res"></div>`;
    const input = stage.querySelector("#a"), res = stage.querySelector("#res");
    if (listenMode) {
      const play = r => speak(item.answer, ex.lang, r);
      stage.querySelector("#play").onclick = () => play(0.9); stage.querySelector("#slow").onclick = () => play(0.6);
      setTimeout(() => play(0.9), 250);
    }
    stage.querySelectorAll("[data-k]").forEach(b => b.onclick = () => {
      const k = b.dataset.k, i = input.selectionStart ?? input.value.length, j = input.selectionEnd ?? i, v = input.value;
      if (k === "⌫") { const from = i === j ? Math.max(0, i - 1) : i; input.value = v.slice(0, from) + v.slice(j); input.setSelectionRange(from, from); }
      else { input.value = v.slice(0, i) + k + v.slice(j); input.setSelectionRange(i + 1, i + 1); }
      input.focus();
    });
    input.focus();
    const finish = (r, answer, html, aiAsk) => {
      stage.querySelector("#f").remove();
      res.innerHTML = html + `<div id="aifb"></div><div class="row">${sayBtn(ex, item.answer)}<button class="main" id="n">Seuraava</button></div>`;
      wireSay(res, ex);
      let rec = r; const n = res.querySelector("#n");
      n.onclick = () => { record(rec, answer); next(); }; n.focus();
      if (aiAsk) askAI(ctx, item, answer, res.querySelector("#aifb"), ok => { if (ok && rec < 2 && !math) { rec = 2; } });
    };
    stage.querySelector("#skip").onclick = () => finish(0, "", `<div class="fb no"><b>Ei haittaa, opettele tämä:</b><span class="answer">${esc(item.answer)}</span>${listenMode ? `<span class="muted">${esc(item.prompt)}</span>` : ""}</div>`);
    stage.querySelector("#f").onsubmit = e => {
      e.preventDefault();
      const v = input.value, c = math ? mathCheck(v, item.answer) : check(v, item.answer);
      if (c.res === "empty") { input.focus(); return; }
      const fi = listenMode ? `<span class="muted">Suomeksi: ${esc(item.prompt)}</span>` : "";
      if (c.res === "ok") return finish(2, v, `<div class="fb ok"><b>${pick(OK)}</b><span class="answer">${esc(item.answer)}</span>${fi}</div>`);
      if (c.res === "form") return finish(1, v, `<div class="fb ok"><b>Oikea arvo! Kokeessa vastaus kirjoitetaan yksinkertaisimmassa muodossa (supista ja muuta sekaluvuksi):</b><span class="answer">${esc(item.answer)}</span></div>`);
      if (c.res === "part") return finish(1, v, `<div class="fb ok"><b>Oikein, mutta opettele molemmat muodot:</b><span class="answer">${esc(item.answer)}</span>${fi}</div>`);
      const head = c.res === "accent" ? "Melkein! Tarkista kirjaimet å, ä ja ö." : math ? "Ei vielä. Katso oikea vastaus ja laske uudelleen." : pick(NO);
      finish(c.res === "accent" ? 1 : 0, v, `<div class="fb no"><b>${head}</b>
        ${!math && similarity(v, item.answer) >= 0.5 ? `<span class="diff">${diffHtml(v, item.answer)}</span>
        <span class="muted legend"><ins>vihreä</ins> puuttui, <del>punainen</del> ylimääräinen</span>` : `<span class="muted">Sinä: ${esc(v)}</span>`}
        <span class="muted">Oikein: <b>${esc(item.answer)}</b>${listenMode ? " · " + esc(item.prompt) : ""}</span></div>`, true);
    };
  }, 12);
}
const write = ctx => typed(ctx, "write");
const listen = ctx => typed(ctx, "listen");

// Tekoälyn palaute väärään tai erilaiseen vastaukseen.
function askAI({child, ex}, item, answer, box, onOk) {
  box.innerHTML = '<p class="muted ai">Tekoälyopettaja katsoo vastaustasi…</p>';
  ai({child: child.id, exam: ex.id, subject: ex.subject, lang: ex.lang || "", task: item.prompt, model: item.answer, answer}).then(d => {
    if (!d) { box.innerHTML = ""; return; }
    box.innerHTML = `<div class="aibox"><b>${d.ok ? "Tekoäly: tämäkin käy!" : "Tekoälyopettaja"}</b>${esc(d.feedback)}</div>`;
    log({child: child.id, exam: ex.id, kind: "ai", qid: item.id, correct: d.ok ? 1 : 0, answer});
    if (d.ok) onOk(true);
  });
}

/* ---------- Rakenna lause ---------- */

function build(ctx) {
  const {ex} = ctx;
  session(ctx, "build", buildable(ex), (item, stage, record, next) => {
    const words = item.answer.trim().split(/\s+/);
    let bag = shuf(words.map((w, i) => ({w, i})));
    if (bag.every((x, k) => x.i === k)) bag = bag.reverse();
    const chosen = [];
    stage.innerHTML = `<p class="lead" style="margin:0 0 6px">Rakenna lause:</p><p class="q prompt">${esc(item.prompt)}</p>
      <div class="line" id="line"></div><div class="bag" id="bag"></div>
      <div class="row" id="ctl"><button class="main" id="chk" disabled>Tarkista</button><button class="ghost" id="clr">Tyhjennä</button></div><div id="res"></div>`;
    const line = stage.querySelector("#line"), bagEl = stage.querySelector("#bag"), chk = stage.querySelector("#chk");
    const draw = () => {
      line.innerHTML = chosen.length ? chosen.map((x, k) => `<button class="tok on" data-k="${k}">${esc(x.w)}</button>`).join("") : '<span class="muted">Napauta sanoja alta</span>';
      bagEl.innerHTML = bag.map((x, k) => `<button class="tok" data-b="${k}">${esc(x.w)}</button>`).join("");
      line.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { bag.push(chosen.splice(+b.dataset.k, 1)[0]); draw(); });
      bagEl.querySelectorAll("[data-b]").forEach(b => b.onclick = () => { chosen.push(bag.splice(+b.dataset.b, 1)[0]); draw(); });
      chk.disabled = bag.length > 0;
    };
    stage.querySelector("#clr").onclick = () => { bag = bag.concat(chosen.splice(0)); draw(); };
    chk.onclick = () => {
      const ans = chosen.map(x => x.w).join(" "), ok = norm(ans) === norm(item.answer);
      stage.querySelector("#ctl").remove(); bagEl.remove();
      line.querySelectorAll("button").forEach(b => b.disabled = true);
      stage.querySelector("#res").innerHTML = `<div class="fb ${ok ? "ok" : "no"}"><b>${ok ? pick(OK) : pick(NO)}</b>
        ${ok ? "" : `<span class="muted">Oikea järjestys:</span>`}<span class="answer">${esc(item.answer)}</span></div>
        <div class="row">${sayBtn(ex, item.answer)}<button class="main" id="n">Seuraava</button></div>`;
      wireSay(stage, ex);
      const n = stage.querySelector("#n"); n.onclick = () => { record(ok ? 2 : 0, ans); next(); }; n.focus();
    };
    draw();
  }, 10);
}

/* ---------- Visa ---------- */

function quiz({child, ex, pane, go}, only) {
  const all = ex.quiz, list = shuf(only || all.map(q => q.id)), session = sid(), retried = new Set();
  let pos = 0, score = 0, missed = [];
  log({child: child.id, exam: ex.id, session, kind: "quiz_start", total: list.length});
  const show = () => {
    const item = all.find(q => q.id === list[pos]), retry = pos >= (only || all).length;
    const opts = shuf(item.a.map((t, k) => ({t, ok: k === 0})));
    pane.innerHTML = `<div class="card"><div class="top"><span>${retry ? "Kertaus" : `Kysymys ${pos + 1} / ${(only || all).length}`}</span><span>Pisteet ${score}</span></div>
      <div class="bar"><i style="width:${Math.min(1, pos / (only || all).length) * 100}%"></i></div>
      <p class="q">${esc(item.q)}</p><div class="opts">${opts.map((o, k) => `<button class="opt" data-k="${k}">${esc(o.t)}</button>`).join("")}</div>
      <div id="extra"></div><div class="row" id="ctl">${item.hint ? '<button class="ghost" id="h">Vihje</button>' : ""}</div></div>`;
    const h = pane.querySelector("#h"); if (h) h.onclick = () => { pane.querySelector("#extra").innerHTML = `<p class="hint">Vihje: ${esc(item.hint)}</p>`; h.remove(); };
    pane.querySelectorAll(".opt").forEach(b => b.onclick = () => {
      const o = opts[+b.dataset.k];
      pane.querySelectorAll(".opt").forEach((x, n) => { x.disabled = true; if (opts[n].ok) x.classList.add("ok"); });
      if (!retry) { if (o.ok) score++; else missed.push(item.id); }
      if (!o.ok) { b.classList.add("no"); if (!retried.has(item.id)) { retried.add(item.id); list.push(item.id); } }
      log({child: child.id, exam: ex.id, session, kind: "quiz", qid: item.id, correct: o.ok ? 1 : 0, answer: o.t});
      pane.querySelector("#extra").innerHTML = `<div class="fb ${o.ok ? "ok" : "no"}"><b>${o.ok ? pick(OK) : pick(NO)}</b>${esc(item.explain || "")}</div>`;
      const ctl = pane.querySelector("#ctl");
      ctl.innerHTML = `<button class="main" id="n">${pos + 1 < list.length ? "Seuraava" : "Katso tulos"}</button>`;
      const n = ctl.querySelector("#n"); n.onclick = () => { pos++; pos < list.length ? show() : end(); }; n.focus();
    });
  };
  const end = () => {
    const total = (only || all).length;
    log({child: child.id, exam: ex.id, session, kind: "quiz_end", score, total, answer: only ? "vain väärät" : "kaikki"});
    if (!only) { const k = `best-${child.id}-${ex.id}`, b = store.get(k, null); if (!b || score > b.score) store.set(k, {score, total}); }
    const p = score / total;
    const msg = p === 1 ? "Täydet pisteet! Hienoa työtä." : p >= .8 ? "Tosi hyvä! Kertaa vielä alla olevat." : p >= .5 ? "Hyvä alku. Kertaa alla olevat Opettele-tilassa ja yritä uudelleen." : "Harjoittele ensin Opettele- ja Kirjoita-tiloissa ja yritä sitten uudelleen.";
    pane.innerHTML = `<div class="card"><div class="score"><div class="big">${score} / ${total}</div><p>${msg}</p></div>
      ${missed.length ? `<ul class="list">${missed.map(id => { const q = all.find(x => x.id === id); return `<li>${esc(q.q)}<small>Oikea vastaus: ${esc(q.a[0])}</small></li>`; }).join("")}</ul>` : ""}
      <div class="row">${missed.length ? '<button class="main" id="again">Kysy vain väärät uudelleen</button>' : ""}<button class="ghost" id="all">Aloita alusta</button><button class="ghost" id="home">Kokeen etusivulle</button></div></div>`;
    const a = pane.querySelector("#again"); if (a) { const m = missed.slice(); a.onclick = () => quiz({child, ex, pane, go}, m); }
    pane.querySelector("#all").onclick = () => quiz({child, ex, pane, go});
    pane.querySelector("#home").onclick = () => go("");
    scrollTo({top: 0, behavior: "smooth"});
  };
  show();
}

/* ---------- Sanalista ja koealue ---------- */

function words({child, ex, pane}) {
  const lt = ltGet(child.id, ex.id), sp = isLang(ex) && canSpeak(ex.lang);
  pane.innerHTML = `<div class="row" style="margin:0 0 12px"><button class="ghost" id="tg">Näytä kaikki käännökset</button></div>
    <div id="wl" class="hidefi">${ex.words.map(g => `<div class="card" style="margin-bottom:12px"><h3 style="margin-bottom:6px">${esc(g.title)}</h3>
      <div class="words">${g.items.map(([a, b]) => `<div class="en">${sp ? `<button class="spk" data-say="${esc(a)}" aria-label="Kuuntele">🔊</button>` : ""}${esc(a)}${(lt["w:" + a] || {}).b >= 3 ? ' <span class="got" title="Hallussa">✓</span>' : ""}</div><div class="fi">${esc(b)}</div>`).join("")}</div></div>`).join("")}</div>`;
  const wl = pane.querySelector("#wl"), tg = pane.querySelector("#tg");
  wireSay(wl, ex);
  wl.querySelectorAll(".fi").forEach(d => d.onclick = () => d.classList.add("peek"));
  tg.onclick = () => { const h = wl.classList.toggle("hidefi"); tg.textContent = h ? "Näytä kaikki käännökset" : "Piilota käännökset"; wl.querySelectorAll(".fi").forEach(d => d.classList.remove("peek")); };
}

function scope({ex, pane}) {
  pane.innerHTML = `<div class="card"><h3>Opettajan antama koealue</h3><ul class="list">${ex.scope.map(s => `<li>${esc(s)}</li>`).join("")}</ul></div>`;
}

boot();
}
