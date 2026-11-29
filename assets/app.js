{
const {esc, store, json, today, parseDate, fiDate, relDay, lamps, log} = KH;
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
  const [cid, eid, tab] = decodeURIComponent(location.hash.slice(1)).split("/");
  const child = children.find(c => c.id === cid);
  if (!child) {
    const last = store.get("child", null);
    if (last && children.some(c => c.id === last) && !location.hash) { location.replace("#" + last); return; }
    return showChildren();
  }
  store.set("child", child.id);
  if (!eid) return showExams(child);
  showExam(child, eid, tab || "quiz");
}

function showChildren() {
  header("Kuka harjoittelee?", "Valitse oma nimesi", false, null);
  view.innerHTML = `<div class="card lift"><div class="pick">${children.map(c => `<button data-c="${esc(c.id)}">${esc(c.name)}</button>`).join("")}</div></div>`;
  view.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { log({child: b.dataset.c, kind: "open"}); location.hash = b.dataset.c; });
}

function examCard(e, child) {
  const best = store.get(`best-${child.id}-${e.id}`, null);
  const days = Math.round((parseDate(e.date) - today()) / 864e5);
  return `<button class="exam" data-e="${esc(e.id)}"><span class="chip ${days >= 0 && days <= 2 ? "soon" : ""}">${esc(e.subject)}</span>
    <span class="t">${esc(e.title)}</span>
    <span class="m"><span>Koe ${esc(days >= 0 ? relDay(e.date) : fiDate(e.date))}</span>${best ? `<span>Paras tulos ${best.score}/${best.total}</span>` : ""}</span></button>`;
}

function showExams(child) {
  header("Hei " + child.name + "!", "Mihin kokeeseen harjoitellaan?", false, child.name);
  const mine = exams.filter(e => e.child === child.id).sort((a, b) => a.date.localeCompare(b.date));
  const t = today(), up = mine.filter(e => parseDate(e.date) >= t), past = mine.filter(e => parseDate(e.date) < t).reverse();
  view.innerHTML = `<div class="card lift stack">${up.length ? up.map(e => examCard(e, child)).join("") : '<p class="empty">Ei tulevia kokeita. Pyydä vanhempia lisäämään koe.</p>'}</div>
    ${past.length ? `<details class="card" style="margin-top:16px"><summary style="cursor:pointer;font-weight:600;min-height:32px">Menneet kokeet (${past.length})</summary><div class="stack" style="margin-top:12px">${past.map(e => examCard(e, child)).join("")}</div></details>` : ""}`;
  view.querySelectorAll("[data-e]").forEach(b => b.onclick = () => location.hash = child.id + "/" + b.dataset.e);
}

async function showExam(child, eid, tab) {
  const meta = exams.find(e => e.id === eid && e.child === child.id);
  if (!meta) { location.hash = child.id; return; }
  header(meta.title, meta.subject + " · koe " + relDay(meta.date), true, child.name);
  let ex = examCache[eid];
  if (!ex) {
    view.innerHTML = '<div class="card lift empty">Ladataan koetta…</div>';
    try { ex = examCache[eid] = await json("data/exams/" + eid + ".json"); }
    catch (e) { view.innerHTML = '<div class="card lift empty">Kokeen lataus ei onnistunut.</div>'; return; }
  }
  const tabs = [["quiz", "Visa", ex.quiz], ["trans", "Käännökset", ex.translations], ["words", "Sanat", ex.words], ["scope", "Koealue", ex.scope]].filter(t => t[2] && t[2].length);
  if (!tabs.some(t => t[0] === tab)) tab = tabs[0][0];
  view.innerHTML = `<div class="tabs" role="tablist">${tabs.map(t => `<button role="tab" aria-selected="${t[0] === tab}" data-t="${t[0]}">${t[1]}</button>`).join("")}</div><div id="pane"></div>`;
  view.querySelectorAll("[data-t]").forEach(b => b.onclick = () => location.replace("#" + child.id + "/" + eid + "/" + b.dataset.t));
  const pane = $("#pane"), ctx = {child, ex, pane};
  ({quiz: quiz, trans: trans, words: words, scope: scope})[tab](ctx);
}

function quiz({child, ex, pane}, only) {
  const all = ex.quiz, list = shuf(only || all.map(q => q.id)), session = sid();
  let pos = 0, score = 0, missed = [];
  log({child: child.id, exam: ex.id, session, kind: "quiz_start", total: list.length});
  const show = () => {
    const item = all.find(q => q.id === list[pos]);
    const opts = shuf(item.a.map((t, k) => ({t, ok: k === 0})));
    pane.innerHTML = `<div class="card"><div class="top"><span>Kysymys ${pos + 1} / ${list.length}</span><span>Pisteet ${score}</span></div>
      <div class="bar"><i style="width:${pos / list.length * 100}%"></i></div>
      <p class="q">${esc(item.q)}</p><div class="opts">${opts.map((o, k) => `<button class="opt" data-k="${k}">${esc(o.t)}</button>`).join("")}</div>
      <div id="extra"></div><div class="row" id="ctl">${item.hint ? '<button class="ghost" id="h">Vihje</button>' : ""}</div></div>`;
    const h = pane.querySelector("#h"); if (h) h.onclick = () => { pane.querySelector("#extra").innerHTML = `<p class="hint">Vihje: ${esc(item.hint)}</p>`; h.remove(); };
    pane.querySelectorAll(".opt").forEach(b => b.onclick = () => {
      const o = opts[+b.dataset.k];
      pane.querySelectorAll(".opt").forEach((x, n) => { x.disabled = true; if (opts[n].ok) x.classList.add("ok"); });
      if (o.ok) score++; else { b.classList.add("no"); missed.push(item.id); }
      log({child: child.id, exam: ex.id, session, kind: "quiz", qid: item.id, correct: o.ok ? 1 : 0, answer: o.t});
      pane.querySelector("#extra").innerHTML = `<div class="fb ${o.ok ? "ok" : "no"}"><b>${o.ok ? pick(OK) : pick(NO)}</b>${esc(item.explain || "")}</div>`;
      const ctl = pane.querySelector("#ctl");
      ctl.innerHTML = `<button class="main" id="n">${pos + 1 < list.length ? "Seuraava" : "Katso tulos"}</button>`;
      const n = ctl.querySelector("#n"); n.onclick = () => { pos++; pos < list.length ? show() : end(); }; n.focus();
    });
  };
  const end = () => {
    log({child: child.id, exam: ex.id, session, kind: "quiz_end", score, total: list.length, answer: only ? "vain väärät" : "kaikki"});
    if (!only) { const k = `best-${child.id}-${ex.id}`, b = store.get(k, null); if (!b || score > b.score) store.set(k, {score, total: list.length}); }
    const p = score / list.length;
    const msg = p === 1 ? "Täydet pisteet! Hienoa työtä." : p >= .8 ? "Tosi hyvä! Kertaa vielä alla olevat." : p >= .5 ? "Hyvä alku. Kertaa alla olevat ja yritä uudelleen." : "Kertaa Sanat-välilehti ja yritä uudelleen.";
    pane.innerHTML = `<div class="card"><div class="score"><div class="big">${score} / ${list.length}</div><p>${msg}</p></div>
      ${missed.length ? `<ul class="list">${missed.map(id => { const q = all.find(x => x.id === id); return `<li>${esc(q.q)}<small>Oikea vastaus: ${esc(q.a[0])}</small></li>`; }).join("")}</ul>` : ""}
      <div class="row">${missed.length ? '<button class="main" id="again">Kysy vain väärät uudelleen</button>' : ""}<button class="ghost" id="all">Aloita alusta</button></div></div>`;
    const a = pane.querySelector("#again"); if (a) { const m = missed.slice(); a.onclick = () => quiz({child, ex, pane}, m); }
    pane.querySelector("#all").onclick = () => quiz({child, ex, pane});
    scrollTo({top: 0, behavior: "smooth"});
  };
  show();
}

function trans({child, ex, pane}) {
  const session = sid();
  pane.innerHTML = `<p class="lead">Kirjoita lause, katso malli ja kerro, osasitko.</p>` + ex.translations.map((t, i) => `<div class="card" style="margin-bottom:12px" data-i="${i}">
    <p style="margin:0 0 10px;font-weight:600">${i + 1}. ${esc(t.fi)}</p>
    <textarea aria-label="Käännös ${i + 1}" placeholder="Kirjoita ${esc(ex.translateTo || "englanniksi")}…" autocapitalize="sentences"></textarea>
    <div class="row" style="margin-top:10px"><button class="ghost" data-show>Näytä malli</button></div></div>`).join("");
  pane.querySelectorAll("[data-i]").forEach(card => {
    const i = +card.dataset.i, t = ex.translations[i], ta = card.querySelector("textarea");
    card.querySelector("[data-show]").onclick = () => {
      const row = card.querySelector(".row");
      row.outerHTML = `<div class="model">${esc(t.en)}</div><div class="row"><button class="main" data-r="1">Osasin</button><button class="ghost" data-r="0">Harjoittelen vielä</button></div>`;
      card.querySelectorAll("[data-r]").forEach(b => b.onclick = () => {
        log({child: child.id, exam: ex.id, session, kind: "translation", qid: t.id, correct: +b.dataset.r, answer: ta.value.slice(0, 300)});
        card.querySelector(".row").innerHTML = `<p class="muted" style="margin:0">${b.dataset.r === "1" ? "Hienoa! Kirjattu." : "Selvä, tämä kerrataan vielä."}</p>`;
      });
    };
  });
}

function words({ex, pane}) {
  pane.innerHTML = `<p class="lead">Käännökset ovat piilossa. Napauta, niin näet vastauksen.</p>
    <div class="row" style="margin:0 0 12px"><button class="ghost" id="tg">Näytä kaikki</button></div>
    <div id="wl" class="hidefi">${ex.words.map(g => `<div class="card" style="margin-bottom:12px"><h3 style="margin-bottom:6px">${esc(g.title)}</h3>
      <div class="words">${g.items.map(([a, b]) => `<div class="en">${esc(a)}</div><div class="fi">${esc(b)}</div>`).join("")}</div></div>`).join("")}</div>`;
  const wl = pane.querySelector("#wl"), tg = pane.querySelector("#tg");
  wl.querySelectorAll(".fi").forEach(d => d.onclick = () => d.classList.add("peek"));
  tg.onclick = () => { const h = wl.classList.toggle("hidefi"); tg.textContent = h ? "Näytä kaikki" : "Piilota käännökset"; wl.querySelectorAll(".fi").forEach(d => d.classList.remove("peek")); };
}

function scope({ex, pane}) {
  pane.innerHTML = `<div class="card"><h3>Opettajan antama koealue</h3><ul class="list">${ex.scope.map(s => `<li>${esc(s)}</li>`).join("")}</ul></div>`;
}

boot();
}
