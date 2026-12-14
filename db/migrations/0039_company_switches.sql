-- Chaves de ativar/desativar por Empresa para o que depende da política de cada uma (jurídico/RH).
-- Três chaves nascem LIGADAS (sem linha = ligada, o comportamento de antes): location (leitura e gravação de posição),
-- third_party_map (mapa de fundo da OpenStreetMap no painel) e journey_times (início e fim da Jornada visíveis ao painel).
-- O Almoço continua em lunch_settings (migration 0038, nasce desligado); o Master vê as quatro juntas.
-- Só o Master liga e desliga. Tudo no banco operacional da Empresa e escopado por company_id. As migrations rodam nos dois bancos.

CREATE TABLE IF NOT EXISTS company_switches (
  company_id TEXT NOT NULL REFERENCES companies(id),
  switch_key TEXT NOT NULL CHECK (switch_key IN ('location','third_party_map','journey_times')),
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (company_id, switch_key)
);
