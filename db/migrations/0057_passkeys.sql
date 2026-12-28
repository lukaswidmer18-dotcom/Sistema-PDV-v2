-- Entrar com rosto ou digital (passkey; ticket 33). Vale para as contas das Empresas e para o Master.
-- Tudo mora no banco de controle, onde o login acontece. As migrations rodam nos dois bancos; só o de controle usa estas tabelas.
-- O sistema guarda só a chave pública: o rosto e a digital nunca saem do aparelho.
-- Sem chave estrangeira em owner_id: auth_users é espelho do banco da Empresa; o código limpa estas linhas quando a pessoa some
-- ou tem a senha redefinida.

CREATE TABLE IF NOT EXISTS passkeys (
  credential_id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('user', 'master')),
  owner_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT,
  label TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS passkeys_owner_idx ON passkeys(scope, owner_id);

-- Desafio de uso único do cadastro e da entrada: vale 5 minutos.
CREATE TABLE IF NOT EXISTS passkey_challenges (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('user', 'master')),
  purpose TEXT NOT NULL CHECK (purpose IN ('login', 'register')),
  owner_id TEXT,
  challenge TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS passkey_challenges_expires_idx ON passkey_challenges(expires_at);
