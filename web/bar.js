"use strict";
/* Barre Jarvis (app Tauri) : écoute le micro, détecte la parole, fait transcrire par la fonction `stt`, repère « Jarvis »
   puis envoie la commande à la fenêtre principale (cachée), qui réfléchit et répond. Messages relayés par Rust. */
const $ = (id) => document.getElementById(id);
const T = window.__TAURI__ && window.__TAURI__.core;
const toMain = (o) => T && T.invoke("to_main", { msg: JSON.stringify(o) }).catch(() => {});
const STT_URL = CONFIG.FUNCTION_URL.replace(/\/chat$/, "/stt");
// Détection tolérante du mot de réveil : la transcription écrit « Jarvis » de mille façons (Garvice, Service, Travis…)
const phon = (w) => w.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "").replace(/^(dj|ch|g|j)/, "j").replace(/ce|ci|ss|c|z/g, "s").replace(/(es|e|s|t|x)+$/, "");
function lev(a, b) { const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }
const isWakeWord = (s, i) => { const p = phon(s), d = lev(p, "jarvi"); return p.length >= 4 && (d === 0 || (d <= 2 && i < 2 && /^[jscd]/.test(p))); };   // approximatif : seulement au tout début de la phrase
// Renvoie { found, cmd } : on cherche le mot dans les premiers mots (seul ou coupé en deux : « jar vis »)
function findWake(text) {
  const w = text.trim().split(/\s+/).filter(Boolean);
  for (let i = 0; i < Math.min(w.length, 6); i++) {
    for (const n of [1, 2]) if (i + n <= w.length && isWakeWord(w.slice(i, i + n).join(""), i)) return { found: true, cmd: w.slice(i + n).join(" ").replace(/^[\s,.:;!?-]+/, "") };
  }
  return { found: false, cmd: "" };
}
let TOKEN = "", ON = false, muted = false, speaking = false, waiting = false, listenUntil = 0, lastReq = 0, queue = Promise.resolve(), watchdog = 0;
let stream = null, ctx = null, sp = null, pre = [], seg = null, quiet = 0, voiced = 0, floor = 0.004, segListen = false;

function ui(s, text) { document.body.dataset.s = muted ? "muted" : s; if (text != null) $("txt").textContent = text; }
const idle = () => (muted ? ui("muted", "Micro coupé") : ui(Date.now() < listenUntil ? "listening" : "sleep", Date.now() < listenUntil ? "Je t'écoute…" : "Dis « Jarvis »…"));
function beep() { try { const a = (beep.a ??= new AudioContext()), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; g.gain.value = 0.05; o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + 0.1); } catch {} }
// Après « Jarvis » : il dit « Comment puis-je vous aider ? » (ou fait un bip) puis écoute SANS limite de temps. Suite d'une question : 15 s.
function openListen(greet) {
  listenUntil = Date.now() + (greet ? 3600000 : 15000); toMain({ t: greet ? "greet" : "beep" }); ui("listening", "Je t'écoute…");
  if (!greet) setTimeout(() => { if (Date.now() >= listenUntil && !waiting && !speaking && !seg) idle(); }, 15200);
}

/* ----- Messages de la fenêtre principale ----- */
window.__fromMain = (o) => {
  if (o.t === "token") TOKEN = o.v;
  else if (o.t === "state") { if (o.s === "thinking") { waiting = true; ui("thinking", "Je réfléchis…"); clearTimeout(watchdog); watchdog = setTimeout(() => { waiting = false; idle(); }, 90000); } else { waiting = false; clearTimeout(watchdog); if (!speaking) idle(); } }
  else if (o.t === "reply") ui(speaking ? "speaking" : "sleep", o.text);
  else if (o.t === "speaking") { if (o.on) { speaking = true; ui("speaking"); } else setTimeout(() => { speaking = false; if (!waiting) idle(); }, 450); }   // petit délai : pas d'écho de la fin de phrase
  else if (o.t === "listen") { waiting = false; openListen(false); }
};
window.__barOn = (on) => { ON = on; if (on) { toMain({ t: "ready" }); startMic(); } else stopMic(); };
$("open").onclick = () => T && T.invoke("show_main");
$("mute").onclick = () => { muted = !muted; seg = null; pre = []; idle(); };
toMain({ t: "ready" });

/* ----- Micro + détection de parole (sans bibliothèque) ----- */
async function startMic() {
  if (stream) return;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch { ui("sleep", "Micro refusé : autorise-le dans les paramètres Windows."); return; }
  ctx = new AudioContext(); const src = ctx.createMediaStreamSource(stream); sp = ctx.createScriptProcessor(4096, 1, 1);
  sp.onaudioprocess = (e) => feed(e.inputBuffer.getChannelData(0)); src.connect(sp); sp.connect(ctx.destination);
  idle();
}
function stopMic() { try { sp && sp.disconnect(); ctx && ctx.close(); stream && stream.getTracks().forEach((t) => t.stop()); } catch {} stream = ctx = sp = seg = null; pre = []; }

function feed(x) {
  let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i];
  const rms = Math.sqrt(s / x.length), copy = new Float32Array(x);
  $("orb").style.setProperty("--l", Math.min(1, rms * 12));
  if (!ON || muted || speaking || waiting) { seg = null; pre = []; return; }
  const th = Math.max(0.012, floor * 3.5), hold = th * 0.55;   // seuil adaptatif au bruit de la pièce ; seuil plus bas pour continuer (fins de mots faibles)
  if (!seg) {
    if (rms < th) floor = floor * 0.97 + rms * 0.03;
    pre.push(copy); if (pre.length > 6) pre.shift();   // ~0,5 s avant le début de la parole
    if (rms >= th) { seg = pre; pre = []; quiet = 0; voiced = 1; segListen = Date.now() < listenUntil; if (!segListen) ui("hearing"); }
    return;
  }
  seg.push(copy);
  if (rms >= th) { quiet = 0; voiced++; if (segListen) listenUntil = Math.max(listenUntil, Date.now() + 3000); }   // je parle : la fenêtre d'écoute ne se ferme pas
  else if (rms >= hold) quiet = Math.max(0, quiet - 1);
  else quiet++;
  const blk = (4096 / ctx.sampleRate) * 1000;
  // Une commande peut avoir des pauses (1,8 s de silence pour la finir) ; pour le seul mot « Jarvis », 1 s suffit
  if (quiet * blk >= (segListen ? 1800 : 1000) || seg.length * blk > 25000) finish();
}
function finish() {
  const blocks = seg, v = voiced, rate = ctx.sampleRate; seg = null;
  if (v < 3 || Date.now() - lastReq < 300) { idle(); return; }   // trop court = bruit
  lastReq = Date.now(); ui("transcribing", "…");
  const blob = wav(blocks, rate); blob.listen = segListen;
  queue = queue.then(() => handle(blob)).catch((e) => ui("sleep", "Erreur : " + (e.message || e)));
}
function wav(blocks, rate) {   // PCM 16 kHz mono 16 bits
  let n = 0; for (const b of blocks) n += b.length;
  const all = new Float32Array(n); let o = 0; for (const b of blocks) { all.set(b, o); o += b.length; }
  const r = rate / 16000, m = Math.floor(n / r), pcm = new Int16Array(m);
  for (let i = 0; i < m; i++) {
    const a = Math.floor(i * r), b = Math.max(a + 1, Math.floor((i + 1) * r)); let t = 0;
    for (let k = a; k < b && k < n; k++) t += all[k];
    const v = Math.max(-1, Math.min(1, t / (b - a))); pcm[i] = v < 0 ? v * 32768 : v * 32767;
  }
  const h = new DataView(new ArrayBuffer(44)), w = (p, s) => [...s].forEach((c, i) => h.setUint8(p + i, c.charCodeAt(0)));
  w(0, "RIFF"); h.setUint32(4, 36 + m * 2, true); w(8, "WAVEfmt "); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
  h.setUint32(24, 16000, true); h.setUint32(28, 32000, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, "data"); h.setUint32(40, m * 2, true);
  return new Blob([h, pcm], { type: "audio/wav" });
}

/* ----- Transcription puis décision ----- */
async function handle(blob) {
  if (!TOKEN) { ui("sleep", "Ouvre Jarvis et déverrouille-le une fois pour activer la barre."); return; }
  const r = await fetch(STT_URL, { method: "POST", headers: { "Content-Type": "audio/wav", Authorization: "Bearer " + TOKEN, apikey: CONFIG.SUPABASE_ANON_KEY }, body: blob });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "HTTP " + r.status);
  const text = ((await r.json()).text || "").trim();
  if (!text) { idle(); return; }
  if (blob.listen || Date.now() < listenUntil) { listenUntil = 0; return command(text); }   // en écoute : toute phrase est une commande
  const k = findWake(text);
  if (!k.found) { idle(); return; }
  if (k.cmd.length >= 2) command(k.cmd); else openListen(true);   // « Jarvis » seul : « Comment puis-je vous aider ? », puis j'écoute la suite
}
function command(text) { waiting = true; ui("thinking", text); toMain({ t: "cmd", text }); clearTimeout(watchdog); watchdog = setTimeout(() => { waiting = false; idle(); }, 90000); }
