-- Registro de segurança e segundo fator no login do Master (spec acesso-e-termo, ticket 06). Banco de controle.
-- Sem chave estrangeira em user_id: auth_users é espelho do banco da Empresa e some quando o usuário é apagado; o registro precisa
-- sobreviver a isso durante os 12 meses de guarda. As migrations rodam nos dois bancos; só o de controle usa estas tabelas.

-- Um evento por linha. Nenhuma coluna guarda IP, senha, código ou segredo: o que o Admin lê é "quem, o quê, por quem, quando".
-- Os nomes são cópias do momento do evento, para o registro continuar legível se a pessoa for apagada ou renomeada.
-- `actor_kind` 'master' é a equipe da Central (suporte); o nome dela nunca vai para o Admin, só o rótulo "Suporte Primor".
CREATE TABLE IF NOT EXISTS security_events (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('account_locked', 'password_reset', 'authenticator_reset', 'user_deactivated', 'temporary_password_login')),
  actor_kind TEXT CHECK (actor_kind IN ('user', 'master')),
  actor_id TEXT,
  actor_name TEXT,
  occurred_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((actor_kind IS NULL) = (actor_id IS NULL))
);
CREATE INDEX IF NOT EXISTS security_events_company_idx ON security_events(company_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS security_events_occurred_idx ON security_events(occurred_at);

-- Primeiro e último acesso de cada usuário (data, hora e se foi no app ou no painel). Uma linha por usuário.
CREATE TABLE IF NOT EXISTS user_access (
  user_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  first_access_at TEXT NOT NULL,
  first_access_surface TEXT NOT NULL CHECK (first_access_surface IN ('app', 'painel')),
  last_access_at TEXT NOT NULL,
  last_access_surface TEXT NOT NULL CHECK (last_access_surface IN ('app', 'painel'))
);
CREATE INDEX IF NOT EXISTS user_access_company_idx ON user_access(company_id, last_access_at DESC);

-- Desafio de segundo fator do login do Master: mesma regra dos usuários (5 minutos, 5 tentativas, uma conclusão).
CREATE TABLE IF NOT EXISTS master_login_challenges (
  id TEXT PRIMARY KEY,
  master_user_id TEXT NOT NULL REFERENCES master_users(id),
  token_hash TEXT NOT NULL UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS master_login_challenges_master_idx ON master_login_challenges(master_user_id);
CREATE INDEX IF NOT EXISTS master_login_challenges_expires_idx ON master_login_challenges(expires_at);

-- Até aqui a sessão do Master nascia marcada como verificada sem o código. As sessões abertas assim deixam de valer: cada Master
-- entra de novo e passa pelo autenticador (como na migration 0015, que também encerrou sessões).
DELETE FROM master_sessions;
