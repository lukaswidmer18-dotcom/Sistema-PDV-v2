-- Recuperação de senha por e-mail (ticket 34, parte 2). Banco de controle.
-- As migrations rodam nos dois bancos; só o de controle usa estas tabelas. Só cria tabela: o código antigo segue funcionando.

-- Um link pendente por pessoa. Guarda o hash do token, nunca o token. `account_stamp` é o hash da senha e do e-mail no momento do
-- pedido: se qualquer um dos dois mudar, o link deixa de valer sem ninguém precisar apagá-lo.
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  account_stamp TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS password_reset_tokens_user_idx ON password_reset_tokens(user_id);

-- Pedidos de link por nome digitado (exista a conta ou não), numa janela de uma hora. Só o hash do nome.
CREATE TABLE IF NOT EXISTS password_recovery_limits (
  subject_hash TEXT PRIMARY KEY,
  requests INTEGER NOT NULL CHECK (requests >= 0),
  window_started_at TEXT NOT NULL
);

-- Eventos do registro de segurança criados depois da migration 0037: `security_events` tem a lista de tipos fechada num CHECK, e
-- refazer a tabela apagaria e recriaria um registro que precisa durar 12 meses. Os tipos são conferidos no código.
CREATE TABLE IF NOT EXISTS security_account_events (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  event_type TEXT NOT NULL,
  actor_kind TEXT CHECK (actor_kind IN ('user', 'master')),
  actor_id TEXT,
  actor_name TEXT,
  occurred_at TEXT NOT NULL,
  CHECK ((actor_kind IS NULL) = (actor_id IS NULL))
);
CREATE INDEX IF NOT EXISTS security_account_events_company_idx ON security_account_events(company_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS security_account_events_occurred_idx ON security_account_events(occurred_at);
