-- Verificação em duas etapas de Admin, Admin Terceiro e Diretoria (spec acesso-e-termo, ticket 02).
-- Tudo mora no banco de controle, ao lado de `auth_users` e `sessions`, porque o login acontece antes de se saber a Empresa.
-- A semente do autenticador fica cifrada (AES-256-GCM, com identificador da chave); os códigos de recuperação ficam só como hash.
-- Sem chave estrangeira em user_id: a tabela auth_users é espelho do banco da Empresa e some quando o usuário é apagado;
-- o código limpa estas tabelas nesse caso. As migrations rodam nos dois bancos; só o de controle usa estas tabelas.

CREATE TABLE IF NOT EXISTS user_second_factor (
  user_id TEXT PRIMARY KEY,
  secret_ciphertext TEXT,
  pending_ciphertext TEXT,
  last_totp_step INTEGER,
  enabled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (enabled_at IS NULL OR secret_ciphertext IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS user_recovery_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  code_hash TEXT NOT NULL UNIQUE,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS user_recovery_codes_user_idx ON user_recovery_codes(user_id, used_at);

-- Desafio de segundo fator: nasce com a senha correta, vale 5 minutos, 5 tentativas e uma única conclusão.
-- A sessão completa só nasce quando o código é aceito; o Aparelho decidido no primeiro passo fica guardado aqui.
CREATE TABLE IF NOT EXISTS login_challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  device_hash TEXT,
  sync_only_until TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS login_challenges_user_idx ON login_challenges(user_id);
CREATE INDEX IF NOT EXISTS login_challenges_expires_idx ON login_challenges(expires_at);

-- Sessão de quem entrou com a senha mas ainda não configurou o autenticador: só a tela de configuração responde.
ALTER TABLE sessions ADD COLUMN mfa_setup_pending INTEGER NOT NULL DEFAULT 0 CHECK (mfa_setup_pending IN (0,1));
