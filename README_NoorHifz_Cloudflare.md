# NoorHifz — guide de publication (Cloudflare)

Ce dossier contient le site (`public/`), l'API (`src/worker.js`), la base de données (`schema.sql`) et la configuration (`wrangler.toml`). Suivez les étapes dans l'ordre : comptez environ 45 minutes la première fois.

## Avant de commencer : ce que VOUS devez compléter

| À faire | Où | Obligatoire |
|---|---|---|
| Identifiant de la base D1 | `wrangler.toml` → `database_id` (étape 2) | Oui |
| Adresse exacte du site | `wrangler.toml` → `APP_ORIGIN` (étape 3) | Oui |
| Votre nom / raison sociale, e-mail de contact, dates | `public/confidentialite.html` et `public/mentions-legales.html` : tous les textes surlignés en jaune `[…]` | Oui, avant d'ouvrir au public |
| Client ID et secret Google | étape 6 | Seulement si vous voulez « Continuer avec Google » |

Les deux pages légales sont un modèle de départ rédigé de bonne foi, **pas un avis juridique** : relisez-les, adaptez-les à votre situation (particulier ou société) et faites-les valider si vous avez un doute.

## Pré-requis
- Node.js (version LTS) et npm.
- Un compte Cloudflare avec Workers, D1 et R2 activés (R2 demande d'enregistrer un moyen de paiement, même si l'offre gratuite suffit pour démarrer).
- Un nom de domaine ajouté à Cloudflare (recommandé ; sans lui, le site fonctionne sur une adresse `xxx.workers.dev`).

## Étape 1 — Installer les outils
```bash
npm install
npx wrangler login
```

## Étape 2 — Créer la base D1 et le bucket R2
```bash
npx wrangler d1 create noorhifz-db
npx wrangler r2 bucket create noorhifz-files
```
La première commande affiche un `database_id`. Copiez-le dans `wrangler.toml`, à la place de `REMPLACER_PAR_ID_D1`.

## Étape 3 — Indiquer l'adresse du site
Dans `wrangler.toml`, remplacez `https://REMPLACER_PAR_DOMAINE` par l'adresse exacte du site, avec `https://` et **sans slash final**. Exemple : `https://noorhifz.fr`.
Si vous n'avez pas encore de domaine, déployez d'abord (étape 5), notez l'adresse `https://noorhifz.<votre-compte>.workers.dev` affichée, mettez-la ici puis redéployez.

## Étape 4 — Compléter les pages légales
Ouvrez `public/confidentialite.html` et `public/mentions-legales.html`, cherchez les textes entre crochets surlignés en jaune et remplacez-les. Supprimez la balise `<mark>` autour de chaque texte une fois remplacé.

## Étape 5 — Créer les tables et déployer
```bash
npm run db:init:remote
npm run deploy
```
`db:init:remote` peut être relancé sans risque après chaque mise à jour du projet : il ne crée que ce qui manque (important : la table `auth_attempts` est nouvelle dans cette version).

Vérifiez ensuite `https://VOTRE-SITE/api/health` : la réponse doit contenir `"origin":true`.

## Étape 6 — (Facultatif) Connexion avec Google
1. Dans la console Google Cloud, créez un projet, configurez l'écran de consentement OAuth, puis créez un identifiant **OAuth, type « Application Web »**.
2. Ajoutez l'URI de redirection autorisée : `https://VOTRE-SITE/api/auth/google/callback`.
3. Copiez le Client ID dans `wrangler.toml` (`GOOGLE_CLIENT_ID`).
4. Enregistrez le secret (jamais dans un fichier ni dans Git) :
   ```bash
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```
5. Redéployez : `npm run deploy`. `/api/health` doit alors indiquer `"google":true`.

## Étape 7 — Créer le premier administrateur
1. Ouvrez votre site et créez votre compte (ou connectez-vous avec Google).
2. Dans le terminal (remplacez l'adresse par la vôtre) :
   ```bash
   npx wrangler d1 execute noorhifz-db --remote --command="UPDATE users SET role='admin' WHERE email='VOTRE-EMAIL@exemple.com';"
   ```
3. Déconnectez-vous, reconnectez-vous : le bouton **Administration** apparaît.

## Étape 8 — Domaine personnalisé
Tableau de bord Cloudflare → Workers & Pages → `noorhifz` → Paramètres → Domaines et routes → Ajouter un domaine personnalisé. Vérifiez que `APP_ORIGIN` correspond exactement, puis redéployez.

## Étape 9 — Vérifications après déploiement
Faites ces essais sur **un vrai téléphone Android, un iPhone et un ordinateur** :
- [ ] La page s'affiche, une sourate se charge, le texte arabe et la traduction apparaissent.
- [ ] L'audio fonctionne pour **chaque récitateur** de la liste (voir « Points à vérifier » ci-dessous).
- [ ] Création de compte, déconnexion, reconnexion.
- [ ] Une progression marquée sur un appareil apparaît sur l'autre après connexion.
- [ ] Clé Gemini : saisie, enregistrement micro (autoriser le micro), analyse.
- [ ] « Exporter mes données » puis « Supprimer mon compte » avec un compte de test.
- [ ] Bouton « Installer » (Android/ordinateur) ; sur iPhone : Partager → Sur l'écran d'accueil.
- [ ] Mode avion après une première visite : la page principale et les sourates déjà consultées restent lisibles.
- [ ] Les liens Confidentialité et Mentions légales s'ouvrent.

## Mises à jour
Modifiez les fichiers puis relancez `npm run deploy`. La page principale est toujours rechargée depuis le réseau quand il y en a un. Si vous modifiez `manifest.webmanifest` ou les icônes, changez aussi `VERSION` en haut de `public/sw.js` (par exemple `noorhifz-v2`).

## Sauvegardes et surveillance
- Sauvegarde de la base : `npm run backup` (crée `backup-noorhifz.sql`, à conserver hors de Git). Faites-la régulièrement.
- Journaux en direct : `npm run logs`.

## Points à vérifier (non testables hors de votre compte)
- **Plan Workers** : le calcul du mot de passe consomme du temps processeur. Si des inscriptions ou connexions échouent avec l'erreur « Exceeded CPU time » (code 1102), passez au plan Workers payant.
- **Audio** : les adresses de Yasser Al-Dossary (`everyayah.com`, dossier `Yasser_Ad-Dussary_128kbps`) et de Muhammad Al-Luhaidan (`cdn.mp3quran.net/audio/muhammad-luhaidan/r1/`, sourates entières) n'ont pas pu être vérifiées depuis l'environnement de préparation. Testez-les ; si l'une échoue, corrigez ou retirez l'entrée dans l'objet `RECITERS` de `public/index.html`.
- **Modèles Gemini** : Google renomme ses modèles souvent. Si la correction IA répond « Modèle introuvable », mettez à jour la liste `GEMINI_MODELS` dans `public/index.html`.
- **Test Cloudflare réel** : le Worker a été testé de bout en bout avec une base SQLite simulée, pas sur Cloudflare lui-même. Le comportement de D1, R2 et des fichiers `_headers` doit être confirmé par vos essais de l'étape 9.

## Limites connues (acceptables pour un lancement progressif)
- Pas de **vérification d'adresse e-mail** ni de **réinitialisation de mot de passe** (cela suppose un service d'envoi d'e-mails). Prévoyez-les avant une large ouverture ; en attendant, la connexion Google évite le problème.
- La **clé Gemini** est conservée dans le stockage local de l'appareil, non chiffrée : à ne pas saisir sur un appareil partagé. Elle n'est jamais envoyée au serveur NoorHifz.
- La synchronisation **fusionne** les appareils (elle ajoute, elle n'enlève pas) : décocher un verset sur un appareil ne le décoche pas sur les autres.
- Le suivi vocal mot à mot et la correction IA sont **indicatifs** : ils peuvent se tromper et ne valident pas le Tajwid.
- Tailwind est chargé depuis son CDN de démonstration. Cela fonctionne, mais l'éditeur de Tailwind le déconseille en production ; une version compilée serait plus rapide et ne dépendrait plus d'un site tiers.
- La politique de sécurité (`_headers`) autorise `unsafe-inline` et `unsafe-eval` parce que la page contient son code et utilise Tailwind en direct. Elle bloque néanmoins tout le reste (intégration dans d'autres sites, domaines non prévus, etc.).

## Pour plus tard : Google Play
Le site est maintenant une application web installable (manifeste, icônes 192/512/maskable, service worker). La voie la plus simple vers Google Play est de l'emballer comme « Trusted Web Activity » avec PWABuilder (pwabuilder.com) ou Bubblewrap. Il faudra alors : un compte développeur Google Play, des captures d'écran, l'adresse de la politique de confidentialité, le formulaire « Sécurité des données » (compte, enregistrement vocal envoyé à Google à la demande de l'utilisateur), et le fichier `/.well-known/assetlinks.json` associant votre domaine à l'application. Testez le micro dans l'application empaquetée avant de publier, et relisez les exigences actuelles de Google Play (versions d'Android visées, phase de test) au moment de vous lancer.

## Arborescence
```
public/        site : index.html, pages légales, manifeste, service worker, icônes, _headers
src/worker.js  API : comptes, sessions, progression, bibliothèque, administration, export/suppression
schema.sql     tables D1 (relançable sans risque)
wrangler.toml  configuration Cloudflare
```
