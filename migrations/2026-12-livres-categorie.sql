-- Migration NoorHifz v2 : Ajout de la description et de la catégorie aux livres
ALTER TABLE books ADD COLUMN description TEXT DEFAULT '';
ALTER TABLE books ADD COLUMN category TEXT DEFAULT 'Général';
