"use strict";
/* Vision de l'écran : active uniquement dans l'application PC (Tauri). Sur le site et le téléphone, ce fichier ne fait rien.
   Le modèle demande avec [[SCREEN]] ; l'accord est demandé par une fenêtre native (voir lib.rs). */
if (window.__TAURI__ && /Windows|Macintosh/.test(navigator.userAgent)) window.SCREEN = {
  prompt: "VISION DE L'ÉCRAN : tu es sur le PC de l'utilisateur. S'il te demande de regarder son écran, ou si le voir est nécessaire pour l'aider, " +
    "dis en une phrase courte que tu as besoin de voir l'écran et termine par la balise [[SCREEN]] seule sur une ligne. " +
    "L'application lui demandera alors son accord. Ne prétends jamais voir l'écran sans avoir reçu une analyse.",
  // Demande explicite (« qu'y a-t-il sur mon écran ? ») : on n'attend pas que le modèle pense à mettre la balise
  asks: (t) => /(regard\w*|\bvois\b|\bvoir\b)[^.!?]{0,40}(\bmon (écran|ecran|pc\b|ordi)|ce que je fais)|(qu['’ ]|quoi|analys|d[ée]cri|\blis\b|vois|voit)[^.!?]{0,60}\bmon [ée]cran|\bmon [ée]cran[^.!?]{0,30}(regard|vois|voit)/i.test(t),
  async look(question) {
    const conv = convId; let answer = "", refused = false;
    busy = true; setStatus("En attente de ton accord…", true);
    try {
      const pending = window.__TAURI__.core.invoke("capture_screen");
      speak("Puis-je prendre une capture de ton écran ?", () => {});
      const image = await pending;
      if (!image) refused = true;
      else {
        setStatus("Jarvis regarde ton écran…", true);
        const { data: { session } } = await sb.auth.getSession();
        const r = await fetch(CONFIG.FUNCTION_URL.replace(/\/chat$/, "/screen"), { method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token, apikey: CONFIG.SUPABASE_ANON_KEY },
          body: JSON.stringify({ question, image }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
        answer = String(j.text || "").replace(/\[\[[\s\S]*?\]\]/g, "").trim();   // aucune balise venue de l'image n'est exécutée
        if (conv === convId && answer) {
          history.push({ role: "assistant", content: answer });
          await sb.from("messages").insert({ conversation_id: conv, role: "assistant", content_enc: await encrypt(answer) });
        }
      }
    } catch (e) { addMsg("assistant", "Erreur capture : " + (e.message || e), "keep"); }
    busy = false; setStatus("Prêt");
    if (refused) say("D'accord, je ne regarde pas.");
    else if (answer && conv === convId) { addMsg("assistant", answer); toBar({ t: "reply", text: answer.slice(0, 300) }); speak(answer); }
    else resumeWake();
  },
};
