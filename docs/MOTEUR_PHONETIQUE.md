# Moteur de correction phonétique — état v33

Ce document dit ce qui fonctionne, ce qui n'a PAS été vérifié et ce qui manque. Rien ici n'est un résultat mesuré sur des récitations réelles.

## 1. Audit du moteur v32
- **Whisper Tarteel** (`asr-worker.js`, conversion ONNX `yaltaieh/whisper-base-ar-quran-onnx`, q8/q4) : suivi en direct (`08`), correction mot à mot (`19`). Juge les mots, pas les voyelles.
- **Hisnlabs/tajweed-v2** (`tajweed-worker.js`, int8 23 Mo, Hafs, CTC, révision figée) : sons entendus → tashkil (`tajweed-core.js › tashkil`) et 4 règles (ikhfa, iqlab, ghunna, qalqala).
- **Gemini** (`09`) : explication facultative, clé de l'utilisateur.
- Défauts corrigés en v33 : aucun instant conservé ; une seule probabilité par son ; verdict binaire ; audio décodé deux fois, normalisé pour Whisper seulement ; décodage écrit trois fois ; deux appels simultanés du worker tajweed pouvaient s'écraser ; DFT 400 points directe.
- Défauts restants : voir §8.

## 2. Architecture
| Rôle | Module | État |
|---|---|---|
| Reconnaissance phonétique | `tajweed-worker.js` + `tajweed-core.js` (`logMel`, `decode`) | opérationnel (tajweed-v2) |
| Mots et verset | `asr-worker.js`, `recite-core.js › align` | opérationnel (Whisper) |
| Alignement phonèmes ↔ lettres | `tajweed-core.js › inspect` (alignement consonnes attendues/entendues, instants par son) | opérationnel, limité (§8) |
| Règles tashkil / tajwid | `inspect`, `analyze` | tashkil + 4 règles ; madd non jugé |
| Validation secondaire | Gemini, explicative seulement | inchangé |

Le tashkil n'est jamais jugé par Whisper dans le nouveau chemin. L'ancien indicateur orange « à vérifier » (diacritiques de Whisper, `20-tashkeel.js`, `vowelDiff`) est conservé comme indication faible, jamais comme erreur.

## 3. Modèles retenus
- **tajweed-v2** : retenu (déjà intégré, licence Apache-2.0 indiquée dans le code).
- **Whisper Tarteel** : retenu pour les mots seulement.
- **TajweedFormer V4 (licence NPL-1.3), Quran Muaalem W2V-BERT (`uabbas79`)** : NON évalués, NON intégrés. Je n'ai pas pu lire leurs fiches ni leurs licences (pas d'accès réseau pendant ce travail). Règle : aucune intégration tant que la licence n'a pas été lue et jugée compatible avec une vente de l'application, et tant qu'une exécution locale (taille, ONNX) n'est pas confirmée.

## 4. Licences
Seules sont mentionnées celles déjà écrites dans le code (Apache-2.0 pour tajweed-v2 et Tarteel). **Non vérifié à nouveau.** À faire à la main : lire les licences des deux modèles ci-dessus et des fichiers de poids.

## 5. Code modifié (v33)
`js/tajweed-core.js` (FFT, `decode` avec instants, `inspect`, verdicts), `tajweed-worker.js` (instants en secondes), `js/audio-core.js` (nouveau), `js/19-correction-mots.js`, `js/21-tajweed.js` (3 niveaux, réécoute, file d'attente), `css/lecture.css`, `sw.js` (v33), `index.html`.

Verdicts par lettre : `certain` (confiance ≥ 0,9), `probable` (≥ 0,7), `incertain` (< 0,7, jamais affiché comme erreur), `correct`, `non_juge`. **Ces seuils sont des valeurs de départ, non calibrées.**

## 6. Tests
`npm test` : 44 tests (32 existants + 12). Nouveaux : FFT identique à la DFT directe, instants et confiance du décodage, trois niveaux de confiance, rapport par lettre, audio partagé, formules du benchmark (sur des exemples inventés qui vérifient seulement l'arithmétique).

## 7. Benchmark
Aucune mesure n'a été faite : il n'existe pas ici d'enregistrements annotés. L'outillage est prêt : `node bench/run.mjs resultats.json` calcule PER, précision, rappel et faux positifs par type d'erreur (« non mesurable » plutôt qu'un faux 0 %). Protocole : enregistrements annotés par des personnes compétentes en tajwid, avec chaque erreur de la liste du cahier des charges, bruit, respirations, smartphones, et récitants absents du développement.

## 8. Limites restantes
- Madd, durée des voyelles, idgham, hamzat al-wasl : non jugés.
- Dernière lettre du verset et voyelle avant l'arrêt : non jugées.
- Alignement au niveau des consonnes, sans phonémisation complète de Hafs ; hors Hafs, pas encore de paramétrage (le modèle accepte un identifiant de riwaya, seul Hafs est utilisé).
- Seuils non calibrés ; précision réelle inconnue.
- Normalisation du niveau sonore (gain ≤ ×8) maintenant appliquée aussi à tajweed-v2 : effet à valider sur des enregistrements réels. Désactivation : `localStorage.nh_norm = '0'`.
- Réduction de bruit et découpage par respirations : non ajoutés (le CTC ignore les silences, mais cela n'est pas mesuré). Les options du micro (suppression du bruit, gain automatique du navigateur) sont inchangées.
- Erreurs affichées dans le panneau de correction, pas encore peintes dans le Mushaf après enregistrement.
- Un seul thread WebAssembly (page non isolée : COEP absent ; l'ajouter risque de bloquer des ressources externes).
- Modèles non intégrés : TajweedFormer, W2V-BERT. Un serveur GPU n'a pas été chiffré.
- Le code n'a été exécuté que sous Node : aucune exécution dans un navigateur ni avec le vrai modèle ONNX.

## 9. Déploiement
1. `npm test` doit afficher 44 réussis.
2. Pousser sur GitHub, puis déployer comme avant (`README_NoorHifz_Cloudflare.md`). Aucune migration D1, aucune nouvelle dépendance.
3. Le service worker passe en `noorhifz-v33` ; les modèles déjà téléchargés sont conservés.
4. Tester sur un téléphone Android : récitation correcte, puis une récitation avec une voyelle volontairement fausse, puis une shadda oubliée.

## 10. Fonctionnalités réellement opérationnelles (testées sous Node uniquement)
Instants par son, confiance par son, verdicts par lettre, trois niveaux d'affichage, réécoute d'un passage, file d'attente du worker, FFT, audio partagé, mesures du benchmark. À valider dans un navigateur : lecture de la tranche audio, rendu des trois niveaux.
