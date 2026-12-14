-- CONTRAIR das fotos da Visita (ADR 0009 revisada). NÃO ESTÁ em db/migrations de propósito: o Worker e o `cf d1 migrations` não a veem.
--
-- Só mover este arquivo para db/migrations (renumerando para a próxima migração livre) quando TODAS as condições valerem:
--   1. O bucket de fotos está ligado ao Worker em homologação e em produção, e as fotos novas já vão para o R2.
--   2. A migração das fotos antigas terminou em todas as Empresas: POST /api/master/companies/:id/photos/migrate devolve `remaining: 0`
--      e `divergent: []`. Foto divergente nunca se descarta: investigar antes.
--   3. Passaram pelo menos 30 dias desde o item 2 (regra de expandir e contrair do ticket 26), com a leitura de fotos conferida no período.
--   4. Antes de aplicar, recontar em cada banco: SELECT COUNT(*) FROM visit_photos WHERE upload_state='RECEIVED' AND object_key LIKE 'd1:%'  deve ser 0.
--
-- No MESMO PR que mover este arquivo, tirar do código tudo o que ainda usa a tabela:
--   - D1PhotoStorage e a ramificação `isLegacyKey` de R2PhotoStorage (src/photo-storage.ts, src/photo-r2-storage.ts) e src/photo-migration.ts;
--   - o DELETE de `visit_photo_blobs` em expireVisitPhotos (src/scheduled-jobs.ts);
--   - a entrada `visit_photo_blobs` de src/operational-schema.ts;
--   - os testes que criam fotos pela D1.
DROP TRIGGER IF EXISTS visit_photo_blobs_no_update;
DROP TRIGGER IF EXISTS visit_photo_blobs_delete_only_when_photo_not_kept;
DROP TABLE IF EXISTS visit_photo_blobs;
