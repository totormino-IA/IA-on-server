"use strict";
/* Noyau holographique central + panneaux de données. Exposé via window.HUD. Réglages de rendu : window.GFX (fx.js). */
const HUD = (() => {
  const $ = (id) => document.getElementById(id), cv = $("orb"), g = cv.getContext("2d"), TAU = Math.PI * 2;
  let COL = {}, ACC = "79,216,255";
  const LABEL = { idle: "En veille", listening: "Je vous écoute", thinking: "Analyse en cours", speaking: "Je réponds" };
  let state = "idle", energy = 0, kickE = 0, level = 0, W = 0, H = 0, D = 1, an = null, stream = null, ac = null, buf = null;
  const t0 = Date.now();

  /* ---------- Noyau ---------- */
  function resize() {
    const r = cv.getBoundingClientRect(); D = Math.min(devicePixelRatio || 1, GFX.cur.res);
    const w = Math.round(r.width * D), h = Math.round(r.height * D);
    if (w !== W || h !== H) { W = cv.width = w; H = cv.height = h; }
  }
  new ResizeObserver(resize).observe(cv);

  // Sphère géodésique : icosaèdre subdivisé (42 sommets en mode léger, 162 en mode détaillé)
  function icosphere(n) {
    const t = (1 + Math.sqrt(5)) / 2, unit = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
    const V = [[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].map(unit);
    let F = [[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
    for (let s = 0; s < n; s++) {
      const mid = new Map(), half = (a, b) => {
        const k = a < b ? a + "_" + b : b + "_" + a;
        if (!mid.has(k)) { mid.set(k, V.length); V.push(unit([V[a][0] + V[b][0], V[a][1] + V[b][1], V[a][2] + V[b][2]])); }
        return mid.get(k);
      };
      F = F.flatMap(([a, b, c]) => { const ab = half(a, b), bc = half(b, c), ca = half(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
    }
    const E = new Map();
    for (const f of F) for (let i = 0; i < 3; i++) { const a = f[i], b = f[(i + 1) % 3]; E.set(a < b ? a + "_" + b : b + "_" + a, [a, b]); }
    return { V, E: [...E.values()], P: new Float32Array(V.length * 3) };
  }
  let mesh = null, detail = 0, dust = [], bits = [], rip = [], lastRip = 0, yaw = 0, turn = 0, cur = [79, 216, 255];
  function rebuild() {
    const d = GFX.cur.core ? 2 : 1; if (d !== detail) { detail = d; mesh = icosphere(d); }
    const n = Math.round(90 * GFX.cur.density);
    if (dust.length !== n) dust = Array.from({ length: n }, () => ({ a: Math.random() * TAU, lat: Math.acos(2 * Math.random() - 1), r: 1.15 + Math.random() * 0.8, sp: 0.1 + Math.random() * 0.45, s: 0.7 + Math.random() * 1.6 }));
    if (!GFX.cur.sparks) { bits = []; rip = []; }
    resize();
  }
  GFX.watch(rebuild); rebuild();

  const arc = (x, y, r, a, b) => { g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
  function frame(ms, dt) {
    if (!W || !H || !cv.offsetParent) return;
    GFX.frame();
    const F = GFX.cur, t = ms / 1000, k = dt / 16.7, cx = W / 2, cy = H / 2, S = Math.min(W, H) / 2, R = S * 0.42;
    const think = state === "thinking", listen = state === "listening", speak = state === "speaking", ptr = GFX.ptr;
    const tc = (COL[state] || ACC).split(",").map(Number); for (let i = 0; i < 3; i++) cur[i] += (tc[i] - cur[i]) * Math.min(1, 0.08 * k);   // fondu entre les états
    const c = cur.map(Math.round).join(","), col = (a) => `rgba(${c},${a})`;
    if (an) { an.getByteFrequencyData(buf); level = Math.min(1, buf.reduce((a, b) => a + b, 0) / buf.length / 90); }
    else if (listen) level = 0.3 + 0.12 * Math.sin(t * 5);
    kickE *= Math.pow(0.93, k);
    const target = listen ? level : speak ? 0.2 + kickE * 0.8 : think ? 0.45 : 0.07 + 0.04 * Math.sin(t * 1.4);
    energy += (target - energy) * Math.min(1, 0.18 * k);
    const spin = think ? 2.6 : speak ? 1.4 : listen ? 1.1 : 0.5;
    turn += (dt / 1000) * spin * 0.3; yaw += (dt / 1000) * (0.2 + spin * 0.22);
    // signal d'un « spectre » : micro réel si disponible, sinon onde simulée qui suit la voix
    const sig = (i) => (an ? buf[2 + (i % 60)] / 255 : energy * (0.5 + 0.5 * Math.sin(i * 1.7 + t * 9) * Math.cos(i * 0.6 - t * 5)));

    g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, W, H); g.globalCompositeOperation = "lighter";
    g.lineCap = "butt";

    // halo
    const hr = F.glow ? S : R * 1.3, halo = g.createRadialGradient(cx, cy, 0, cx, cy, hr);
    halo.addColorStop(0, col(0.24 + energy * 0.3)); halo.addColorStop(0.45, col(0.07 + energy * 0.1)); halo.addColorStop(1, col(0));
    g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, hr, 0, TAU); g.fill();

    // lignes de visée et oscilloscopes latéraux (écrans larges)
    const side = W / 2 - S * 1.06;
    if (side > S * 0.3) {
      for (const dir of [-1, 1]) {
        const x0 = cx + dir * S * 1.06, x1 = dir < 0 ? 4 * D : W - 4 * D;
        g.lineWidth = D; g.strokeStyle = col(0.18); g.beginPath(); g.moveTo(x0, cy); g.lineTo(x1, cy);
        for (let i = 1; i < 12; i++) { const x = x0 + ((x1 - x0) * i) / 12, l = (i % 4 ? 3 : 7) * D; g.moveTo(x, cy - l); g.lineTo(x, cy + l); }
        g.stroke();
        if (!F.wave) continue;
        for (const [amp, al, ph] of [[1, 0.75, 0], [0.55, 0.3, 2]]) {
          g.strokeStyle = col(al); g.lineWidth = 1.4 * D; g.beginPath();
          for (let i = 0; i <= 56; i++) {
            const u = i / 56, env = Math.sin(u * Math.PI), y = cy + Math.sin(u * 26 - t * 6 * dir + ph) * Math.sin(u * 9 + t * 2) * env * S * (0.04 + energy * 0.42) * amp;
            const x = x0 + (x1 - x0) * u; if (i) g.lineTo(x, y); else g.moveTo(x, y);
          }
          g.stroke();
        }
      }
    }

    // couronne graduée + repères
    g.lineWidth = D; g.strokeStyle = col(0.45); g.beginPath();
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * TAU + turn * 0.25, r1 = S * 0.905, r2 = r1 + S * (i % 10 ? 0.025 : 0.06), x = Math.cos(a), y = Math.sin(a);
      g.moveTo(cx + x * r1, cy + y * r1); g.lineTo(cx + x * r2, cy + y * r2);
    }
    g.stroke();
    g.lineWidth = 2 * D; g.strokeStyle = col(0.75);
    for (let i = 0; i < 4; i++) { const a = -turn * 0.4 + (i * TAU) / 4; arc(cx, cy, S * 0.975, a, a + 0.55); }
    g.fillStyle = col(0.95);
    for (let i = 0; i < 3; i++) {   // triangles qui pointent vers le centre
      const a = turn * 0.7 + (i * TAU) / 3, p = (r, o) => [cx + Math.cos(a + o) * r, cy + Math.sin(a + o) * r];
      g.beginPath(); g.moveTo(...p(S * 0.83, 0)); g.lineTo(...p(S * 0.885, 0.04)); g.lineTo(...p(S * 0.885, -0.04)); g.fill();
    }
    // anneau segmenté épais + anneau pointillé
    g.lineWidth = S * 0.045; g.strokeStyle = col(0.2 + energy * 0.2);
    for (let i = 0; i < 3; i++) { const a = -turn + (i * TAU) / 3; arc(cx, cy, S * 0.8, a, a + 1.25); }
    g.lineWidth = D; g.strokeStyle = col(0.85);
    for (let i = 0; i < 3; i++) { const a = -turn + (i * TAU) / 3; arc(cx, cy, S * 0.829, a, a + 1.25); }
    g.setLineDash([2 * D, 5 * D]); g.strokeStyle = col(0.55); g.lineWidth = 3 * D; arc(cx, cy, S * 0.745, turn * 1.6, turn * 1.6 + TAU); g.setLineDash([]);

    // spectre radial
    const ring = S * 0.57;
    if (F.wave) {
      const bars = F.core ? 90 : 56; g.lineWidth = Math.max(D, S * 0.011); g.strokeStyle = col(0.8); g.beginPath();
      for (let i = 0; i < bars; i++) {
        const a = (i / bars) * TAU - turn * 0.5, len = S * (0.008 + sig(i < bars / 2 ? i : bars - i) * 0.15), x = Math.cos(a), y = Math.sin(a);
        g.moveTo(cx + x * ring, cy + y * ring); g.lineTo(cx + x * (ring + len), cy + y * (ring + len));
      }
      g.stroke();
    }
    g.lineWidth = D; g.strokeStyle = col(0.35); arc(cx, cy, S * 0.55, 0, TAU);
    g.lineWidth = 3 * D; g.strokeStyle = col(0.9);
    for (let i = 0; i < 2; i++) { const a = turn * 2.2 + i * Math.PI; arc(cx, cy, S * 0.55, a, a + 0.5 + energy); }

    // cœur lumineux
    const rc = R * (0.3 + energy * 0.2), core = g.createRadialGradient(cx, cy, 0, cx, cy, rc * 1.8);
    core.addColorStop(0, `rgba(255,255,255,${0.75 + energy * 0.25})`); core.addColorStop(0.3, col(0.6 + energy * 0.3)); core.addColorStop(1, col(0));
    g.fillStyle = core; g.beginPath(); g.arc(cx, cy, rc * 1.8, 0, TAU); g.fill();

    // sphère filaire 3D, déformée par la voix
    const { V, E, P } = mesh, rx = -0.35 + ptr.y * 0.45, ry = yaw + ptr.x * 0.7;
    const sy = Math.sin(ry), cyw = Math.cos(ry), sp = Math.sin(rx), cp = Math.cos(rx), rs = R * (1 + energy * 0.08);
    for (let i = 0; i < V.length; i++) {
      const [x, y, z] = V[i];
      const amp = 1 + energy * 0.17 * Math.sin(x * 4 + t * 7) * Math.sin(y * 5 - t * 5 + z * 3) + (an ? sig(i) * 0.16 : 0) + 0.012 * Math.sin(t * 2 + i);
      const x1 = x * cyw + z * sy, z1 = z * cyw - x * sy, y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp, q = (rs * amp) / (1 - z2 * 0.22);
      P[i * 3] = cx + x1 * q; P[i * 3 + 1] = cy + y2 * q; P[i * 3 + 2] = z2;
    }
    const layers = [new Path2D(), new Path2D(), new Path2D(), new Path2D()], scanY = think ? Math.sin(t * 2.6) : 9;
    for (const [a, b] of E) {
      const z = (P[a * 3 + 2] + P[b * 3 + 2]) / 2, hit = Math.abs((V[a][1] + V[b][1]) / 2 - scanY) < 0.13;
      const path = layers[hit ? 3 : z < -0.25 ? 0 : z < 0.3 ? 1 : 2];
      path.moveTo(P[a * 3], P[a * 3 + 1]); path.lineTo(P[b * 3], P[b * 3 + 1]);
    }
    g.lineWidth = D * 0.9;
    [0.1, 0.24, 0.55, 1].forEach((al, i) => { g.strokeStyle = i === 3 ? "rgba(255,255,255,.9)" : col(Math.min(1, al + energy * 0.2)); g.stroke(layers[i]); });
    g.fillStyle = col(0.95); const ds = 2.2 * D;
    for (let i = 0; i < V.length; i++) if (P[i * 3 + 2] > 0.1) g.fillRect(P[i * 3] - ds / 2, P[i * 3 + 1] - ds / 2, ds, ds);

    // satellites sur orbites inclinées
    if (F.sparks) for (let i = 0; i < 3; i++) {
      const rr = S * (0.62 + i * 0.07), tilt = i * 1.05 + turn * (i % 2 ? -0.35 : 0.25), flat = 0.26 + 0.14 * Math.sin(t * 0.5 + i * 2), a = turn * (3 + i) * (i % 2 ? -1 : 1);
      g.lineWidth = D; g.strokeStyle = col(0.22); g.beginPath(); g.ellipse(cx, cy, rr, rr * flat, tilt, 0, TAU); g.stroke();
      const ex = Math.cos(a) * rr, ey = Math.sin(a) * rr * flat;
      g.fillStyle = "rgba(255,255,255,.95)"; g.beginPath(); g.arc(cx + ex * Math.cos(tilt) - ey * Math.sin(tilt), cy + ex * Math.sin(tilt) + ey * Math.cos(tilt), 2.4 * D, 0, TAU); g.fill();
    }

    // poussière en orbite (deux passes : arrière pâle, avant vif)
    const near = [], far = new Path2D();
    for (const p of dust) {
      const a = p.a + yaw * p.sp * 1.6, rr = p.r * R * (1 + energy * 0.15), x = Math.sin(p.lat) * Math.cos(a), z = Math.sin(p.lat) * Math.sin(a), y = Math.cos(p.lat);
      const px = cx + x * rr, py = cy + (y * 0.9 - z * 0.42) * rr, s = p.s * D;
      if (z > 0) near.push([px, py, s * (1 + z * 0.7)]); else far.rect(px, py, s, s);
    }
    g.fillStyle = col(0.25); g.fill(far); g.fillStyle = col(0.75); for (const [px, py, s] of near) g.fillRect(px, py, s, s);

    // étincelles : jaillissent quand Jarvis parle ou écoute, aspirées quand il réfléchit ; ondes de choc à chaque mot
    if (F.sparks) {
      const max = 220 * F.density, rate = (state === "idle" ? 0.05 : think ? 1.4 : 0.3 + energy * 3) * k * F.density;
      for (let n = rate; n > 0; n--) if (Math.random() < n && bits.length < max) {
        const a = Math.random() * TAU, v = R * (0.008 + Math.random() * 0.016) * (1 + energy * 2), r0 = think ? S * (0.85 + Math.random() * 0.2) : R * 0.9, dir = think ? -0.8 : 1;
        bits.push({ x: cx + Math.cos(a) * r0, y: cy + Math.sin(a) * r0, vx: Math.cos(a) * v * dir, vy: Math.sin(a) * v * dir, life: 1 });
      }
      const trail = new Path2D();
      bits = bits.filter((q) => {
        q.life -= 0.02 * k; q.x += q.vx * k; q.y += q.vy * k;
        if (q.life <= 0 || (think && Math.hypot(q.x - cx, q.y - cy) < R * 0.4)) return false;
        trail.moveTo(q.x - q.vx * 3, q.y - q.vy * 3); trail.lineTo(q.x, q.y); return true;
      });
      g.lineWidth = 1.5 * D; g.lineCap = "round"; g.strokeStyle = col(0.8); g.stroke(trail); g.lineCap = "butt";
      if (kickE > 0.5 && ms - lastRip > 260 && rip.length < 4) { rip.push({ r: R, a: 0.75 }); lastRip = ms; }
      g.lineWidth = 2 * D;
      rip = rip.filter((q) => { q.r += S * 0.013 * k; q.a *= Math.pow(0.95, k); g.strokeStyle = col(q.a); arc(cx, cy, q.r, 0, TAU); return q.a > 0.04 && q.r < S; });
    }
    if (think) {   // balayage radar
      for (let i = 0; i < 10; i++) { const a = t * 3.6 - i * 0.09; g.lineWidth = 3 * D; g.strokeStyle = col((1 - i / 10) * 0.9); arc(cx, cy, S * 0.69, a, a + 0.1); }
    }
    if (listen) {  // crochets de verrouillage
      const d = S * (0.66 - energy * 0.12), l = S * 0.14; g.lineWidth = 2.5 * D; g.strokeStyle = col(1); g.beginPath();
      for (const [sx, sy2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(cx + sx * d, cy + sy2 * (d - l)); g.lineTo(cx + sx * d, cy + sy2 * d); g.lineTo(cx + sx * (d - l), cy + sy2 * d); }
      g.stroke();
    }
  }
  // Au repos, 30 images/s suffisent : économise la batterie
  GFX.loop(frame, () => (document.body.classList.contains("modal") ? 15 : state === "idle" && energy < 0.12 ? 30 : 60));

  async function mic(on) {
    if (!on) { stream && stream.getTracks().forEach((x) => x.stop()); ac && ac.close().catch(() => {}); stream = ac = an = null; level = 0; return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true }); ac = new AudioContext(); an = ac.createAnalyser(); an.fftSize = 256;
      ac.createMediaStreamSource(stream).connect(an); buf = new Uint8Array(an.frequencyBinCount);
    } catch { an = null; }
  }

  /* ---------- Panneaux (2 = graphique, 1 = jauge, 3 = les deux) ---------- */
  const P = [
    ["Heure", "l", "CHR", [["clock", "Heure"], ["date", "Date"], ["session", "Session"]]],
    ["Jarvis", "l", "IA", [["prov", "Fournisseur IA"], ["ttft", "Premier mot"], ["tps", "Vitesse", 2], ["ctx", "Contexte"], ["msgs", "Messages"], ["convs", "Conversations"], ["mem", "Souvenirs"]]],
    ["Réseau", "l", "NET", [["net", "État"], ["ctype", "Connexion"], ["down", "Débit estimé"], ["rtt", "Latence navigateur"], ["ping", "Latence Supabase", 2], ["save", "Éco. de données"]]],
    ["Journal", "l", "LOG", [["log", "Événements"]]],
    ["Appareil", "r", "DEV", [["cores", "Cœurs CPU"], ["devmem", "RAM (indicative)"], ["heap", "Mémoire du site", 1], ["store", "Stockage de l'app", 1], ["batt", "Batterie", 1], ["screen", "Écran"], ["plat", "Système"], ["lang", "Langue"]]],
    ["Ton PC", "r", "SYS", [["a_state", "Source"], ["a_cpu", "Processeur", 3], ["a_ram", "RAM", 3], ["a_swap", "Swap", 1], ["a_disk", "Disque", 1], ["a_up", "Envoi"], ["a_down", "Réception", 2], ["a_uptime", "Allumé depuis"], ["a_top", "Gros processus"]]],
  ];
  const els = {}, rows = {}, bars = {}, cvs = {}, hist = {}, MAXV = { a_cpu: 100, a_ram: 100 };
  const DEF = { accent: "#4fd8ff", think: "#ffbe5a", listen: "#6effbe", bg: "#02070d" };
  const THEMES = [["Réacteur", DEF], ["Or et rouge", { accent: "#ffc352", think: "#ff6a4d", listen: "#ffe9a8", bg: "#0c0303" }],
    ["Émeraude", { accent: "#45f5a5", think: "#e8e36a", listen: "#9ffcff", bg: "#020b07" }], ["Spectre", { accent: "#b199ff", think: "#ff9ad5", listen: "#8ff0ff", bg: "#07040f" }],
    ["Alerte", { accent: "#ff6464", think: "#ffb347", listen: "#ffd0d0", bg: "#0d0204" }], ["Arctique", { accent: "#d4ecff", think: "#8fc7ff", listen: "#9dffe0", bg: "#05090f" }]];
  let cfg = { hidden: [], c: {} }; try { Object.assign(cfg, JSON.parse(localStorage.getItem("hudcfg") || "{}")); } catch {}
  let order = 0;
  P.forEach(([title, col, code, items]) => {
    const s = document.createElement("section"), hh = document.createElement("h3"); hh.textContent = title; hh.dataset.code = code; s.append(hh);
    s.style.setProperty("--i", order++);
    items.forEach(([k, label, f = 0]) => {
      const r = document.createElement("div"), a = document.createElement("span"), v = document.createElement("span");
      r.className = "row r-" + k; a.textContent = label; v.textContent = "—"; v.className = "v"; r.append(a, v); els[k] = v; rows[k] = r;
      if (f & 1) { const bb = document.createElement("div"), i = document.createElement("i"); bb.className = "bar"; bb.append(i); bars[k] = bb; r.append(bb); }
      if (f & 2) { const c = document.createElement("canvas"); c.className = "spark"; c.hidden = true; cvs[k] = c; hist[k] = []; r.append(c); }
      s.append(r);
    });
    $(col === "l" ? "dl" : "dr").append(s);
  });
  const rgb = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)).join(",");
  const inputs = {}, checks = {};
  function apply() {
    const c = { ...DEF, ...cfg.c }, st = document.documentElement.style;
    ACC = rgb(c.accent);
    COL = { idle: ACC, speaking: ACC, thinking: rgb(c.think), listening: rgb(c.listen) };
    st.setProperty("--cy", c.accent); st.setProperty("--bg", c.bg); st.setProperty("--rgb", ACC);
    st.setProperty("--think-rgb", COL.thinking); st.setProperty("--listen-rgb", COL.listening);
    document.querySelector('meta[name="theme-color"]').content = c.bg;
    GFX.color(ACC);
    for (const k in rows) rows[k].hidden = cfg.hidden.includes(k);
    for (const k in inputs) inputs[k].value = c[k];
    for (const k in checks) checks[k].checked = !cfg.hidden.includes(k);
    document.querySelectorAll("#data section").forEach((s) => (s.hidden = [...s.querySelectorAll(".row")].every((r) => r.hidden)));
    localStorage.setItem("hudcfg", JSON.stringify(cfg));
  }
  const themes = document.createElement("div"); themes.className = "themes";
  for (const [name, t] of THEMES) {
    const b = document.createElement("button"); b.type = "button"; b.className = "ghost"; b.textContent = name; b.style.setProperty("--sw", t.accent);
    b.onclick = () => { cfg.c = { ...t }; apply(); };
    themes.append(b);
  }
  $("cfg-colors").append(themes);
  [["accent", "Couleur principale"], ["listen", "Écoute"], ["think", "Réflexion"], ["bg", "Fond"]].forEach(([k, l]) => {
    const lab = document.createElement("label"), i = document.createElement("input"); i.type = "color"; inputs[k] = i;
    i.oninput = () => { cfg.c[k] = i.value; apply(); }; lab.append(l, i); $("cfg-colors").append(lab);
  });
  P.forEach(([title, , , items]) => {
    const f = document.createElement("fieldset"), lg = document.createElement("legend"); lg.textContent = title; f.append(lg);
    items.forEach(([k, label]) => {
      const lb = document.createElement("label"), cb = document.createElement("input"), t = document.createElement("span"); cb.type = "checkbox"; checks[k] = cb; t.textContent = label;
      cb.onchange = () => { cfg.hidden = cb.checked ? cfg.hidden.filter((x) => x !== k) : [...cfg.hidden, k]; apply(); }; lb.append(cb, t); f.append(lb);
    });
    $("cfg-items").append(f);
  });
  $("cfg-reset").onclick = () => { cfg = { hidden: [], c: {} }; apply(); };
  $("btn-cfg").onclick = () => ($("cfg").hidden = !$("cfg").hidden); $("cfg-close").onclick = () => ($("cfg").hidden = true);
  apply();
  function chart(k, v) {
    const c = cvs[k]; if (!c || !isFinite(v)) return; const hs = hist[k]; hs.push(v); if (hs.length > 60) hs.shift();
    if (hs.length < 2) return;   // pas de courbe (ni de vide réservé) avant deux mesures
    c.hidden = false; if (!c.clientWidth) return;
    const d = Math.min(devicePixelRatio || 1, 2), w = (c.width = c.clientWidth * d), ht = (c.height = 34 * d), x = c.getContext("2d");
    const mx = MAXV[k] || Math.max(...hs, 1) * 1.1, step = w / 59, px = (i) => w - 3 * d - (hs.length - 1 - i) * step, py = (y) => ht - (y / mx) * (ht - 6) - 3;
    x.fillStyle = `rgba(${ACC},.12)`; for (let i = 0; i < 4; i++) x.fillRect(0, (ht / 4) * i, w, 1);
    x.beginPath(); hs.forEach((y, i) => (i ? x.lineTo(px(i), py(y)) : x.moveTo(px(i), py(y))));
    x.strokeStyle = `rgb(${ACC})`; x.lineWidth = 1.5 * d; x.stroke();
    x.lineTo(px(hs.length - 1), ht); x.lineTo(px(0), ht); x.closePath(); x.fillStyle = `rgba(${ACC},.18)`; x.fill();
    x.fillStyle = "#fff"; x.fillRect(px(hs.length - 1) - 2 * d, py(v) - 2 * d, 4 * d, 4 * d);
  }
  const set = (k, v) => { if (els[k]) els[k].textContent = v; if (k === "prov") $("co-prov").textContent = v; if (k === "ping") $("co-ping").textContent = v; };
  const meter = (k, p, warnAt = 85) => { const b = bars[k]; if (!b) return; p = Math.max(0, Math.min(100, p)); b.firstChild.style.width = p + "%"; b.classList.toggle("warn", p >= warnAt); };
  const B = (n) => (n == null ? "—" : n >= 2 ** 30 ? (n / 2 ** 30).toFixed(1) + " Go" : (n / 2 ** 20).toFixed(0) + " Mo");
  const RATE = (n) => (n >= 2 ** 20 ? (n / 2 ** 20).toFixed(1) + " Mo/s" : (n / 1024).toFixed(0) + " Ko/s");
  const DUR = (s) => { s = Math.floor(s); const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60); return (d ? d + " j " : "") + (h || d ? h + " h " : "") + m + " min"; };

  const events = [];
  function addLog(text) {
    events.unshift(new Date().toLocaleTimeString("fr-FR") + "  " + text); events.length = Math.min(events.length, 6);
    set("log", events.join("\n"));
  }
  addLog("Interface initialisée");

  function tick() {
    const n = new Date();
    set("clock", n.toLocaleTimeString("fr-FR")); set("date", n.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
    set("session", DUR((Date.now() - t0) / 1000));
    rows.clock.style.setProperty("--s", n.getSeconds() / 59);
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
  navigator.getBattery ? navigator.getBattery().then((b) => { const u = () => { set("batt", Math.round(b.level * 100) + " %" + (b.charging ? " (en charge)" : "")); meter("batt", 100 - b.level * 100); }; u(); b.addEventListener("levelchange", u); b.addEventListener("chargingchange", u); }) : set("batt", "non exposé");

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
  setInterval(() => { if (!document.hidden) $("co-signal").textContent = Math.round(energy * 100) + " %"; }, 250);
  addEventListener("online", local); addEventListener("offline", local);

  return {
    set,
    mic,
    log: addLog,
    label: () => LABEL[state],
    kick: (v = 1) => { kickE = Math.max(kickE, v); },
    setState(s) {
      if (s !== state) {
        GFX.decode($("orb-label"), LABEL[s]); $("co-state").textContent = LABEL[s];
        if (s === "listening") { GFX.sound("listen"); addLog("Écoute ouverte"); }
        if (s === "thinking") { GFX.sound("send"); addLog("Demande envoyée"); }
      }
      state = s; document.body.dataset.state = s;
    },
    reply(o) {
      set("prov", o.provider); set("ttft", (o.ttft / 1000).toFixed(1) + " s");
      const tps = Math.round(((o.chars / 4) / Math.max(o.ms, 1)) * 1000); set("tps", "≈ " + tps + " tokens/s"); chart("tps", tps); set("ctx", "≈ " + Math.round(o.ctx / 4) + " tokens"); set("msgs", o.msgs);
      GFX.sound("recv"); addLog("Réponse reçue (" + o.provider + ", " + (o.ttft / 1000).toFixed(1) + " s)");
    },
  };
})();
window.HUD = HUD;   // visible par fx.js (une « const » globale n'est pas une propriété de window)
