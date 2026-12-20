# Jarvis — assistant IA personnel (PWA + Supabase + LLM gratuit)

Architecture : navigateur/téléphone (PWA) → Supabase (auth, base chiffrée, fonction `chat`) → LLM gratuit (Groq, puis OpenRouter, puis Gemini en secours).

## 1. Clés LLM gratuites (au moins une)
- Groq : https://console.groq.com/keys  (Llama 3.3 70B, très rapide)
- OpenRouter : https://openrouter.ai/keys  (modèles `:free`, ~50 requêtes/jour sans crédit)
- Google AI Studio : https://aistudio.google.com/apikey  (Gemini, gratuit)
Les quotas gratuits changent souvent : vérifie-les sur chaque site.

## 2. Supabase
1. Crée un projet sur supabase.com (plan Free).
2. SQL Editor : colle et exécute `supabase/migrations/001_init.sql`, puis `supabase/migrations/002_memory.sql` (mémoire).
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
(Ne mets que les clés que tu as. `ALLOWED_ORIGIN` = les URL exactes autorisées, sans slash final, séparées par des virgules. Pour utiliser aussi l'app native Tauri : `https://TON-SITE.pages.dev,http://tauri.localhost,https://tauri.localhost,tauri://localhost`. Redéploie la fonction après chaque modification.)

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

## Mémoire, initiative et voix
- Jarvis peut proposer de retenir une information utile (préférence, contexte stable, info d'un projet en cours). Il te la lit à voix haute et attend ton « oui » ou ton « non ». Sans réponse claire, rien n'est enregistré.
- Quand il te pose des questions de précision, il t'écoute automatiquement après sa phrase : tu réponds à voix haute, sans dire « Jarvis ».
- Commandes vocales (traitées sur ton appareil, jamais envoyées au modèle ni enregistrées dans l'historique) :
  « retiens que … » · « que sais-tu de moi ? » · « oublie … » · « oublie tout » · « désactive la mémoire » / « réactive la mémoire ».
- Bouton **Mémoire** : liste, suppression d'un souvenir, tout effacer, pause.

### Sécurité de la mémoire
- Chaque souvenir est chiffré dans le navigateur (AES-GCM 256, même clé dérivée de ta phrase secrète). Supabase ne voit ni le texte, ni la catégorie, ni le nom du projet.
- Le chiffrement est lié à ton compte et à l'identifiant de la ligne : un souvenir copié ailleurs dans la base ne se déchiffre plus.
- Jamais mémorisés, même sur demande : mots de passe, numéros de carte/IBAN/sécu/papiers, clés d'API, santé.
- Aucune proposition n'est acceptée si un fichier est joint (protection contre les consignes cachées dans un document).
- Limites : 300 caractères par souvenir, 200 souvenirs (aussi imposé par la base).
- À savoir : quand la mémoire est active, les souvenirs partent en clair vers Groq/OpenRouter/Google avec tes questions, comme le reste de la conversation. « Désactive la mémoire » coupe cet envoi.
- Oublier un souvenir ne supprime pas les anciennes conversations où tu en as parlé : supprime-les aussi si besoin.
