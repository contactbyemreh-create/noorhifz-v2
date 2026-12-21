// Usage : node bench/run.mjs resultats.json
// resultats.json : { "cases": [{ "type": "shadda", "injected": true, "flagged": true, "recitant": "...", "appareil": "..." }],
//                    "phonemes": [{ "reference": "...", "heard": "..." }] }
// Les enregistrements doivent être annotés par des personnes compétentes en tajwid, et les récitants de test absents du développement.
import { readFileSync } from 'node:fs';
import { detectionByType, phonemeErrorRate } from './metrics.mjs';

const data = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const fmt = (x) => (x === null ? 'non mesurable' : `${(x * 100).toFixed(1)} %`);
for (const [type, t] of Object.entries(detectionByType(data.cases || []))) {
  console.log(`${type} (n=${t.n}) : précision ${fmt(t.precision)} · rappel ${fmt(t.recall)} · faux positifs ${fmt(t.falsePositiveRate)}`);
}
const pers = (data.phonemes || []).map((p) => phonemeErrorRate(p.reference, p.heard)).filter((x) => x !== null);
if (pers.length) console.log(`PER moyen : ${fmt(pers.reduce((s, x) => s + x, 0) / pers.length)} sur ${pers.length} passages`);
