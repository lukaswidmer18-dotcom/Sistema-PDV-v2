-- Revisão: decisão por Suporte Primor, integridade da resolução e audiência Admin da Visita incompleta sem fachada.

-- Ações feitas numa sessão de suporte ficam atribuídas ao Suporte Primor, não ao primeiro Admin da Empresa
-- (mesmo padrão de degustation_requests.decided_support_session_id).
ALTER TABLE visit_review_flags ADD COLUMN resolved_support_session_id TEXT;

-- Ticket 09: a Visita incompleta sem Foto de fachada só aparece para o Admin. Corrige só pendências abertas;
-- decisões já tomadas ficam como foram registradas.
UPDATE visit_review_flags SET audience='ADMIN'
WHERE reason='incomplete_without_facade' AND audience='BOTH' AND active=1;

-- Pendência resolvida precisa dizer quando, quem e por quê (nota de pelo menos 5 caracteres, como no handler).
CREATE TRIGGER visit_review_flags_resolution_complete_insert
BEFORE INSERT ON visit_review_flags
WHEN NEW.active=0 AND (NEW.resolved_at IS NULL OR NEW.resolved_by IS NULL OR length(trim(COALESCE(NEW.resolution_note,'')))<5)
BEGIN
  SELECT RAISE(ABORT,'Resolved review flags need resolved_at, resolved_by and resolution_note');
END;

CREATE TRIGGER visit_review_flags_resolution_complete_update
BEFORE UPDATE ON visit_review_flags
WHEN NEW.active=0 AND (NEW.resolved_at IS NULL OR NEW.resolved_by IS NULL OR length(trim(COALESCE(NEW.resolution_note,'')))<5)
BEGIN
  SELECT RAISE(ABORT,'Resolved review flags need resolved_at, resolved_by and resolution_note');
END;

-- Pendência aberta não carrega marcas de resolução.
CREATE TRIGGER visit_review_flags_open_has_no_resolution_insert
BEFORE INSERT ON visit_review_flags
WHEN NEW.active=1 AND (NEW.resolved_at IS NOT NULL OR NEW.resolved_by IS NOT NULL OR NEW.resolution_note IS NOT NULL OR NEW.resolved_support_session_id IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT,'Open review flags cannot carry resolution data');
END;

CREATE TRIGGER visit_review_flags_open_has_no_resolution_update
BEFORE UPDATE ON visit_review_flags
WHEN NEW.active=1 AND (NEW.resolved_at IS NOT NULL OR NEW.resolved_by IS NOT NULL OR NEW.resolution_note IS NOT NULL OR NEW.resolved_support_session_id IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT,'Open review flags cannot carry resolution data');
END;

-- Depois de resolvida, a decisão é registro de auditoria: ninguém reabre, reescreve nem apaga.
CREATE TRIGGER visit_review_flags_resolved_immutable
BEFORE UPDATE ON visit_review_flags
WHEN OLD.active=0 AND (
  NEW.active IS NOT OLD.active OR NEW.company_id IS NOT OLD.company_id OR NEW.visit_id IS NOT OLD.visit_id
  OR NEW.reason IS NOT OLD.reason OR NEW.audience IS NOT OLD.audience OR NEW.created_at IS NOT OLD.created_at
  OR NEW.resolved_at IS NOT OLD.resolved_at OR NEW.resolved_by IS NOT OLD.resolved_by
  OR NEW.resolution_note IS NOT OLD.resolution_note
  OR NEW.resolved_support_session_id IS NOT OLD.resolved_support_session_id
)
BEGIN
  SELECT RAISE(ABORT,'Resolved review flags are immutable');
END;

CREATE TRIGGER visit_review_flags_resolved_no_delete
BEFORE DELETE ON visit_review_flags
WHEN OLD.active=0
BEGIN
  SELECT RAISE(ABORT,'Resolved review flags cannot be deleted');
END;

-- Lista de "Revisadas" ordena por data da decisão.
CREATE INDEX visit_review_flags_resolved_idx
  ON visit_review_flags(company_id,active,resolved_at DESC);
