/**
 * Migra as fotos que ainda têm os bytes na D1 (`object_key` = `d1:...`) para o R2.
 *
 * Para cada foto: lê os bytes da D1, confere tamanho e SHA-256 contra o registro, grava no R2 (que confere o SHA-256 de novo),
 * confere o tamanho do objeto gravado e só então troca a `object_key`. Os bytes da D1 NÃO são apagados aqui: eles saem junto com a
 * tabela, na migração de "contrair" (db/deferred), pelo menos 30 dias depois e depois de recontar tudo.
 *
 * Pode ser reexecutada: a chave do objeto é a mesma por foto (regravar não duplica) e fotos já migradas não entram de novo.
 * Foto cujos bytes não conferem com o registro NUNCA é migrada nem descartada: vai para a lista `divergent` e continua na D1.
 */
import { photoObjectKey } from "./photo-r2-storage";
import { sha256OfBytes } from "./photo-domain";

export const MIGRATION_BATCH = 25;

export type DivergentPhoto = { id: string; reason: "bytes_missing" | "size_mismatch" | "hash_mismatch" | "object_size_mismatch" | "write_failed" };
export type PhotoMigrationResult = {
  migrated: number;
  divergent: DivergentPhoto[];
  /** Último id examinado nesta rodada; passe em `after` para continuar. `null` quando não há mais fotos a examinar. */
  next: string | null;
  /** Fotos ainda com bytes só na D1 (inclui as divergentes). */
  remaining: number;
};

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

type Candidate = { id: string; byte_size: number; sha256: string; captured_at: string; data_base64: string | null };

export async function migratePhotosToR2(db: D1Database, bucket: R2Bucket, companyId: string, options: { limit?: number; after?: string } = {}): Promise<PhotoMigrationResult> {
  const limit = Math.min(Math.max(Math.trunc(options.limit ?? MIGRATION_BATCH), 1), 100);
  const rows = (await db.prepare(`SELECT p.id AS id,p.byte_size AS byte_size,p.sha256 AS sha256,p.captured_at AS captured_at,b.data_base64 AS data_base64
      FROM visit_photos p LEFT JOIN visit_photo_blobs b ON b.photo_id=p.id AND b.company_id=p.company_id
      WHERE p.company_id=?1 AND p.upload_state='RECEIVED' AND p.object_key LIKE 'd1:%' AND p.id>?2 ORDER BY p.id LIMIT ?3`)
    .bind(companyId, options.after ?? "", limit).all<Candidate>()).results;

  let migrated = 0;
  const divergent: DivergentPhoto[] = [];
  for (const row of rows) {
    if (!row.data_base64) { divergent.push({ id: row.id, reason: "bytes_missing" }); continue; }
    const bytes = decodeBase64(row.data_base64);
    if (bytes.length !== Number(row.byte_size)) { divergent.push({ id: row.id, reason: "size_mismatch" }); continue; }
    if (await sha256OfBytes(bytes) !== row.sha256) { divergent.push({ id: row.id, reason: "hash_mismatch" }); continue; }
    const key = photoObjectKey(companyId, row.captured_at, row.id);
    try {
      await bucket.put(key, bytes, { sha256: row.sha256, httpMetadata: { contentType: "image/jpeg" } });
      const stored = await bucket.head(key);
      if (!stored || stored.size !== bytes.length) { divergent.push({ id: row.id, reason: "object_size_mismatch" }); continue; }
    } catch (error) {
      console.error(JSON.stringify({ error: "photo_migration_write_failed", photo: row.id, message: error instanceof Error ? error.message : "desconhecido" }));
      divergent.push({ id: row.id, reason: "write_failed" });
      continue;
    }
    const moved = await db.prepare("UPDATE visit_photos SET object_key=?1 WHERE id=?2 AND company_id=?3 AND upload_state='RECEIVED' AND object_key LIKE 'd1:%'").bind(key, row.id, companyId).run();
    if (Number(moved.meta.changes ?? 0) === 1) migrated += 1;
  }
  const remaining = await db.prepare("SELECT COUNT(*) AS n FROM visit_photos WHERE company_id=?1 AND upload_state='RECEIVED' AND object_key LIKE 'd1:%'").bind(companyId).first<{ n: number }>();
  if (divergent.length) console.error(JSON.stringify({ error: "photo_migration_divergent", company: companyId, photos: divergent }));
  return { migrated, divergent, next: rows.length === limit ? rows[rows.length - 1].id : null, remaining: Number(remaining?.n ?? 0) };
}
