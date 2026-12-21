"use strict";
/* Barre Jarvis (app Tauri) : écoute le micro, détecte la parole, fait transcrire par la fonction `stt`, repère « Jarvis »
   puis envoie la commande à la fenêtre principale (cachée), qui réfléchit et répond. Messages relayés par Rust. */
const $ = (id) => document.getElementById(id);
const T = window.__TAURI__ && window.__TAURI__.core;
const toMain = (o) => T && T.invoke("to_main", { msg: JSON.stringify(o) }).catch(() => {});
const STT_URL = CONFIG.FUNCTION_URL.replace(/\/chat$/, "/stt");
const WAKE = /\b(?:jarvis|jarvi|jarvice|jarvisse|jarves|djarvis|charvis|garvis|gervais)\b[\s,.:;!?\-]*/i;
let TOKEN = "", ON = false, muted = false, speaking = false, waiting = false, listenUntil = 0, lastReq = 0, queue = Promise.resolve(), watchdog = 0;
let stream = null, ctx = null, sp = null, pre = [], seg = null, quiet = 0, voiced = 0, floor = 0.004;

function ui(s, text) { document.body.dataset.s = muted ? "muted" : s; if (text != null) $("txt").textContent = text; }
const idle = () => (muted ? ui("muted", "Micro coupé") : ui(Date.now() < listenUntil ? "listening" : "sleep", Date.now() < listenUntil ? "Je t'écoute…" : "Dis « Jarvis »…"));
function beep() { try { const a = (beep.a ??= new AudioContext()), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; g.gain.value = 0.05; o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + 0.1); } catch {} }
function openListen() { listenUntil = Date.now() + 9000; toMain({ t: "beep" }); ui("listening", "Je t'écoute…"); setTimeout(() => { if (Date.now() >= listenUntil && !waiting && !speaking) idle(); }, 9200); }

/* ----- Messages de la fenêtre principale ----- */
window.__fromMain = (o) => {
  if (o.t === "token") TOKEN = o.v;
  else if (o.t === "state") { if (o.s === "thinking") { waiting = true; ui("thinking", "Je réfléchis…"); clearTimeout(watchdog); watchdog = setTimeout(() => { waiting = false; idle(); }, 90000); } else { waiting = false; clearTimeout(watchdog); if (!speaking) idle(); } }
  else if (o.t === "reply") ui(speaking ? "speaking" : "sleep", o.text);
  else if (o.t === "speaking") { if (o.on) { speaking = true; ui("speaking"); } else setTimeout(() => { speaking = false; if (!waiting) idle(); }, 450); }   // petit délai : pas d'écho de la fin de phrase
  else if (o.t === "listen") { waiting = false; openListen(); }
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
  const th = Math.max(0.015, floor * 3.5);   // seuil adaptatif au bruit de la pièce
  if (!seg) {
    if (rms < th) floor = floor * 0.97 + rms * 0.03;
    pre.push(copy); if (pre.length > 6) pre.shift();   // ~0,5 s avant le début de la parole
    if (rms >= th) { seg = pre; pre = []; quiet = 0; voiced = 1; if (Date.now() >= listenUntil) ui("hearing"); }
    return;
  }
  seg.push(copy);
  if (rms >= th) { quiet = 0; voiced++; } else quiet++;
  if (quiet >= 8 || seg.length > 150) finish();   // ~0,7 s de silence, ou 12 s max
}
function finish() {
  const blocks = seg, v = voiced, rate = ctx.sampleRate; seg = null;
  if (v < 3 || Date.now() - lastReq < 700) { idle(); return; }   // trop court = bruit
  lastReq = Date.now(); ui("transcribing", "…");
  const blob = wav(blocks, rate);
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
  if (Date.now() < listenUntil) { listenUntil = 0; return command(text); }   // en écoute : toute phrase est une commande
  const m = text.match(WAKE);
  if (!m) { idle(); return; }
  const cmd = text.slice(m.index + m[0].length).trim();
  if (cmd.length >= 2) command(cmd); else openListen();   // « Jarvis » seul : bip, puis j'écoute la suite
}
function command(text) { waiting = true; ui("thinking", text); toMain({ t: "cmd", text }); clearTimeout(watchdog); watchdog = setTimeout(() => { waiting = false; idle(); }, 90000); }
