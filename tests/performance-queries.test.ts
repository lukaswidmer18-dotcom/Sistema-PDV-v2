import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { performanceQueries } from "../src/performance-queries";
import { summarizePerformance, type PlannedRow, type VisitRow, type DailyRow } from "../src/performance-domain";

describe("indicadores de desempenho",()=>{
  it("conta paradas cobertas uma vez e soma visitas e caixas no período",()=>{
    const db=new DatabaseSync(":memory:");
    try{
      const migrations=new URL("../db/migrations/",import.meta.url);
      for(const name of readdirSync(migrations).filter((file)=>file.endsWith(".sql")).sort())db.exec(readFileSync(new URL(name,migrations),"utf8"));
      db.exec(`
        INSERT INTO companies(id,name) VALUES ('c','Empresa');
        INSERT INTO regions(id,company_id,name,time_zone) VALUES ('r','c','Campinas','America/Sao_Paulo');
        INSERT INTO users(id,company_id,username,role,region_id) VALUES ('a','c','Admin Teste','admin','r'),('u','c','Promotor Teste','promotor','r');
        INSERT INTO pdvs(id,company_id,name,clifor,address,neighborhood,city,state,channel,network,region_id)
          VALUES ('p1','c','Loja 1','1','Rua A','Centro','Campinas','SP','Loja','Rede','r'),
                 ('p2','c','Loja 2','2','Rua B','Centro','Campinas','SP','Loja','Rede','r');
        INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES ('route','c','u','2026-12-11','a');
        INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES ('s1','route','p1',1),('s2','route','p2',2);
        INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,status,started_at,completed_at,boxes_generated,local_date,time_zone)
          VALUES ('v1','c','u','p1','s1','COMPLETED','2026-12-11 12:00:00','2026-12-11 13:00:00',5,'2026-12-11','America/Sao_Paulo'),
                 ('v2','c','u','p2','s2','INCOMPLETE','2026-12-11 14:00:00','2026-12-11 14:30:00',0,'2026-12-11','America/Sao_Paulo');
      `);
      const sql=performanceQueries(false);
      const planned=db.prepare(sql.planned).all("c","2026-12-11","2026-12-11") as PlannedRow[];
      const visits=db.prepare(sql.visits).all("c","2026-12-11","2026-12-11") as VisitRow[];
      const daily=db.prepare(sql.daily).all("c","2026-12-11","2026-12-11") as DailyRow[];
      const result=summarizePerformance(planned,visits,daily);
      expect(result.totals).toMatchObject({planned:2,covered:1,coverage:50,completed:1,incomplete:1,boxes:5,promoters:1});
      expect(result.daily).toEqual([{day:"2026-12-11",completed:1,boxes:5}]);
      const regional=performanceQueries(true);
      expect(db.prepare(regional.planned).all("c","2026-12-11","2026-12-11","r")).toHaveLength(1);
    }finally{db.close();}
  });
});
