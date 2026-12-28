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

// Option installée par l'utilisateur : Muaalem mini (AGPL-3.0, usage non commercial).
const MINI = 'https://huggingface.co/tifa613/itqan-muaalem-mini-onnx/resolve/main/mini_int4.onnx';
let mini = null, extractor = null;

async function runMini(audio) {
  if (!mini) {
    const { AutoProcessor } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js');
    extractor = await AutoProcessor.from_pretrained('obadx/muaalem-model-v3_2');
    const cache = await caches.open('nh-model-muaalem-mini');
    const hit = await cache.match(MINI) || await fetch(MINI);
    if (!hit.ok) throw new Error('modèle avancé indisponible');
    mini = await ort.InferenceSession.create(await hit.arrayBuffer(), { executionProviders: ['wasm'] });
  }
  const { input_features: f } = await extractor(audio);
  const frames = f.dims[1], size = f.dims[2], V = symbols.length;
  const T = Math.ceil(frames / 2), sum = new Float32Array(T * V), weight = new Float32Array(T);
  // Fenêtres de 5 s (250 trames, pas de 200), fondues avec des poids triangulaires.
  for (let start = 0; ; start += 200) {
    const n = Math.min(250, frames - start);
    const x = new ort.Tensor('float32', f.data.slice(start * size, (start + n) * size), [1, n, size]);
    const { log_probs: out } = await mini.run({ input_features: x });
    if (out.dims[2] !== V) throw new Error('vocabulaire incompatible');
    for (let t = 0; t < out.dims[1]; t++) {
      const k = start / 2 + t, g = Math.min(t + 1, out.dims[1] - t);
      weight[k] += g;
      for (let v = 0; v < V; v++) sum[k * V + v] += g * out.data[t * V + v];
    }
    if (start + n >= frames) break;
  }
  for (let t = 0; t < T; t++) for (let v = 0; v < V; v++) sum[t * V + v] /= weight[t];
  return { data: sum, dims: [1, T, V] };
}

self.onmessage = async ({ data }) => {
  let useMini = !!data.advanced;
  try {
    await load();
    let script = '', offset = 0;
    const probs = [], spans = [];
    for (const part of data.parts) {
      const audio = new Float32Array(part.length + 12800);   // 0,4 s de silence avant et après, comme à l'entraînement
      audio.set(part, 6400);
      let logprobs = null;
      if (useMini) { try { logprobs = await runMini(audio); } catch (e) { console.warn(e); useMini = false; } }
      if (!logprobs) {
      const { data: mel, frames } = TajweedCore.logMel(audio);
      ({ logprobs } = await session.run({
        mel: new ort.Tensor('float32', mel, [1, 80, frames]),
        riwaya: new ort.Tensor('int64', BigInt64Array.from([0n]), [1]),   // 0 = Hafs
      }));
      }
      // Durée d'une trame du modèle : déduite de la sortie (durée de l'audio / nombre de trames), sans supposer de pas.
      const seconds = audio.length / 16000, frameSeconds = seconds / logprobs.dims[1];
      const local = [];
      script += TajweedCore.decode(logprobs.data, logprobs.dims[2], symbols, probs, local);
      // Instants en secondes depuis le début de l'enregistrement (marge de 0,4 s retirée, morceaux mis bout à bout).
      local.forEach((x) => spans.push({ t0: Math.max(0, offset + x.from * frameSeconds - 0.4), t1: Math.max(0, offset + x.to * frameSeconds - 0.4), p: x.p }));
      offset += part.length / 16000;
    }
    postMessage({ script, probs, spans, advanced: useMini });
  } catch (error) {
    postMessage({ error: String((error && error.message) || error) });
  }
};
