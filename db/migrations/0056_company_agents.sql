-- Conversa dos agentes (ticket 32; spec agentes-planejador-de-rotas, ficha 05).
-- company_agents: chave por Empresa, ligada só pelo Master. Sem linha, o agente está DESLIGADO (diferente de company_switches, onde sem linha
-- vale ligado e o CHECK é fechado). agent_key é validada no código, para um agente novo não exigir recriar a tabela.
-- agent_usage_log: uma linha por pergunta, base do limite diário, do preço por uso e do conjunto de avaliação. A linha nasce 'pendente'
-- antes de chamar o modelo, com Neurons reservados, para perguntas ao mesmo tempo não furarem o limite.
-- Tabelas novas, nada existente muda. Tudo no banco operacional da Empresa e escopado por company_id. As migrations rodam nos dois bancos.

CREATE TABLE IF NOT EXISTS company_agents (
  company_id TEXT NOT NULL REFERENCES companies(id),
  agent_key TEXT NOT NULL,
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  daily_neuron_limit INTEGER NOT NULL CHECK (daily_neuron_limit BETWEEN 1 AND 1000000),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (company_id, agent_key)
);

CREATE TABLE IF NOT EXISTS agent_usage_log (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  agent_key TEXT NOT NULL,
  user_id TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  tools_json TEXT NOT NULL DEFAULT '[]',
  model TEXT NOT NULL,
  neurons INTEGER NOT NULL CHECK (neurons >= 0),
  status TEXT NOT NULL CHECK (status IN ('pendente','ok','erro')),
  rating TEXT CHECK (rating IN ('bom','ruim')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_agent_usage_log_company_day ON agent_usage_log (company_id, agent_key, created_at);
