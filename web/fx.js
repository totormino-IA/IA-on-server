"use strict";
/* Effets visuels et sonores + réglages graphiques. Un seul moteur d'animation (GFX.loop), partagé avec hud.js.
   Chargé avant hud.js. Ne touche à aucune logique de l'app : il observe la page et ajoute des effets. */
window.GFX = (() => {
  const $ = (id) => document.getElementById(id), body = document.body, TAU = Math.PI * 2;
  const mm = (q) => matchMedia(q).matches;
  const RM = mm("(prefers-reduced-motion: reduce)"), TOUCH = mm("(pointer: coarse)"), FINE = mm("(hover: hover) and (pointer: fine)");
  const el = (tag, id, cls) => { const e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; return e; };

  /* ---------- Réglages ---------- */
  const FLAGS = [
    ["bg", "Réseau de particules", "Arrière-plan"], ["floor", "Sol holographique", "Arrière-plan"], ["scan", "Balayage et lignes d'écran", "Arrière-plan"],
    ["core", "Sphère 3D détaillée", "Noyau central"], ["sparks", "Étincelles, ondes et satellites", "Noyau central"], ["wave", "Spectre et oscilloscope", "Noyau central"],
    ["glow", "Halos lumineux", "Interface"], ["anim", "Animations", "Interface"], ["text", "Décodage du texte", "Interface"], ["boot", "Séquence de démarrage", "Interface"], ["blur", "Verre dépoli (gourmand)", "Interface"],
    ["parallax", "Parallaxe", "Interaction"], ["reticle", "Viseur de souris", "Interaction", FINE], ["ripple", "Ondes au clic ou au toucher", "Interaction"],
    ["sound", "Sons d'interface", "Retour"], ["haptic", "Vibrations", "Retour", TOUCH && !!navigator.vibrate], ["meter", "Compteur d'images par seconde", "Retour"],
  ];
  const PERSO = ["sound", "haptic", "meter"];   // goûts personnels : indépendants du niveau de qualité
  const set_ = (s) => Object.fromEntries(FLAGS.filter((f) => !PERSO.includes(f[0])).map((f) => [f[0], s.split(" ").includes(f[0])]));
  const PRESETS = {
    ultra: { ...set_("bg floor scan core sparks wave glow anim text boot blur parallax reticle ripple"), density: 1.4, maxfps: 60, res: 2 },
    high: { ...set_("bg floor scan core sparks wave glow anim text boot parallax reticle ripple"), density: 1, maxfps: 60, res: 1.5 },
    medium: { ...set_("bg scan sparks wave glow anim text boot ripple"), density: 0.6, maxfps: 30, res: 1.25 },
    eco: { ...set_("wave"), density: 0.3, maxfps: 24, res: 1 },
  };
  const NAMES = { auto: "Auto", ultra: "Ultra", high: "Élevé", medium: "Moyen", eco: "Éco", custom: "Personnalisé" };
  const LEVELS = ["eco", "medium", "high"];
  const startLevel = () => {
    if (RM) return 0;
    const strong = (navigator.deviceMemory || 8) > 4 && (navigator.hardwareConcurrency || 8) > 4;
    return strong ? 2 : 1;
  };
  let saved = {}; try { saved = JSON.parse(localStorage.getItem("gfx")) || {}; } catch {}
  let autoLv = startLevel(), lowBatt = false, cur = {}, color = "79,216,255";
  const preset = () => saved.preset || "auto";
  const level = () => (lowBatt ? "eco" : LEVELS[autoLv]);
  const watchers = [], subs = [], ptr = { x: 0, y: 0, cx: -1e4, cy: -1e4 };
  const persist = () => { try { localStorage.setItem("gfx", JSON.stringify(saved)); } catch {} };

  function compute() {
    const p = preset();
    cur = p === "custom" && saved.custom ? { ...PRESETS.high, ...saved.custom } : { ...(PRESETS[p] || PRESETS[level()]) };
    cur.sound = saved.sound ?? !TOUCH; cur.haptic = saved.haptic ?? TOUCH; cur.meter = !!saved.meter; cur.vol = saved.vol ?? 0.5;
    if (!FINE) cur.reticle = false;
  }
  function apply() {
    compute();
    for (const [k] of FLAGS) body.classList.toggle("fx-" + k, !!cur[k]);
    meter.hidden = !cur.meter;
    seed(); watchers.forEach((f) => f()); sync(); parallax();
  }

  /* ---------- Moteur : une seule boucle, chaque dessin a sa cadence max ---------- */
  let lastRaf = 0, samples = [], settle = performance.now() + 4000, frames = 0;
  function tick(ms) {
    requestAnimationFrame(tick);
    const dt = ms - lastRaf; lastRaf = ms;
    // Mode auto : si l'appareil peine (médiane sous ~38 images/s), on baisse d'un cran
    if (preset() === "auto" && autoLv > 0 && !lowBatt && ms > settle && dt < 250) {
      samples.push(dt);
      if (samples.length >= 90) { samples.sort((a, b) => a - b); if (samples[45] > 26) { autoLv--; apply(); settle = ms + 4000; } samples = []; }
    }
    for (const s of subs) {
      const step = 1000 / Math.min(s.cap(), cur.maxfps);
      if (ms - s.last >= step - 3) { const d = Math.min(100, ms - s.last); s.last = ms; s.fn(ms, d); }
    }
  }

  /* ---------- Arrière-plan : réseau de points, paquets de données, hexagones ---------- */
  const bg = el("canvas", "bgfx"), x = bg.getContext("2d"), floor = el("div", "floor");
  floor.append(el("i")); bg.setAttribute("aria-hidden", "true");
  body.prepend(bg, floor);
  let W = 0, H = 0, nodes = [], hexes = [], packets = [], cleared = true;
  function seed() {
    W = bg.width = innerWidth; H = bg.height = innerHeight;   // résolution 1:1 : un fond n'a pas besoin de plus
    const n = Math.round(Math.min(100, (W * H) / 14000) * cur.density);
    nodes = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 0.025, vy: (Math.random() - 0.5) * 0.025, s: Math.random() < 0.12 ? 3 : 1.5 }));
    hexes = Array.from({ length: Math.round(7 * cur.density) }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 18 + Math.random() * 55, a: Math.random() * TAU, va: (Math.random() - 0.5) * 0.0004, vy: 0.004 + Math.random() * 0.01 }));
    packets = []; cleared = false;
  }
  function drawBg(ms, dt) {
    if (!cur.bg || document.body.classList.contains("modal")) { if (!cleared && !cur.bg) { x.clearRect(0, 0, W, H); cleared = true; } return; }
    cleared = false; x.clearRect(0, 0, W, H);
    for (const p of nodes) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.x < 0) p.x += W; else if (p.x > W) p.x -= W;
      if (p.y < 0) p.y += H; else if (p.y > H) p.y -= H;
    }
    const L = 125, L2 = L * L, paths = [new Path2D(), new Path2D(), new Path2D()], links = [];
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j], dx = a.x - b.x, dy = a.y - b.y, d = dx * dx + dy * dy;
        if (d < L2) { const p = paths[d < L2 * 0.2 ? 2 : d < L2 * 0.55 ? 1 : 0]; p.moveTo(a.x, a.y); p.lineTo(b.x, b.y); if (links.length < 60) links.push([a, b]); }
      }
      const dx = a.x - ptr.cx, dy = a.y - ptr.cy;
      if (dx * dx + dy * dy < 28000) { paths[2].moveTo(a.x, a.y); paths[2].lineTo(ptr.cx, ptr.cy); }
    }
    x.lineWidth = 1;
    paths.forEach((p, i) => { x.strokeStyle = `rgba(${color},${0.05 + i * 0.07})`; x.stroke(p); });
    x.fillStyle = `rgba(${color},.55)`;
    for (const p of nodes) x.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    if (links.length && packets.length < 7 && Math.random() < 0.08) packets.push({ l: links[(Math.random() * links.length) | 0], t: 0 });
    x.fillStyle = `rgba(${color},.95)`;
    packets = packets.filter((q) => {
      q.t += dt / 900; if (q.t >= 1) return false;
      const [a, b] = q.l; if (Math.abs(a.x - b.x) > L || Math.abs(a.y - b.y) > L) return false;
      x.fillRect(a.x + (b.x - a.x) * q.t - 2, a.y + (b.y - a.y) * q.t - 2, 4, 4); return true;
    });
    x.strokeStyle = `rgba(${color},.11)`; x.beginPath();
    for (const h of hexes) {
      h.a += h.va * dt; h.y -= h.vy * dt; if (h.y < -h.r) h.y = H + h.r;
      for (let k = 0; k <= 6; k++) { const a = h.a + (k * TAU) / 6, px = h.x + Math.cos(a) * h.r, py = h.y + Math.sin(a) * h.r; if (k) x.lineTo(px, py); else x.moveTo(px, py); }
    }
    x.stroke();
  }

  /* ---------- Couches CSS : balayage, viseur, bandeau, compteur ---------- */
  const sweep = el("div", "sweep"), crt = el("div", "crt"), reticle = el("div", "reticle"), offline = el("div", "offline"), flashBox = el("div", "flash"), meter = el("div", "meter");
  reticle.append(el("i")); offline.textContent = "⚠ Liaison réseau perdue";
  for (const e of [sweep, crt, reticle, flashBox]) e.setAttribute("aria-hidden", "true");
  body.append(sweep, crt, reticle, offline, flashBox, meter);
  setInterval(() => { if (cur.meter) meter.textContent = frames + " i/s · " + NAMES[preset() === "auto" ? level() : preset()]; frames = 0; }, 1000);

  /* ---------- Sons synthétisés (aucun fichier) ---------- */
  let ac = null;
  function tone(f0, f1, dur, type = "sine", gain = 1, delay = 0) {
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.0001 + 0.07 * cur.vol * gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const SND = {
    tap: () => tone(2300, 1500, 0.04, "square", 0.2),
    send: () => { tone(600, 1400, 0.09); tone(1400, 2100, 0.07, "sine", 0.5, 0.07); },
    recv: () => { tone(1180, 1180, 0.09, "sine", 0.6); tone(1760, 1760, 0.14, "sine", 0.5, 0.08); },
    listen: () => tone(700, 1300, 0.13, "triangle"),
    unlock: () => [520, 780, 1040, 1560].forEach((f, i) => tone(f, f * 1.02, 0.18, "sine", 0.7, i * 0.07)),
    error: () => { tone(220, 140, 0.2, "sawtooth", 0.5); tone(180, 110, 0.2, "sawtooth", 0.4, 0.12); },
  };
  const sound = (n) => { if (cur.sound && ac && ac.state === "running") try { SND[n](); } catch {} };
  const wakeAudio = () => { if (!cur.sound) return; try { ac ??= new AudioContext(); if (ac.state === "suspended") ac.resume(); } catch {} };
  addEventListener("pointerdown", wakeAudio, { capture: true, passive: true }); addEventListener("keydown", wakeAudio, true);

  /* ---------- Clic / toucher : onde, son, vibration ---------- */
  addEventListener("pointerdown", (e) => {
    if (!cur.ripple) return;
    const r = el("i", "", "ripple"); r.style.left = e.clientX + "px"; r.style.top = e.clientY + "px"; body.append(r); setTimeout(() => r.remove(), 650);
  }, { passive: true });
  addEventListener("click", (e) => {
    if (!e.isTrusted || !e.target.closest?.("button,summary,#orb,#files span,input[type=checkbox]")) return;
    sound("tap"); if (cur.haptic) navigator.vibrate?.(9);
  }, true);

  /* ---------- Viseur et parallaxe ---------- */
  let queued = false;
  function parallax() {
    const on = cur.parallax, mv = (e, k) => { if (e) e.style.translate = on ? `${(-ptr.x * k).toFixed(1)}px ${(-ptr.y * k).toFixed(1)}px` : ""; };
    mv(bg, 14); mv(floor, 24); mv($("dl"), 5); mv($("dr"), 5);
  }
  const move = () => {
    queued = false;
    if (cur.reticle) reticle.style.transform = `translate(${ptr.cx}px,${ptr.cy}px)`;
    parallax();
  };
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(move); } };
  if (FINE) {
    addEventListener("pointermove", (e) => { ptr.cx = e.clientX; ptr.cy = e.clientY; ptr.x = (e.clientX / innerWidth) * 2 - 1; ptr.y = (e.clientY / innerHeight) * 2 - 1; later(); }, { passive: true });
    addEventListener("pointerover", (e) => reticle.classList.toggle("on", !!e.target.closest?.("button,a,input,textarea,select,summary,#orb")), { passive: true });
    document.documentElement.addEventListener("pointerleave", () => { ptr.cx = ptr.cy = -1e4; later(); });
  } else addEventListener("deviceorientation", (e) => {   // téléphone : on penche l'appareil (Android ; iOS demande une permission, on ne la sollicite pas)
    if (e.gamma == null || !cur.parallax) return;
    const k = (v) => Math.max(-1, Math.min(1, v / 30)); ptr.x = k(e.gamma); ptr.y = k(e.beta - 45); later();
  }, { passive: true });

  /* ---------- Texte qui se « décode » ---------- */
  const GLYPH = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&<>=+*";
  function decode(node, text) {
    clearInterval(node._dec);
    if (!cur.text || RM) { node.textContent = text; return; }
    let i = 0;
    node._dec = setInterval(() => {
      const k = Math.ceil((text.length * ++i) / 12);
      node.textContent = text.slice(0, k) + text.slice(k).replace(/\S/g, () => GLYPH[(Math.random() * GLYPH.length) | 0]);
      if (i >= 12) { clearInterval(node._dec); node.textContent = text; }
    }, 30);
  }

  /* ---------- Séquence de démarrage (une fois par session, un toucher la passe) ---------- */
  function boot() {
    let seen = true; try { seen = !!sessionStorage.getItem("booted"); sessionStorage.setItem("booted", "1"); } catch {}
    if (!cur.boot || RM || seen) return;
    const o = el("div", "boot");
    o.innerHTML = '<div class="boot-core"><i></i><i></i><i></i><b>J.A.R.V.I.S.</b></div><ul></ul><div class="boot-bar"><i></i></div><small>Toucher pour passer</small>';
    body.append(o);
    const checks = [["Chiffrement local AES-256", !!window.crypto?.subtle], ["Liaison réseau", navigator.onLine],
      ["Synthèse vocale", "speechSynthesis" in window], ["Microphone", !!navigator.mediaDevices?.getUserMedia], ["Interface holographique", true]];
    const ul = o.querySelector("ul");
    const timers = checks.map(([label, ok], i) => setTimeout(() => {
      const li = el("li", "", ok ? "" : "ko"), a = el("span"), b = el("b"); decode(a, label); b.textContent = ok ? "OK" : "ABSENT"; li.append(a, b); ul.append(li);
    }, 150 + i * 230));
    let done = false;
    const end = () => { if (done) return; done = true; timers.forEach(clearTimeout); o.classList.add("out"); setTimeout(() => o.remove(), 450); };
    o.onclick = end; setTimeout(end, 1900);
  }

  function flash(text) {
    if (!cur.anim) return;
    const b = el("b"); flashBox.replaceChildren(b); decode(b, text);
    flashBox.classList.remove("on"); void flashBox.offsetWidth; flashBox.classList.add("on");
  }
  let alertT = 0;
  function alert_(msg) {
    body.classList.add("alert"); clearTimeout(alertT); decode($("orb-label"), "Anomalie détectée");
    alertT = setTimeout(() => { body.classList.remove("alert"); decode($("orb-label"), window.HUD?.label() || ""); }, 2600);
    sound("error"); window.HUD?.log(msg.slice(0, 60));
  }

  /* ---------- Observation de la page ---------- */
  const log = $("log"), chat = $("chat");
  function decorate() {   // bouton « Copier » sur chaque bloc de code
    for (const pre of log.querySelectorAll("pre:not([data-c])")) {
      pre.dataset.c = "1";
      const src = pre.querySelector("code") || pre.firstChild, b = el("button", "", "copy"); b.type = "button"; b.textContent = "Copier";
      b.onclick = async () => {
        try { await navigator.clipboard.writeText(src?.textContent || ""); b.textContent = "Copié ✓"; } catch { b.textContent = "Impossible"; }
        setTimeout(() => (b.textContent = "Copier"), 1500);
      };
      pre.append(b);
    }
  }
  let decoT = 0;
  new MutationObserver((muts) => {
    chat.classList.toggle("empty", !log.childElementCount);
    for (const m of muts) {
      if (m.target === log) {
        for (const n of m.addedNodes) if (n.classList?.contains("m")) {
          if (n.textContent === "…") n.classList.add("pending");
          if (n.classList.contains("keep") && /^(Erreur|Mémoire inaccessible|Voix «)/.test(n.textContent)) alert_(n.textContent);
        }
        continue;
      }
      const msg = (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest(".m.assistant");
      if (!msg || [...m.addedNodes].some((n) => n.className === "copy") || m.target.parentElement?.className === "copy" || m.target.className === "copy") continue;
      msg.classList.toggle("pending", msg.textContent === "…");   // en attente du premier mot
      msg.classList.add("live"); clearTimeout(msg._live); msg._live = setTimeout(() => msg.classList.remove("live"), 500);
    }
    clearTimeout(decoT); decoT = setTimeout(decorate, 120);
  }).observe(log, { childList: true, subtree: true, characterData: true });
  chat.classList.toggle("empty", !log.childElementCount);

  const statusEl = $("status");
  new MutationObserver(() => { statusEl.classList.remove("chg"); void statusEl.offsetWidth; statusEl.classList.add("chg"); }).observe(statusEl, { childList: true });

  // Écran d'accueil d'une conversation vide
  const hour = new Date().getHours();
  $("hello-title").textContent = (hour >= 18 || hour < 5 ? "Bonsoir" : "Bonjour") + ". Systèmes opérationnels.";
  for (const b of document.querySelectorAll("#hello [data-say]")) b.onclick = () => {
    const i = $("input"); i.value = b.dataset.say; i.dispatchEvent(new Event("input")); i.focus();
  };
  new MutationObserver(() => {
    if ($("app").hidden) return;
    sound("unlock"); flash("ACCÈS AUTORISÉ"); decode($("hello-title"), $("hello-title").textContent); window.HUD?.log("Session déverrouillée");
  }).observe($("app"), { attributes: true, attributeFilter: ["hidden"] });

  const net = () => body.classList.toggle("offline", !navigator.onLine);
  addEventListener("online", () => { net(); window.HUD?.log("Réseau rétabli"); }); addEventListener("offline", () => { net(); alert_("Réseau perdu"); }); net();

  /* ---------- Fenêtres : Échap ferme, fond mis en pause derrière ---------- */
  const modals = ["cfg", "mem", "imp", "gfx"].map($);
  const syncModal = () => body.classList.toggle("modal", modals.some((m) => !m.hidden));
  modals.forEach((m) => new MutationObserver(syncModal).observe(m, { attributes: true, attributeFilter: ["hidden"] }));
  addEventListener("keydown", (e) => { if (e.key === "Escape") modals.forEach((m) => (m.hidden = true)); });

  /* ---------- Panneau « Graphismes » ---------- */
  const boxes = {}, sliders = {}, chips = {}; let info = null;
  function change(k, v) {
    if (PERSO.includes(k)) saved[k] = v;
    else {
      const base = Object.fromEntries(Object.entries(cur).filter(([n]) => !PERSO.includes(n) && n !== "vol"));
      saved.custom = { ...base, [k]: v }; saved.preset = "custom";
    }
    persist(); apply();
  }
  (function build() {
    const root = $("gfx-body"), seg = el("div", "", "seg");
    for (const k of ["auto", "ultra", "high", "medium", "eco"]) {
      const b = el("button", "", "ghost"); b.type = "button"; b.textContent = NAMES[k];
      b.onclick = () => { saved.preset = k; delete saved.custom; autoLv = startLevel(); settle = performance.now() + 4000; samples = []; persist(); apply(); };
      chips[k] = b; seg.append(b);
    }
    info = el("p", "", "hint"); root.append(seg, info);
    const groups = {};
    for (const [k, label, group, dispo = true] of FLAGS) {
      if (!dispo) continue;
      if (!groups[group]) { const f = el("fieldset"), l = el("legend"); l.textContent = group; f.append(l); root.append(f); groups[group] = f; }
      const lb = el("label"), cb = el("input"), t = el("span"); cb.type = "checkbox"; cb.onchange = () => change(k, cb.checked); t.textContent = label; lb.append(cb, t); groups[group].append(lb); boxes[k] = cb;
    }
    const f = el("fieldset"), lg = el("legend"); lg.textContent = "Réglages fins"; f.append(lg);
    for (const [k, label, min, max, step, fmt] of [["density", "Quantité de particules", 0.2, 1.6, 0.1, (v) => Math.round(v * 100) + " %"],
      ["maxfps", "Images par seconde max.", 20, 60, 2, (v) => v + " i/s"], ["res", "Netteté du noyau", 1, 2, 0.25, (v) => "×" + v],
      ["vol", "Volume des sons", 0.1, 1, 0.1, (v) => Math.round(v * 100) + " %"]]) {
      const lb = el("label", "", "range"), t = el("span"), r = el("input"), out = el("output");
      t.textContent = label; r.type = "range"; r.min = min; r.max = max; r.step = step;
      r.oninput = () => { out.textContent = fmt(+r.value); };
      r.onchange = () => { if (k === "vol") { saved.vol = +r.value; persist(); apply(); wakeAudio(); sound("recv"); } else change(k, +r.value); };
      lb.append(t, r, out); f.append(lb); sliders[k] = [r, out, fmt];
    }
    root.append(f);
  })();
  function sync() {
    if (!info) return;
    for (const k in boxes) boxes[k].checked = !!cur[k];
    for (const k in sliders) { const [r, out, fmt] = sliders[k]; r.value = cur[k]; out.textContent = fmt(+cur[k]); }
    for (const k in chips) chips[k].setAttribute("aria-pressed", String(preset() === k));
    info.textContent = preset() === "auto" ? "Automatique : niveau actuel « " + NAMES[level()] + " ». Il baisse tout seul si l'appareil peine."
      : preset() === "custom" ? "Réglage personnalisé." : "Niveau fixé : " + NAMES[preset()] + ".";
  }
  $("btn-gfx").onclick = () => { sync(); $("gfx").hidden = false; };
  $("gfx-close").onclick = () => ($("gfx").hidden = true);

  apply();
  let resizeT = 0;
  addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (innerWidth !== W || Math.abs(innerHeight - H) > 150) seed(); }, 200); });
  subs.push({ fn: drawBg, cap: () => 30, last: 0 });
  requestAnimationFrame(tick);
  addEventListener("DOMContentLoaded", boot);
  navigator.getBattery?.().then((b) => {
    const u = () => { const low = !b.charging && b.level <= 0.2; if (low !== lowBatt) { lowBatt = low; apply(); } };
    u(); b.addEventListener("levelchange", u); b.addEventListener("chargingchange", u);
  }).catch(() => {});

  return {
    get cur() { return cur; }, ptr, sound, decode, flash,
    loop: (fn, cap) => subs.push({ fn, cap, last: 0 }),
    watch: (fn) => watchers.push(fn),
    color: (rgb) => { color = rgb; },
    frame: () => { frames++; },
  };
})();
