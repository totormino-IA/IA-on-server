Fichiers tiers (licence MIT), copiés tels quels pour ne rien charger depuis un CDN au démarrage :
- `vits-web.js`, `piper-DeOu3H9E.js` : @diffusionstudio/vits-web 1.0.3 (Piper TTS dans le navigateur). Seule modification : `import("onnxruntime-web")` remplacé par `window.ort`.
- `ort.wasm.min.js` : onnxruntime-web 1.18.0 (build WASM seul).
Au premier usage d'une voix Piper, le navigateur télécharge depuis un CDN : le moteur WASM d'ONNX Runtime (cdnjs), le phonémiseur (jsdelivr) et le modèle de voix (Hugging Face), puis les garde en cache / dans le stockage du site.
- `fonts/` : Rajdhani, Orbitron et Share Tech Mono (sous-ensemble latin, licence SIL OFL, voir `fonts/LICENSE.txt`), hébergées ici pour ne rien charger depuis un CDN.
