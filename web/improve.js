"use strict";
/* Auto-amélioration via GitHub (fonction Supabase « improve »).
   Petit LLM : relit le code et propose des pistes. Gros LLM de code : prépare les modifications.
   Rien n'est écrit sans ton clic « Commiter », et jamais sur la branche principale : la fusion reste ton geste sur GitHub. */
window.IMP = (() => {
  const FN = CONFIG.IMPROVE_URL || CONFIG.FUNCTION_URL.replace(/\/chat$/, "/improve");
  const IDLE_MS = 10 * 60 * 1000, TICK_MS = 20000, DAILY_CAP = 120, TREE_TTL = 30 * 60 * 1000;
  const FOCI = ["sécurité", "bugs", "performance", "simplicité"];
  let lastAct = Date.now(), branch = localStorage.getItem("imp_branch") || "", branches = [], defBranch = "";
  let tree = null, FIND = [], reviewed = new Set(), known = {}, prop = null, busy = false, scanning = false, nextOk = 0;
  const researchOn = () => localStorage.getItem("imp_research") === "1";
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  const aad = (id) => "imp:" + USER_ID + ":" + id, stateAad = () => "impstate:" + USER_ID;
  const writable = () => { const b = branches.find((x) => x.name === branch); return !!(b && b.writable); };
  const say_ = (t) => ($("imp-state").textContent = t);

  async function api(body) {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw new Error("session expirée : reconnecte-toi");
    const r = await fetch(FN, { method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token, apikey: CONFIG.SUPABASE_ANON_KEY },
      body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || "HTTP " + r.status); e.status = r.status; throw e; }
    return j;
  }

  /* ---------- Activité (la veille commence après 10 min sans rien faire) ---------- */
  function activity() { lastAct = Date.now(); }
  addEventListener("pointerdown", activity, { passive: true });
  addEventListener("keydown", activity, { passive: true });
  const dayKey = () => "imp_n_" + new Date().toISOString().slice(0, 10);
  const dayCount = () => +localStorage.getItem(dayKey()) || 0;
  const bump = () => { try { localStorage.setItem(dayKey(), String(dayCount() + 1)); } catch {} };

  /* ---------- Pistes et état de relecture : chiffrés dans le navigateur ---------- */
  async function loadFinds() {
    const { data, error } = await sb.from("improve_findings").select("id,content_enc,status,created_at").order("created_at");
    if (error) throw new Error("table improve_findings : " + error.message);
    FIND = [];
    for (const r of data ?? []) { try { FIND.push({ id: r.id, status: r.status, ...JSON.parse(await decrypt(r.content_enc, aad(r.id))) }); } catch {} }
  }
  async function loadState() {
    reviewed = new Set();
    const { data, error } = await sb.from("improve_state").select("content_enc").maybeSingle();
    if (error) throw new Error("table improve_state : " + error.message);
    if (data) { try { for (const k of JSON.parse(await decrypt(data.content_enc, stateAad()))) reviewed.add(k); } catch {} }
  }
  async function saveState() {
    let arr = [...reviewed]; if (arr.length > 3000) { arr = arr.slice(-3000); reviewed = new Set(arr); }
    const { error } = await sb.from("improve_state").upsert({ user_id: USER_ID, content_enc: await encrypt(JSON.stringify(arr), stateAad()), updated_at: new Date().toISOString() });
    if (error) throw new Error("table improve_state : " + error.message);
  }
  async function addFinding(path, focus, f) {
    const k = norm(path + " " + f.title);
    if (FIND.some((x) => x.k === k)) return false;
    const id = crypto.randomUUID(), obj = { k, path, focus, title: f.title, sev: f.severity, detail: f.detail, sugg: f.suggestion };
    const { error } = await sb.from("improve_findings").insert({ id, content_enc: await encrypt(JSON.stringify(obj), aad(id)) });
    if (error) { if (error.code === "P0001") return false; throw new Error("table improve_findings : " + error.message); }   // P0001 = plafond de pistes atteint
    FIND.push({ id, status: "new", ...obj }); return true;
  }
  async function markFinding(id, status) {
    const { error } = await sb.from("improve_findings").update({ status }).eq("id", id);
    if (error) console.warn("improve_findings :", error.message);
    const f = FIND.find((x) => x.id === id); if (f) f.status = status;
  }

  /* ---------- Branches ---------- */
  async function loadBranches() {
    const r = await api({ action: "branches" });
    defBranch = r.default; branches = r.branches;
    if (!branches.some((b) => b.name === branch)) branch = branches.find((b) => b.writable)?.name || defBranch;
    renderBranches();
  }
  function renderBranches() {
    const sel = $("imp-branch"); sel.replaceChildren();
    for (const b of branches) { const o = el("option", b.name + (b.writable ? "" : " (lecture seule)")); o.value = b.name; if (b.name === branch) o.selected = true; sel.append(o); }
    $("imp-go").disabled = !writable();
  }
  $("imp-branch").onchange = () => { branch = $("imp-branch").value; localStorage.setItem("imp_branch", branch); tree = null; renderBranches(); renderFinds(); };
  $("imp-newbranch").onclick = async () => {
    const n = prompt("Nom de la nouvelle branche (sera créée sous « jarvis/ », à partir de " + defBranch + ")", "amelioration");
    if (!n) return;
    try { const r = await api({ action: "create_branch", name: n.trim() }); branch = r.name; localStorage.setItem("imp_branch", branch); tree = null; await loadBranches(); say_("Branche « " + branch + " » créée."); }
    catch (e) { say_("Création impossible : " + e.message); }
  };

  /* ---------- Relecture en veille (petit LLM) ---------- */
  function nextJob() {
    for (const f of tree.files) for (const focus of FOCI) {
      const n = known[f.path + "|" + f.sha] || 1;
      for (let i = 0; i < n; i++) { const key = [f.path, f.sha, focus, i].join("|"); if (!reviewed.has(key)) return { f, focus, i, key }; }
    }
    return null;
  }
  async function tick(force) {
    if (!KEY || scanning || busy || !branch || Date.now() < nextOk) return;
    if (!force && (!researchOn() || Date.now() - lastAct < IDLE_MS)) return;
    if (dayCount() >= DAILY_CAP) { if (force) say_("Plafond du jour atteint (" + DAILY_CAP + " relectures) : pour ménager les quotas gratuits."); return; }
    scanning = true;
    try {
      if (!tree || tree.branch !== branch || Date.now() - tree.t > TREE_TTL) tree = { ...(await api({ action: "files", branch })), t: Date.now(), branch };
      const job = nextJob();
      if (!job) { nextOk = Date.now() + 30 * 60 * 1000; if (force) say_("Tout a déjà été relu sur cette branche."); return; }
      bump();
      const res = await api({ action: "review", ref: tree.head, path: job.f.path, focus: job.focus, chunk: job.i });
      known[job.f.path + "|" + job.f.sha] = res.chunks;
      let added = 0; for (const f of res.findings) if (await addFinding(job.f.path, job.focus, f)) added++;
      reviewed.add(job.key); await saveState();
      if (force) say_("Relu : " + job.f.path + " (" + job.focus + "), " + added + " nouvelle(s) piste(s).");
      if (!$("imp").hidden) renderFinds();
    } catch (e) { nextOk = Date.now() + ([429, 503].includes(e.status) ? 15 : 5) * 60 * 1000; if (force || !$("imp").hidden) say_("Relecture en pause : " + e.message); }
    finally { scanning = false; }
  }
  setInterval(() => tick(false), TICK_MS);

  /* ---------- Affichage ---------- */
  const SEV = { haute: 0, moyenne: 1, faible: 2 };
  function renderFinds() {
    const ul = $("imp-finds"); ul.replaceChildren();
    const list = FIND.filter((f) => f.status === "new" || f.status === "seen").sort((a, b) => SEV[a.sev] - SEV[b.sev]);
    if (!list.length) { ul.append(el("li", "Aucune piste pour l'instant.")); return; }
    for (const f of list) {
      const li = el("li"), head = el("div", "[" + f.sev + "] " + f.title, "sev-" + f.sev);
      const sub = el("div", f.path + " · " + f.focus + " — " + f.detail + (f.sugg ? " Piste : " + f.sugg : ""), "sub");
      const go = el("button", "Examiner"), no = el("button", "Ignorer", "ghost");
      go.disabled = !writable(); go.title = writable() ? "" : "Choisis une branche de travail (pas la branche principale)";
      go.onclick = () => propose("Corriger : " + f.title + ". " + f.detail + " " + f.sugg, [f.path], f.id);
      no.onclick = async () => { await markFinding(f.id, "dismissed"); renderFinds(); };
      li.append(head, sub, go, no); ul.append(li);
    }
  }
  function showProposal(p) {
    $("imp-sum").textContent = (p.summary || "(pas de résumé)") + "  — modèle : " + p.model;
    const box = $("imp-diff"); box.replaceChildren();
    for (const [path, d] of Object.entries(p.diffs)) {
      box.append(el("div", path, "hdr"));
      for (const line of d.split("\n").slice(1)) box.append(el("div", line || " ", line[0] === "+" ? "add" : line[0] === "-" ? "del" : line.startsWith("@@") ? "hdr" : ""));
    }
    $("imp-prop").hidden = false;
  }
  function linkTo(text, url, label) {
    const r = $("imp-result"); r.replaceChildren(document.createTextNode(text + " "));
    if (/^https:\/\/github\.com\//.test(url)) { const a = el("a", label); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; r.append(a); }
  }

  /* ---------- Proposition (gros LLM) puis commit, toujours sur ton clic ---------- */
  async function propose(goal, files, findingId) {
    if (busy) return;
    if (!writable()) { say_("Choisis d'abord une branche de travail (la branche principale est en lecture seule)."); return; }
    busy = true; prop = null; $("imp-prop").hidden = true; $("imp-result").textContent = ""; $("imp-go").disabled = true;
    say_("Le LLM de code prépare une proposition (jusqu'à ~1 minute)…");
    try {
      const r = await api({ action: "edit", branch, goal, files: files || [] });
      prop = { ...r, goal, findingId }; showProposal(prop); say_("Proposition prête : relis le diff.");
    } catch (e) { say_("Pas de proposition : " + e.message); }
    busy = false; $("imp-go").disabled = !writable();
  }
  $("imp-go").onclick = () => {
    const goal = $("imp-goal").value.trim(), files = $("imp-files").value.split(",").map((x) => x.trim()).filter(Boolean);
    if (goal.length < 5) { say_("Décris la modification voulue."); return; }
    propose(goal, files);
  };
  $("imp-no").onclick = () => { prop = null; $("imp-prop").hidden = true; };
  $("imp-yes").onclick = async () => {
    if (!prop || busy) return;
    if (!confirm("Écrire ces changements sur la branche « " + prop.branch + " » ?\nLa branche principale n'est pas touchée ; tu fusionneras toi-même sur GitHub.")) return;
    busy = true;
    try {
      const r = await api({ action: "commit", branch: prop.branch, base: prop.base, edits: prop.edits, summary: prop.summary, goal: prop.goal });
      if (prop.findingId) await markFinding(prop.findingId, "applied");
      const done = prop; prop = null; tree = null; $("imp-prop").hidden = true; renderFinds();
      linkTo("Commit créé sur " + done.branch + " :", r.url, r.sha.slice(0, 7));
      const pr = el("button", "Ouvrir une pull request", "ghost"); pr.onclick = async () => {
        pr.disabled = true;
        try { const p = await api({ action: "pr", branch: done.branch, title: "Jarvis : " + (done.summary.split("\n")[0] || done.goal).slice(0, 90), body: "Modifications préparées par un LLM et validées depuis l'app Jarvis.\n\nDemande : " + done.goal }); linkTo(p.existing ? "Pull request déjà ouverte :" : "Pull request ouverte :", p.url, "voir sur GitHub"); }
        catch (e) { say_("Pull request impossible : " + e.message); pr.disabled = false; }
      };
      $("imp-result").append(" ", pr);
    } catch (e) { say_("Commit refusé : " + e.message); }
    busy = false;
  };

  /* ---------- Panneau ---------- */
  async function openPanel() {
    $("imp").hidden = false; $("imp-research").checked = researchOn(); renderFinds();
    say_("Chargement…");
    try { await loadBranches(); await loadFinds(); renderFinds(); say_(writable() ? "Branche de travail : " + branch + ". Jusqu'à " + DAILY_CAP + " relectures par jour." : "Aucune branche de travail : crée-en une avec « Nouvelle branche »."); }
    catch (e) { say_("Chargement impossible : " + e.message); }
  }
  $("btn-imp").onclick = openPanel;
  $("imp-close").onclick = () => ($("imp").hidden = true);
  $("imp-scan").onclick = () => tick(true);
  $("imp-research").onchange = () => {
    const on = $("imp-research").checked;
    if (on && !confirm("Quand tu seras absent (10 min sans activité, onglet ouvert), des extraits de ton code seront envoyés à des LLM en ligne (Groq, OpenRouter, Google selon tes clés) pour y chercher des failles. Rien ne sera modifié. Activer ?")) { $("imp-research").checked = false; return; }
    localStorage.setItem("imp_research", on ? "1" : "0");
  };

  /* ---------- Au déverrouillage : charge l'état, annonce les nouvelles pistes (une seule fois par piste) ---------- */
  async function onUnlock() {
    activity();
    try {
      await loadState(); await loadFinds();
      if (researchOn() && !branches.length) await loadBranches().catch(() => {});
      const fresh = FIND.filter((f) => f.status === "new"), n = fresh.length;
      if (!n) return;
      for (const f of fresh) markFinding(f.id, "seen");
      if (await confirmVoice("Pendant ton absence, j'ai relevé " + n + " piste" + (n > 1 ? "s" : "") + " d'amélioration. Tu veux les voir ? Dis oui ou non.")) await openPanel();
      else say("D'accord, tu les retrouveras dans le panneau Améliorer.");
    } catch {}
  }
  /* ---------- Accès pour l'IA manageur : lecture de l'état et lancement, jamais de commit ---------- */
  function snapshot() {
    const open = FIND.filter((f) => f.status === "new" || f.status === "seen").sort((a, b) => SEV[a.sev] - SEV[b.sev]);
    return { branch, research: researchOn(), today: dayCount(), total: open.length, findings: open.slice(0, 8),
      message: $("imp-state").textContent.replace(/^…$/, ""), proposal: prop ? prop.summary : "" };
  }
  async function review() { await openPanel(); say_(""); await tick(true); return $("imp-state").textContent || "La relecture n'a pas pu démarrer : vérifie la branche ou réessaie plus tard."; }
  async function code(goal, files) { await openPanel(); await propose(goal, files); return $("imp-state").textContent; }
  return { activity, onUnlock, snapshot, open: openPanel, review, code };
})();
