-- Retour arrière de la phase 8. Les ouvrages (`books`) et les comptes ne sont pas touchés.
-- ATTENTION : supprime les défis, et les auteurs / sources / droits d'accès saisis.
-- Les ouvrages réservés aux comptes redeviendraient publics avec l'ancien code : les dépublier avant.
DROP TABLE IF EXISTS challenge_members;
DROP TABLE IF EXISTS challenges;
DROP TABLE IF EXISTS book_meta;
