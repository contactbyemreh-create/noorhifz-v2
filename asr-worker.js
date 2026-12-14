// NoorHifz — mode « Précis » : modèle Whisper ajusté sur la récitation du Coran (Tarteel), exécuté DANS le navigateur.
// Rien n'est envoyé à un serveur : le modèle est téléchargé une fois (puis gardé en cache), l'audio reste sur l'appareil.
// Modèle : conversion ONNX quantifiée de tarteel-ai/whisper-base-ar-quran (Apache-2.0).
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

const MODEL = 'yaltaieh/whisper-base-ar-quran-onnx';

env.allowLocalModels = false;
env.useBrowserCache = true;
try { env.backends.onnx.wasm.numThreads = 1; } catch (_) { /* page non isolée : un seul fil */ }

let asr = null;
let device = '';
let useLanguage = true;   // certaines conversions ne sont pas multilingues : on réessaie sans « language » si besoin

const files = new Map();
function onProgress(p) {
  if (!p || p.status !== 'progress' || !p.file) return;
  files.set(p.file, { loaded: p.loaded || 0, total: p.total || 0 });
  let loaded = 0, total = 0;
  for (const v of files.values()) { loaded += v.loaded; total += v.total; }
  if (total > 0) postMessage({ type: 'progress', pct: Math.min(99, Math.round((loaded / total) * 100)) });
}

async function load(forceWasm) {
  const tries = (!forceWasm && self.navigator && self.navigator.gpu)
    ? [{ device: 'webgpu', dtype: 'q4' }, { device: 'wasm', dtype: 'q8' }]
    : [{ device: 'wasm', dtype: 'q8' }];
  let lastError = null;
  for (const t of tries) {
    try {
      files.clear();
      asr = await pipeline('automatic-speech-recognition', MODEL, { ...t, progress_callback: onProgress });
      device = t.device;
      return;
    } catch (error) { lastError = error; asr = null; }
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
    try { await load(!!m.forceWasm); postMessage({ type: 'ready', device }); }
    catch (error) { postMessage({ type: 'error', where: 'load', message: String((error && error.message) || error) }); }
  } else if (m.type === 'run') {
    try {
      const text = await transcribe(m.audio);
      postMessage({ type: 'result', id: m.id, gen: m.gen, final: m.final, secs: m.secs, text });
    } catch (error) {
      postMessage({ type: 'error', where: 'run', id: m.id, gen: m.gen, message: String((error && error.message) || error) });
    }
  }
};
