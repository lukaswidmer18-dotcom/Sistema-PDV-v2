-- Versão do pacote de campo (spec fila-offline, tarefa 06, parte 2).
-- Cada download do pacote vira um registro: qual revisão de cada Rota o Promotor recebeu, o Checklist vigente na hora e se hoje era "dia sem Rota".
-- A Visita grava o id do pacote que o aparelho tinha; o servidor decide "fora da rota" por essa revisão, e não pela mais recente baixada depois.
CREATE TABLE field_packages (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  promoter_id TEXT NOT NULL REFERENCES users(id),
  device_hash TEXT,
  local_date TEXT NOT NULL,
  -- Lista em JSON: [{"routeId","routeDate","revisionId"}], só as Rotas de hoje em diante que o pacote levou.
  routes_json TEXT NOT NULL DEFAULT '[]',
  -- Datas de "dia sem Rota" (JSON) entre hoje e amanhã, para a Jornada abrir sem rede nesses dias.
  day_off_dates_json TEXT NOT NULL DEFAULT '[]',
  checklist_version_id TEXT REFERENCES checklist_versions(id),
  generated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX field_packages_promoter_idx ON field_packages(company_id, promoter_id, generated_at);

-- Pacote que o aparelho tinha quando a Visita começou; nulo no início por pedido direto ou em Visita anterior.
ALTER TABLE visits ADD COLUMN package_id TEXT REFERENCES field_packages(id);
-- A limpeza dos pacotes antigos pergunta, a cada download, se alguma Visita ainda usa o pacote.
CREATE INDEX visits_package_idx ON visits(package_id) WHERE package_id IS NOT NULL;
-- Instante do fato do início da Visita, quando a lista de Produtos do PDV foi fixada (`visit_products`); nulo em Visita anterior, que segue lendo os vínculos atuais.
-- A lista é a que o servidor tem ao registrar o início (o pacote não guarda Produtos); numa Visita iniciada sem rede ela pode diferir da que o aparelho mostrou.
ALTER TABLE visits ADD COLUMN products_snapshot_at TEXT;

-- Produtos vinculados ao PDV quando a Visita começou: o universo da nota e dos formulários daquela Visita.
CREATE TABLE visit_products (
  visit_id TEXT NOT NULL REFERENCES visits(id),
  company_id TEXT NOT NULL REFERENCES companies(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  PRIMARY KEY (visit_id, product_id)
);
