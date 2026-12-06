{
const {esc, store, json, parseDate, fiDate, relDay, lamps} = KH;
const view = document.getElementById("view");
const demo = new URLSearchParams(location.search).has("demo");
lamps(document.getElementById("lamps"));
document.getElementById("refresh").onclick = () => load();

const when = iso => { const d = new Date(iso); return d.getDate() + "." + (d.getMonth() + 1) + ". klo " + d.getHours() + "." + String(d.getMinutes()).padStart(2, "0"); };
const ago = iso => {
  const m = Math.round((Date.now() - new Date(iso)) / 6e4);
  if (m < 60) return m <= 1 ? "juuri äsken" : m + " min sitten";
  const h = Math.round(m / 60); if (h < 24) return h + " t sitten";
  const d = Math.round(h / 24); return d === 1 ? "eilen" : d + " pv sitten";
};

function keyForm(msg) {
  view.innerHTML = `<form class="card lift" id="kf"><h2>Vanhempien avain</h2>
    <p class="lead">${esc(msg || "Avain tulostui Apps Scriptin lokiin, kun ajoit setup-funktion. Se tallentuu tähän selaimeen.")}</p>
    <input id="k" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Avain">
    <div class="row"><button class="main">Avaa</button></div></form>`;
  view.querySelector("#kf").onsubmit = e => { e.preventDefault(); store.set("parent-key", view.querySelector("#k").value.trim()); load(); };
}

async function fetchRows() {
  if (demo) return demoRows();
  const url = (window.KH_CONFIG || {}).LOG_URL;
  if (!url) { view.innerHTML = '<div class="card lift empty">Lokia ei ole vielä kytketty. Lisää Apps Scriptin osoite tiedostoon assets/config.js. <a href="?demo">Katso esimerkki</a>.</div>'; return null; }
  const key = store.get("parent-key", "");
  if (!key) { keyForm(); return null; }
  const r = await fetch(url, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify({action: "read", key})});
  const data = await r.json();
  if (data.error === "unauthorized") { store.set("parent-key", ""); keyForm("Avain ei kelpaa. Tarkista se ja yritä uudelleen."); return null; }
  if (!data.rows) throw new Error("no rows");
  return data.rows;
}

async function load() {
  view.innerHTML = '<div class="card lift empty">Ladataan…</div>';
  let rows, children, exams;
  try {
    [children, exams] = await Promise.all([json("data/children.json"), json("data/exams.json")]);
    rows = await fetchRows(); if (!rows) return;
  } catch (e) { view.innerHTML = '<div class="card lift empty">Tietojen haku ei onnistunut. Tarkista yhteys ja paina Päivitä.</div>'; return; }
  const examData = {};
  await Promise.all(exams.map(async e => { try { examData[e.id] = await json("data/exams/" + e.id + ".json"); } catch (err) {} }));
  rows.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
  document.getElementById("sub").textContent = demo ? "Esimerkkidata, ei oikeita tuloksia" : "Päivitetty " + when(new Date().toISOString());
  view.innerHTML = children.map((c, i) => childSection(c, exams.filter(e => e.child === c.id), rows.filter(r => r.child === c.id), examData, i === 0)).join("");
}

function childSection(child, exams, rows, examData, first) {
  const ends = rows.filter(r => r.kind === "quiz_end"), answers = rows.filter(r => r.kind === "quiz");
  const weekAgo = Date.now() - 7 * 864e5, week = answers.filter(r => new Date(r.ts) > weekAgo);
  const pct = week.length ? Math.round(week.filter(r => +r.correct === 1).length / week.length * 100) + " %" : "–";
  const days = new Set(rows.filter(r => r.kind !== "open").map(r => String(r.ts).slice(0, 10))).size;
  const last = rows.filter(r => r.kind !== "open").pop();
  const sorted = exams.slice().sort((a, b) => b.date.localeCompare(a.date));
  return `<section class="card ${first ? "lift" : ""}" style="margin-top:${first ? "" : "16px"}">
    <h2>${esc(child.name)}</h2>
    <div class="tiles">
      <div class="tile"><div class="big">${ends.length}</div><span>visaa tehty</span></div>
      <div class="tile"><div class="big">${days}</div><span>harjoittelupäivää</span></div>
      <div class="tile"><div class="big">${pct}</div><span>oikein, 7 pv</span></div>
      <div class="tile"><div class="big" style="font-size:22px;line-height:1.6">${last ? esc(ago(last.ts)) : "–"}</div><span>viimeksi harjoitellut</span></div>
    </div>
    ${sorted.length ? sorted.map(e => examBlock(e, rows.filter(r => r.exam === e.id), examData[e.id])).join("") : '<p class="muted">Ei kokeita vielä.</p>'}
  </section>`;
}

const MODE_FI = {card: "Opettele", write: "Kirjoita", build: "Rakenna", listen: "Kuuntele", quiz: "Visa", translation: "Käännökset"};
function itemText(ex, id) {
  if (!ex) return id;
  if (id.startsWith("w:")) { for (const g of ex.words || []) for (const [a, b] of g.items) if ("w:" + a === id) return a + " = " + b; }
  if (id.startsWith("t:")) { const t = (ex.translations || []).find(x => "t:" + x.id === id); if (t) return t.fi + " → " + t.en; }
  const q = (ex.quiz || []).find(x => x.id === id); if (q) return q.q;
  const t = (ex.translations || []).find(x => x.id === id); if (t) return t.fi;
  return id;
}
function examBlock(meta, rows, ex) {
  const ends = rows.filter(r => r.kind === "quiz_end").slice(-12);
  const practice = rows.filter(r => ["card", "write", "build", "listen", "quiz", "translation"].includes(r.kind) && r.qid);
  const ans = {}; practice.forEach(r => { const a = ans[r.qid] || (ans[r.qid] = {n: 0, wrong: 0, hist: []}); a.n++; if (+r.correct !== 1) a.wrong++; a.hist.push(+r.correct === 1); });
  const nItems = ex ? (ex.words || []).reduce((n, g) => n + g.items.length, 0) + (ex.translations || []).length : 0;
  const learned = Object.entries(ans).filter(([id, a]) => /^[wt]:/.test(id) && a.hist.length >= 2 && a.hist.slice(-2).every(Boolean)).length;
  const weak = Object.entries(ans).filter(([, a]) => a.wrong > 0 && !(a.hist.length >= 2 && a.hist.slice(-2).every(Boolean)))
    .sort((x, y) => y[1].wrong - x[1].wrong || y[1].wrong / y[1].n - x[1].wrong / x[1].n).slice(0, 8);
  const modes = {}; practice.forEach(r => modes[r.kind] = (modes[r.kind] || 0) + 1);
  const aiRows = rows.filter(r => r.kind === "ai");
  const future = parseDate(meta.date) >= new Date(new Date().setHours(0, 0, 0, 0));
  return `<div style="margin-top:22px;padding-top:16px;border-top:2px solid var(--line)">
    <span class="chip ${future ? "soon" : ""}">${esc(meta.subject)}</span>
    <h3 style="margin:6px 0 2px">${esc(meta.title)}</h3>
    <p class="muted" style="margin:0 0 8px">Koe ${esc(future ? relDay(meta.date) : fiDate(meta.date))}</p>
    ${!rows.length ? '<p class="muted">Ei harjoittelua vielä.</p>' : `
    ${nItems ? `<p style="margin:10px 0 4px;font-weight:600">Opitut sanat ja lauseet: ${learned}/${nItems}</p>
      <div class="run" style="grid-template-columns:minmax(0,1fr) 3.2em"><span class="track"><i style="width:${Math.round(learned / nItems * 100)}%"></i></span><span class="n">${Math.round(learned / nItems * 100)} %</span></div>
      <p class="muted" style="margin:2px 0 0">Opittu = kaksi viimeisintä vastausta oikein.</p>` : ""}
    ${Object.keys(modes).length ? `<p class="muted" style="margin:8px 0 0">Harjoituksia: ${Object.entries(modes).map(([k, v]) => esc(MODE_FI[k] || k) + " " + v).join(" · ")}${aiRows.length ? ` · tekoälypalautteita ${aiRows.length}` : ""}</p>` : ""}`}
    ${ends.length ? `<p style="margin:14px 0 0;font-weight:600">Visojen tulokset</p><div class="runs">${ends.map(r => {
      const p = r.total ? Math.round(r.score / r.total * 100) : 0;
      return `<div class="run"><span class="d">${esc(when(r.ts).replace(" klo ", " "))}</span><span class="track" title="${p} %"><i style="width:${p}%"></i></span><span class="n">${+r.score}/${+r.total}</span></div>${r.answer === "vain väärät" ? '<p class="muted" style="margin:-4px 0 4px 6.2em">Uusinta vain vääristä</p>' : ""}`;
    }).join("")}</div>` : ""}
    ${weak.length ? `<p style="margin:16px 0 0;font-weight:600">Vielä harjoiteltavaa</p><ul class="list">${weak.map(([id, a]) =>
      `<li>${esc(itemText(ex, id))}<small><span class="err">${a.wrong}/${a.n} väärin</span> · ${a.hist[a.hist.length - 1] ? "viimeksi oikein" : "viimeksi väärin"}</small></li>`).join("")}</ul>` : ""}
  </div>`;
}

function demoRows() {
  const rows = [], base = Date.now() - 3 * 864e5, ex = "2026-11-taavi-english-text4";
  [[10, 18], [13, 18], [5, 6], [16, 18]].forEach(([s, t], i) => {
    const ts = new Date(base + i * 0.8 * 864e5).toISOString();
    ["q11", "q12", "q07"].slice(0, 3 - Math.floor(i / 2)).forEach(q => rows.push({ts, child: "taavi", exam: ex, kind: "quiz", qid: q, correct: 0}));
    ["q01", "q02", "q13"].forEach(q => rows.push({ts, child: "taavi", exam: ex, kind: "quiz", qid: q, correct: 1}));
    rows.push({ts, child: "taavi", exam: ex, kind: "quiz_end", score: s, total: t, answer: t === 6 ? "vain väärät" : "kaikki"});
  });
  ["w:åker skidor", "w:en lagkänsla", "t:t03"].forEach((q, i) => [0, 1, 1].forEach(c => rows.push({ts: new Date(Date.now() - 5e6).toISOString(), child: "taavi", exam: "2026-12-taavi-swedish-ch3", kind: ["card", "write", "build"][i], qid: q, correct: i === 1 ? 0 : c})));
  rows.push({ts: new Date(Date.now() - 36e5).toISOString(), child: "taavi", exam: ex, kind: "translation", qid: "t01", correct: 1, answer: "Last week they travelled from China through Nepal to India."});
  rows.push({ts: new Date(Date.now() - 35e5).toISOString(), child: "taavi", exam: ex, kind: "translation", qid: "t05", correct: 0, answer: "They walked along hundreds of people past busy streets."});
  return rows;
}

load();
}
