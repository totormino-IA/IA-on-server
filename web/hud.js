"use strict";
/* Orbe central + panneaux de données. Exposé via window.HUD. */
const HUD = (() => {
  const $ = (id) => document.getElementById(id), cv = $("orb"), g = cv.getContext("2d");
  let COL = {}, ACC = "79,216,255";
  const LABEL = { idle: "En veille", listening: "Je vous écoute", thinking: "Je réfléchis…", speaking: "Je réponds" };
  let state = "idle", energy = 0, kickE = 0, level = 0, W = 0, H = 0, an = null, stream = null, ac = null, buf = null;
  const t0 = Date.now();

  new ResizeObserver(() => { const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; W = cv.width = r.width * d; H = cv.height = r.height * d; }).observe(cv);

  function frame(ms) {
    requestAnimationFrame(frame); if (!W) return;
    const t = ms / 1000, c = COL[state], cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.2, d = devicePixelRatio || 1;
    if (an) { an.getByteFrequencyData(buf); level = Math.min(1, buf.reduce((a, b) => a + b, 0) / buf.length / 90); }
    else if (state === "listening") level = 0.3 + 0.12 * Math.sin(t * 5);
    kickE *= 0.93;
    const target = state === "listening" ? level : state === "speaking" ? 0.2 + kickE * 0.8 : state === "thinking" ? 0.45 : 0.08 + 0.04 * Math.sin(t * 1.4);
    energy += (target - energy) * 0.18;
    g.clearRect(0, 0, W, H);
    const gl = g.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * (2.1 + energy));
    gl.addColorStop(0, `rgba(${c},${0.32 + energy * 0.35})`); gl.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gl; g.beginPath(); g.arc(cx, cy, R * 2.4, 0, 7); g.fill();
    g.fillStyle = `rgba(${c},${0.12 + energy * 0.3})`; g.strokeStyle = `rgba(${c},.95)`; g.lineWidth = 2 * d;
    g.beginPath(); g.arc(cx, cy, R * (0.58 + energy * 0.2), 0, 7); g.fill(); g.stroke();
    const spin = state === "thinking" ? 2.4 : state === "listening" ? 0.8 : 0.3;
    for (let i = 0; i < 4; i++) {                      // anneaux segmentés en rotation
      const rr = R * (1.05 + i * 0.26) * (1 + energy * 0.05 * (i + 1)), dir = i % 2 ? -1 : 1, n = 3 + i * 2;
      g.lineWidth = (i === 0 ? 3 : 1.5) * d; g.strokeStyle = `rgba(${c},${0.85 - i * 0.18})`;
      for (let k = 0; k < n; k++) { const a = t * spin * dir * (1 + i * 0.35) + (k * 6.283) / n; g.beginPath(); g.arc(cx, cy, rr, a, a + (6.283 / n) * (0.55 - i * 0.05)); g.stroke(); }
    }
    if (state === "thinking") {                        // balayage
      const a = t * 4; g.lineWidth = 4 * d; g.strokeStyle = `rgba(${c},1)`;
      g.beginPath(); g.arc(cx, cy, R * 1.05, a, a + 0.9); g.stroke();
    }
    if (state === "listening" || state === "speaking") { // barres radiales = voix
      g.lineWidth = 2 * d; g.strokeStyle = `rgba(${c},.9)`;
      for (let k = 0; k < 72; k++) {
        const a = (k / 72) * 6.283, len = R * (0.08 + energy * 0.7 * (0.5 + 0.5 * Math.sin(k * 1.7 + t * 9) * Math.cos(k * 0.6 - t * 5)));
        g.beginPath(); g.moveTo(cx + Math.cos(a) * R * 0.66, cy + Math.sin(a) * R * 0.66); g.lineTo(cx + Math.cos(a) * (R * 0.66 + len), cy + Math.sin(a) * (R * 0.66 + len)); g.stroke();
      }
    }
    g.lineWidth = d; g.strokeStyle = `rgba(${c},.35)`;  // graduations
    for (let k = 0; k < 90; k++) { const a = (k / 90) * 6.283, r1 = R * 2.15, r2 = r1 + (k % 5 ? 6 : 14) * d; g.beginPath(); g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); g.stroke(); }
  }
  requestAnimationFrame(frame);

  async function mic(on) {
    if (!on) { stream && stream.getTracks().forEach((x) => x.stop()); ac && ac.close().catch(() => {}); stream = ac = an = null; level = 0; return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true }); ac = new AudioContext(); an = ac.createAnalyser(); an.fftSize = 256;
      ac.createMediaStreamSource(stream).connect(an); buf = new Uint8Array(an.frequencyBinCount);
    } catch { an = null; }
  }

  /* ---------- Panneaux (2 = graphique, 1 = jauge, 3 = les deux) ---------- */
  const P = [
    ["Heure", "l", [["clock", "Heure"], ["date", "Date"], ["session", "Session"]]],
    ["Jarvis", "l", [["prov", "Fournisseur IA"], ["ttft", "Premier mot"], ["tps", "Vitesse", 2], ["ctx", "Contexte"], ["msgs", "Messages"], ["convs", "Conversations"], ["mem", "Souvenirs"]]],
    ["Réseau", "l", [["net", "État"], ["ctype", "Connexion"], ["down", "Débit estimé"], ["rtt", "Latence navigateur"], ["ping", "Latence Supabase", 2], ["save", "Éco. de données"]]],
    ["Appareil", "r", [["cores", "Cœurs CPU"], ["devmem", "RAM (indicative)"], ["heap", "Mémoire du site", 1], ["store", "Stockage de l'app", 1], ["batt", "Batterie", 1], ["screen", "Écran"], ["plat", "Système"], ["lang", "Langue"]]],
    ["Ton PC", "r", [["a_state", "Source"], ["a_cpu", "Processeur", 3], ["a_ram", "RAM", 3], ["a_swap", "Swap", 1], ["a_disk", "Disque", 1], ["a_up", "Envoi"], ["a_down", "Réception", 2], ["a_uptime", "Allumé depuis"], ["a_top", "Gros processus"]]],
  ];
  const els = {}, rows = {}, bars = {}, cvs = {}, hist = {}, MAXV = { a_cpu: 100, a_ram: 100 };
  const DEF = { accent: "#4fd8ff", think: "#ffbe5a", listen: "#6effbe", bg: "#04090f" };
  const cfg = Object.assign({ hidden: [], c: {} }, JSON.parse(localStorage.getItem("hudcfg") || "{}"));
  P.forEach(([title, col, items]) => {
    const s = document.createElement("section"), hh = document.createElement("h3"); hh.textContent = title; s.append(hh);
    items.forEach(([k, label, f = 0]) => {
      const r = document.createElement("div"), a = document.createElement("span"), v = document.createElement("span");
      r.className = "row"; a.textContent = label; v.textContent = "—"; v.className = "v"; r.append(a, v); els[k] = v; rows[k] = r;
      if (f & 1) { const bb = document.createElement("div"), i = document.createElement("i"); bb.className = "bar"; bb.append(i); bars[k] = bb; r.append(bb); }
      if (f & 2) { const c = document.createElement("canvas"); c.className = "spark"; cvs[k] = c; hist[k] = []; r.append(c); }
      s.append(r);
    });
    $(col === "l" ? "dl" : "dr").append(s);
  });
  const rgb = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)).join(",");
  function apply() {
    const c = { ...DEF, ...cfg.c }, st = document.documentElement.style;
    st.setProperty("--cy", c.accent); st.setProperty("--bg", c.bg); ACC = rgb(c.accent);
    COL = { idle: ACC, speaking: ACC, thinking: rgb(c.think), listening: rgb(c.listen) };
    for (const k in rows) rows[k].hidden = cfg.hidden.includes(k);
    document.querySelectorAll("#data section").forEach((s) => (s.hidden = [...s.querySelectorAll(".row")].every((r) => r.hidden)));
    localStorage.setItem("hudcfg", JSON.stringify(cfg));
  }
  [["accent", "Couleur principale"], ["listen", "Écoute"], ["think", "Réflexion"], ["bg", "Fond"]].forEach(([k, l]) => {
    const lab = document.createElement("label"), i = document.createElement("input"); i.type = "color"; i.value = { ...DEF, ...cfg.c }[k];
    i.oninput = () => { cfg.c[k] = i.value; apply(); }; lab.append(l, i); $("cfg-colors").append(lab);
  });
  P.forEach(([title, , items]) => {
    const f = document.createElement("fieldset"), lg = document.createElement("legend"); lg.textContent = title; f.append(lg);
    items.forEach(([k, label]) => {
      const lb = document.createElement("label"), cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = !cfg.hidden.includes(k);
      cb.onchange = () => { cfg.hidden = cb.checked ? cfg.hidden.filter((x) => x !== k) : [...cfg.hidden, k]; apply(); }; lb.append(cb, label); f.append(lb);
    });
    $("cfg-items").append(f);
  });
  $("cfg-reset").onclick = () => { localStorage.removeItem("hudcfg"); location.reload(); };
  $("btn-cfg").onclick = () => ($("cfg").hidden = !$("cfg").hidden); $("cfg-close").onclick = () => ($("cfg").hidden = true);
  apply();
  function chart(k, v) {
    const c = cvs[k]; if (!c || !isFinite(v)) return; const hs = hist[k]; hs.push(v); if (hs.length > 60) hs.shift();
    const d = devicePixelRatio || 1, w = (c.width = (c.clientWidth || 240) * d), ht = (c.height = 34 * d), x = c.getContext("2d");
    const mx = MAXV[k] || Math.max(...hs, 1) * 1.1, step = w / 59, px = (i) => w - (hs.length - 1 - i) * step, py = (y) => ht - (y / mx) * (ht - 4) - 2;
    x.beginPath(); hs.forEach((y, i) => (i ? x.lineTo(px(i), py(y)) : x.moveTo(px(i), py(y))));
    x.strokeStyle = `rgb(${ACC})`; x.lineWidth = 1.5 * d; x.stroke();
    x.lineTo(w, ht); x.lineTo(px(0), ht); x.closePath(); x.fillStyle = `rgba(${ACC},.18)`; x.fill();
  }
  const set = (k, v) => { if (els[k]) els[k].textContent = v; };
  const meter = (k, p, warnAt = 85) => { const b = bars[k]; if (!b) return; p = Math.max(0, Math.min(100, p)); b.firstChild.style.width = p + "%"; b.classList.toggle("warn", p >= warnAt); };
  const B = (n) => (n == null ? "—" : n >= 2 ** 30 ? (n / 2 ** 30).toFixed(1) + " Go" : (n / 2 ** 20).toFixed(0) + " Mo");
  const RATE = (n) => (n >= 2 ** 20 ? (n / 2 ** 20).toFixed(1) + " Mo/s" : (n / 1024).toFixed(0) + " Ko/s");
  const DUR = (s) => { s = Math.floor(s); const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60); return (d ? d + " j " : "") + (h || d ? h + " h " : "") + m + " min"; };

  function tick() {
    const n = new Date();
    set("clock", n.toLocaleTimeString("fr-FR")); set("date", n.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
    set("session", DUR((Date.now() - t0) / 1000));
  }
  function local() {
    const c = navigator.connection || {}, pm = performance.memory;
    set("net", navigator.onLine ? "En ligne" : "Hors ligne"); set("ctype", c.effectiveType || "non exposé");
    set("down", c.downlink != null ? c.downlink + " Mb/s" : "non exposé"); set("rtt", c.rtt != null ? c.rtt + " ms" : "non exposé"); set("save", c.saveData ? "Activée" : "Non");
    set("cores", navigator.hardwareConcurrency || "—"); set("devmem", navigator.deviceMemory ? "≥ " + navigator.deviceMemory + " Go (plafonné)" : "non exposé");
    if (pm) { set("heap", B(pm.usedJSHeapSize) + " / " + B(pm.jsHeapSizeLimit)); meter("heap", (pm.usedJSHeapSize / pm.jsHeapSizeLimit) * 100); } else set("heap", "non exposé");
    navigator.storage?.estimate?.().then((e) => { set("store", B(e.usage) + " / " + B(e.quota)); meter("store", (e.usage / e.quota) * 100); });
    set("screen", `${screen.width}×${screen.height} · ×${devicePixelRatio}`); set("plat", navigator.userAgentData?.platform || navigator.platform || "—");
    set("lang", navigator.language + " · " + Intl.DateTimeFormat().resolvedOptions().timeZone);
  }
  async function ping() {
    const a = performance.now();
    try { await fetch(CONFIG.SUPABASE_URL + "/auth/v1/health", { headers: { apikey: CONFIG.SUPABASE_ANON_KEY }, cache: "no-store" }); const ms = Math.round(performance.now() - a); set("ping", ms + " ms"); chart("ping", ms); }
    catch { set("ping", "échec"); }
  }
  navigator.getBattery ? navigator.getBattery().then((b) => { const u = () => { set("batt", Math.round(b.level * 100) + " %" + (b.charging ? " (en charge)" : "")); meter("batt", 100 - b.level * 100); }; u(); b.onlevelchange = b.onchargingchange = u; }) : set("batt", "non exposé");

  /* Stats réelles du PC : natives (Rust/Tauri) ou via l'agent Python */
  const TAURI = window.__TAURI__ && window.__TAURI__.core, AGENT = CONFIG.AGENT_URL || "http://127.0.0.1:8765";
  if (!TAURI) { els.a_state.classList.add("link"); els.a_state.onclick = () => { const t = prompt("Jeton de l'agent (affiché au lancement du script)"); if (t) { localStorage.setItem("agentToken", t.trim()); agent(); } }; }
  async function agent() {
    try {
      let s;
      if (TAURI) s = await TAURI.invoke("stats");
      else {
        const r = await fetch(AGENT + "/stats", { headers: { "X-Token": localStorage.getItem("agentToken") || "" }, cache: "no-store" });
        if (r.status === 401) { set("a_state", "jeton invalide : cliquer"); return; }
        s = await r.json();
      }
      set("a_state", TAURI ? "natif (Rust)" : "agent Python");
      set("a_cpu", s.cpu.toFixed(0) + " % · " + s.cores + " cœurs"); meter("a_cpu", s.cpu); chart("a_cpu", s.cpu);
      set("a_ram", B(s.ram_used) + " / " + B(s.ram_total)); meter("a_ram", s.ram_pct); chart("a_ram", s.ram_pct);
      set("a_swap", B(s.swap_used) + " / " + B(s.swap_total)); meter("a_swap", s.swap_pct);
      set("a_disk", B(s.disk_used) + " / " + B(s.disk_total)); meter("a_disk", s.disk_pct, 90);
      set("a_up", RATE(s.up)); set("a_down", RATE(s.down)); chart("a_down", s.down / 1024); set("a_uptime", DUR(s.uptime));
      set("a_top", s.top.map((p) => p[0] + " " + B(p[1])).join("\n"));
    } catch { set("a_state", localStorage.getItem("agentToken") ? "non détecté (agent éteint ?)" : "non lié : cliquer ici"); }
  }

  tick(); local(); ping(); agent();
  setInterval(tick, 1000); setInterval(local, 5000); setInterval(ping, 15000); setInterval(() => !document.hidden && agent(), 3000);
  addEventListener("online", local); addEventListener("offline", local);

  return {
    set,
    mic,
    kick: (v = 1) => { kickE = Math.max(kickE, v); },
    setState(s) { state = s; $("orb-label").textContent = LABEL[s]; document.body.dataset.state = s; },
    reply(o) {
      set("prov", o.provider); set("ttft", (o.ttft / 1000).toFixed(1) + " s");
      const tps = Math.round(((o.chars / 4) / Math.max(o.ms, 1)) * 1000); set("tps", "≈ " + tps + " tokens/s"); chart("tps", tps); set("ctx", "≈ " + Math.round(o.ctx / 4) + " tokens"); set("msgs", o.msgs);
    },
  };
})();
