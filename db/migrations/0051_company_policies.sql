-- Políticas por Empresa que o próprio Admin da casa decide (diferente de company_switches, que só o Master liga e desliga).
-- Primeira política: third_party_admin_routes, "o Admin terceiro pode montar, editar e apagar Rotas?". Sem linha vale bloqueado (ticket 05, decisão de 22/12/2026).
-- Tudo no banco operacional da Empresa e escopado por company_id. Tabela nova, nada existente muda. As migrations rodam nos dois bancos.

CREATE TABLE IF NOT EXISTS company_policies (
  company_id TEXT NOT NULL REFERENCES companies(id),
  policy_key TEXT NOT NULL CHECK (policy_key IN ('third_party_admin_routes')),
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (company_id, policy_key)
);
