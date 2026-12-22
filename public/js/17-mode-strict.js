// Mode strict : on ne passe au verset suivant qu'une fois le verset en cours récité sans erreur.
(() => {
  const strictOn = () => localStorage.getItem('nh_strict') !== '0';
  const origTrack = finderTrack;
  finderTrack = function (flat, isFinal) {
    const S = FINDER.session;
    if (!S || !strictOn()) return origTrack(flat, isFinal);
    S.tries = S.tries || {};
    const b = S.block;
    if (b) {
      // Nouvelle tentative = de nouveaux mots entendus après l'erreur affichée.
      if (flat.length > b.flatLen && Date.now() - b.at > 700) {
        for (let w = b.vs; w <= b.ve; w += 1) S.status.delete(w);
        S.committed = b.vs; S.tokOff = b.flatLen; S.sessionCommitted = 1; S.pendKey = ''; S.pos = b.vs;
        S.block = null;
      } else return { changed: false, newError: false, lost: false, pendingIn: 0, show: b.wi };
    }
    const r = origTrack(flat, isFinal);
    let bad = -1;
    for (const [wi, v] of S.status) if (v === 'error' && wi >= (S.gateFloor || 0) && (bad < 0 || wi < bad)) bad = wi;
    if (bad < 0 || r.lost) return r;
    const gid = FINDER.verseOf[bad];
    let vs = bad, ve = bad;
    while (vs > 0 && FINDER.verseOf[vs - 1] === gid) vs -= 1;
    while (FINDER.verseOf[ve + 1] === gid) ve += 1;
    for (const wi of [...S.status.keys()]) if (wi > ve) S.status.delete(wi);   // la suite n'est pas validée
    S.tries[gid] = (S.tries[gid] || 0) + 1;
    S.block = { wi: bad, vs, ve, gid, flatLen: flat.length, at: Date.now() };
    S.pos = bad;
    const v = FINDER.verses[gid];
    finderShowStatus(`${v.s === 0 ? 'Passage' : 'Verset'} ${v.a} à reprendre : récitez-le à nouveau depuis le début.` + (S.tries[gid] >= 3 ? ' <button type="button" onclick="nhSkipVerse()" style="text-decoration:underline;font-weight:700">Passer ce verset</button>' : ''));
    return { ...r, changed: true, show: bad };
  };
  window.nhSkipVerse = () => {
    const S = FINDER.session;
    if (!S || !S.block) return;
    S.gateFloor = S.block.ve + 1; S.committed = S.block.ve + 1; S.pos = S.committed; S.tokOff = S.block.flatLen; S.block = null;
  };
})();
