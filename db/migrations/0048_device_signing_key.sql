-- Chave de assinatura do Aparelho (spec fila-offline, tarefa 03).
-- O app gera, na instalação, um par ECDSA P-256 com a chave privada não exportável; a chave pública (JWK) fica no vínculo do Aparelho e o
-- servidor confere com ela a assinatura de cada registro da fila. `key_id` é o SHA-256 da chave pública e identifica o Aparelho no envio sem
-- sessão. Um vínculo guarda uma chave só: trocar a chave exige outro Aparelho (Liberação do Admin).
-- Aparelho sem chave (vínculo anterior a esta migration, ou app ainda não atualizado) continua enviando como antes, no período de transição.
ALTER TABLE user_devices ADD COLUMN public_key TEXT;
ALTER TABLE user_devices ADD COLUMN key_id TEXT;
ALTER TABLE user_devices ADD COLUMN key_registered_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS user_devices_key_id_unique ON user_devices(key_id) WHERE key_id IS NOT NULL;

-- Quando o usuário foi desativado: o envio assinado depois da sessão cair só vale para o que aconteceu antes desse instante, por 7 dias.
ALTER TABLE users ADD COLUMN deactivated_at TEXT;
UPDATE users SET deactivated_at=datetime('now') WHERE active=0 AND deactivated_at IS NULL;

-- Banco de controle: de que Empresa e usuário é cada chave. O envio sem sessão não sabe a Empresa; ela sai daqui, nunca do corpo do pedido.
-- (A tabela existe nos dois bancos, como as demais; só o de controle a usa.)
CREATE TABLE IF NOT EXISTS device_key_index (
  key_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Banco de controle: limite de pedidos do envio sem sessão, por chave. Uma janela por chave; passada a janela a linha vale como zerada.
CREATE TABLE IF NOT EXISTS signed_send_limits (
  key_id TEXT PRIMARY KEY,
  window_started_at TEXT NOT NULL,
  requests INTEGER NOT NULL CHECK (requests >= 0)
);
