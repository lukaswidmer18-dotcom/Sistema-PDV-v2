-- Classe do PDV e Frequência de visita (ticket 13).
-- Classe A, B ou C dada pelo Admin; PDV sem Classe vale C (por isso o padrão).
ALTER TABLE pdvs ADD COLUMN pdv_class TEXT NOT NULL DEFAULT 'C' CHECK (pdv_class IN ('A','B','C'));
-- Quando o PDV foi reativado pela última vez (UTC). A contagem de atraso parte do maior entre a última Visita completa e a reativação.
ALTER TABLE pdvs ADD COLUMN activated_at TEXT;

-- Frequência de visita por Empresa: dias corridos entre Visitas completas, por Classe. Sem linha, vale o padrão do sistema (7, 14 e 30).
CREATE TABLE IF NOT EXISTS frequency_settings (
  company_id TEXT PRIMARY KEY REFERENCES companies(id),
  class_a_days INTEGER NOT NULL CHECK (class_a_days BETWEEN 1 AND 365),
  class_b_days INTEGER NOT NULL CHECK (class_b_days BETWEEN 1 AND 365),
  class_c_days INTEGER NOT NULL CHECK (class_c_days BETWEEN 1 AND 365),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Última Visita completa por PDV, usada pelo relatório "PDVs em atraso" e pela sugestão de Rota.
CREATE INDEX IF NOT EXISTS idx_visits_company_pdv_status ON visits(company_id, pdv_id, status);
