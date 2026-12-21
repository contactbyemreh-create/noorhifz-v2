// Calculs du benchmark NoorHifz. Aucune donnée ici : les chiffres viennent uniquement des enregistrements annotés fournis.

// Taux d'erreur de phonèmes : distance d'édition / longueur de la référence.
export function phonemeErrorRate(reference, heard) {
  const a = [...reference], b = [...heard];
  if (!a.length) return null;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] / a.length;
}

const ratio = (n, d) => (d === 0 ? null : n / d);   // null = non mesurable (jamais un faux zéro)

// cases : { type, injected, flagged } — injected : erreur réellement présente (annotée par un enseignant) ; flagged : signalée par NoorHifz.
export function detectionByType(cases) {
  const out = {};
  for (const c of cases) {
    const t = (out[c.type] ||= { tp: 0, fp: 0, fn: 0, tn: 0 });
    if (c.injected && c.flagged) t.tp++; else if (!c.injected && c.flagged) t.fp++; else if (c.injected) t.fn++; else t.tn++;
  }
  for (const t of Object.values(out)) {
    t.precision = ratio(t.tp, t.tp + t.fp);
    t.recall = ratio(t.tp, t.tp + t.fn);
    t.falsePositiveRate = ratio(t.fp, t.fp + t.tn);
    t.n = t.tp + t.fp + t.fn + t.tn;
  }
  return out;
}
