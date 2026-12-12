import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

function database(){
  const db=new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  const migrations=new URL("../db/migrations/",import.meta.url);
  for(const name of readdirSync(migrations).filter((file)=>file.endsWith(".sql")).sort())
    db.exec(readFileSync(new URL(name,migrations),"utf8"));
  db.exec(`
    INSERT INTO companies(id,name) VALUES ('c','Empresa de teste');
    INSERT INTO regions(id,company_id,name,time_zone) VALUES ('r','c','Campinas','America/Sao_Paulo');
    INSERT INTO users(id,company_id,username,role,region_id) VALUES ('u','c','Promotor Teste','promotor','r');
    INSERT INTO pdvs(id,company_id,name,clifor,address,neighborhood,city,state,channel,network,region_id)
      VALUES ('p','c','Loja Teste','123','Rua A','Centro','Campinas','SP','Loja','Rede','r');
    INSERT INTO products(id,company_id,name,brand,sku) VALUES ('pr','c','Produto Teste','Marca','SKU');
    INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('pr','p');
    INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,no_products_found,local_date,time_zone)
      VALUES ('v','c','u','p','IN_PROGRESS','2026-12-11 12:00:00',0,'2026-12-11','America/Sao_Paulo');
  `);
  return db;
}

describe("armazenamento dos formulários da visita",()=>{
  it("salva evento, validade e resposta extra com vínculo à mesma visita",()=>{
    const db=database();
    try{
      db.exec(`
        INSERT INTO visit_events(id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json)
          VALUES ('e','c','v',1,'validity_recorded','2026-12-11T12:00:00Z',1,'{}');
        INSERT INTO visit_validities(id,company_id,visit_id,event_id,product_id,pdv_id,expiration_date,quantity)
          VALUES ('a','c','v','e','pr','p','2027-01-10',3);
        INSERT INTO visit_form_extra_answers(id,company_id,visit_id,event_id,form_kind,field_key,label_snapshot,answer_type,answer_json)
          VALUES ('x','c','v','e','validity','extra_test','Observação adicional','text','"Lote A"');
      `);
      expect(db.prepare("SELECT quantity FROM visit_validities WHERE id='a'").get()).toMatchObject({quantity:3});
      expect(db.prepare("SELECT answer_json FROM visit_form_extra_answers WHERE id='x'").get()).toMatchObject({answer_json:'"Lote A"'});
      expect(()=>db.exec(`INSERT INTO visit_form_extra_answers(id,company_id,visit_id,event_id,form_kind,field_key,label_snapshot,answer_type,answer_json)
        VALUES ('bad','c','v','e','price','extra_wrong','Errado','text','"x"')`)).toThrow("Extra answer must match visit event");
    }finally{db.close();}
  });
});
