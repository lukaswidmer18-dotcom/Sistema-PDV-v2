CREATE INDEX visits_company_local_date_status_promoter_idx
  ON visits(company_id,local_date,status,promoter_id);

CREATE INDEX visits_company_route_stop_status_idx
  ON visits(company_id,route_stop_id,status)
  WHERE route_stop_id IS NOT NULL;
