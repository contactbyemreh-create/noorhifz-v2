
    // -----------------------------------------------------------------------
    // 10. HIFZ MEMORIZATION TEST & FRIEND CHALLENGE SCORE
    // -----------------------------------------------------------------------
    function getQuizRank(pct) {
      if (pct >= 95) return 'Maître Hafiz';
      if (pct >= 80) return 'Hafiz en route';
      if (pct >= 60) return 'Récitant assidu';
      if (pct >= 40) return 'Étudiant motivé';
      return 'Apprenti';
    }

    // Préparation et déroulement du quiz : js/quiz-core.js et js/23-quiz.js.
    function resetQuizToSetup() {
      document.getElementById('quizResultPanel').classList.add('hidden');
      document.getElementById('quizActivePanel').classList.add('hidden');
      document.getElementById('quizSetupPanel').classList.remove('hidden');
    }

    function shareChallengeScore() {
      const totalPts = state.quiz.questions.length * 10;
      const pct = totalPts > 0 ? Math.round((state.quiz.score / totalPts) * 100) : 0;
      const rank = getQuizRank(pct);
      const text = `Défi NoorHifz : ${state.quiz.playerName} a obtenu ${pct}% (${rank}) au Test de Mémorisation du Coran ! Ferez-vous mieux ?`;
      copyTextFallback(text, 'Message de défi copié dans le presse-papiers !');
    }

    function addFriendScore(e) {
      e.preventDefault();
      const name = document.getElementById('friendNameInput').value.trim();
      const score = Math.max(0, Math.min(100, Number(document.getElementById('friendScoreInput').value) || 0));
      if (!name) return;
      state.leaderboard.push({
        name,
        score,
        rank: getQuizRank(score),
        date: 'Ajouté'
      });
      state.leaderboard.sort((a, b) => b.score - a.score);
      saveState();
      renderLeaderboard();
      document.getElementById('friendNameInput').value = '';
      document.getElementById('friendScoreInput').value = '';
      showToast(`Score de ${name} (${score}%) ajouté au classement.`, 'success');
    }

    function clearLeaderboard() {
      state.leaderboard = [];
      saveState();
      renderLeaderboard();
      showToast('Classement réinitialisé.', 'info');
    }

    function renderLeaderboard() {
      const list = document.getElementById('leaderboardList');
      if (!state.leaderboard.length) {
        list.innerHTML = `<p class="text-xs text-slate-500 py-6 text-center">Aucun score enregistré pour le moment.</p>`;
        return;
      }
      list.innerHTML = state.leaderboard.map((entry, idx) => `
        <div class="flex items-center justify-between p-3 rounded-2xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200/70 dark:border-slate-700">
          <div class="flex items-center gap-3">
            <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold ${
              idx === 0 ? 'bg-gold-400/30 text-gold-600 dark:text-gold-400' : 'bg-stone-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
            }">#${idx + 1}</span>
            <div>
              <p class="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">${escapeHtml(entry.name)}</p>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">${escapeHtml(entry.rank)} • ${escapeHtml(entry.date)}</p>
            </div>
          </div>
          <span class="text-sm sm:text-base font-extrabold text-noor-700 dark:text-noor-400">${entry.score}%</span>
        </div>
      `).join('');
    }

    // -----------------------------------------------------------------------
    // 11. USER PROGRESS DASHBOARD & CUSTOM KUTUB / MEMORIZATION PACKS
    // -----------------------------------------------------------------------
    function markCurrentSurahMemorized() {
      const meta = SURAHS_META[state.currentSurah - 1] || SURAHS_META[0];
      const keys = Array.from({ length: Number(meta[4]) || 0 }, (_, i) => `${state.currentSurah}:${i + 1}`);
      state.memorizedVerses = [...new Set([...state.memorizedVerses, ...keys])];
      if (!state.memorizedSurahs.includes(state.currentSurah)) state.memorizedSurahs.push(state.currentSurah);
      saveState();
      renderMemorizedVerseSelector();
      renderDashboard();
      showToast(`Tous les versets de la sourate ${state.currentSurah} sont marqués comme connus.`, 'success');
    }

    function toggleMemorizedSurah(surahNum) {
      const idx = state.memorizedSurahs.indexOf(surahNum);
      const meta = SURAHS_META[surahNum - 1] || SURAHS_META[0];
      const keys = Array.from({ length: Number(meta[4]) || 0 }, (_, i) => `${surahNum}:${i + 1}`);
      if (idx >= 0) {
        state.memorizedSurahs.splice(idx, 1);
        state.memorizedVerses = state.memorizedVerses.filter((key) => !key.startsWith(`${surahNum}:`));
      } else {
        state.memorizedSurahs.push(surahNum);
        state.memorizedVerses = [...new Set([...state.memorizedVerses, ...keys])];
      }
      saveState();
      renderDashboard();
      renderMemorizedVerseSelector();
    }

    function installPresetPack(packKey) {
      if (packKey === 'hisn') {
        if (state.kutub.some(k => k.id === 'preset-hisn')) {
          showToast('Pack Invocations Matin/Soir déjà installé.', 'info');
          return;
        }
        state.kutub.unshift({
          id: 'preset-hisn',
          title: 'Invocations Matin & Soir (Sélection)',
          category: 'Adhkar',
          items: [
            'أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ — Nous voici au matin et la royauté appartient à Allah.',
            'اللَّهُمَّ بِكَ أَصْبَحْنَا وَبِكَ أَمْسَيْنَا — Ô Allah, c’est par Toi que nous atteignons le matin et le soir.'
          ]
        });
      } else if (packKey === 'nawawi') {
        if (state.kutub.some(k => k.id === 'preset-nawawi')) {
          showToast('Pack 40 Hadiths (Extraits) déjà installé.', 'info');
          return;
        }
        state.kutub.unshift({
          id: 'preset-nawawi',
          title: 'Les 40 Hadiths — Extraits Fondamentaux',
          category: 'Hadith',
          items: [
            'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ — Les actions ne valent que par les intentions.',
            'مِنْ حُسْنِ إِسْلَامِ الْمَرْءِ تَرْكُهُ مَا لَا يَعْنِيهِ — Faire partie du bon Islam d’une personne est de délaisser ce qui ne le concerne pas.'
          ]
        });
      }
      saveState();
      renderDashboard();
      showToast('Pack ajouté à vos Kutub.', 'success');
    }

    function addCustomKitab(e) {
      e.preventDefault();
      const title = document.getElementById('kitabTitleInput').value.trim();
      const category = (document.getElementById('kitabCategoryInput').value || 'Mémorisation').trim();
      const rawItems = document.getElementById('kitabItemsInput').value.trim();
      if (!title || !rawItems) return;

      let parsedItems = [];
      try {
        const maybeJson = JSON.parse(rawItems);
        const arr = Array.isArray(maybeJson) ? maybeJson : (maybeJson && typeof maybeJson === 'object' ? Object.values(maybeJson).find(Array.isArray) : null);
        if (Array.isArray(arr)) {
          parsedItems = arr.map(x => typeof x === 'string' ? x : (x.text || x.arabic || JSON.stringify(x)));
        }
      } catch (_) {
        parsedItems = rawItems.split('\n').map(line => line.trim()).filter(Boolean);
      }

      if (!parsedItems.length) {
        showToast('Ajoutez au moins une ligne ou un élément JSON.', 'warn');
        return;
      }

      state.kutub.unshift({
        id: `kitab-${Date.now()}`,
        title,
        category,
        items: parsedItems
      });
      saveState();
      renderDashboard();
      document.getElementById('kitabTitleInput').value = '';
      document.getElementById('kitabItemsInput').value = '';
      showToast(`Kitab "${title}" enregistré.`, 'success');
    }

    function deleteKitab(id) {
      state.kutub = state.kutub.filter(k => k.id !== id);
      if (state.studySource === id) setStudySource('quran');
      saveState();
      renderDashboard();
      showToast('Kitab supprimé.', 'info');
    }

    function exportKutubJson() {
      const jsonStr = JSON.stringify(state.kutub, null, 2);
      copyTextFallback(jsonStr, 'JSON des Kutub copié dans le presse-papiers !');
    }

    function renderDashboard() {
      populateStudySourceSelect();
      document.getElementById('kpiMemorizedSurahs').textContent = `${state.memorizedSurahs.length} / 114`;
      document.getElementById('kpiReviewedVerses').textContent = String(state.reviewedVerses.length);
      document.getElementById('kpiBestQuiz').textContent = `${state.bestQuizScore}%`;
      document.getElementById('kpiKutubCount').textContent = String(state.kutub.length);
      renderFragileVerses();

      const grid = document.getElementById('memorizedSurahsGrid');
      grid.innerHTML = SURAHS_META.map(([num, enName]) => {
        const checked = state.memorizedSurahs.includes(num);
        return `
          <button type="button" onclick="toggleMemorizedSurah(${num})" class="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold border text-left transition ${
            checked
              ? 'bg-noor-50 dark:bg-noor-950/50 border-noor-400 text-noor-800 dark:text-noor-200'
              : 'bg-stone-50 dark:bg-slate-800/60 border-stone-200/70 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }">
            <span class="truncate">${num}. ${escapeHtml(enName)}</span>
            <span>${checked ? '✓' : '+'}</span>
          </button>
        `;
      }).join('');

      const kContainer = document.getElementById('kutubListContainer');
      if (!state.kutub.length) {
        kContainer.innerHTML = `<p class="text-xs text-slate-500 py-4 text-center">Aucun Kitab personnalisé pour le moment. Installez un pack rapide ou créez le vôtre ci-dessus.</p>`;
        return;
      }

      kContainer.innerHTML = state.kutub.map(kitab => `
        <div class="rounded-2xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/50 p-4 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div>
              <span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-noor-100 dark:bg-noor-900/60 text-noor-800 dark:text-noor-200">${escapeHtml(kitab.category)}</span>
              <h4 class="text-sm font-extrabold text-slate-900 dark:text-white mt-1">${escapeHtml(kitab.title)}</h4>
            </div>
            <button type="button" onclick="deleteKitab('${kitab.id}')" class="text-xs font-bold text-rose-600 hover:underline">Supprimer</button>
          </div>
          <ul class="space-y-1.5">
            ${kitab.items.map((item, i) => `
              <li onclick="this.classList.toggle('hifz-masked-block')" class="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-stone-200/60 dark:border-slate-800 text-xs sm:text-sm cursor-pointer" title="Cliquer pour masquer/révéler en mode révision">
                <span class="font-bold text-noor-700 dark:text-noor-400 mr-1.5">${i + 1}.</span>
                <span>${escapeHtml(item)}</span>
              </li>
            `).join('')}
          </ul>
        </div>
      `).join('');
    }

    // -----------------------------------------------------------------------
    // 12. BACKEND STARTER COPY & DOWNLOAD + UTILITIES
    // -----------------------------------------------------------------------




    function copyTextFallback(text, successMsg) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showToast(successMsg, 'success');
      } catch (_) {
        showToast('Copie manuelle requise.', 'warn');
      }
      ta.remove();
    }

    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    // -----------------------------------------------------------------------
    // 13. INITIALIZATION
