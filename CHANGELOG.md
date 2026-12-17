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
