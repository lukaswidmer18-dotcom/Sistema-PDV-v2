-- Envio em lote da fila do Promotor (spec fila-offline, tarefa 02).
-- O encerramento da Visita (completo ou incompleto) não tinha identificador do envio, então reenviá-lo depois de a resposta se perder
-- parecia "Visita já encerrada". Passa a guardar o UUID do registro que fechou a Visita: o mesmo UUID de novo é reconhecido como repetição.
-- Coluna opcional: encerramentos feitos pelas rotas diretas, pelo sistema (Visita esquecida) ou antes desta migration ficam com NULL.
ALTER TABLE visits ADD COLUMN closing_record_id TEXT;
