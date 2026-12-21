// Fusion de la progression (fonctions pures, testées dans tests/sync.test.mjs).
// Principe « à trois » : base = dernier état connu du serveur, local = cet appareil, remote = le serveur.
// Ce que l'appareil a changé depuis la base est rejoué sur le serveur : aucun écrasement, décochages compris.
(() => {
  const same = (a, b) => stable(a) === stable(b);
  const stable = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

  function mergeSet(base, local, remote) {
    const b = new Set(base), l = new Set(local), out = new Set(remote);
    l.forEach((x) => { if (!b.has(x)) out.add(x); });
    b.forEach((x) => { if (!l.has(x)) out.delete(x); });
    return [...out];
  }
  // Compteur : les ajouts de chaque appareil s'additionnent. Sans base, on garde le plus grand.
  function mergeCount(base, l, r, hasBase) {
    if (!hasBase) return Math.max(l, r);
    if (l === base) return r;
    if (r === base) return l;
    return Math.max(0, r + l - base);
  }
  function mergeCounters(base = {}, local = {}, remote = {}, hasBase) {
    const out = {};
    new Set([...Object.keys(local), ...Object.keys(remote)]).forEach((k) => {
      const n = mergeCount(base[k] || 0, local[k] || 0, remote[k] || 0, hasBase);
      if (n > 0) out[k] = n;
    });
    return out;
  }
  function mergeActivity(base = {}, local = {}, remote = {}, hasBase) {
    const out = {};
    new Set([...Object.keys(local), ...Object.keys(remote)]).forEach((day) => {
      const pick = (o, f) => (o[day] && o[day][f]) || 0;
      out[day] = {};
      ['m', 'r'].forEach((f) => { out[day][f] = mergeCount(pick(base, f), pick(local, f), pick(remote, f), hasBase); });
    });
    return out;
  }
  function mergeGoals(base = [], local = [], remote = []) {
    const map = (list) => new Map(list.map((g) => [g.id, g]));
    const b = map(base), l = map(local), r = map(remote), out = [];
    new Set([...r.keys(), ...l.keys()]).forEach((id) => {
      const B = b.get(id), L = l.get(id), R = r.get(id);
      if (B && (!L || !R)) return; // supprimé sur l'un des appareils
      if (!L || !R) out.push(L || R);
      else if (B && same(L, B)) out.push(R);
      else if (same(L, R) || (B && same(R, B))) out.push(L);
      else out.push({ ...L, next: Math.max(L.next, R.next), log: [...new Set([...(R.log || []), ...(L.log || [])])].sort() });
    });
    return out;
  }
  // Cartes de révision (une par verset) : même principe à trois. Si les deux appareils ont révisé le même verset,
  // la révision la plus récente l'emporte ; un verset décoché quelque part disparaît partout.
  function mergeCards(base, local, remote) {
    const out = {};
    new Set([...Object.keys(local), ...Object.keys(remote)]).forEach((k) => {
      const B = base[k], L = local[k], R = remote[k];
      let v;
      if (!L || !R) v = B ? undefined : (L || R);
      else if (same(L, R)) v = L;
      else if (B && same(L, B)) v = R;
      else if (B && same(R, B)) v = L;
      else v = (L.t || 0) >= (R.t || 0) ? L : R;
      if (v) out[k] = v;
    });
    return out;
  }
  // Historique des révisions : réunion des deux listes, sans doublon, les 300 plus récentes.
  function mergeLog(local = [], remote = []) {
    const all = new Map([...remote, ...local].map((e) => [`${e.t}:${e.k}`, e]));
    return [...all.values()].sort((a, b) => a.t - b.t || (a.k < b.k ? -1 : 1)).slice(-300);
  }
  function merge(base, local, remote) {
    const hasBase = !!base, B = base || {}, R = remote || {};
    const scalar = (k) => (!hasBase ? R[k] ?? local[k] : local[k] !== B[k] ? local[k] : R[k] ?? local[k]);
    const history = new Map([...(R.quizHistory || []), ...(local.quizHistory || [])].map((h) => [`${h.at}:${h.type}`, h]));
    return {
      schema: 2,
      memorizedSurahs: mergeSet(B.memorizedSurahs, local.memorizedSurahs, R.memorizedSurahs),
      memorizedVerses: mergeSet(B.memorizedVerses, local.memorizedVerses, R.memorizedVerses),
      reviewedVerses: mergeSet(B.reviewedVerses, local.reviewedVerses, R.reviewedVerses),
      verseErrors: mergeCounters(B.verseErrors, local.verseErrors, R.verseErrors, hasBase),
      activity: mergeActivity(B.activity, local.activity, R.activity, hasBase),
      goals: mergeGoals(B.goals, local.goals, R.goals),
      srs: mergeCards(B.srs || {}, local.srs || {}, R.srs || {}),
      reviewLog: mergeLog(local.reviewLog, R.reviewLog),
      dailyGoal: scalar('dailyGoal'),
      bestQuizScore: Math.max(Number(local.bestQuizScore) || 0, Number(R.bestQuizScore) || 0),
      quizHistory: [...history.values()].sort((a, b) => a.at - b.at).slice(-100),
      // Dernière position de lecture : la plus récente.
      position: (R.position?.at || 0) > (local.position?.at || 0) ? R.position : local.position || R.position || null,
    };
  }
  // Vrai s'il y a quelque chose à envoyer (l'ordre des listes ne compte pas).
  function differs(a, b) {
    const norm = (p) => {
      const o = { ...p };
      delete o.updatedAt; delete o.rev; delete o.writeId; delete o.currentSurah;
      ['memorizedSurahs', 'memorizedVerses', 'reviewedVerses'].forEach((k) => { o[k] = [...(o[k] || [])].map(String).sort(); });
      o.goals = [...(o.goals || [])].sort((x, y) => x.id - y.id);
      o.srs = o.srs || {};
      o.reviewLog = [...(o.reviewLog || [])].sort((x, y) => x.t - y.t || (x.k < y.k ? -1 : 1));
      return stable(o);
    };
    return !b || norm(a) !== norm(b);
  }
  globalThis.NHSync = { merge, differs };
})();
