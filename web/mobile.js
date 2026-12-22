"use strict";
/* Jarvis — confort mobile. Chargé en dernier ; s'appuie sur les boutons existants (aucune logique dupliquée). */
(() => {
  const $ = (id) => document.getElementById(id);
  const MQ = matchMedia("(max-width:700px), (pointer:coarse) and (max-height:520px)");
  const store = {
    get(k, d) { try { const v = localStorage.getItem("m_" + k); return v === null ? d : v === "1"; } catch { return d; } },
    set(k, v) { try { localStorage.setItem("m_" + k, v ? "1" : "0"); } catch {} },
  };

  /* --- Réglages par défaut sur téléphone : pas d'écoute permanente (batterie), appui sur le micro pour parler --- */
  if (MQ.matches) { $("wake").checked = store.get("wake", false); $("tts").checked = store.get("tts", true); }
  window.JARVIS_CONVO = store.get("convo", false);   // lu par app.js : relance l'écoute après chaque réponse

  /* --- Hauteur réelle de l'écran (clavier compris) + détection du clavier --- */
  const vv = window.visualViewport; let base = 0, lastW = 0;
  function fit() {
    const h = vv ? vv.height : innerHeight, w = vv ? vv.width : innerWidth;
    if (Math.abs(w - lastW) > 40) { base = 0; lastW = w; }
    base = Math.max(base, h);
    document.documentElement.style.setProperty("--vvh", h + "px");
    const kb = MQ.matches && h < base - 120;
    document.documentElement.classList.toggle("kb", kb);
    if (kb) { scrollTo(0, 0); const l = $("log"); if (l) l.scrollTop = l.scrollHeight; }
  }
  if (vv) { vv.addEventListener("resize", fit); vv.addEventListener("scroll", () => { if (document.documentElement.classList.contains("kb")) scrollTo(0, 0); }); }
  addEventListener("resize", fit); addEventListener("orientationchange", () => setTimeout(() => { base = 0; fit(); }, 300)); fit();

  /* --- Barre de saisie : 🎤 quand le champ est vide, ➤ quand il y a du texte ou un fichier --- */
  const comp = $("composer"), inp = $("input"), logEl = $("log");
  const upd = () => comp.classList.toggle("has-text", inp.value.trim() !== "" || $("files").children.length > 0);
  const grow = () => { if (!inp.value) { inp.style.height = ""; return; } inp.style.height = "auto"; inp.style.height = Math.min(inp.scrollHeight, 128) + "px"; };
  inp.addEventListener("input", () => { upd(); grow(); });
  inp.addEventListener("focus", () => setTimeout(() => { logEl.scrollTop = logEl.scrollHeight; }, 300));
  new MutationObserver(upd).observe($("files"), { childList: true });
  setInterval(() => { upd(); grow(); }, 500);   // rattrape les champs vidés par app.js après envoi
  upd();

  /* --- Voix sur iOS : la synthèse vocale doit être « débloquée » par un premier toucher --- */
  let unlocked = false;
  const unlock = () => {
    if (unlocked) return; unlocked = true;
    try { if (window.speechSynthesis) { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } } catch {}
  };
  addEventListener("touchend", unlock, { once: true, passive: true }); addEventListener("click", unlock, { once: true });

  /* --- Fond assombri derrière les tiroirs (toucher = fermer) --- */
  const side = $("side"), data = $("data"), scrim = $("scrim"), sheet = $("sheet");
  const syncScrim = () => scrim.classList.toggle("on", side.classList.contains("open") || data.classList.contains("open"));
  for (const el of [side, data]) new MutationObserver(syncScrim).observe(el, { attributes: true, attributeFilter: ["class"] });
  scrim.addEventListener("click", () => { side.classList.remove("open"); data.classList.remove("open"); });

  /* --- Gestes : glisser depuis le bord gauche = conversations, depuis le bord droit = données ; glisser dans l'autre sens = fermer --- */
  let sx = 0, sy = 0;
  addEventListener("touchstart", (e) => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; }, { passive: true });
  addEventListener("touchend", (e) => {
    if (!MQ.matches || $("app").hidden) return;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    if (dx > 0 && sx < 28 && sheet.hidden) side.classList.add("open");
    else if (dx < 0 && side.classList.contains("open")) side.classList.remove("open");
    else if (dx > 0 && data.classList.contains("open")) data.classList.remove("open");
    else if (dx < 0 && sx > innerWidth - 28 && sheet.hidden) data.classList.add("open");   // depuis le bord droit = données
  }, { passive: true });

  /* --- Menu « ⋯ » : feuille en bas de l'écran --- */
  const box = $("sheet-items");
  const refreshers = [];
  const open = () => { refresh(); sheet.hidden = false; };
  const close = () => { sheet.hidden = true; };
  function refresh() { refreshers.forEach((f) => f()); }
  function item(ic, label, sub) {
    const b = document.createElement("button"); b.type = "button"; b.className = "item";
    const i = document.createElement("span"); i.className = "ic"; i.dataset.ic = ic;
    b.style.setProperty("--n", box.childElementCount);   // apparition en cascade
    const t = document.createElement("span"); t.className = "tx";
    const l = document.createElement("span"); l.textContent = label; t.append(l);
    if (sub) { const s = document.createElement("span"); s.className = "sub"; s.textContent = sub; t.append(s); }
    b.append(i, t); box.append(b); return { b, l, t };
  }
  function toggle(ic, label, sub, get, set) {
    const { b } = item(ic, label, sub); const sw = document.createElement("span"); sw.className = "sw"; b.append(sw); b.classList.add("wide");
    b.setAttribute("role", "switch");
    const r = () => b.setAttribute("aria-pressed", get() ? "true" : "false"); refreshers.push(r);
    b.onclick = () => { set(!get()); r(); }; r();
  }
  function link(ic, label, targetId, danger) {
    const { b } = item(ic, label); if (danger) b.classList.add("danger", "wide");
    b.onclick = () => { close(); $(targetId).click(); };
  }
  toggle("wake", "Réveil par la voix « Jarvis »", window.JARVIS_STT_SHIM ? "Chaque phrase captée est transcrite par Groq (quota gratuit)" : "Écoute en continu : consomme de la batterie",
    () => $("wake").checked,
    (v) => { $("wake").checked = v; $("wake").dispatchEvent(new Event("change")); setTimeout(() => { store.set("wake", $("wake").checked); refresh(); }, 50); });
  toggle("sound", "Jarvis répond à voix haute", "",
    () => $("tts").checked,
    (v) => { $("tts").checked = v; store.set("tts", v); if (!v && window.speechSynthesis) speechSynthesis.cancel(); });
  toggle("loop", "Conversation continue", "Après chaque réponse, Jarvis t'écoute de nouveau",
    () => !!window.JARVIS_CONVO,
    (v) => { window.JARVIS_CONVO = v; store.set("convo", v); });
  {
    const { b, l } = item("msg", ""); b.classList.add("wide");
    refreshers.push(() => { l.textContent = $("btn-log").textContent + " (toucher pour changer)"; });
    b.onclick = () => { $("btn-log").click(); refresh(); };
  }
  link("mem", "Mémoire", "btn-mem");
  link("palette", "Voix et couleurs", "btn-cfg");
  link("gfx", "Graphismes", "btn-gfx");
  link("chart", "Données", "btn-data");
  link("tool", "Améliorer Jarvis", "btn-imp");
  link("lock", "Verrouiller et quitter", "btn-logout", true);

  $("btn-more").onclick = open;
  sheet.addEventListener("click", (e) => { if (e.target === sheet) close(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !sheet.hidden) close(); });
})();
