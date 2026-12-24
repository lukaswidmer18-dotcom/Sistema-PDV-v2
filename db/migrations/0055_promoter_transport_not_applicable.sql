-- Transporte "não se aplica" do Promotor (spec agentes-planejador-de-rotas, ficha 09; ticket 32, decisão 15).
-- O Promotor que não se desloca para trabalhar (ou cujo deslocamento a Empresa não quer estimar) recebe o meio `nao_se_aplica`:
-- fica gravado, sem custo de deslocamento, sem cair no padrão da Empresa (route_cost_settings) e sem contar como transporte pendente.
-- Como `a_pe`, não leva combustível nem passagem.
-- O CHECK de `mode` da 0054 é fechado e o SQLite não altera CHECK: a tabela é recriada com o mesmo desenho mais o meio novo e as linhas
-- existentes são copiadas como estão. Nada aponta para `promoter_transport`, então a recriação não mexe em outras tabelas.
-- Compatível com o código antigo: ele só grava os quatro meios antigos e, se ler `nao_se_aplica`, trata a linha como transporte não cadastrado.
-- Tudo no banco operacional da Empresa e escopado por company_id. As migrations rodam nos dois bancos.

CREATE TABLE promoter_transport_new (
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('carro','moto','a_pe','transporte_publico','nao_se_aplica')),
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
    OR (mode IN ('a_pe','nao_se_aplica') AND fuel_type IS NULL AND km_per_liter_tenths IS NULL AND fuel_price_cents IS NULL AND fare_cents IS NULL)
    OR (mode = 'transporte_publico' AND fuel_type IS NULL AND km_per_liter_tenths IS NULL AND fuel_price_cents IS NULL AND fare_cents IS NOT NULL)
  )
);

INSERT INTO promoter_transport_new (company_id, user_id, mode, fuel_type, km_per_liter_tenths, fuel_price_cents, fare_cents, updated_by, updated_at)
SELECT company_id, user_id, mode, fuel_type, km_per_liter_tenths, fuel_price_cents, fare_cents, updated_by, updated_at FROM promoter_transport;

-- destructive-ok: recriação da tabela criada na 0054 só para abrir o CHECK de `mode`; as linhas foram copiadas na instrução acima.
DROP TABLE promoter_transport;
-- destructive-ok: a tabela nova assume o nome da antiga, com os mesmos dados e as mesmas colunas.
ALTER TABLE promoter_transport_new RENAME TO promoter_transport;
