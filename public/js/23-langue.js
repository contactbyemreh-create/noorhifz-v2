// Langue de l'interface : suit la langue de traduction choisie (textes principaux).
(() => {
  const codes = ['en', 'es', 'tr', 'de', 'id', 'ur', 'bn', 'ru'];
  const lang = (localStorage.getItem('nh_lang') || 'fr').slice(0, 2);
  // Changer de langue recharge la page pour repartir du texte d'origine.
  document.addEventListener('change', (e) => {
    if (e.target.matches('.nh-view select')) setTimeout(() => location.reload(), 100);
  });
  const col = codes.indexOf(lang);
  if (col < 0) return;
  document.documentElement.lang = lang;
  const rows = `Lecture|Reading|Lectura|Okuma|Lesen|Baca|تلاوت|পড়া|Чтение
Mémoriser|Memorise|Memorizar|Ezberle|Auswendig|Hafalkan|حفظ|মুখস্থ|Учить
Révisions|Revision|Repasos|Tekrar|Wiederholen|Murajaah|دہرائی|পুনরাবৃত্তি|Повторы
Défis|Challenges|Retos|Hedefler|Aufgaben|Tantangan|چیلنج|চ্যালেঞ্জ|Задания
Mon espace|My space|Mi espacio|Alanım|Mein Bereich|Akun saya|میرا صفحہ|আমার পাতা|Мой раздел
Réglages|Settings|Ajustes|Ayarlar|Einstellungen|Pengaturan|ترتیبات|সেটিংস|Настройки
Suivante|Next|Siguiente|Sonraki|Weiter|Berikutnya|اگلا|পরবর্তী|Далее
Précédente|Previous|Anterior|Önceki|Zurück|Sebelumnya|پچھلا|পূর্ববর্তী|Назад
Indice|Hint|Pista|İpucu|Hinweis|Petunjuk|اشارہ|ইঙ্গিত|Подсказка
Page du Mushaf|Mushaf page|Página del Mushaf|Mushaf sayfası|Mushaf-Seite|Halaman Mushaf|مصحف کا صفحہ|মুসহাফ পৃষ্ঠা|Страница мусхафа
Verset par verset|Verse by verse|Verso por verso|Ayet ayet|Vers für Vers|Ayat per ayat|آیت بہ آیت|আয়াত ধরে|По аятам
Réglages d'affichage|Display settings|Ajustes de vista|Görünüm ayarları|Anzeige|Tampilan|ڈسپلے|প্রদর্শন|Вид
Sourates Mémorisées|Surahs memorised|Suras memorizadas|Ezberlenen sureler|Gelernte Suren|Surah dihafal|حفظ شدہ سورتیں|মুখস্থ সূরা|Выученные суры
Versets Révisés|Verses revised|Aleyas repasadas|Tekrar edilen ayetler|Wiederholte Verse|Ayat diulang|دہرائی گئی آیات|পুনরাবৃত্ত আয়াত|Повторено аятов
Meilleur Score Test|Best test score|Mejor puntuación|En iyi puan|Bestes Ergebnis|Skor terbaik|بہترین اسکور|সেরা স্কোর|Лучший результат
Mon plan de Hifdh|My Hifz plan|Mi plan de Hifz|Hıfz planım|Mein Hifz-Plan|Rencana hafalan|میرا حفظ منصوبہ|আমার হিফজ পরিকল্পনা|Мой план хифза
Objectifs|Goals|Objetivos|Amaçlar|Ziele|Target|اہداف|লক্ষ্য|Цели
Erreurs|Errors|Errores|Hatalar|Fehler|Kesalahan|غلطیاں|ভুল|Ошибки
Bloquer sur erreur|Stop on error|Parar en error|Hatada dur|Bei Fehler anhalten|Berhenti jika salah|غلطی پر رکیں|ভুলে থামুন|Стоп при ошибке
Corriger avec l'IA|Check with AI|Corregir con IA|Yapay zekâ ile kontrol|Mit KI prüfen|Periksa dengan AI|AI سے جانچیں|AI দিয়ে যাচাই|Проверить с ИИ`;
  const map = new Map(rows.split('\n').map((r) => { const c = r.split('|'); return [c[0], c[col + 1]]; }));
  const translate = (node) => {
    const raw = node.nodeValue, key = raw.trim().replace(/’/g, "'");
    if (map.has(key)) node.nodeValue = raw.replace(raw.trim(), map.get(key));
  };
  const walk = (root) => {
    if (root.nodeType === 3) return translate(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) translate(w.currentNode);
  };
  walk(document.body);
  new MutationObserver((list) => list.forEach((m) => {
    if (m.type === 'characterData') translate(m.target); else m.addedNodes.forEach(walk);
  })).observe(document.body, { childList: true, subtree: true, characterData: true });
})();
