/**
 * Tabelas e colunas que o Worker atual lê ou grava no banco operacional de uma Empresa.
 * O provisionamento recusa um banco que não tenha tudo isto: ter só a tabela `users` não basta quando
 * as migrations 0016 a 0021 (e as seguintes) mudaram o que o código consulta.
 * Ao criar uma migration que cria tabela ou coluna usada pelo código, acrescente aqui.
 */
export const OPERATIONAL_SCHEMA: Readonly<Record<string, readonly string[]>> = {
  companies: ["id", "name"],
  users: ["id", "company_id", "username", "username_key", "email", "role", "region_id", "active", "password_hash", "must_change_password", "temporary_password_expires_at", "first_access_at", "created_at"],
  regions: ["id", "company_id", "name", "time_zone", "active"],
  pdvs: ["id", "company_id", "name", "clifor", "address", "neighborhood", "city", "state", "channel", "network", "latitude", "longitude", "active", "region_id", "pdv_class", "activated_at"],
  products: ["id", "company_id", "name", "brand", "sku", "suggested_price", "active"],
  product_pdvs: ["product_id", "pdv_id"],
  routes: ["id", "company_id", "promoter_id", "route_date", "created_by", "deleted_at", "deleted_by", "deletion_reason"],
  route_stops: ["id", "route_id", "pdv_id", "order_index", "removed_at", "removed_by", "removal_reason", "removed_order_index"],
  route_revision_deliveries: ["id", "company_id", "route_id", "revision_id", "promoter_id", "device_hash", "delivered_at"],
  route_repetitions: ["id", "company_id", "promoter_id", "cycle_weeks", "start_date", "created_by", "created_at", "updated_by", "updated_at"],
  route_repetition_entries: ["id", "repetition_id", "week_index", "weekday", "pdv_id", "order_index"],
  route_day_offs: ["id", "company_id", "scope", "promoter_id", "region_id", "start_date", "end_date", "reason", "created_by", "created_at", "removed_at", "removed_by", "removed_from"],
  route_repetition_saves: ["id", "company_id", "promoter_id", "saved_by", "saved_at", "cycle_weeks", "start_date", "entry_count", "kind"],
  route_revisions: ["id", "company_id", "route_id", "revision_number", "source", "stops_json", "created_by", "created_at", "note"],
  journeys: ["id", "company_id", "promoter_id", "region_id", "local_date", "time_zone", "started_at", "started_latitude", "started_longitude", "started_accuracy", "ended_at", "ended_latitude", "ended_longitude", "ended_accuracy", "ended_by_system", "end_reason", "location_notice_accepted_at", "started_raw_at", "started_received_at", "start_clock_marks", "ended_raw_at", "ended_received_at", "end_clock_marks", "ended_record_id"],
  live_locations: ["user_id", "company_id", "journey_id", "latitude", "longitude", "accuracy", "received_at"],
  location_access_log: ["id", "company_id", "viewer_id", "subject_id", "accessed_at", "context"],
  import_batch_changes: ["batch_id", "company_id", "part", "changes_json"],
  import_batch_undos: ["batch_id", "company_id", "undone_by", "undone_by_name", "support_master_id", "restored_count", "deleted_count", "deactivated_count", "skipped_json", "created_at"],
  export_log: ["id", "company_id", "user_id", "role", "support_master_id", "report", "format", "filters_json", "row_count", "created_at"],
  visits: ["id", "company_id", "promoter_id", "pdv_id", "route_stop_id", "journey_id", "status", "started_at", "completed_at", "local_date", "time_zone", "checklist_version_id", "boxes_generated", "no_products_found", "all_available", "sequence_justification", "incomplete_reason", "annulled_at", "route_revision_id", "start_latitude", "start_longitude", "start_accuracy", "end_latitude", "end_longitude", "end_accuracy", "closing_record_id", "started_raw_at", "started_received_at", "start_clock_marks", "completed_raw_at", "completed_received_at", "end_clock_marks", "package_id", "products_snapshot_at"],
  visit_events: ["id", "company_id", "visit_id", "sequence_number", "event_type", "happened_at", "format_version", "payload_json", "raw_at", "received_at"],
  field_packages: ["id", "company_id", "promoter_id", "device_hash", "local_date", "routes_json", "day_off_dates_json", "checklist_version_id", "generated_at"],
  visit_products: ["visit_id", "company_id", "product_id"],
  visit_photos: ["id", "company_id", "visit_id", "photo_type", "checklist_item_id", "upload_state", "sha256", "byte_size", "captured_at", "client_id", "captured_at_client", "removed_at"],
  visit_photo_blobs: ["photo_id", "company_id", "byte_size", "data_base64"],
  visit_checklist_answers: ["id", "company_id", "visit_id", "checklist_version_id", "checklist_item_id", "answer_json"],
  visit_validities: ["id", "company_id", "visit_id", "event_id", "product_id", "pdv_id", "expiration_date", "quantity", "created_at"],
  visit_stockouts: ["id", "company_id", "visit_id", "event_id", "product_id", "pdv_id", "observation", "created_at"],
  visit_price_checks: ["id", "company_id", "visit_id", "event_id", "product_id", "pdv_id", "observed_price", "competitor_name", "competitor_price", "created_at"],
  visit_form_extra_answers: ["id", "company_id", "visit_id", "event_id", "form_kind", "field_key", "label_snapshot", "answer_type", "answer_json", "created_at"],
  form_field_configs: ["id", "company_id", "form_kind", "field_key", "label", "answer_type", "required", "active", "position"],
  checklist_versions: ["id", "company_id", "version_number", "state", "is_current", "created_by", "published_at"],
  checklist_items: ["id", "company_id", "checklist_version_id", "position", "label", "answer_type", "required", "min_photos", "max_photos", "choices_json", "photo_required", "active", "scoring_pillar_id", "scoring_correct_json"],
  visit_review_flags: ["id", "company_id", "visit_id", "reason", "audience", "active", "created_at", "resolved_at", "resolved_by", "resolution_note", "resolved_support_session_id"],
  score_configs: ["id", "company_id", "version_number", "config_json", "is_current", "created_by", "created_at"],
  visit_scores: ["visit_id", "company_id", "score", "no_score_reason", "rules_version", "config_id", "config_version", "config_json", "linked_products_json", "pillars_json", "computed_at", "recomputed_at"],
  degustation_requests: ["id", "company_id", "receipt_hash", "event_date", "status", "decision_note", "decided_by", "decided_support_session_id", "decided_at", "pdf_filename", "pdf_size", "pdf_chunks", "pdf_sha256", "created_at", "submission_id", "pdf_purged_at"],
  frequency_settings: ["company_id", "class_a_days", "class_b_days", "class_c_days", "updated_by", "updated_at"],
  degustation_pdf_chunks: ["request_id", "chunk_index", "data_base64"],
  user_devices: ["id", "company_id", "user_id", "device_hash", "label", "status", "bound_at", "last_seen_at", "retired_at", "retired_reason", "sync_until"],
  device_release_requests: ["id", "company_id", "user_id", "device_hash", "label", "status", "attempts", "requested_at", "last_attempt_at", "decided_at", "decided_by", "decided_by_label"],
  device_events: ["id", "company_id", "user_id", "event_type", "device_label", "actor_id", "actor_label", "detail", "created_at"],
  consent_terms: ["id", "company_id", "version_number", "title", "body", "published_by", "published_at"],
  consent_acceptances: ["id", "company_id", "user_id", "term_id", "version_number", "accepted_at", "device_hash", "device_label"],
  lunch_settings: ["company_id", "enabled", "updated_by", "updated_at"],
  company_switches: ["company_id", "switch_key", "enabled", "updated_by", "updated_at"],
  company_agents: ["company_id", "agent_key", "enabled", "daily_neuron_limit", "updated_by", "updated_at"],
  company_agent_notes: ["company_id", "agent_key", "notes", "updated_by", "updated_at"],
  agent_usage_log: ["id", "company_id", "agent_key", "user_id", "question", "answer", "tools_json", "model", "neurons", "status", "rating", "created_at"],
  company_policies: ["company_id", "policy_key", "enabled", "updated_by", "updated_at"],
  journey_lunches: ["id", "company_id", "journey_id", "promoter_id", "left_at", "returned_at"],
  journey_lunch_comments: ["id", "company_id", "lunch_id", "author_id", "author_name", "support_master_id", "comment", "created_at"],
  import_batches: ["id", "company_id", "kind", "file_name", "created_by", "created_by_name", "support_master_id", "row_count", "created_count", "updated_count", "unchanged_count", "error_count", "warning_count", "status", "note", "created_at"],
  stop_justifications: ["id", "company_id", "promoter_id", "pdv_id", "route_date", "region_id", "text", "state", "created_at", "decided_by", "decided_at", "decision_note"],
  queue_refusals: ["id", "company_id", "promoter_id", "visit_id", "kind", "code", "reason", "details_json", "record_json", "format_version", "raw_at", "corrected_at", "received_at"],
};

export type SchemaSpec = Readonly<Record<string, readonly string[]>>;

/** Quem falta, no formato `tabela` (tabela inteira) ou `tabela.coluna`. Puro: recebe o que o banco tem e devolve a diferença. */
export function diffSchema(required: SchemaSpec, present: ReadonlyMap<string, ReadonlySet<string>>): string[] {
  const missing: string[] = [];
  for (const [table, columns] of Object.entries(required)) {
    const found = present.get(table);
    if (!found) { missing.push(table); continue; }
    for (const column of columns) if (!found.has(column)) missing.push(`${table}.${column}`);
  }
  return missing;
}

/**
 * Lê tabelas e colunas do banco numa só consulta (SQLite/D1: `pragma_table_info` por tabela) e compara com o exigido.
 * Fica de fora o que é do próprio SQLite/Cloudflare (`sqlite_*`, `_cf_*`): o D1 recusa com SQLITE_AUTH qualquer leitura
 * de `_cf_KV`, e varrê-la derrubava a validação inteira em banco real (nos testes, que não têm essa tabela, passava).
 */
export async function missingOperationalSchema(db: D1Database, required: SchemaSpec = OPERATIONAL_SCHEMA): Promise<string[]> {
  const rows = await db.prepare(`SELECT m.name AS table_name, p.name AS column_name
    FROM sqlite_master m JOIN pragma_table_info(m.name) p
    WHERE m.type='table' AND m.name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND m.name NOT LIKE '\\_cf\\_%' ESCAPE '\\'`).all<{ table_name: string; column_name: string }>();
  const present = new Map<string, Set<string>>();
  for (const row of rows.results) {
    const columns = present.get(row.table_name) ?? new Set<string>();
    columns.add(row.column_name);
    present.set(row.table_name, columns);
  }
  return diffSchema(required, present);
}

/** Mensagem curta para o Master: separa tabelas de colunas e limita o tamanho. */
export function describeMissingSchema(missing: readonly string[], limit = 12): string {
  const tables = missing.filter((item) => !item.includes("."));
  const columns = missing.filter((item) => item.includes("."));
  const parts: string[] = [];
  if (tables.length) parts.push(`tabelas ausentes: ${tables.slice(0, limit).join(", ")}${tables.length > limit ? ` e mais ${tables.length - limit}` : ""}`);
  if (columns.length) parts.push(`colunas ausentes: ${columns.slice(0, limit).join(", ")}${columns.length > limit ? ` e mais ${columns.length - limit}` : ""}`);
  return `Migrações operacionais incompletas no banco da Empresa (${parts.join("; ")}). Aplique as migrations pendentes e tente de novo.`;
}
