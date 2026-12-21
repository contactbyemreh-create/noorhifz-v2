(() => {
  const box = document.getElementById('surahContentContainer');
  const bar = document.createElement('div');
  bar.id = 'nhActions';
  bar.innerHTML = '<button type="button">Écouter / Pause</button><button type="button" aria-pressed="false">Plein écran</button><button type="button">Réglages</button>';
  const [play, full, settings] = bar.children;
  play.onclick = () => togglePlayCurrentVerse();
  full.onclick = () => { const on = document.body.classList.toggle('nh-focus'); full.textContent = on ? 'Quitter' : 'Plein écran'; full.setAttribute('aria-pressed', on); };
  settings.onclick = () => openSettings();
  document.getElementById('readToolbar').after(bar);
  // La basmala passe sur sa propre ligne ; les mots gardent leur index pour la correction.
  const plain = (w) => normalizeArabic(w.textContent).replace(/\u0640/g, '').trim();
  const split = () => box.querySelectorAll('[id^="mushaf-verse-"], [id^="verse-card-"] .quran-text').forEach((verse) => {
    if (verse.querySelector('.nh-basmala')) return;
    const words = [...verse.querySelectorAll(':scope > .voice-word')].slice(0, 4);
    if (words.length < 4 || words.map(plain).join(' ') !== 'بسم الله الرحمن الرحيم') return;
    const line = document.createElement('span');
    line.className = 'nh-basmala';
    words[0].before(line);
    while (line.nextSibling) { const n = line.nextSibling; line.append(n); if (n === words[3]) break; }
  });
  new MutationObserver(split).observe(box, { childList: true, subtree: true });
  split();
})();
