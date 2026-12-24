/**
 * NoorHifz v2.1 - Barre de commandes rapides pour la page de lecture / versets
 * À charger en bas de public/index.html : <script src="/js/lecture-toolbar.js" defer></script>
 * Ne supprime AUCUNE fonction existante et préserve la page Mushaf Madani.
 */
(function () {
  function initQuickToolbar() {
    if (document.getElementById("nh-quick-toolbar")) return;

    const toolbar = document.createElement("div");
    toolbar.id = "nh-quick-toolbar";
    toolbar.innerHTML = `
      <div class="nh-tb-group">
        <button type="button" class="nh-btn-play" id="nh-tb-play" title="Écouter la page">▶ Écouter</button>
        <button type="button" id="nh-tb-mushaf" title="Basculer Mushaf Madani / Texte">📖 Mushaf</button>
      </div>
      <div class="nh-tb-group">
        <button type="button" class="nh-btn-menu" id="nh-tb-menu-toggle" title="Sourate & options">☰ Sourate / Plus</button>
      </div>
    `;

    const menu = document.createElement("div");
    menu.id = "nh-quick-menu";
    menu.innerHTML = `
      <div>
        <label for="nh-tb-surah">Changer de sourate</label>
        <select id="nh-tb-surah">
          <option value="">Sélectionner une sourate...</option>
        </select>
      </div>
      <div>
        <label for="nh-tb-mode">Mode d'affichage</label>
        <button type="button" id="nh-tb-toggle-view">Afficher / Masquer le Mushaf Madani</button>
      </div>
      <div>
        <button type="button" id="nh-tb-hint">💡 Afficher un indice</button>
      </div>
      <div>
        <button type="button" id="nh-tb-open-settings">⚙ Ouvrir tous les paramètres</button>
      </div>
    `;

    document.body.prepend(menu);
    const mainTarget = document.querySelector("main, .reader-container, #app") || document.body;
    mainTarget.parentNode.insertBefore(toolbar, mainTarget);

    // Remplit le sélecteur de sourates depuis un <select> existant s'il est présent dans l'app
    const existingSurahSelect = document.querySelector('select[id*="surah"], select[id*="sourate"], select[name*="surah"]');
    const tbSurah = menu.querySelector("#nh-tb-surah");
    if (existingSurahSelect && existingSurahSelect.options.length > 0) {
      tbSurah.innerHTML = existingSurahSelect.innerHTML;
      tbSurah.value = existingSurahSelect.value;
      tbSurah.addEventListener("change", () => {
        existingSurahSelect.value = tbSurah.value;
        existingSurahSelect.dispatchEvent(new Event("change", { bubbles: true }));
        menu.classList.remove("is-open");
      });
    } else {
      tbSurah.addEventListener("change", () => {
        const settingsBtn = document.querySelector('[data-action="settings"], #btn-settings, .btn-settings');
        if (settingsBtn) settingsBtn.click();
        menu.classList.remove("is-open");
      });
    }

    // Bouton Écouter -> déclenche le lecteur audio existant de l'app
    toolbar.querySelector("#nh-tb-play").addEventListener("click", () => {
      const playBtn = document.querySelector('#btn-play, .btn-play, [data-action="play"], .audio-player button');
      if (playBtn) playBtn.click();
    });

    // Bouton Mushaf -> garde toujours accès à la vue Mushaf Madani
    const toggleMushaf = () => {
      const mushafToggle = document.querySelector('#btn-mushaf, [data-mode="mushaf"], [data-action="toggle-mushaf"]');
      if (mushafToggle) {
        mushafToggle.click();
      } else {
        const mushafEl = document.querySelector(".mushaf-view, #mushaf-page, .mushaf-container");
        if (mushafEl) {
          const isHidden = getComputedStyle(mushafEl).display === "none";
          mushafEl.style.display = isHidden ? "block" : "none";
        }
      }
      menu.classList.remove("is-open");
    };
    toolbar.querySelector("#nh-tb-mushaf").addEventListener("click", toggleMushaf);
    menu.querySelector("#nh-tb-toggle-view").addEventListener("click", toggleMushaf);

    // Menu déroulant
    toolbar.querySelector("#nh-tb-menu-toggle").addEventListener("click", (e) => {
      e.stopPropagation();
      menu.classList.toggle("is-open");
    });

    document.addEventListener("click", (e) => {
      if (!menu.contains(e.target) && e.target.id !== "nh-tb-menu-toggle") {
        menu.classList.remove("is-open");
      }
    });

    // Indice
    menu.querySelector("#nh-tb-hint").addEventListener("click", () => {
      const hintBtn = document.querySelector('#btn-indice, .btn-indice, [data-action="hint"]');
      if (hintBtn) hintBtn.click();
      menu.classList.remove("is-open");
    });

    // Paramètres complets
    menu.querySelector("#nh-tb-open-settings").addEventListener("click", () => {
      const settingsBtn = document.querySelector('#btn-settings, .btn-settings, [data-action="settings"], .header-controls button:last-child');
      if (settingsBtn) settingsBtn.click();
      menu.classList.remove("is-open");
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initQuickToolbar);
  } else {
    initQuickToolbar();
  }
})();
