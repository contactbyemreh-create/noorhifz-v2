# Journal des modifications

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
