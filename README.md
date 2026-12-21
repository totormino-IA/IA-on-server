# Jarvis — assistant IA personnel (PWA + Supabase + LLM gratuit)

Architecture : navigateur/téléphone (PWA) → Supabase (auth, base chiffrée, fonction `chat`) → LLM gratuit (Groq, puis OpenRouter, puis Gemini en secours).

## 1. Clés LLM gratuites (au moins une)
- Groq : https://console.groq.com/keys  (GPT-OSS 120B, très rapide)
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
(Pour l'auto-amélioration, voir plus bas : une seconde fonction `improve`.)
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


## Voix supplémentaires (bouton **Personnaliser** → Voix)
Trois familles dans la liste : *Navigateur* (voix du système), *Gemini* et *Piper*.
- **Gemini** (cloud, 30 voix naturelles, marche sur tous tes appareils) : réutilise `GEMINI_API_KEY`. Déploie la fonction : `npx supabase functions deploy tts`. Le nom du modèle est réglable : `npx supabase secrets set GEMINI_TTS_MODEL=...` (défaut `gemini-3.8-flash-tts`). Le quota gratuit est limité : en cas d'erreur, Jarvis retombe sur la voix du navigateur et l'indique. Le texte lu part chez Google.
- **Piper** (local, 7 voix françaises) : aucun serveur, aucun quota. Au premier usage sur un appareil, le navigateur télécharge le moteur et la voix (environ 20 à 60 Mo) puis les garde. Les fichiers du moteur sont dans `web/vendor/` ; le moteur WASM, le phonémiseur et les modèles viennent de cdnjs, jsdelivr et Hugging Face (autorisés dans la CSP de `index.html`). Piper peut être lent sur un vieux téléphone.
- Le curseur « Tonalité » ne s'applique qu'aux voix du navigateur ; « Vitesse » marche partout.

## Mode barre (app Windows Tauri) : parler à Jarvis sans la fenêtre
- Quand tu **fermes (✕) ou réduis** la fenêtre Jarvis, elle se cache et une petite barre apparaît en haut de l'écran ; Jarvis reste actif dans la zone de notification (icône : clic gauche ou « Ouvrir Jarvis » pour rouvrir, « Quitter » pour arrêter).
- La barre écoute le micro, envoie chaque phrase à la fonction `stt` (Whisper via Groq) et réagit au mot « Jarvis » ; après une question de sa part, elle t'écoute sans mot de réveil. La fenêtre cachée reste le cerveau (chat, mémoire, chiffrement) et répond à voix haute.
- Jarvis sait qu'il est dans la barre : il répond court et, s'il doit te montrer quelque chose (code, fichier, tableau, long texte), il te le dit et la fenêtre complète s'ouvre toute seule.
- Mise en place : `npx supabase functions deploy stt` (réutilise `GROQ_API_KEY` ; modèle réglable par `GROQ_STT_MODEL`), puis recompile l'app (`cargo tauri build`). **Déverrouille Jarvis au moins une fois** après chaque lancement : la barre reçoit alors sa session de la fenêtre principale.
- Limites : la transcription passe par Groq (quota gratuit, chaque phrase captée compte) ; le texte parlé part chez Groq. Dans une pièce bruyante ou avec une télé allumée, la barre peut envoyer des phrases inutiles : le bouton **Micro** de la barre la coupe.

## Reprise de conversation
À chaque déverrouillage, Jarvis rouvre la conversation qui contient le **message le plus récent** (pas seulement la dernière créée). « Nouvelle conversation » reste disponible ; au lancement suivant, il reprend la dernière conversation active.

## Auto-amélioration via GitHub (bouton **Améliorer**)
Rien à installer sur ton PC : tout passe par une fonction Supabase `improve` et l'API GitHub.
- **Petit LLM** : relit le code en veille (sécurité, bugs, performance, simplicité) et propose des pistes ; choisit aussi les fichiers à toucher quand tu décris un objectif.
- **Gros LLM spécialisé code** : prépare les modifications exactes (remplacements précis, avec un nouvel essai automatique s'il copie mal).
- Tu vois le **diff**, tu cliques « Commiter » : le commit part sur **la branche que tu as choisie**, jamais sur la branche principale. Un bouton ouvre la pull request ; **c'est toi qui fusionnes sur GitHub**. Cloudflare Pages construit un aperçu de la branche, ce qui permet de tester avant de fusionner.

### Mise en place
1. **Jeton GitHub limité** : GitHub → Settings → Developer settings → Fine-grained personal access tokens. Dépôt : *Only select repositories* → ce dépôt uniquement. Permissions : *Contents* = Read and write, *Pull requests* = Read and write (Metadata en lecture suit automatiquement). Choisis une date d'expiration.
2. **Base** : exécute `supabase/migrations/003_improve.sql` dans le SQL Editor.
3. **Secrets et déploiement** :
```bash
npx supabase secrets set GITHUB_TOKEN=github_pat_... GITHUB_REPO=totormino-IA/IA-on-server
npx supabase functions deploy improve
```
(`OWNER_ID`, `ALLOWED_ORIGIN` et les clés Groq / OpenRouter / Gemini sont déjà ceux de `chat`.)
4. **Modèles** (facultatif) : les noms de modèles gratuits changent souvent ; réglables par secrets sans toucher au code. Défauts : petit = `IMPROVE_SMALL_GROQ` (`openai/gpt-oss-20b`), `IMPROVE_SMALL_OPENROUTER`, `IMPROVE_SMALL_GEMINI` ; gros code = `IMPROVE_BIG_OPENROUTER` (`qwen/qwen3-coder:free`), puis `IMPROVE_BIG_GROQ` (`openai/gpt-oss-120b`) en secours, `IMPROVE_BIG_GEMINI`. Une clé OpenRouter est nécessaire pour le modèle de code.
5. Dans l'app : **Améliorer** → **Nouvelle branche** (créée sous `jarvis/…`) → décris la modification, ou active la relecture en veille.

### Garde-fous
- Écriture refusée sur la branche par défaut et sur `PROTECTED_BRANCHES` (`main,master` par défaut) ; commits jamais forcés ; la fonction n'appelle jamais l'API de fusion.
- Liste blanche de fichiers. Jamais accessibles : `web/config.js`, `.env`, `.github/`, `.git`, `*.bat`, clés. Lisibles mais **jamais modifiables par l'IA** : la fonction `improve`, `web/improve.js` (la barrière de consentement) et les migrations. Les fichiers existants sont modifiés ; l'IA ne crée ni ne supprime de fichier.
- Limites par proposition : 5 fichiers, 300 lignes changées. Si la branche a avancé entre la proposition et ton clic, le commit est refusé.
- Les pistes sont **chiffrées dans ton navigateur** (même clé que le reste) ; seul leur statut est visible par Supabase.
- Pour une vraie protection de `main`, active aussi une règle de protection de branche sur GitHub si ton offre le permet.

### À savoir
- La relecture en veille ne tourne que **onglet Jarvis ouvert**, après 10 minutes sans activité ; plafond de 120 relectures par jour pour ménager les quotas gratuits. Pas de LLM vraiment « illimité » et gratuit : OpenRouter limite fortement les modèles `:free` (de l'ordre de dizaines de requêtes par jour sans crédit), Groq et Google ont aussi leurs quotas.
- **Confidentialité** : des extraits du code partent chez les fournisseurs LLM (Groq, OpenRouter et son hébergeur du modèle, Google). Les modèles gratuits peuvent journaliser ou réutiliser les données : relis leurs conditions. Le dépôt ne contient pas de secrets (`config.js` n'est jamais envoyé), mais c'est ton code.
- Fonction `improve` : durée maximale d'exécution de Supabase (150 s en gratuit) ; une demande très volumineuse peut échouer, découpe-la.

## Application Android (APK)
Même code que l'app PC (Tauri 2), sans la barre ni l'icône de notification. L'app mobile se compile **chez GitHub** : rien à installer sur ton PC.

### Compiler
1. Pousse le dépôt sur GitHub (le fichier `.github/workflows/build-android.yml` doit être sur la branche par défaut).
2. GitHub → onglet **Actions** → **Build Android APK** → **Run workflow**. (Ou double-clique `Compiler-Jarvis-Android.bat` : il lance la compilation, attend, puis télécharge `apk\jarvis.apk`. Il demande l'outil GitHub CLI.)
3. À la fin (10 à 25 min la première fois), télécharge l'artefact **jarvis-android** : c'est `jarvis.apk`.
4. Envoie-le sur le téléphone et ouvre-le (Android demandera d'autoriser l'installation depuis cette source). Au premier lancement, accepte l'accès au micro.

### Clé de signature (pour pouvoir mettre à jour sans désinstaller)
Sans clé personnelle, chaque compilation est signée avec une clé jetable : Android refuse alors de remplacer l'ancienne version (désinstalle-la d'abord). Pour éviter ça, crée une clé **une seule fois** :
```bash
keytool -genkeypair -keystore jarvis.jks -alias jarvis -keyalg RSA -keysize 2048 -validity 10000 -storepass MOT_DE_PASSE -keypass MOT_DE_PASSE
base64 -w0 jarvis.jks    # (PowerShell : [Convert]::ToBase64String([IO.File]::ReadAllBytes("jarvis.jks")))
```
Puis GitHub → Settings → Secrets and variables → Actions : `ANDROID_KEYSTORE_BASE64` (le texte base64) et `ANDROID_KEYSTORE_PASSWORD` (le mot de passe). Garde `jarvis.jks` en lieu sûr (jamais dans le dépôt).

### Prérequis serveur
- `ALLOWED_ORIGIN` doit contenir `http://tauri.localhost` (déjà dans la liste conseillée plus haut pour l'app PC) ; redéploie `chat` et `stt` si tu l'ajoutes.
- La fonction `stt` doit être déployée (`npx supabase functions deploy stt`) : le WebView Android n'a pas la reconnaissance vocale de Chrome, donc **la dictée de l'app passe par Whisper (Groq)**, comme la barre PC (`web/speech-shim.js`). Chaque phrase dictée compte dans le quota gratuit Groq. Le même adaptateur rend la dictée possible sous Firefox.
- Sur téléphone, le réveil « Jarvis » est coupé par défaut (il enverrait chaque phrase captée à Groq) : appuie sur le micro pour parler, ou active-le dans le menu ⋯.

### iPhone
Une app iOS exige un Mac et un compte Apple Developer. Sur iPhone, utilise la version web : Safari → Partager → **Sur l'écran d'accueil**.
