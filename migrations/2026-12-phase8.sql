-- Phase 8 : provenance et droits d'accès des ouvrages (table séparée : retour arrière sans toucher à `books`).
CREATE TABLE IF NOT EXISTS book_meta (
  book_id TEXT PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
  author TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  access TEXT NOT NULL DEFAULT 'public' CHECK (access IN ('public', 'members')),
  content_hash TEXT NOT NULL DEFAULT ''
);

-- Phase 8 : défis de mémorisation entre amis. Seuls le pseudo et un nombre de versets sont partagés.
CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  surah INTEGER NOT NULL,
  from_ayah INTEGER NOT NULL,
  to_ayah INTEGER NOT NULL,
  due TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS challenge_members (
  challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pseudo TEXT NOT NULL,
  shares INTEGER NOT NULL DEFAULT 0 CHECK (shares IN (0, 1)),
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (challenge_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_challenge_members_user ON challenge_members(user_id);
