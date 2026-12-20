-- Recusas do envio em lote da fila do Promotor (spec fila-offline, tarefa 02).
-- Quando o servidor recusa de forma definitiva um registro da fila, guarda aqui uma cópia do que foi recusado, com o motivo, para o Admin
-- investigar sem depender do aparelho do Promotor. O app tira o item da fila e segue; esta tabela é a única cópia que sobra.
-- A chave é o UUID do registro (gerado no aparelho) por Promotor: reenviar o mesmo UUID devolve a recusa original, sem nova linha.
-- `visit_id` e `promoter_id` não têm chave estrangeira de propósito: a Visita citada pode não existir ou ser de outro Promotor, e a cópia
-- precisa ser guardada mesmo assim e não pode impedir a exclusão do usuário. A cópia nunca leva localização e some em 90 dias (rotina agendada).
CREATE TABLE queue_refusals (
  id TEXT NOT NULL,
  company_id TEXT NOT NULL REFERENCES companies(id),
  promoter_id TEXT NOT NULL,
  visit_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  code TEXT NOT NULL,
  reason TEXT NOT NULL,
  details_json TEXT,
  record_json TEXT NOT NULL,
  format_version INTEGER NOT NULL,
  raw_at TEXT NOT NULL,
  corrected_at TEXT,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (company_id, promoter_id, id)
);
CREATE INDEX queue_refusals_company_received_idx ON queue_refusals(company_id, received_at DESC, id DESC);
