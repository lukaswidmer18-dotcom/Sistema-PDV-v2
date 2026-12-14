-- Bloqueio por tentativas de login (spec acesso-e-termo, ticket 03). Banco de controle.
-- Um contador por nome digitado, exista a conta ou não: quem erra o nome de uma pessoa que não existe recebe a mesma resposta
-- que quem erra a senha de uma que existe. O nome nunca é guardado, só o hash de "escopo:nome em minúsculas"; assim a tabela
-- não acumula texto digitado por quem não é usuário.
-- `scope` separa o login das pessoas do login do Master (mesmo nome em escopos diferentes não se mistura).
-- 5 erros dentro de 15 minutos bloqueiam por 15 minutos (`locked_until`); passado o prazo a linha vale como zerada.
-- Login correto e redefinição de senha apagam a linha; uma rotina diária apaga as paradas há mais de 24 horas.
CREATE TABLE IF NOT EXISTS login_attempts (
  subject_hash TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('user', 'master')),
  failures INTEGER NOT NULL CHECK (failures >= 0),
  window_started_at TEXT NOT NULL,
  locked_until TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS login_attempts_updated_idx ON login_attempts(updated_at);
