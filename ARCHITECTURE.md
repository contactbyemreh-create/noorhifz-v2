# Architecture

## Frontend (`public/`)
Scripts classiques chargés dans l'ordre par `index.html` (portée globale partagée : l'ordre compte).
`js/01` données, `02` état, `03` livres et Hifz, `04` compte, synchronisation, admin, `05` lecteur, `06` audio,
`07` suivi vocal, `08` mode précis, `09` correction Gemini, `10` quiz et Kutub, `11` interface, `12` PWA,
`13`-`18` affichage, mushaf, synchronisation, espaces, mode strict, fréquentation.
`21` tashkil et tajwid (`tajweed-core.js`, `tajweed-worker.js`), audio partagé `audio-core.js`. Détails : `docs/MOTEUR_PHONETIQUE.md`.
`modules.js` : objectifs, examen, passages fragiles.
`hifz-core.js` (fonctions pures : masquage, calendrier de révision, Juz, progression) et `22-revision.js` (séance, onglets Révisions et Mémoriser, bouton Indice). Détails : `docs/HIFZ.md`.

Tout nouveau fichier doit être ajouté à `SHELL_FILES` dans `sw.js`.
Après un ajout de classe Tailwind : `npm install` puis `npm run build:css`.

## Backend (`src/`)
`worker.js` point d'entrée, `lib/` outils communs, `routes/` une famille de routes par fichier.
Tests : `npm test`.

Phases 8 et 9 : `library.js` (bibliothèque et son administration), `quiz-core.js` (questions, fonctions pures) et `23-quiz.js`,
`24-defis.js` (API `src/routes/challenges.js`), `25-hors-ligne.js`. Caches `noorhifz-data-v1` et `noorhifz-audio-v1` conservés entre les versions.
