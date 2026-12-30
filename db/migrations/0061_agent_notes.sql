-- "Informações importantes" dos agentes (ticket 32, decisão 5; spec agentes-planejador-de-rotas, ficha 05).
-- Texto livre que o Admin escreve uma vez por Empresa e por agente; o modelo o lê em toda conversa. O agente nunca grava aqui.
-- Tabela nova, nada existente muda. Banco operacional da Empresa, escopado por company_id. As migrations rodam nos dois bancos.

CREATE TABLE IF NOT EXISTS company_agent_notes (
  company_id TEXT NOT NULL REFERENCES companies(id),
  agent_key TEXT NOT NULL,
  notes TEXT NOT NULL CHECK (length(notes) <= 2000),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (company_id, agent_key)
);
