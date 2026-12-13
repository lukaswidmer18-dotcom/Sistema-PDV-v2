-- Vínculo do Aparelho ao usuário (tickets 15, 06 e 24).
-- O Aparelho é uma instalação do PWA: o cliente gera um UUID e o servidor guarda só o SHA-256 dele.
-- As tabelas de vínculo, pedido e histórico ficam no banco operacional da Empresa (tudo escopado por company_id).
-- As duas colunas em `sessions` valem no banco de controle, onde as sessões vivem; as migrations rodam nos dois bancos.

CREATE TABLE IF NOT EXISTS user_devices (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_hash TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT 'Aparelho não identificado',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','retired')),
  bound_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT,
  retired_at TEXT,
  retired_reason TEXT CHECK (retired_reason IS NULL OR retired_reason IN ('replaced','unbound')),
  sync_until TEXT,
  CHECK ((status='active' AND retired_at IS NULL) OR (status='retired' AND retired_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS user_devices_one_active_per_user ON user_devices(user_id) WHERE status='active';
CREATE UNIQUE INDEX IF NOT EXISTS user_devices_one_active_per_hash ON user_devices(device_hash) WHERE status='active';
CREATE INDEX IF NOT EXISTS user_devices_user_idx ON user_devices(company_id,user_id,bound_at);

CREATE TABLE IF NOT EXISTS device_release_requests (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL /* sem FK: o histórico sobrevive à exclusão do usuário */,
  device_hash TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT 'Aparelho não identificado',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','granted','dismissed')),
  attempts INTEGER NOT NULL DEFAULT 1,
  requested_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_attempt_at TEXT NOT NULL DEFAULT (datetime('now')),
  decided_at TEXT,
  decided_by TEXT,
  decided_by_label TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS device_release_requests_one_pending_per_user ON device_release_requests(user_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS device_release_requests_company_idx ON device_release_requests(company_id,status,requested_at);

CREATE TABLE IF NOT EXISTS device_events (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL /* sem FK: o histórico sobrevive à exclusão do usuário */,
  event_type TEXT NOT NULL CHECK (event_type IN ('bound','release_requested','released','unbound','request_dismissed')),
  device_label TEXT,
  actor_id TEXT,
  actor_label TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS device_events_user_idx ON device_events(company_id,user_id,created_at);

ALTER TABLE sessions ADD COLUMN device_hash TEXT;
ALTER TABLE sessions ADD COLUMN sync_only_until TEXT;
