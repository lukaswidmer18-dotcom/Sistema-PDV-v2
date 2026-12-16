-- Apagar Rota (spec rotas-nota-e-importacao, ticket 10).
-- Apagar esconde com trilha: a Rota fica na tabela com quem apagou, quando e o motivo, e ganha uma revisão final (origem "Rota apagada").
-- Nenhuma linha de Rota, parada, Visita ou Nota é removida.
ALTER TABLE routes ADD COLUMN deleted_at TEXT;
ALTER TABLE routes ADD COLUMN deleted_by TEXT REFERENCES users(id);
ALTER TABLE routes ADD COLUMN deletion_reason TEXT;

-- Texto livre da revisão (hoje, o motivo de ter apagado a Rota). A revisão continua só de acréscimo.
ALTER TABLE route_revisions ADD COLUMN note TEXT;
