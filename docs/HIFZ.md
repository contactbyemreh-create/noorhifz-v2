# Hifz : masquage, révisions espacées, progression

Code : `public/js/hifz-core.js` (logique pure, testée) et `public/js/22-revision.js` (affichage).
Données : `state.srs` (cartes) et `state.reviewLog` (historique), synchronisés avec le reste de la progression.

## Masquage
`NHHifz.maskPlan(mode, nombreDeMots, texteDuVerset)` renvoie un tableau « mot caché ou non ».
Modes : `none`, `verses`, `first-word`, `words-even`, `third`, `one-word`, `last-word`, `half`, `pick`.
`third` et `one-word` tirent les mots avec un générateur initialisé par le texte du verset : le résultat est stable.
`pick` ne cache rien au départ : chaque toucher masque ou réaffiche un mot (réglage valable pour la visite en cours).
Le bouton « Indice » révèle le prochain mot caché du verset actif.

## Calendrier de révision
Une carte par verset mémorisé : `{ b, d, n, l, t, e }`
(boîte 0 à 7, prochaine date `AAAA-MM-JJ`, révisions réussies, oublis, dernier passage en ms, dernier résultat 0/1/2).

| Résultat | Effet |
|---|---|
| su (révision due) | boîte +1, prochaine date = aujourd'hui + écart de la nouvelle boîte (0, 1, 3, 7, 14, 30, 60, 120 jours) |
| su (pas encore due) | aucun changement : s'entraîner plus tôt ne fait pas avancer |
| hésité | boîte inchangée ; si due, revue dans la moitié de l'écart (1 jour au minimum) |
| oublié | boîte −2, oubli +1, revue le lendemain ; le verset est « difficile » jusqu'à la prochaine réussite |

Les écarts sont des valeurs de départ prudentes, pas des constantes validées sur des données d'utilisateurs : à ajuster après usage réel.

États : **difficile** (dernier résultat oublié, ou 2 oublis et boîte < 4, ou 5 erreurs de récitation et boîte < 4) ;
**maîtrisé** (boîte ≥ 5 et ≥ 5 réussites : donc au moins 5 jours distincts et 30 jours d'écart atteints) ;
sinon **récent** (boîte ≤ 2) ou **en consolidation**.
Aucun chemin ne permet de maîtriser un verset en une récitation : c'est vérifié par les tests.

Cartes : créées à la volée pour chaque verset coché (première révision le lendemain, étalée de 10 versets par jour si beaucoup sont cochés
d'un coup), supprimées quand le verset est décoché (`NHHifz.reconcile`, appelé par `saveState`).

## Sources d'une révision
1. Séance (onglet Révisions) : auto-évaluation su / hésité / oublié.
2. Récitation au micro : à l'arrêt, `nhOnSessionEnd` note chaque verset mémorisé couvert en entier
   (0 erreur : su ; 0 erreur après reprise en mode strict, ou ≤ 15 % d'erreurs (au moins 1 tolérée) : hésité ; plus : oublié).
   La reconnaissance vocale se trompe : une note issue du micro est une estimation, jamais un jugement de Tajwid.
3. Case « révisé » du lecteur : compte comme « su ».

## Progression
`NHHifz.progress` : par sourate et par Juz (début de chaque Juz dans `JUZ_START`, vérifié contre la colonne Juz de `SURAHS_META`
et contre les effectifs publiés : 148, 111, 126… 564 versets, total 6 236).

## Synchronisation
`sync-core.js` : `mergeCards` (fusion à trois, la révision la plus récente gagne si deux appareils ont révisé le même verset ;
un verset supprimé quelque part l'est partout) et `mergeLog` (réunion sans doublon, 300 dernières).
Serveur (`routes/progress.js`) : `cleanSrs` et `cleanReviewLog` valident et bornent ; absents d'une ancienne page, les champs stockés sont conservés.
Taille maximale : 6 236 cartes ≈ 0,4 Mo, sous la limite de 1 Mo de la requête.

## Limites connues
- Pas de réglage du nombre de versets par séance (10) ni des écarts.
- Le mode « Je choisis les mots » ne garde pas les mots choisis d'une visite à l'autre.
- Le suivi par Juz suppose le Mushaf de Médine (15 lignes) ; les livres (Kutub) n'ont pas de calendrier.
- Non testé sur appareil réel dans cet environnement : voir « Reste à vérifier » dans le compte rendu de phase.
