-- Fotos da Visita no R2 (ADR 0009 revisada), passo "expandir".
-- Uma foto já recebida só pode mudar de `object_key` uma vez, e só de uma chave da D1 (`d1:...`) para uma chave do R2.
-- Tudo o mais continua imutável: Empresa, Visita, tipo, item, hash, tamanho e instante.
DROP TRIGGER visit_photos_received_immutable;

CREATE TRIGGER visit_photos_received_immutable
BEFORE UPDATE ON visit_photos
WHEN OLD.upload_state = 'RECEIVED' AND (
  NEW.company_id <> OLD.company_id OR NEW.visit_id <> OLD.visit_id OR NEW.photo_type <> OLD.photo_type
  OR NEW.checklist_item_id IS NOT OLD.checklist_item_id OR NEW.sha256 <> OLD.sha256
  OR NEW.byte_size IS NOT OLD.byte_size OR NEW.captured_at <> OLD.captured_at
  OR (NEW.object_key IS NOT OLD.object_key AND NOT (OLD.object_key LIKE 'd1:%' AND NEW.object_key IS NOT NULL AND NEW.object_key NOT LIKE 'd1:%'))
)
BEGIN
  SELECT RAISE(ABORT, 'Received photos are immutable');
END;
