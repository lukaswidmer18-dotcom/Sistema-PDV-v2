-- "Todos disponíveis" (ticket 12, item 4; ticket 29): o Promotor conclui a etapa de Ruptura sem listar Produto.
-- Vale 1 só quando a Visita foi concluída com a marca; é exclusivo com "Não encontrei produtos" e com Ruptura listada.
-- Visitas antigas ficam em 0, como antes (a etapa só contava concluída com ao menos uma Ruptura).
ALTER TABLE visits ADD COLUMN all_available INTEGER NOT NULL DEFAULT 0 CHECK (all_available IN (0, 1));
