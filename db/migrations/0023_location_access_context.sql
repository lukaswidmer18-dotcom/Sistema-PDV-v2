-- Registro de acesso às posições: contexto da consulta e uma linha por consultor, Promotor, dia e contexto.
-- context: 'gps' para o Admin da Empresa; 'gps:suporte:<id do Master>' quando a consulta vem de uma sessão de suporte.
-- Linhas anteriores ficam com context NULL e fora do índice único (o INSERT antigo de /visits segue valendo).
ALTER TABLE location_access_log ADD COLUMN context TEXT;

-- Dia = data UTC de accessed_at. INSERT OR IGNORE no código descarta a repetição no mesmo dia.
CREATE UNIQUE INDEX location_access_dedupe_idx
  ON location_access_log(company_id, viewer_id, subject_id, date(accessed_at), context)
  WHERE context IS NOT NULL;
