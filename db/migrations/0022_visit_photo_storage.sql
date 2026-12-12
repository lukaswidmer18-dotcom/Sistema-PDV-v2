-- Fotos da Visita guardadas na D1 da própria Empresa (sem R2 por enquanto; o R2 não está habilitado na conta).
-- Só para volume de piloto: no volume de produção um banco de 10 GB enche em poucos dias. Habilitar o R2 antes do lançamento real
-- e trocar a implementação de src/photo-storage.ts (a tabela de metadados visit_photos continua; só os bytes mudam de lugar).
-- Cada foto ocupa uma única linha em base64: no máximo 1,4 MB brutos (~1,87 MB em base64), abaixo dos 2 MB por linha do D1.

ALTER TABLE visit_photos ADD COLUMN client_id TEXT;
ALTER TABLE visit_photos ADD COLUMN captured_at_client TEXT;
ALTER TABLE visit_photos ADD COLUMN removed_at TEXT;

-- Reenvio idempotente: o aparelho gera o UUID da foto e repete a requisição sem duplicar.
CREATE UNIQUE INDEX visit_photos_client_id_idx ON visit_photos(visit_id, client_id) WHERE client_id IS NOT NULL;
-- Os mesmos bytes não entram duas vezes na mesma Visita (integridade e foto repetida).
CREATE UNIQUE INDEX visit_photos_active_sha_idx ON visit_photos(visit_id, sha256) WHERE upload_state IN ('WAITING', 'RECEIVED');
CREATE UNIQUE INDEX visit_photos_id_company_idx ON visit_photos(id, company_id);
-- Teto de armazenamento por Empresa e contagem por item sem varrer a tabela.
CREATE INDEX visit_photos_company_usage_idx ON visit_photos(company_id, upload_state, byte_size);
CREATE INDEX visit_photos_item_idx ON visit_photos(company_id, visit_id, checklist_item_id, upload_state);

CREATE TABLE visit_photo_blobs (
  photo_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 1400000),
  data_base64 TEXT NOT NULL CHECK (length(data_base64) BETWEEN 4 AND 1900000),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (photo_id, company_id) REFERENCES visit_photos(id, company_id)
);

-- Foto é prova: os bytes nunca mudam e só saem quando a foto deixa de valer (removida pelo Promotor ou expirada).
CREATE TRIGGER visit_photo_blobs_no_update
BEFORE UPDATE ON visit_photo_blobs
BEGIN
  SELECT RAISE(ABORT, 'Photo bytes are immutable');
END;

CREATE TRIGGER visit_photo_blobs_delete_only_when_photo_not_kept
BEFORE DELETE ON visit_photo_blobs
WHEN NOT EXISTS (
  SELECT 1 FROM visit_photos p
  WHERE p.id = OLD.photo_id AND p.company_id = OLD.company_id AND p.upload_state IN ('REJECTED', 'EXPIRED')
)
BEGIN
  SELECT RAISE(ABORT, 'Photo bytes of a kept photo cannot be deleted');
END;

CREATE TRIGGER visit_photos_received_immutable
BEFORE UPDATE ON visit_photos
WHEN OLD.upload_state = 'RECEIVED' AND (
  NEW.company_id <> OLD.company_id OR NEW.visit_id <> OLD.visit_id OR NEW.photo_type <> OLD.photo_type
  OR NEW.checklist_item_id IS NOT OLD.checklist_item_id OR NEW.sha256 <> OLD.sha256
  OR NEW.byte_size IS NOT OLD.byte_size OR NEW.captured_at <> OLD.captured_at OR NEW.object_key IS NOT OLD.object_key
)
BEGIN
  SELECT RAISE(ABORT, 'Received photos are immutable');
END;

CREATE TRIGGER visit_photos_never_deleted
BEFORE DELETE ON visit_photos
BEGIN
  SELECT RAISE(ABORT, 'Photos are never deleted; mark them removed or expired');
END;
