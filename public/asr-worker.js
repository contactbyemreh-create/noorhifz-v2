// NoorHifz — mode « Précis » : modèle Whisper ajusté sur la récitation du Coran (Tarteel), exécuté DANS le navigateur.
// Rien n'est envoyé à un serveur : le modèle est téléchargé une fois (puis gardé en cache), l'audio reste sur l'appareil.
// Modèles : conversions ONNX quantifiées (8-bit) de tarteel-ai/whisper-base-ar-quran (Apache-2.0).
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';

// Liste ordonnée de dépôts compatibles Transformers.js (tous Apache-2.0, dérivés de tarteel-ai/whisper-base-ar-quran)
const MODELS = [
  'whisper-quran',   // copie hébergée sur le site (R2) ; les dépôts suivants servent de secours
  'yaltaieh/whisper-base-ar-quran-onnx',
  'Mustanad/whisper-base-ar-quran-onnx',
  'ilmara99/whisper-base-ar-quran-onnx',
];

// Diagnostic : « Failed to fetch » ne dit ni quelle adresse a échoué ni pourquoi. On les retient.
let lastFail = '';
let blocked = '';
self.addEventListener('securitypolicyviolation', (e) => { blocked = `${e.blockedURI} (règle ${e.violatedDirective})`; });
const nativeFetch = self.fetch.bind(self);
self.fetch = async (input, init) => {
  try { return await nativeFetch(input, init); }
  catch (error) {
    try { lastFail = new URL(input.url || input, self.location.href).host; } catch (_) {}
    throw error;
  }
};

env.allowLocalModels = false;
env.allowRemoteModels = true;
env.useBrowserCache = typeof caches !== 'undefined';
try {
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;   // évite de créer un sous-worker blob inutile dans un Worker déjà dédié
} catch (_) { /* ignoré si propriété en lecture seule */ }

let asr = null;
let device = '';
let loadedModel = '';
let useLanguage = true;

const files = new Map();
function onProgress(p) {
  if (!p) return;
  if (p.status === 'initiate' || p.status === 'download') {
    if (p.file && !files.has(p.file)) files.set(p.file, { loaded: 0, total: 0 });
    postMessage({ type: 'progress', pct: 0, file: p.file || '' });
    return;
  }
  if (p.status !== 'progress' || !p.file) return;
  files.set(p.file, { loaded: p.loaded || 0, total: p.total || 0 });
  let loaded = 0, total = 0;
  for (const v of files.values()) { loaded += v.loaded; total += v.total; }
  if (total > 0) {
    postMessage({ type: 'progress', pct: Math.min(99, Math.round((loaded / total) * 100)), file: p.file });
  } else if (typeof p.progress === 'number') {
    postMessage({ type: 'progress', pct: Math.min(99, Math.round(p.progress)), file: p.file });
  }
}

async function load(forceWasm) {
  // WASM q8 en priorité : fonctionne sur tous les navigateurs (mobile et desktop) et évite les sorties corrompues WebGPU 8-bit.
  const configs = [{ device: 'wasm', dtype: 'q8' }];
  if (!forceWasm && self.navigator && self.navigator.gpu) {
    configs.push({ device: 'webgpu', dtype: 'q4' });
  }
  configs.push({ device: 'wasm' }); // dernier recours : dtype par défaut du dépôt

  let lastError = null;
  for (const modelId of MODELS) {
    for (const cfg of configs) {
      try {
        files.clear();
        const local = modelId === 'whisper-quran';
        env.remoteHost = local ? `${self.location.origin}/` : 'https://huggingface.co/';
        env.remotePathTemplate = local ? 'api/models/{model}/' : '{model}/resolve/{revision}/';
        postMessage({ type: 'status', message: `Connexion au modèle Coran (${local ? 'NoorHifz' : modelId.split('/')[0]})…` });
        asr = await pipeline('automatic-speech-recognition', modelId, { ...cfg, progress_callback: onProgress });
        device = cfg.device;
        loadedModel = modelId;
        return;
      } catch (error) {
        lastError = error;
        asr = null;
      }
    }
  }
  throw lastError || new Error('Chargement du modèle impossible');
}

async function transcribe(audio) {
  const options = { return_timestamps: false, max_new_tokens: 320 };
  if (useLanguage) { options.language = 'arabic'; options.task = 'transcribe'; }
  let out;
  try {
    out = await asr(audio, options);
  } catch (error) {
    const message = String((error && error.message) || error);
    if (useLanguage && /language|task|multilingual/i.test(message)) {
      useLanguage = false;
      delete options.language; delete options.task;
      out = await asr(audio, options);
    } else { throw error; }
  }
  const first = Array.isArray(out) ? out[0] : out;
  return String((first && first.text) || '');
}

self.onmessage = async (event) => {
  const m = event.data || {};
  if (m.type === 'load') {
    try { await load(!!m.forceWasm); postMessage({ type: 'ready', device, model: loadedModel }); }
    catch (error) {
      await new Promise((r) => setTimeout(r, 100)); // laisse arriver l'éventuel signalement CSP
      const detail = blocked ? ` · bloqué par la CSP : ${blocked}` : lastFail ? ` · adresse inaccessible : ${lastFail}` : '';
      postMessage({ type: 'error', where: 'load', message: String((error && error.message) || error) + detail });
    }
  } else if (m.type === 'run') {
    try {
      const text = await transcribe(m.audio);
      postMessage({ type: 'result', id: m.id, gen: m.gen, final: m.final, secs: m.secs, text });
    } catch (error) {
      postMessage({ type: 'error', where: 'run', id: m.id, gen: m.gen, message: String((error && error.message) || error) });
    }
  }
};
