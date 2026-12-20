# Jarvis — assistant IA personnel (PWA + Supabase + LLM gratuit)

Architecture : navigateur/téléphone (PWA) → Supabase (auth, base chiffrée, fonction `chat`) → LLM gratuit (Groq, puis OpenRouter, puis Gemini en secours).

## 1. Clés LLM gratuites (au moins une)
- Groq : https://console.groq.com/keys  (Llama 3.3 70B, très rapide)
- OpenRouter : https://openrouter.ai/keys  (modèles `:free`, ~50 requêtes/jour sans crédit)
- Google AI Studio : https://aistudio.google.com/apikey  (Gemini, gratuit)
Les quotas gratuits changent souvent : vérifie-les sur chaque site.

## 2. Supabase
1. Crée un projet sur supabase.com (plan Free).
2. SQL Editor : colle et exécute `supabase/migrations/001_init.sql`.
3. Authentication → Sign In / Providers → désactive « Allow new users to sign up ».
4. Authentication → Users → « Add user » : crée TON compte (e-mail + mot de passe long). Copie son **User UID**.
5. Authentication → active si possible la MFA (TOTP).

## 3. Fonction serveur
```bash
npx supabase login
npx supabase link --project-ref VOTRE_REF
npx supabase secrets set OWNER_ID=<ton User UID> ALLOWED_ORIGIN=https://TON-SITE.pages.dev GROQ_API_KEY=gsk_... OPENROUTER_API_KEY=sk-or-... GEMINI_API_KEY=...
npx supabase functions deploy chat
```
(Ne mets que les clés que tu as. `ALLOWED_ORIGIN` = l'URL exacte du site, sans slash final.)

## 4. Site
1. Édite `web/config.js` : URL du projet, clé « anon » (Settings → API), URL de la fonction.
2. Pousse tout le dossier sur ton GitHub privé.
3. Cloudflare Pages (gratuit, accepte les dépôts privés) → Connect to Git → dossier de sortie : `web`, pas de build.
   (GitHub Pages ne sert pas les dépôts privés avec un compte gratuit.)
4. Ouvre l'URL, connecte-toi, choisis ta phrase secrète.

## 5. Installer l'app
- PC (Chrome/Edge) : icône « Installer » dans la barre d'adresse.
- Android (Chrome) : menu ⋮ → Installer l'application.
- iPhone (Safari) : Partager → Sur l'écran d'accueil.

## Sécurité : ce qui est protégé, et ce qui ne l'est pas
- Clés LLM : uniquement dans les secrets Supabase, jamais dans le navigateur.
- Accès : inscriptions fermées + vérification de `OWNER_ID` dans la fonction + RLS sur les tables.
- Historique : chiffré dans le navigateur (AES-GCM, clé dérivée de ta phrase secrète, jamais envoyée). Supabase ne voit que du texte illisible.
- Limite incontournable : pour répondre, le texte de ta question part en clair vers Groq/OpenRouter/Google. Évite d'y mettre mots de passe, données de santé ou secrets. Les offres gratuites peuvent utiliser les données pour l'entraînement (notamment Google en palier gratuit) : relis leurs conditions.
- Supabase Free met un projet en pause après ~1 semaine sans activité (réveil manuel dans le tableau de bord).

## Voix
Dictée et mot « Jarvis » : Chrome/Edge/Safari (pas Firefox). La reconnaissance vocale du navigateur passe par les serveurs de Google/Apple. Pour du 100 % local, il faudrait Whisper sur ton PC.
