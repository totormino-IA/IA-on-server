// Voix Gemini : transforme un texte en audio WAV. Clé en secret, accès réservé à OWNER_ID.
// Secrets utilisés : GEMINI_API_KEY (déjà présent), OWNER_ID, ALLOWED_ORIGIN ; facultatif : GEMINI_TTS_MODEL.

const ORIGINS = (Deno.env.get("ALLOWED_ORIGIN") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const KEY = Deno.env.get("GEMINI_API_KEY");
const MODEL = Deno.env.get("GEMINI_TTS_MODEL") ?? "gemini-3.8-flash-tts";   // les noms changent : réglable sans toucher au code
const OLD_SCHEMA = /^gemini-(2\.5|3\.1)/.test(MODEL);                        // anciens modèles : autre format de requête
const VOICES = new Set(("Zephyr Puck Charon Kore Fenrir Leda Orus Aoede Callirrhoe Autonoe Enceladus Iapetus Umbriel Algieba " +
  "Despina Erinome Algenib Rasalgethi Laomedeia Achernar Alnilam Schedar Gacrux Pulcherrima Achird Zubenelgenubi " +
  "Vindemiatrix Sadachbia Sadaltager Sulafat").split(" "));

async function fetchTimeout(url: string, init: RequestInit, ms: number) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { ...init, signal: ac.signal }); } finally { clearTimeout(t); }
}

async function getUserId(req: Request): Promise<string | null> {
  const auth = req.headers.get("Authorization") ?? "";
  const apikey = req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  try {
    const r = await fetchTimeout(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, { headers: { Authorization: auth, apikey } }, 8000);
    return r.ok ? ((await r.json()).id ?? null) : null;
  } catch { return null; }
}

const hits: number[] = [];
function tooMany(): boolean {
  const now = Date.now();
  while (hits.length && now - hits[0] > 60_000) hits.shift();
  if (hits.length >= 20) return true;
  hits.push(now);
  return false;
}

// PCM 16 bits mono -> WAV (le navigateur sait lire du WAV partout)
function wav(pcm: Uint8Array, rate: number): Uint8Array {
  const o = new Uint8Array(44 + pcm.length), v = new DataView(o.buffer);
  const s = (i: number, t: string) => [...t].forEach((c, k) => (o[i + k] = c.charCodeAt(0)));
  s(0, "RIFF"); v.setUint32(4, 36 + pcm.length, true); s(8, "WAVEfmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, pcm.length, true); o.set(pcm, 44);
  return o;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin") ?? "";
  const h: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store",
  };
  if (ORIGINS.includes(origin)) h["Access-Control-Allow-Origin"] = origin;
  const json = (o: unknown, status = 200) =>
    new Response(JSON.stringify(o), { status, headers: { ...h, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "méthode non autorisée" }, 405);
  if (origin && !ORIGINS.includes(origin)) return json({ error: "origine refusée" }, 403);
  const uid = await getUserId(req);
  if (!uid || uid !== Deno.env.get("OWNER_ID")) return json({ error: "interdit" }, 403);
  if (tooMany()) return json({ error: "trop de requêtes, réessaie dans une minute" }, 429);
  if (!KEY) return json({ error: "GEMINI_API_KEY manquante" }, 500);

  let body: { text?: unknown; voice?: unknown };
  try { body = await req.json(); } catch { return json({ error: "json invalide" }, 400); }
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const voice = typeof body.voice === "string" && VOICES.has(body.voice) ? body.voice : "Kore";
  if (!text || text.length > 2000) return json({ error: "taille" }, 413);

  const gen = OLD_SCHEMA
    ? { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } }
    : { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { voice } } };
  try {
    const r = await fetchTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text }] }], generationConfig: gen }),
    }, 45000);
    if (!r.ok) { console.log("gemini tts", r.status, (await r.text()).slice(0, 300)); return json({ error: "Gemini TTS indisponible (" + r.status + ")" }, 502); }
    const inline = (await r.json()).candidates?.[0]?.content?.parts?.find((p: { inlineData?: unknown }) => p.inlineData)?.inlineData as
      { data: string; mimeType?: string } | undefined;
    if (!inline?.data) return json({ error: "réponse audio vide" }, 502);
    const bytes = Uint8Array.from(atob(inline.data), (c) => c.charCodeAt(0));
    const isWav = bytes.length > 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF";   // déjà un WAV, ou PCM brut à emballer
    const rate = Number(/rate=(\d+)/.exec(inline.mimeType ?? "")?.[1]) || 24000;
    return new Response(isWav ? bytes : wav(bytes, rate), { headers: { ...h, "Content-Type": "audio/wav" } });
  } catch (e) { console.log("gemini tts erreur", String(e)); return json({ error: "Gemini TTS injoignable" }, 502); }
});
