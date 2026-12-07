// Yhteiset apufunktiot lapsen sovellukselle ja vanhempien näkymälle.
const KH = (() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("kh-" + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("kh-" + k, JSON.stringify(v)); } catch (e) {} }
  };
  const json = async p => { const r = await fetch(p, {cache: "no-cache"}); if (!r.ok) throw new Error(p + " " + r.status); return r.json(); };
  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const parseDate = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
  const fiDate = s => { const d = parseDate(s); return d.getDate() + "." + (d.getMonth() + 1) + "."; };
  const relDay = s => {
    const n = Math.round((parseDate(s) - today()) / 864e5);
    if (n === 0) return "tänään"; if (n === 1) return "huomenna"; if (n === 2) return "ylihuomenna";
    if (n > 2 && n < 8) return n + " päivän päästä"; return fiDate(s);
  };
  const lamps = el => {
    if (!el) return;
    const cols = ["#d61f69", "#ff7a1a", "#7b3fe4", "#1fa37a", "#e8c21a"];
    let s = '<path d="M0 8 Q160 36 320 10 T640 8" fill="none" stroke="currentColor" stroke-width="2" opacity=".55"/>';
    for (let i = 0; i < 9; i++) {
      const x = 24 + i * 74, y = 20 + Math.sin(i * 1.3) * 8, c = cols[i % 5];
      s += `<line x1="${x}" y1="${y - 10}" x2="${x}" y2="${y}" stroke="currentColor" stroke-width="1.5" opacity=".55"/><rect x="${x - 8}" y="${y}" width="16" height="24" rx="8" fill="${c}"/><rect x="${x - 4}" y="${y + 5}" width="8" height="12" rx="4" fill="#ffe9a8" opacity=".85"/>`;
    }
    el.innerHTML = s;
  };

  // Lokijono: tapahtumat talletetaan ensin puhelimeen ja lähetetään Apps Scriptiin erissä.
  const url = () => (window.KH_CONFIG || {}).LOG_URL || "";
  let timer = null;
  const queue = () => store.get("queue", []);
  function log(ev) {
    if (!url()) return;
    const q = queue(); q.push(Object.assign({ts: new Date().toISOString()}, ev)); store.set("queue", q.slice(-500));
    clearTimeout(timer); timer = setTimeout(flush, 1500);
  }
  async function flush() {
    const q = queue(); if (!q.length || !url()) return;
    try {
      await fetch(url(), {method: "POST", mode: "no-cors", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(q)});
      store.set("queue", queue().slice(q.length));
    } catch (e) { /* ei verkkoa: yritetään myöhemmin */ }
  }
  addEventListener("online", flush);
  addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden") return;
    const q = queue(); if (!q.length || !url() || !navigator.sendBeacon) return;
    if (navigator.sendBeacon(url(), new Blob([JSON.stringify(q)], {type: "text/plain;charset=utf-8"}))) store.set("queue", []);
  });
  setTimeout(flush, 2000);

  // Tekoälypalaute Apps Scriptin kautta. Palauttaa {ok, feedback} tai null, jos ei käytössä.
  async function ai(payload) {
    if (!url()) return null;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch(url(), {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"},
        body: JSON.stringify(Object.assign({action: "feedback"}, payload)), signal: ctl.signal});
      const d = await r.json();
      return d && typeof d.feedback === "string" && !d.error ? d : null;
    } catch (e) { return null; } finally { clearTimeout(t); }
  }

  // Puhesynteesi: lausuu tekstin kokeen kielellä (esim. sv-SE).
  let voices = [];
  const loadVoices = () => { try { voices = speechSynthesis.getVoices(); } catch (e) {} };
  if ("speechSynthesis" in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
  const voiceFor = lang => voices.find(v => v.lang && v.lang.replace("_", "-").toLowerCase() === lang.toLowerCase())
    || voices.find(v => v.lang && v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
  const bridge = () => window.AndroidTTS; // Android-sovelluksen oma puhesynteesi
  function speak(text, lang, rate) {
    if (!lang) return false;
    if (bridge()) { try { bridge().speak(String(text), lang, rate || 0.9); return true; } catch (e) { return false; } }
    if (!("speechSynthesis" in window)) return false;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang; u.rate = rate || 0.9; const v = voiceFor(lang); if (v) u.voice = v;
      speechSynthesis.speak(u); return true;
    } catch (e) { return false; }
  }
  const canSpeak = lang => !!lang && (!!bridge() || "speechSynthesis" in window);
  const stopSpeak = () => { try { if (bridge()) bridge().stop(); else speechSynthesis.cancel(); } catch (e) {} };

  return {esc, store, json, today, parseDate, fiDate, relDay, lamps, log, flush, ai, speak, canSpeak, stopSpeak};
})();
