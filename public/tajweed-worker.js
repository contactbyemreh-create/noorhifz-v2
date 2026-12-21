// NoorHifz — modèle Hisnlabs/tajweed-v2 (Apache-2.0) exécuté DANS le navigateur. L'audio reste sur l'appareil.
import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.wasm.min.mjs';
import './js/tajweed-core.js';

ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
ort.env.wasm.numThreads = 1;

// Révision figée : une mise à jour du dépôt ne change pas le modèle sans décision de notre part.
const REPO = 'https://huggingface.co/Hisnlabs/tajweed-v2/resolve/b3b0503d32b4d9a8a0447880b4564fd3e9d69c15/';
const CACHE = 'nh-model-tajweed-v2';
let session = null, symbols = null;

async function get(path) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(REPO + path);
  if (hit) return hit;
  const response = await fetch(REPO + path);
  if (!response.ok) throw new Error(`Téléchargement impossible (${response.status})`);
  cache.put(REPO + path, response.clone()).catch(() => {});
  return response;
}

async function load() {
  if (session) return;
  symbols = (await (await get('config.json')).json()).phonemes;
  const model = await (await get('onnx/model-int8.onnx')).arrayBuffer();
  session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
}

self.onmessage = async ({ data }) => {
  try {
    await load();
    let script = '', offset = 0;
    const probs = [], spans = [];
    for (const part of data.parts) {
      const audio = new Float32Array(part.length + 12800);   // 0,4 s de silence avant et après, comme à l'entraînement
      audio.set(part, 6400);
      const { data: mel, frames } = TajweedCore.logMel(audio);
      const { logprobs } = await session.run({
        mel: new ort.Tensor('float32', mel, [1, 80, frames]),
        riwaya: new ort.Tensor('int64', BigInt64Array.from([0n]), [1]),   // 0 = Hafs
      });
      // Durée d'une trame du modèle : déduite de la sortie (durée de l'audio / nombre de trames), sans supposer de pas.
      const seconds = audio.length / 16000, frameSeconds = seconds / logprobs.dims[1];
      const local = [];
      script += TajweedCore.decode(logprobs.data, logprobs.dims[2], symbols, probs, local);
      // Instants en secondes depuis le début de l'enregistrement (marge de 0,4 s retirée, morceaux mis bout à bout).
      local.forEach((x) => spans.push({ t0: Math.max(0, offset + x.from * frameSeconds - 0.4), t1: Math.max(0, offset + x.to * frameSeconds - 0.4), p: x.p }));
      offset += part.length / 16000;
    }
    postMessage({ script, probs, spans });
  } catch (error) {
    postMessage({ error: String((error && error.message) || error) });
  }
};
