export function performanceQueries(regionScoped:boolean){
  return {
    planned:`SELECT r.promoter_id,u.username,COUNT(rs.id) AS planned,
      SUM(CASE WHEN EXISTS(
        SELECT 1 FROM visits v WHERE v.company_id=r.company_id AND v.route_stop_id=rs.id
          AND v.status='COMPLETED' AND v.annulled_at IS NULL
      ) THEN 1 ELSE 0 END) AS covered
      FROM routes r JOIN route_stops rs ON rs.route_id=r.id AND rs.removed_at IS NULL
      JOIN users u ON u.id=r.promoter_id AND u.company_id=r.company_id
      JOIN pdvs p ON p.id=rs.pdv_id AND p.company_id=r.company_id
      WHERE r.company_id=?1 AND r.route_date BETWEEN ?2 AND ?3
      ${regionScoped?"AND p.region_id=?4":""}
      GROUP BY r.promoter_id,u.username`,
    visits:`SELECT v.promoter_id,u.username,
      SUM(CASE WHEN v.status='COMPLETED' AND v.annulled_at IS NULL THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN v.status='INCOMPLETE' AND v.annulled_at IS NULL THEN 1 ELSE 0 END) AS incomplete,
      SUM(CASE WHEN v.status='NOT_ATTENDED' AND v.annulled_at IS NULL THEN 1 ELSE 0 END) AS not_attended,
      SUM(CASE WHEN v.status='COMPLETED' AND v.annulled_at IS NULL THEN COALESCE(v.boxes_generated,0) ELSE 0 END) AS boxes
      FROM visits v JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
      LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
      WHERE v.company_id=?1 AND COALESCE(v.local_date,substr(v.started_at,1,10)) BETWEEN ?2 AND ?3
      ${regionScoped?"AND COALESCE(j.region_id,u.region_id)=?4":""}
      GROUP BY v.promoter_id,u.username`,
    daily:`SELECT COALESCE(v.local_date,substr(v.started_at,1,10)) AS day,
      SUM(CASE WHEN v.status='COMPLETED' AND v.annulled_at IS NULL THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN v.status='COMPLETED' AND v.annulled_at IS NULL THEN COALESCE(v.boxes_generated,0) ELSE 0 END) AS boxes
      FROM visits v JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
      LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
      WHERE v.company_id=?1 AND COALESCE(v.local_date,substr(v.started_at,1,10)) BETWEEN ?2 AND ?3
      ${regionScoped?"AND COALESCE(j.region_id,u.region_id)=?4":""}
      GROUP BY day ORDER BY day`,
  };
}
