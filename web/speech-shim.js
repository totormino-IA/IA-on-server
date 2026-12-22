"use strict";
/* Dictée de secours. Le WebView de l'app Android (et Firefox) n'a pas la reconnaissance vocale du navigateur.
   Ce fichier fournit une classe compatible (SpeechRecognition) : il écoute le micro, détecte la parole,
   envoie chaque phrase à la fonction Supabase `stt` (Whisper via Groq, comme la barre PC) et renvoie le texte.
   Il ne s'active que s'il n'y a pas de reconnaissance native, ou dans l'app native mobile. Chargé AVANT app.js. */
(() => {
  const native = window.SpeechRecognition || window.webkitSpeechRecognition;
  const inNativeMobileApp = !!window.__TAURI__ && /Android|iPhone|iPad/i.test(navigator.userAgent);
  const useShim = !(native && !inNativeMobileApp);
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;

  const sttUrl = () => CONFIG.FUNCTION_URL.replace(/\/chat$/, "/stt");
  async function token() {
    try { const { data: { session } } = await sb.auth.getSession(); return session ? session.access_token : ""; } catch { return ""; }
  }
  async function transcribe(blob) {
    const t = await token(); if (!t) throw new Error("session");
    const r = await fetch(sttUrl(), { method: "POST", headers: { "Content-Type": "audio/wav", Authorization: "Bearer " + t, apikey: CONFIG.SUPABASE_ANON_KEY }, body: blob });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "HTTP " + r.status);
    return ((await r.json()).text || "").trim();
  }
  function wav(blocks, rate) {   // PCM 16 kHz mono 16 bits (identique à la barre PC)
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

  class Rec {
    constructor() { this.lang = "fr-FR"; this.continuous = false; this.interimResults = false; this.onresult = this.onend = this.onerror = null; this._live = false; this._ended = false; this._results = []; }
    start() { if (this._live) throw new Error("déjà démarré"); this._live = true; this._ended = false; this._open(); }
    stop() { this._end(); }
    abort() { this._end(); }
    async _open() {
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
      catch { this._fail("not-allowed"); return; }
      if (!this._live) { stream.getTracks().forEach((t) => t.stop()); return; }
      const AC = window.AudioContext || window.webkitAudioContext, ctx = new AC();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const src = ctx.createMediaStreamSource(stream), sp = ctx.createScriptProcessor(4096, 1, 1);
      Object.assign(this, { _stream: stream, _ctx: ctx, _sp: sp, _seg: null, _pre: [], _quiet: 0, _voiced: 0, _floor: 0.004, _t0: Date.now() });
      sp.onaudioprocess = (e) => this._feed(e.inputBuffer.getChannelData(0));
      src.connect(sp); sp.connect(ctx.destination);
    }
    _feed(x) {
      if (!this._live || !this._ctx) return;
      let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i];
      const rms = Math.sqrt(s / x.length), copy = new Float32Array(x), th = Math.max(0.012, this._floor * 3.5), hold = th * 0.55;   // seuil adaptatif au bruit ambiant
      if (!this._seg) {
        if (rms < th) this._floor = this._floor * 0.97 + rms * 0.03;
        this._pre.push(copy); if (this._pre.length > 6) this._pre.shift();   // ~0,5 s avant le début de la parole
        if (rms >= th) { this._seg = this._pre; this._pre = []; this._quiet = 0; this._voiced = 1; }
        else if (!this.continuous && Date.now() - this._t0 > 8000) this._end();   // personne n'a parlé
        return;
      }
      this._seg.push(copy);
      if (rms >= th) { this._quiet = 0; this._voiced++; } else if (rms >= hold) this._quiet = Math.max(0, this._quiet - 1); else this._quiet++;
      if (this._quiet >= 11 || this._seg.length > 220) this._finish();   // ~1 s de silence, ou ~18 s max
    }
    _finish() {
      const blocks = this._seg, voiced = this._voiced, rate = this._ctx.sampleRate; this._seg = null;
      if (voiced < 3) return;   // trop court : du bruit
      const blob = wav(blocks, rate), last = !this.continuous;
      if (last) this._stopMic();   // plus d'écoute pendant la transcription
      this._transcribe(blob, last);
    }
    async _transcribe(blob, last) {
      let text = "", err = null;
      try { text = await transcribe(blob); } catch (e) { err = e; }
      if (!this._live) return;
      if (err) { this._emitError("network", String(err.message || err)); }
      else if (text) {
        const alt = { transcript: text, confidence: 1 }, res = [alt]; res.isFinal = true;
        this._results.push(res);
        if (this.onresult) this.onresult({ resultIndex: this._results.length - 1, results: this._results });
      }
      if (last) this._end();
    }
    _emitError(error, message) { if (this.onerror) this.onerror({ error, message }); }
    _fail(error) { this._emitError(error); this._end(); }
    _stopMic() {
      try { this._sp && this._sp.disconnect(); this._ctx && this._ctx.close(); this._stream && this._stream.getTracks().forEach((t) => t.stop()); } catch {}
      this._sp = this._ctx = this._stream = this._seg = null; this._pre = [];
    }
    _end() {
      this._stopMic(); this._live = false;
      if (this._ended) return; this._ended = true;
      setTimeout(() => { if (this.onend) this.onend({}); }, 0);
    }
  }
  window.JARVIS_STT = Rec;   // secours : app.js l'utilise si la reconnaissance du navigateur échoue (erreur réseau)
  if (!useShim) return;
  try { Object.defineProperty(window, "SpeechRecognition", { value: Rec, configurable: true, writable: true }); } catch { window.SpeechRecognition = Rec; }
  try { Object.defineProperty(window, "webkitSpeechRecognition", { value: Rec, configurable: true, writable: true }); } catch { window.webkitSpeechRecognition = Rec; }
  window.JARVIS_STT_SHIM = true;
})();
