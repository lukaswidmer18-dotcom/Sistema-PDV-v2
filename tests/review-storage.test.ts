import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

describe("decisão de revisão",()=>{
  it("guarda autor, comentário e data sem alterar o estado da Visita",()=>{
    const db=new DatabaseSync(":memory:");
    try{
      db.exec("PRAGMA foreign_keys=ON");
      const migrations=new URL("../db/migrations/",import.meta.url);
      for(const name of readdirSync(migrations).filter((file)=>file.endsWith(".sql")).sort())db.exec(readFileSync(new URL(name,migrations),"utf8"));
      db.exec(`
        INSERT INTO companies(id,name) VALUES ('c','Empresa');
        INSERT INTO regions(id,company_id,name,time_zone) VALUES ('r','c','Campinas','America/Sao_Paulo');
        INSERT INTO users(id,company_id,username,role,region_id) VALUES ('a','c','Admin Teste','admin','r'),('u','c','Promotor Teste','promotor','r');
        INSERT INTO pdvs(id,company_id,name,clifor,address,neighborhood,city,state,channel,network,region_id)
          VALUES ('p','c','Loja','1','Rua A','Centro','Campinas','SP','Loja','Rede','r');
        INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,no_products_found,local_date,time_zone)
          VALUES ('v','c','u','p','IN_PROGRESS','2026-12-11 12:00:00',0,'2026-12-11','America/Sao_Paulo');
        INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience)
          VALUES ('f','c','v','route_deviation','BOTH');
        UPDATE visit_review_flags SET active=0,resolved_at=datetime('now'),resolved_by='a',resolution_note='Desvio conferido com o Promotor'
          WHERE id='f' AND active=1;
      `);
      expect(db.prepare("SELECT active,resolved_by,resolution_note FROM visit_review_flags WHERE id='f'").get())
        .toMatchObject({active:0,resolved_by:"a",resolution_note:"Desvio conferido com o Promotor"});
      expect(db.prepare("SELECT status FROM visits WHERE id='v'").get()).toMatchObject({status:"IN_PROGRESS"});
    }finally{db.close();}
  });
});
