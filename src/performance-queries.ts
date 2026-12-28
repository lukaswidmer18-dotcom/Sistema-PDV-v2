/**
 * SQL do desempenho. Tudo é parametrizado e filtrado por Empresa (?1).
 *
 * Paradas planejadas (`stops`): ?1 Empresa, ?2 início, ?3 fim, ?4 JSON `{regiaoId: "AAAA-MM-DD"}` com o corte de fechamento
 * de cada Região (veja `routeDayParams`): um dia de Rota só conta quando `route_date < corte`. Hoje e o futuro ficam de fora.
 * As paradas de cada Rota vêm da revisão entregue (ticket rotas-nota-e-importacao/01): a última entregue ao Promotor; sem entrega,
 * a vigente às 00:00 locais do dia (o JSON traz em `@offsets` o deslocamento do fuso de cada Região); se a Rota nasceu depois, a revisão 1.
 * Rota apagada (ticket rotas-nota-e-importacao/10) não entra: sem paradas, sem denominador.
 * Rota cuja última revisão é `day_off` (ticket rotas-nota-e-importacao/03) também não entra: Dia sem Rota não tem denominador, mesmo que o Promotor já
 * tivesse recebido a lista antes da marca. Se o Admin montar a Rota à mão depois, a última revisão deixa de ser `day_off` e ela conta como qualquer outra.
 * Justificativa aprovada (ticket 12 item 9, migration 0052): a parada sem Visita completa sai da conta (nem visitada, nem falta). Pendente e reprovada
 * continuam contando como não visitada; e se há Visita completa, a parada conta como visitada e a Justificativa fica sem efeito.
 * A Região da parada é a Região da Jornada daquele dia e, sem Jornada, a Região atual do Promotor: nunca a do PDV,
 * para mover um PDV de Região não reescrever o passado.
 */
const stopsCte=(excusedFilter:string)=>`WITH day_routes AS (
  SELECT r.id AS route_id,r.company_id,r.promoter_id,r.route_date,
    COALESCE((SELECT dj.region_id FROM journeys dj WHERE dj.company_id=r.company_id AND dj.promoter_id=r.promoter_id AND dj.local_date=r.route_date ORDER BY dj.started_at LIMIT 1),u.region_id) AS region_id
  FROM routes r JOIN users u ON u.id=r.promoter_id AND u.company_id=r.company_id
  WHERE r.company_id=?1 AND r.route_date BETWEEN ?2 AND ?3 AND r.deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM route_revisions lv WHERE lv.route_id=r.id AND lv.source='day_off'
      AND lv.revision_number=(SELECT MAX(m.revision_number) FROM route_revisions m WHERE m.route_id=r.id))
), chosen AS (
  SELECT d.*,COALESCE(
    (SELECT dv.revision_id FROM route_revision_deliveries dv JOIN route_revisions rv ON rv.id=dv.revision_id
      WHERE dv.route_id=d.route_id ORDER BY rv.revision_number DESC LIMIT 1),
    (SELECT rv.id FROM route_revisions rv WHERE rv.route_id=d.route_id
      AND datetime(rv.created_at,COALESCE((SELECT o.value FROM json_each(json_extract(?4,'$."@offsets"')) o WHERE o.key=d.region_id),0)||' minutes')<=d.route_date||' 00:00:00'
      ORDER BY rv.revision_number DESC LIMIT 1),
    (SELECT rv.id FROM route_revisions rv WHERE rv.route_id=d.route_id ORDER BY rv.revision_number LIMIT 1)) AS revision_id
  FROM day_routes d
), stops AS (
  SELECT base.*,CASE WHEN cutoff.value IS NOT NULL AND base.route_date<cutoff.value THEN 1 ELSE 0 END AS closed
  FROM (
    SELECT c.company_id,c.promoter_id,c.route_date,rs.id AS stop_id,c.region_id,
      EXISTS(SELECT 1 FROM visits v WHERE v.company_id=c.company_id AND v.route_stop_id=rs.id AND v.status='COMPLETED' AND v.annulled_at IS NULL) AS covered,
      EXISTS(SELECT 1 FROM stop_justifications sj WHERE sj.company_id=c.company_id AND sj.promoter_id=c.promoter_id AND sj.pdv_id=rs.pdv_id AND sj.route_date=c.route_date AND sj.state='APPROVED') AS excused
    FROM chosen c JOIN route_revisions rv ON rv.id=c.revision_id JOIN json_each(rv.stops_json) je
    JOIN route_stops rs ON rs.route_id=c.route_id AND rs.pdv_id=je.value
    JOIN pdvs p ON p.id=rs.pdv_id AND p.company_id=c.company_id
  ) base LEFT JOIN json_each(?4) cutoff ON cutoff.key=base.region_id
  ${excusedFilter}
)`;
const STOPS=stopsCte("WHERE NOT (base.excused=1 AND base.covered=0)");
/** Todas as paradas, também a de Justificativa aprovada sem Visita: para listar (tela Visitas), não para contar Cobertura. */
export const ALL_STOPS=stopsCte("");

/**
 * Paradas encerradas do Promotor sem Visita completa (as que contam como não visitadas na Cobertura).
 * Parâmetros: ?1 Empresa, ?2 início, ?3 fim, ?4 JSON de cortes (como `planned`) e ?5 Promotor.
 */
export const uncoveredStopsQuery=`${STOPS}
  SELECT s.route_date,p.name AS pdv_name,p.clifor
  FROM stops s JOIN route_stops rs ON rs.id=s.stop_id JOIN pdvs p ON p.id=rs.pdv_id AND p.company_id=s.company_id
  WHERE s.promoter_id=?5 AND s.closed=1 AND s.covered=0
  ORDER BY s.route_date DESC,p.name LIMIT 100`;

const COMPLETED="v.status='COMPLETED' AND v.annulled_at IS NULL";
const VISIT_DAY="COALESCE(v.local_date,substr(v.started_at,1,10))";
const VISIT_REGION="COALESCE(j.region_id,u.region_id)";

/** Consultas por Promotor, para Admin (Empresa toda) e Supervisor (`regionScoped`: ?5 nas paradas, ?4 nas Visitas). */
export function performanceQueries(regionScoped:boolean){
  return {
    planned:`${STOPS}
      SELECT s.promoter_id,u.username,COALESCE(SUM(s.closed),0) AS planned,COALESCE(SUM(s.closed*s.covered),0) AS covered
      FROM stops s JOIN users u ON u.id=s.promoter_id AND u.company_id=s.company_id
      ${regionScoped?"WHERE s.region_id=?5":""}
      GROUP BY s.promoter_id,u.username`,
    visits:`SELECT v.promoter_id,u.username,
      SUM(CASE WHEN ${COMPLETED} THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN v.status='INCOMPLETE' AND v.annulled_at IS NULL THEN 1 ELSE 0 END) AS incomplete,
      SUM(CASE WHEN v.status='NOT_ATTENDED' AND v.annulled_at IS NULL THEN 1 ELSE 0 END) AS not_attended,
      SUM(CASE WHEN ${COMPLETED} THEN COALESCE(v.boxes_generated,0) ELSE 0 END) AS boxes
      FROM visits v JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
      LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
      WHERE v.company_id=?1 AND v.annulled_at IS NULL AND ${VISIT_DAY} BETWEEN ?2 AND ?3
      ${regionScoped?`AND ${VISIT_REGION}=?4`:""}
      GROUP BY v.promoter_id,u.username`,
    daily:`SELECT ${VISIT_DAY} AS day,
      SUM(CASE WHEN ${COMPLETED} THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN ${COMPLETED} THEN COALESCE(v.boxes_generated,0) ELSE 0 END) AS boxes
      FROM visits v JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
      LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
      WHERE v.company_id=?1 AND ${VISIT_DAY} BETWEEN ?2 AND ?3
      ${regionScoped?`AND ${VISIT_REGION}=?4`:""}
      GROUP BY day ORDER BY day`,
  };
}

/**
 * Consultas da Diretoria (ticket 20, item 22): caminho próprio, que só devolve somas por Região e da Empresa.
 * Nenhuma delas seleciona `promoter_id` nem nome de Promotor; o Promotor só aparece dentro de COUNT/SUM.
 * Parâmetros: ?1 Empresa, ?2 início, ?3 fim (?4 o JSON de cortes nas consultas de paradas e ?5 o JSON com as Regiões agrupadas).
 */
export function aggregatePerformanceQueries(){
  return {
    planned:`${STOPS}
      SELECT g.id AS region_id,g.name AS region_name,
        COALESCE(SUM(s.closed),0) AS planned,COALESCE(SUM(s.closed*s.covered),0) AS covered,COUNT(DISTINCT s.promoter_id) AS route_promoters
      FROM stops s JOIN regions g ON g.id=s.region_id AND g.company_id=s.company_id
      GROUP BY g.id,g.name`,
    groupedPromoters:`${STOPS}
      SELECT COUNT(DISTINCT s.promoter_id) AS promoters FROM stops s WHERE s.region_id IN (SELECT value FROM json_each(?5))`,
    visits:`SELECT g.id AS region_id,g.name AS region_name,
      SUM(CASE WHEN ${COMPLETED} THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN v.status='INCOMPLETE' AND v.annulled_at IS NULL THEN 1 ELSE 0 END) AS incomplete,
      SUM(CASE WHEN v.status='NOT_ATTENDED' AND v.annulled_at IS NULL THEN 1 ELSE 0 END) AS not_attended,
      SUM(CASE WHEN ${COMPLETED} THEN COALESCE(v.boxes_generated,0) ELSE 0 END) AS boxes
      FROM visits v JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
      LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
      JOIN regions g ON g.id=${VISIT_REGION} AND g.company_id=v.company_id
      WHERE v.company_id=?1 AND v.annulled_at IS NULL AND ${VISIT_DAY} BETWEEN ?2 AND ?3
      GROUP BY g.id,g.name`,
    daily:`SELECT ${VISIT_DAY} AS day,
      SUM(CASE WHEN ${COMPLETED} THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN ${COMPLETED} THEN COALESCE(v.boxes_generated,0) ELSE 0 END) AS boxes
      FROM visits v
      WHERE v.company_id=?1 AND ${VISIT_DAY} BETWEEN ?2 AND ?3
      GROUP BY day ORDER BY day`,
    promoters:`SELECT COUNT(*) AS promoters FROM (
      SELECT r.promoter_id AS id FROM routes r JOIN route_stops rs ON rs.route_id=r.id AND rs.removed_at IS NULL
        WHERE r.company_id=?1 AND r.route_date BETWEEN ?2 AND ?3
      UNION
      SELECT v.promoter_id FROM visits v WHERE v.company_id=?1 AND v.annulled_at IS NULL AND ${VISIT_DAY} BETWEEN ?2 AND ?3)`,
  };
}
