-- Suivi des visites et liste de blocage. À exécuter une seule fois dans la console D1.
CREATE TABLE IF NOT EXISTS visits (
  sid TEXT PRIMARY KEY, started_at INTEGER NOT NULL, last_seen INTEGER NOT NULL,
  ip TEXT, country TEXT, region TEXT, city TEXT, ua TEXT, is_bot INTEGER NOT NULL DEFAULT 0,
  referrer TEXT, path TEXT
);
CREATE INDEX IF NOT EXISTS idx_visits_started ON visits(started_at);
CREATE INDEX IF NOT EXISTS idx_visits_ip ON visits(ip);
CREATE TABLE IF NOT EXISTS blocked_ips (ip TEXT PRIMARY KEY, reason TEXT, created_at INTEGER NOT NULL);
