# Mettre la v35 en ligne

L'ordre compte : la base d'abord, le code ensuite.

## 1. Tester
```bash
npm test
```

## 2. Sauvegarder la base
```bash
npm run db:backup
```
`sauvegarde.sql` contient des données personnelles : gardez-le hors de Git (déjà ignoré) et supprimez-le quand il ne sert plus.

## 3. Créer les nouvelles tables
```bash
npm run db:init:remote
```
Ajoute `book_meta`, `challenges`, `challenge_members`. Aucune table existante n'est modifiée.

## 4. Déployer
```bash
npm run deploy
```

## 5. Vérifier sur un vrai téléphone
- [ ] `/api/health` répond `ok`.
- [ ] Une ancienne installation affiche « Nouvelle version », et la progression est intacte.
- [ ] Audio de chaque récitateur, **dont Ali Al-Hudhaify** (nouveau).
- [ ] Réglages → Hors ligne → « Télécharger tout le Coran », puis mode avion.
- [ ] « Télécharger l'audio de la sourate ouverte » (voir la limite ci-dessous), puis mode avion.
- [ ] Bibliothèque : compléter la source des ouvrages existants (« Modifier la fiche »).
- [ ] Défi créé sur un compte, rejoint avec un second.
- [ ] Micro, correction mot à mot, connexion Google.

## Non vérifiable avant mise en ligne
- Le téléchargement audio exige que everyayah.com et mp3quran.net autorisent les requêtes d'un autre site (CORS).
  S'ils refusent, l'application affiche « Interrompu » ; l'écoute en ligne n'est pas concernée.
- L'audio en ligne passe désormais par le service worker : l'essayer sur Android **et** iPhone.

## Revenir en arrière
```bash
npx wrangler rollback
```
Les nouvelles tables peuvent rester : l'ancien code les ignore. **Attention** : l'ancien code ne connaît pas
les ouvrages réservés aux comptes et les montrerait à tous ; dépubliez-les d'abord.
Pour supprimer les tables (défis et fiches perdus) : `migrations/2026-12-phase8.down.sql`.
Pour restaurer la base : Cloudflare D1 « Time Travel » (`npx wrangler d1 time-travel restore noorhifz-db --timestamp=...`).

## Surveiller
`npx wrangler tail` affiche les erreurs en direct ; les journaux sont aussi dans le tableau de bord Cloudflare.
