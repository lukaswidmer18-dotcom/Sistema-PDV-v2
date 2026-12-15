-- Itens do Checklist que pontuam na Nota de Execução Perfeita (spec rotas-nota-e-importacao, Pilares do Checklist).
-- scoring_pillar_id: id do Pilar do Checklist (vive na configuração versionada da Nota, score_configs.config_json).
-- scoring_correct_json: resposta que vale ponto. Sim/Não: true ou false. Múltipla escolha: lista de opções.
-- Foto: nulo (pontua a presença da foto). Texto nunca pontua.
-- Os itens de versão publicada já são imutáveis (triggers da migration 0007): a marca entra numa nova versão publicada.
ALTER TABLE checklist_items ADD COLUMN scoring_pillar_id TEXT;
ALTER TABLE checklist_items ADD COLUMN scoring_correct_json TEXT;
