// Transcription (Whisper via Groq) pour la barre Jarvis. Clé en secret, accès réservé à OWNER_ID.
// Secrets utilisés : GROQ_API_KEY (déjà présent), OWNER_ID, ALLOWED_ORIGIN ; facultatif : GROQ_STT_MODEL.

const ORIGINS = (Deno.env.get("ALLOWED_ORIGIN") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const KEY = Deno.env.get("GROQ_API_KEY");
const MODEL = Deno.env.get("GROQ_STT_MODEL") ?? "whisper-large-v3-turbo";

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
  if (hits.length >= 30) return true;
  hits.push(now);
  return false;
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
  if (!KEY) return json({ error: "GROQ_API_KEY manquante" }, 500);

  const audio = await req.arrayBuffer();
  if (audio.byteLength < 4000 || audio.byteLength > 2_000_000) return json({ error: "taille" }, 413);

  const fd = new FormData();
  fd.append("file", new Blob([audio], { type: "audio/wav" }), "a.wav");
  fd.append("model", MODEL); fd.append("language", "fr"); fd.append("temperature", "0"); fd.append("response_format", "verbose_json");
  fd.append("prompt", "Jarvis. Ok Jarvis, comment vas-tu ? Jarvis, ouvre le navigateur.");   // aide Whisper à reconnaître le mot « Jarvis »
  try {
    const r = await fetchTimeout("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${KEY}` }, body: fd }, 20000);
    if (!r.ok) { console.log("groq stt", r.status, (await r.text()).slice(0, 300)); return json({ error: "transcription indisponible (" + r.status + ")" }, 502); }
    const j = await r.json() as { text?: string; segments?: { no_speech_prob?: number; avg_logprob?: number }[] };
    // Whisper invente du texte sur du bruit : on écarte les segments qu'il juge sans parole. (Un mot court comme « Jarvis » a souvent un score de confiance bas :
    // on ne se fie donc au score de confiance que s'il est vraiment mauvais ET que Whisper doute aussi qu'il y ait de la parole.)
    const junk = !!j.segments?.length && j.segments.every((s) => (s.no_speech_prob ?? 0) > 0.7 || ((s.avg_logprob ?? 0) < -1.8 && (s.no_speech_prob ?? 0) > 0.3));
    return json({ text: junk ? "" : (j.text ?? "").trim() });
  } catch (e) { console.log("groq stt erreur", String(e)); return json({ error: "transcription injoignable" }, 502); }
});
