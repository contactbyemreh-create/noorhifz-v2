## v36 — Finition commerciale, Tashkeel strict & 20 récitateurs
- **Détection du Tashkeel renforcée (mode « Hafiz strict » par défaut)** :
  - Utilise la confiance maximale du phonème (`spans[i].p`) au lieu de la seule 1re trame CTC (qui masquait de vraies erreurs).
  - Filtre les lettres orthographiquement muettes (Lam Shamsiyya, Hamzat al-Wasl non initiale, Idgham complet, Alif muet) avant l'alignement pour ne plus casser l'ancrage sur les lettres solaires (`ٱلرَّحْمَٰنِ`, `ٱلدِّينِ`, etc.).
  - Détecte les voyelles de fin de mot (*i‘rab*) omises en liaison sans pause (< 220 ms), les confusions voyelle ↔ soukoun, la shadda oubliée ou ajoutée en trop, et le tanwin sans nounation.
  - Connecte le modèle phonétique `Hisnlabs/tajweed-v2` **en direct** lors du suivi vocal (mode Précis) avec peinture directe sur le Mushaf (`.nh-tk-err` rouge ondulé pour erreur certaine, `.nh-tk` orange pour probable).
  - Panneau de correction enrichi : score de fidélité Tashkeel (%), bascule instantanée Strict / Standard / Souple sans relancer le modèle, réécoute de la syllabe exacte et comparaison rapide avec le récitateur.
  - Mise à jour de `09-correction-gemini.js` vers `gemini-2.5-flash` / `gemini-2.5-pro` / `gemini-2.0-flash` avec prompt d'audit tashkeel lettre par lettre.
- **20 récitateurs (13 ajoutés)** classés par catégories (`<optgroup>`) : Murattal classiques, Apprentissage Hifz (*Al-Hussary Mu‘allim*), Imams du Haramain (*As-Sudais, Ash-Shuraym, Al-Muaiqly, Al-Dossary*), Voix contemporaines (*Al-Ghamidi, Ash-Shatri, Al-Qatami, Al-Ajamy, Jibreel, Ar-Rifai*), Mujawwad (*Abdul Basit, Al-Minshawi*) et Sourate complète (*Al-Luhaidan*).
- **Contrôles audio Hifz** : vitesse de lecture (`0.75×`, `1×`, `1.25×`, `1.5×`) et compteur de répétitions par verset (`×1`, `×3`, `×5`, `×10`, `∞`).
- **Regroupement UX & qualité commerciale** : barre d'actions de lecture unifiée en 3 pôles logiques (Écoute · Hifz/Tashkeel · Affichage), pilules vocales regroupées, onglets segmentés Mots / Tashkeel / Tajwid, raccourcis clavier desktop (`Espace`, `←/→`, `M`, `F`, `I`, `R`), sections Réglages structurées, et suppression des 8 fichiers résiduels de 1 octet.
- Service worker mis à jour en `noorhifz-v36` (caches texte, audio et modèles préservés).

## v35 — Phases 8, 9 et 10
- Bibliothèque : auteur, source (obligatoire pour publier), accès public ou réservé aux comptes, empreinte SHA-256 du texte, recherche, catégories, consultation avec références. Import JSON refusé en entier s'il est invalide.
- Quiz : verset suivant, compléter, sourate, numéro du verset, « Mes erreurs » ; bonne réponse montrée ; historique des scores. La basmala n'est plus incluse dans les questions.
- Défis entre amis : objectif partagé par code ou lien, progression partagée au choix, quitter ou supprimer.
- Hors ligne : téléchargement du Coran (texte, traduction, tafsir) et de l'audio par sourate ; ces données survivent aux mises à jour ; avis « Nouvelle version » ; raccourcis d'application.
- Récitateur Ali Al-Hudhaify.
- Commandes `db:init:remote`, `db:backup`, `deploy` ajoutées (le guide les citait sans qu'elles existent).
- **Migration D1** : `npm run db:init:remote` avant `deploy` (voir `DEPLOIEMENT.md`). `sw.js` → `noorhifz-v35`.

## v34 — Phase 7 : Hifz et révisions
- Masquage : 9 modes (aucun, tout, 1er mot, 1 mot sur 2, un tiers au hasard, un seul mot, dernier mot, seconde moitié, « je choisis les mots » au toucher). Le « hasard » est fixé par le verset : mêmes mots cachés à chaque affichage. Bouton **Indice** dans la lecture : révèle le mot suivant.
- Répétition espacée (`js/hifz-core.js`) : une carte par verset mémorisé, 8 boîtes (1, 3, 7, 14, 30, 60, 120 jours). Un verset n'est « maîtrisé » qu'après 5 révisions réussies à des jours différents (≥ 30 jours d'écart) ; réviser avant l'échéance ou plusieurs fois le même jour ne fait pas monter ; un oubli fait redescendre de 2 boîtes. Quatre états : récents, en consolidation, difficiles, maîtrisés.
- Onglet **Révisions** refait : séance de 10 versets (difficiles d'abord, puis les plus en retard ; indice de départ réglable ; écoute ; micro ; auto-évaluation su / hésité / oublié ; un oubli revient en fin de séance), répartition des états, erreurs récurrentes (marquables « corrigées »), historique des révisions.
- Onglet **Mémoriser** : grille de cases par verset, cocher/décocher une plage, progression par sourate et par **Juz** (clair : connus, foncé : maîtrisés), écoute en boucle sans texte.
- Récitation au micro : à l'arrêt, chaque verset mémorisé récité en entier est noté (sans erreur : su ; reprise ou 1 erreur tolérée : hésité ; plus : oublié). Verset commencé seulement : non noté.
- Grosse sourate cochée d'un coup : révisions étalées (10 versets par jour). Accueil : nombre de versets à réviser.
- Synchronisation : `srs` et `reviewLog` fusionnés « à trois » (la révision la plus récente gagne, un verset décoché disparaît partout) ; serveur : champs nettoyés et bornés, conservés par les anciennes pages. **Aucune migration D1** (JSON de progression). Export RGPD et suppression de compte : inclus d'office. Confidentialité mise à jour.
- Tests : 74 (dont `hifz.test.mjs`, `revision-ui.test.mjs`). `sw.js` → `noorhifz-v34`.

## v32 — Erreurs de tashkil
- La correction mot à mot vérifie automatiquement voyelles, shadda et lettres (tajweed-v2, Hafs). Tajwid sur demande. `sw.js` → `noorhifz-v32`.

## v31 — Tajwid expérimental (Hisnlabs/tajweed-v2)
- Après la correction mot à mot : bouton « Tajwid (expérimental) » (ikhfa, iqlab, ghunna, qalqala ; Hafs). Madd non jugés.
- Modèle de 23 Mo, révision figée, exécuté sur l’appareil.
- Les modèles téléchargés ne sont plus effacés à chaque mise à jour du service worker. `sw.js` → `noorhifz-v31`.

## v30 — Tashkeel en direct
- Mode précis : voyelles/shadda différentes en orange. Interrupteurs erreurs, tashkeel, blocage.

## v29 — Phase 6 (audio et correction)
- Correction mot à mot sur l’appareil, Gemini facultatif.
- Niveau du micro, réduction du bruit, longs enregistrements découpés.
- Tajwid non évalué ; voyelles signalées « à vérifier » seulement.

## v28 — Phase 5 : synchronisation et fiabilité
- Fusion « à trois » (`js/sync-core.js`) : deux appareils modifiés en même temps ou hors ligne ne s'écrasent plus ; décochages conservés ; erreurs et activité additionnées.
- Serveur : numéro de version (`rev`) contrôlé à chaque écriture (409 puis nouvelle fusion). Aucune migration D1. Les anciennes pages en cache restent acceptées sans effacer les nouveaux champs.
- Désormais synchronisés : objectifs, scores de quiz et d'examen, dernier verset lu ; activité gardée 400 jours.
- Envoi automatique, nouvel essai après coupure, reprise au retour du réseau, état affiché dans « Mon compte ». Deux onglets ne s'écrasent plus.
- Le premier verset ajouté d'une visite est maintenant compté dans l'activité.
- Ouverture : toujours le Mushaf de Médine, arabe seul (vue Verset et traductions : pour la visite en cours). `sw.js` → `noorhifz-v28`.

## v27 — Refonte visuelle
- Palette unique clair/sombre (`css/theme.css`), champs et boutons tactiles, focus visible, animations réduites sur demande.
- Accueil : reprise de lecture, objectif du jour, 7 derniers jours, Hifz.
- Micro flottant affiché seulement en Lecture et Mémoriser.
- Chargement animé ; en cas d'échec, message et « Réessayer » au lieu de faux versets.
- Polices hébergées avec le site (Inter, Amiri, Amiri Quran, licence OFL). `sw.js` → `noorhifz-v27`.

## v26 — Découpage en modules
- Frontend : `public/js/` et `public/css/` à la place des scripts et styles intégrés à `index.html`.
- Backend : `src/lib/` et `src/routes/`.
- Tailwind compilé (`npm run build:css` après tout ajout de classe) ; CDN et `unsafe-eval` retirés de la CSP.
- Scripts et styles : réseau d'abord dans le service worker. `sw.js` → `noorhifz-v26`.

## v25 — Sécurité et corrections urgentes
- Les données locales de chaque compte sont séparées (plus de mélange entre deux comptes sur le même appareil).
- Le serveur refuse une progression plus ancienne que celle enregistrée (409).
- Limitation des tentatives : atomique, et fermée en cas de panne D1. Limite ajoutée sur /api/track.
- Visites : adresse IP tronquée, plus de ville ni de région. Politique de confidentialité corrigée.
- « Se déconnecter de tous les appareils ». Apostrophe échappée. Tafsir figé sur un commit précis.
- Tests : `npm test`. `sw.js` → `noorhifz-v25`. Aucune migration D1.

## v24 — Réviser un livre (Kutub)
- Réglages → Mémorisation → **Je révise** : Le Coran (par défaut) ou n'importe quel kitab de « Mon espace ». Le choix est conservé d'une visite à l'autre.
- Le livre choisi remplace le Mushaf : mêmes réglages de masquage (1er mot, 1 mot sur 2, tout masqué), mêmes couleurs vert/rouge.
- Le bouton **Réciter** suit le texte du livre (passage trouvé automatiquement, mot à mot, son d'erreur, mode strict).
- Chaque livre ajouté apparaît automatiquement dans le choix ; supprimer le livre en cours ramène au Coran.
- L'ajout d'un livre accepte aussi un JSON de la forme {"paragraphes": [...]}.
- `sw.js` → `noorhifz-v24`.

## v23 — Correctif affichage lecture (mobile)
- Le panneau « Corriger avec l'IA » passe en fenêtre flottante en bas (il ne se superpose plus à la barre du haut).
- Barre du haut réellement fixe (le conteneur `overflow-hidden` cassait le `sticky`), boutons compacts, titre de sourate lisible, A− masqué en mode Livre.
- Micro plus petit, espace sous la page, boutons de navigation de page plus larges.

# Journal des modifications

## v33 — Moteur phonétique : instants, confiance, trois niveaux
- tajweed-v2 : chaque son garde son instant (secondes) et sa confiance maximale ; rapport lettre par lettre (`TajweedCore.inspect`) avec verdicts certain / probable / incertain ; une erreur n'est annoncée que si le modèle est assez sûr.
- Correction : trois niveaux au choix (Mots · Tashkil · Tajwid avancé) ; au niveau 1 le modèle de tashkil n'est pas téléchargé ; « Réécouter » rejoue le passage fautif.
- Audio : un seul décodage et un seul niveau sonore pour Whisper et tajweed-v2 (`js/audio-core.js`).
- Spectrogramme : FFT (environ 2 fois plus rapide, résultat identique vérifié par test). Worker : demandes mises en file.
- `bench/` : calcul du PER et des taux de détection (aucune donnée fournie). `docs/MOTEUR_PHONETIQUE.md` : audit, limites, déploiement. `sw.js` → `noorhifz-v33`.

## 2.1.0
- Objectif quotidien et activité des 7 derniers jours (données réelles).
- Synchronisation : historique des erreurs, activité et objectif (serveur : champs verseErrors, activity, dailyGoal ; pas de migration D1).

## 2.0.0
- Palette émeraude / ivoire / or.
- Cinq espaces : Lecture, Mémoriser, Révisions, Défis, Mon espace (accueil avec reprise de lecture).
- Barre du haut masquée uniquement dans Lecture sur téléphone.

## 1.16.0 — synchronisation
- Un verset ou une sourate décochés ne reviennent plus d’un autre appareil (version la plus récente gagnante).
- `worker.js` : champ `updatedAt` accepté (aucune migration D1).

## 1.15.0
- Thème noir (fond #121212, texte blanc) ; bouton Aa : Livre ⇄ Texte.

## 1.14.1
- A+ : le texte passe en gros caractères avec retour à la ligne (même thème) au lieu d’agrandir la page figée.

## 1.14.0 — lecture plein écran (style Tarteel)
- Sur téléphone : barre sourate/page/juz, page entière à l’écran, boutons A−/A+.

## 1.13.0
- Réglages d’affichage enregistrés ; par défaut arabe seul sur page Mushaf (le français n’est plus activé à chaque ouverture).
- Page suivante/précédente : retour en haut de page en douceur.

## 1.12.0
- Zoom de la page imprimée (100 à 220 %), mémorisé sur l’appareil.

## 1.11.1
- La détection automatique du verset tourne de nouveau la page imprimée au bon endroit.

## 1.11.0
- La page imprimée reste affichée avec le micro (mots verts/rouges) et en masquage.

## 1.10.1
- Le texte classique reste affiché tant que la page imprimée n’est pas dessinée ; message en cas d’échec.

## 1.10.0 — page imprimée (mushaf.js 1.0.2)
- Mushaf de Médine via mushaf.js en lecture simple ; texte classique pour récitation, masquage, traductions et en secours.
- CSP et cache : `cdn.mushafjs.com`.

## 1.9.0 — écran de lecture
- Mushaf sur fond vert foncé, texte agrandi, pleine largeur sur téléphone.
- Basmala sur sa propre ligne.
- Boutons Écouter / Plein écran / Réglages.
- `sw.js` → `noorhifz-v10`.

## 1.8.3 — Al-Luhaidan synchronisé
- Saut, verset précédent/suivant et répétition par verset grâce aux minutages CC0 `its3li/quran-word-timings@v1.0.0` (jsDelivr) ; suivi estimé en secours.
- Surlignage actif même sans défilement automatique.
- `sw.js` : les pages légales n’écrasent plus la page d’accueil hors ligne ; cache `noorhifz-v9`.

## 1.8.2 — masquage façon Tarteel
- **« Tout masqué (comme Tarteel) »** remplace le flou : chaque mot du texte disparaît (seul un pointillé discret marque sa place) et **s'écrit à l'écran, avec une courte animation, au fur et à mesure que vous le récitez** — en vert s'il est juste, en rouge s'il est faux. Le prochain mot attendu reste souligné.
- Les modes « 1 mot sur 2 » et « 1er mot » utilisent le même rendu ; sur ordinateur, passer la souris sur un mot caché le révèle, sur téléphone il se dévoile en le récitant.
- `sw.js` → `noorhifz-v8`.

## 1.8.1 — pages de Mushaf Madani
- **Une page à la fois** : le texte est regroupé par numéro de page du Mushaf de Médine (donnée de l'API), dans un cadre doré avec le numéro de page en chiffres arabes en pied.
- **Navigation** « Précédente / Suivante » qui passe automatiquement à la sourate voisine en bout de sourate ; le verset actif (écoute, récitation) fait tourner la page tout seul.
- **Correctif d'affichage** : le surlignage ne chevauche plus les lignes voisines (interligne agrandi, plus de bordure ni de gras), taille du texte adaptée au téléphone.
- `sw.js` → `noorhifz-v7`.

## 1.8.0 — affichage des versets façon Tarteel
- **Page Mushaf par défaut** (nouveaux utilisateurs) : texte continu, sans cartes ni cadre, sur fond « papier » (sombre en mode nuit).
- **Police coranique** Amiri Quran, plus grande et adaptée au téléphone, lignes justifiées.
- **Marqueurs de fin de verset** en médaillon doré avec chiffres arabes ; le verset actif est surligné sans passer en gras (le texte ne bouge plus).
- `sw.js` → `noorhifz-v6`.

## 1.7.0 — objectifs, examen, révision (dossier Tarteel)
- **Objectifs** (Progrès) : mémoriser / réviser / réciter, sourate et verset de départ, versets par session, planning quotidien, hebdomadaire ou jours choisis, avancement automatique, états vert / jaune / rouge (manquée), sessions restantes.
- **Examen** : questions 1–99, durée 1–60 min ou illimitée, 3 longueurs, début du passage affiché, mot ou suite révélés comptés comme erreurs, score, versets ratés ajoutés aux passages fragiles. Nouveau fichier `public/modules.js`.
- **Révision prioritaire** : les 3 versets les plus fragiles proposés en un clic.
- `sw.js` → `noorhifz-v5`.

## 1.6.1 — correctifs + historique des erreurs (inspiré du dossier Tarteel)
- **Correctif serveur** : `APP_ORIGIN` avec un slash final (comme dans l'ancien `wrangler.toml`) faisait échouer le contrôle d'origine (CSRF) et produisait une adresse de retour Google en `//api/...`. Le Worker retire maintenant tout slash final, et `wrangler.toml` est corrigé.
- **Historique des erreurs** : chaque mot confirmé faux pendant le suivi est compté par verset (stockage local, sur l'appareil).
- **Onglet Progrès › Passages fragiles** : les versets les plus difficiles, avec l'échelle de fréquence Tarteel (Fréquente / Modérée / Occasionnelle / Rare) ; un clic ouvre le verset ; bouton « Effacer ».
- `sw.js` → `noorhifz-v4`.
- Pas encore couvert (voir dossier Tarteel) : objectifs avec planning, examen par récitation chronométré, traductions affichables, répétition espacée.

## 1.6.0 — mode « Précise » : modèle Whisper entraîné sur le Coran (Tarteel)
- **Nouveau réglage « Reconnaissance »** (Réglages › Mémorisation) : *Rapide* (navigateur, par défaut) ou *Précise* (modèle Coran).
- **Mode précis** : conversion ONNX quantifiée de `tarteel-ai/whisper-base-ar-quran` (Apache-2.0), exécutée **dans le navigateur** avec Transformers.js (WebGPU si disponible, sinon WASM). Téléchargement unique d'environ 70 Mo, puis mis en cache. L'audio n'est envoyé à personne : reste gratuit, sans serveur.
- Le micro est découpé en phrases (pauses) ; la phrase en cours est retranscrite pendant que vous récitez, puis une dernière fois à la pause. Le texte passe par le même suivi à votre rythme (tolérance, rouge + son, sauts, reprise ailleurs).
- **Repli automatique** vers le mode rapide si le modèle ne se charge pas ou échoue ; bascule WebGPU → WASM si l'accélération graphique plante.
- **Correction d'un défaut du suivi** : un mot encore coupé au moment où l'appli trouve la position (ex. « بي » pour « بيده ») pouvait être compté comme déjà traité, puis signalé à tort comme oublié. Le suivi repart maintenant du début du passage trouvé.
- Nouveaux fichiers : `public/asr-worker.js`, `public/mic-worklet.js`. `_headers` : autorise jsDelivr (bibliothèque) et Hugging Face (modèle). Page Confidentialité complétée. `sw.js` → `noorhifz-v3`.

## 1.5.0 — récitation à votre rythme, reconnaissance plus fiable
- **Aucune vitesse imposée** : vous pouvez réciter lentement, vous arrêter, reprendre. Le silence n'est jamais une erreur.
- **Moteur de suivi refait** : à chaque mise à jour, ce qui est entendu est réaligné sur le texte attendu. Si le navigateur corrige un mot déjà reconnu, le résultat s'ajuste (avant, une correction décalait tout le suivi et provoquait de fausses erreurs).
- **Délai avant de déclarer un mot faux** : un mot douteux reste « en attente » quelques instants (1,6 s en mode souple) pour vous laisser vous corriger ; seul le mot confirmé passe en rouge avec le son.
- **Sons proches acceptés** : ث/س/ص, ذ/ز/ظ, ط/ت, ح/ه sont comparés comme une seule lettre ; un mot mal transcrit mais proche, entouré de bons mots, est accepté.
- **Petits mots avalés** (في، من، لا…) : jamais comptés comme oubliés. **Mots dits pendant le redémarrage du micro** : jamais comptés comme oubliés. Redémarrage du micro 5 fois plus rapide (40 ms).
- **Variantes de reconnaissance** : le navigateur propose jusqu'à 4 transcriptions par phrase ; un mot est accepté si l'une d'elles convient. Mots collés/séparés (« ولا » = « و » + « لا ») reconnus.
- **Détection du verset de départ** : recherche d'abord dans la sourate affichée (2 mots suffisent), puis dans tout le Coran ; index insensible aux sons proches.
- **Réglage « Tolérance aux erreurs »** (Réglages › Mémorisation) : Souple (par défaut), Normale, Stricte.

## 1.4.0 — suivi strict mot par mot (façon Tarteel)
- **Prochain mot attendu** : une fois le passage repéré, chaque mot reconnu est jugé dans l'ordre. Bon mot = vert ; mot sauté ou faux = le mot attendu passe en **rouge** et un **son d'erreur** retentit (une seule fois par position, avec vibration sur téléphone).
- **Mode masqué** : un mot récité (juste ou faux) se dévoile automatiquement.
- **Réglage « Son quand je me trompe »** (Réglages › Mémorisation), activé par défaut.
- Reprise automatique : après 3 mots hors texte d'affilée, la recherche globale reprend la main (saut de passage, autre sourate).
- Basmala entre deux sourates ignorée pendant le suivi. Délai de traitement réduit de 120 à 60 ms.
- **Nouveau logo** : icônes de l'appli (192/512, maskable, iPhone) et logo de l'en-tête. `sw.js` passe en `noorhifz-v2` pour rafraîchir les icônes en cache.
- La correction par IA (clé Gemini de l'utilisateur) est inchangée : elle reste volontairement manuelle et gratuite.

## 1.3.0 — interface épurée (façon Tarteel)
- **Écran de lecture** : il ne reste visible que l'essentiel : le choix de la sourate, le texte, et le gros bouton **Réciter**. Environ 10 commandes dans le premier écran (contre une trentaine avant).
- **Téléphone** : barre de navigation en bas (Lire, Défi, Progrès, Réglages) avec le bouton Réciter au centre. **Ordinateur** : onglets en haut, colonne de lecture centrée, bouton Réciter flottant.
- **Panneau Réglages** unique, regroupé par thème : Affichage (mode, contenus, tafsir, défilement), Audio (récitateur, boucle, enchaînement), Mémorisation (masquage, versets connus, sourate mémorisée), Correction par IA (clé Gemini, correction, mode démo), Application (thème, installation, administration).
- **Lecteur audio compact** : n'apparaît que pendant l'écoute (précédent, lecture/pause, suivant, fermer).
- **Panneau de récitation** : n'apparaît que quand le suivi parle, se ferme d'un geste, et masque le bouton IA pendant le suivi.
- **Versets** : deux boutons icônes (écouter, marquer révisé) au lieu de deux boutons à texte.
- **En-tête** : logo, réglages, compte. L'installation, l'administration, la clé et le thème sont dans Réglages.
- **Progrès** : la création d'un pack personnalisé est repliée.
- Notifications en haut de l'écran ; accessibilité : noms accessibles sur toutes les icônes, focus visible, états portés par `aria-current` / `aria-pressed`, prise en compte des marges de sécurité des téléphones (encoche) et de « réduire les animations ».

## 1.1.0 — préparation à la publication

### Corrections bloquantes
- **Mots de passe** : le Worker demandait 310 000 itérations PBKDF2, or Cloudflare Workers plafonne à 100 000. Sur le vrai service, chaque inscription et chaque connexion aurait échoué (erreur 500), alors que « wrangler dev » fonctionne. Passage à 100 000 itérations, valeur désormais enregistrée dans chaque hash.
- **Modèle Gemini** : `gemini-2.5-flash` est en cours de retrait par Google. La page essaie maintenant `gemini-3.8-flash`, puis `gemini-3.5-flash-lite` si le premier n'existe pas pour la clé de l'utilisateur.
- **Audio envoyé à Gemini** : l'enregistrement est converti en WAV (format officiellement pris en charge) au lieu de WebM.
- **Mauvais verset analysé** : si l'utilisateur changeait de verset ou de sourate pendant l'enregistrement, l'IA analysait le nouveau verset. Le verset est maintenant figé au début de l'enregistrement.

### Sécurité
- Détournement de compte évité : une personne pouvait créer à l'avance un compte avec l'adresse e-mail d'autrui, puis garder l'accès après la connexion Google du vrai titulaire. Lors du rattachement à Google, l'ancien mot de passe et les sessions sont maintenant invalidés.
- Limitation des tentatives de connexion et d'inscription (stockée dans D1, clés hachées).
- Comparaisons en temps constant ; temps de réponse identique pour un compte inconnu.
- Protection CSRF renforcée : toute requête qui modifie des données doit venir du site lui-même (Origin ou Sec-Fetch-Site).
- Vérification de la signature `%PDF-` des fichiers envoyés ; en-tête `nosniff` sur les réponses.
- Listes de progression validées côté serveur (format `sourate:verset`, taille bornée).
- En-têtes de sécurité du site (`public/_headers`) : CSP, X-Frame-Options, Permissions-Policy (micro autorisé), etc.

### Fonctions ajoutées
- Export et suppression du compte (droits RGPD) depuis « Mon compte ».
- Pages Confidentialité et Mentions légales, avec liens en pied de page et dans la fenêtre de compte.
- Synchronisation des versets « connus » (nouvelle fonction de la page) ; cohérence sourates / versets après synchronisation.
- Application installable (manifeste, icônes, service worker) et lecture hors ligne du texte déjà consulté. L'API du site, l'audio et Gemini ne sont jamais mis en cache.
- Bouton « Installer » (Android/ordinateur) et explication pour iPhone/iPad.
- Lecture tolérante du stockage local : des données corrompues n'empêchent plus l'application de démarrer.
- Tafsir : essai de la branche `main` du projet Tafsir API avant l'ancienne référence `@1`.
- Durée d'enregistrement limitée à 2 minutes.
- Santé : `/api/health` indique si l'origine et Google sont configurés.

## 1.0.0
- Première version Cloudflare (comptes, progression, bibliothèque commune, administration).
