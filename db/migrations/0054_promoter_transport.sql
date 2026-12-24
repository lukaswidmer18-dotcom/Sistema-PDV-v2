-- Transporte do Promotor para o Planejador de Rotas (ticket 32, decisão 15; spec agentes-planejador-de-rotas, ficha 08).
-- Uma linha por Promotor: carro e moto gastam combustível (tipo, consumo em décimos de km por litro e preço do litro em centavos, que
-- varia por região); a pé não tem custo; transporte público tem o valor da passagem em centavos. Cada meio só aceita os campos dele.
-- O transporte é configuração do usuário: excluir o Promotor leva a linha junto (sem isso, DELETE /users/:id falharia para quem tem transporte).
-- Sem linha, o Planejador usa o padrão da Empresa (route_cost_settings, migration 0053), se houver. Sem salário, hora ou custo de pessoal (ADR 0007).
-- Tabela nova, nada existente muda. Tudo no banco operacional da Empresa e escopado por company_id. As migrations rodam nos dois bancos.

CREATE TABLE IF NOT EXISTS promoter_transport (
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('carro','moto','a_pe','transporte_publico')),
  fuel_type TEXT CHECK (fuel_type IN ('gasolina','etanol','diesel')),
  km_per_liter_tenths INTEGER CHECK (km_per_liter_tenths BETWEEN 10 AND 400),
  fuel_price_cents INTEGER CHECK (fuel_price_cents BETWEEN 1 AND 5000),
  fare_cents INTEGER CHECK (fare_cents BETWEEN 1 AND 10000),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (company_id, user_id),
  FOREIGN KEY (user_id, company_id) REFERENCES users(id, company_id) ON DELETE CASCADE,
  CHECK (
    (mode IN ('carro','moto') AND fuel_type IS NOT NULL AND km_per_liter_tenths IS NOT NULL AND fuel_price_cents IS NOT NULL AND fare_cents IS NULL)
    OR (mode = 'a_pe' AND fuel_type IS NULL AND km_per_liter_tenths IS NULL AND fuel_price_cents IS NULL AND fare_cents IS NULL)
    OR (mode = 'transporte_publico' AND fuel_type IS NULL AND km_per_liter_tenths IS NULL AND fuel_price_cents IS NULL AND fare_cents IS NOT NULL)
  )
);
