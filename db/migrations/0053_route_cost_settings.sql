-- Parâmetros de combustível do Planejador de Rotas (ticket 32; spec agentes-planejador-de-rotas, ficha 01).
-- Uma linha por Empresa: preço do litro em centavos e consumo médio em décimos de km por litro (um consumo só por Empresa).
-- Sem linha, o combustível não é calculado. Sem salário, hora ou custo de pessoal (ADR 0007).
-- Tabela nova, nada existente muda. Tudo no banco operacional da Empresa e escopado por company_id. As migrations rodam nos dois bancos.

CREATE TABLE IF NOT EXISTS route_cost_settings (
  company_id TEXT PRIMARY KEY REFERENCES companies(id),
  fuel_price_cents INTEGER NOT NULL CHECK (fuel_price_cents BETWEEN 1 AND 5000),
  km_per_liter_tenths INTEGER NOT NULL CHECK (km_per_liter_tenths BETWEEN 10 AND 400),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
