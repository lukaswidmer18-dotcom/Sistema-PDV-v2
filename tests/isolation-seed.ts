import type { DatabaseSync } from "node:sqlite";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany } from "./import-harness";

/** Marcas que nenhuma resposta da Empresa A pode conter: dado da Empresa B e dado "envenenado" do banco de controle. */
export const OTHER_COMPANY_MARK = "ZZB";
export const POISON_MARK = "VENENO";
export const OWN_MARK = "Alfa";
/** Dado da própria Empresa A, mas numa Região que o Supervisor da A não alcança. Contém `Alfa`, então o Admin ainda o vê. */
export const OUT_OF_SCOPE_MARK = "AlfaFora";

export const today = () => new Date().toISOString().slice(0, 10);

type SeedOptions = { companyId: string; tag: string; adminId: string; regionName?: string };
export type SeededIds = { region: string; pdv: string; product: string; promoter: string; supervisor: string; route: string; routeStop: string; journey: string; visit: string; flag: string; degustation: string; checklistVersion: string; checklistItem: string; device: string; deviceRequest: string };

export function idsFor(tag: string): SeededIds {
  return {
    region: `rg-${tag}`, pdv: `pd-${tag}`, product: `pr-${tag}`, promoter: `pm-${tag}`, supervisor: `sv-${tag}`, route: `ro-${tag}`, routeStop: `rs-${tag}`,
    journey: `jo-${tag}`, visit: `vi-${tag}`, flag: `rf-${tag}`, degustation: crypto.randomUUID(), checklistVersion: `cv-${tag}`, checklistItem: `ci-${tag}`,
    device: `ud-${tag}`, deviceRequest: `dr-${tag}`,
  };
}

/** Semeia, direto no banco operacional de uma Empresa, uma linha em cada área que a API expõe. Os nomes levam a marca da Empresa. */
export function seedCompanyData(db: DatabaseSync, { companyId, tag, adminId, regionName }: SeedOptions) {
  const id = idsFor(tag);
  const day = today();
  db.exec("PRAGMA foreign_keys=OFF");
  db.prepare("INSERT INTO regions(id,company_id,name,time_zone) VALUES (?,?,?,?)").run(id.region, companyId, regionName ?? `${tag} Regiao`, "America/Sao_Paulo");
  const insertUser = db.prepare("INSERT INTO users(id,company_id,username,username_key,role,region_id,password_hash) VALUES (?,?,?,?,?,?,'x')");
  insertUser.run(id.promoter, companyId, `${tag} Promotor`, `${tag} promotor`.toLocaleLowerCase("pt-BR"), "promotor", id.region);
  insertUser.run(id.supervisor, companyId, `${tag} Supervisor`, `${tag} supervisor`.toLocaleLowerCase("pt-BR"), "supervisor", id.region);
  db.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id,latitude,longitude) VALUES (?,?,?,?,?,?,?)").run(id.pdv, companyId, `${tag} Loja`, `clifor-${tag}`, id.region, -23.55, -46.63);
  db.prepare("INSERT INTO products(id,company_id,name,sku) VALUES (?,?,?,?)").run(id.product, companyId, `${tag} Produto`, `sku-${tag}`);
  db.prepare("INSERT INTO product_pdvs(product_id,pdv_id) VALUES (?,?)").run(id.product, id.pdv);
  db.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(id.route, companyId, id.promoter, day, adminId);
  db.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,1)").run(id.routeStop, id.route, id.pdv);
  db.prepare("INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at,started_latitude,started_longitude,started_accuracy) VALUES (?,?,?,?,?,?,datetime('now','-2 hours'),-23.55,-46.63,10)")
    .run(id.journey, companyId, id.promoter, id.region, day, "America/Sao_Paulo");
  db.prepare("INSERT INTO live_locations(user_id,company_id,journey_id,latitude,longitude,accuracy,received_at) VALUES (?,?,?,?,?,?,datetime('now'))").run(id.promoter, companyId, id.journey, -23.55, -46.63, 10);
  db.prepare("INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,status,started_at,completed_at,local_date,time_zone,journey_id,boxes_generated) VALUES (?,?,?,?,?,'COMPLETED',datetime('now','-90 minutes'),datetime('now','-60 minutes'),?,?,?,1)")
    .run(id.visit, companyId, id.promoter, id.pdv, id.routeStop, day, "America/Sao_Paulo", id.journey);
  db.prepare("INSERT INTO location_access_log(id,company_id,viewer_id,subject_id,context) VALUES (?,?,?,?,'live')").run(`al-${tag}`, companyId, adminId, id.promoter);
  db.prepare("INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience) VALUES (?,?,?,?, 'BOTH')").run(id.flag, companyId, id.visit, `${tag} motivo de revisão`);
  db.prepare(`INSERT INTO degustation_requests(id,company_id,receipt_hash,supervisor,event_date,starts_at,ends_at,city,address,store_name,clifor,product_event,seller,promoter,justification,pdf_filename,pdf_size,pdf_chunks,pdf_sha256)
    VALUES (?,?,?,?,?,'09:00','12:00',?,?,?,?,?,?,?,?,?,10,1,'abc')`)
    .run(id.degustation, companyId, `hash-${tag}`, `${tag} Supervisor`, day, `${tag} Cidade`, `${tag} Rua`, `${tag} Loja`, `clifor-${tag}`, `${tag} Evento`, `${tag} Vendedor`, `${tag} Promotor`, `${tag} justificativa com mais de cinquenta caracteres para passar na regra do banco`, `${tag}.pdf`);
  db.prepare("INSERT INTO degustation_pdf_chunks(request_id,chunk_index,data_base64) VALUES (?,0,'QUJD')").run(id.degustation);
  db.prepare("INSERT INTO checklist_versions(id,company_id,version_number,state,is_current,created_by) VALUES (?,?,1,'DRAFT',0,?)").run(id.checklistVersion, companyId, adminId);
  db.prepare("INSERT INTO checklist_items(id,company_id,checklist_version_id,position,label,answer_type,min_photos,max_photos) VALUES (?,?,?,1,?,'photo',1,3)").run(id.checklistItem, companyId, id.checklistVersion, `${tag} item de checklist`);
  db.prepare("UPDATE checklist_versions SET state='PUBLISHED',is_current=1,published_at=datetime('now') WHERE id=?").run(id.checklistVersion);
  db.prepare("INSERT INTO form_field_configs(id,company_id,form_kind,field_key,label,answer_type,required,active,position) VALUES (?,?,'price',?,?,'text',0,1,1)").run(`ff-${tag}`, companyId, `campo_${tag}`, `${tag} campo extra`);
  db.prepare("INSERT INTO user_devices(id,company_id,user_id,device_hash,label) VALUES (?,?,?,?,?)").run(id.device, companyId, id.promoter, `hash-${tag}`, `${tag} Android`);
  db.prepare("INSERT INTO device_release_requests(id,company_id,user_id,device_hash,label,status,attempts,requested_at) VALUES (?,?,?,?,?,'pending',1,datetime('now'))").run(id.deviceRequest, companyId, id.promoter, `novo-${tag}`, `${tag} Novo aparelho`);
  db.exec("PRAGMA foreign_keys=ON");
  return id;
}

/**
 * Linhas operacionais "envenenadas" no banco de controle, com o id real da Empresa A.
 * Se algum endpoint operacional ler o banco de controle, a marca aparece na resposta.
 */
export function poisonControlDatabase(control: DatabaseSync, companyId: string) {
  control.exec("PRAGMA foreign_keys=OFF");
  const day = today();
  control.prepare("INSERT INTO regions(id,company_id,name,time_zone) VALUES ('rg-poison',?,?,'America/Sao_Paulo')").run(companyId, `${POISON_MARK} Regiao`);
  control.prepare("INSERT INTO users(id,company_id,username,username_key,role,region_id,password_hash) VALUES ('pm-poison',?,?,?,'promotor','rg-poison','x')").run(companyId, `${POISON_MARK} Promotor`, `${POISON_MARK} promotor`.toLocaleLowerCase("pt-BR"));
  control.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id,latitude,longitude) VALUES ('pd-poison',?,?,'clifor-poison','rg-poison',-23.55,-46.63)").run(companyId, `${POISON_MARK} Loja`);
  control.prepare("INSERT INTO products(id,company_id,name,sku) VALUES ('pr-poison',?,?,'sku-poison')").run(companyId, `${POISON_MARK} Produto`);
  control.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES ('ro-poison',?,'pm-poison',?,'pm-poison')").run(companyId, day);
  control.prepare("INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at) VALUES ('jo-poison',?,'pm-poison','rg-poison',?,'America/Sao_Paulo',datetime('now','-2 hours'))").run(companyId, day);
  control.prepare("INSERT INTO live_locations(user_id,company_id,journey_id,latitude,longitude,received_at) VALUES ('pm-poison',?,'jo-poison',-23.55,-46.63,datetime('now'))").run(companyId);
  control.prepare("INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date,time_zone,journey_id,boxes_generated) VALUES ('vi-poison',?,'pm-poison','pd-poison','COMPLETED',datetime('now','-90 minutes'),datetime('now','-60 minutes'),?,'America/Sao_Paulo','jo-poison',1)").run(companyId, day);
  control.prepare("INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience) VALUES ('rf-poison',?,'vi-poison',?,'BOTH')").run(companyId, `${POISON_MARK} motivo`);
  control.prepare(`INSERT INTO degustation_requests(id,company_id,receipt_hash,supervisor,event_date,starts_at,ends_at,city,address,store_name,clifor,product_event,seller,promoter,justification,pdf_filename,pdf_size,pdf_chunks,pdf_sha256)
    VALUES ('dg-poison',?,'hash-poison',?,?,'09:00','12:00','Cidade','Rua','Loja','c','Evento','Vendedor','Promotor',?,'p.pdf',10,1,'abc')`)
    .run(companyId, `${POISON_MARK} Supervisor`, day, `${POISON_MARK} justificativa com mais de cinquenta caracteres para passar na regra do banco`);
  control.prepare("INSERT INTO checklist_versions(id,company_id,version_number,state,is_current,created_by) VALUES ('cv-poison',?,1,'DRAFT',0,'pm-poison')").run(companyId);
  control.prepare("INSERT INTO checklist_items(id,company_id,checklist_version_id,position,label,answer_type,min_photos,max_photos) VALUES ('ci-poison',?,'cv-poison',1,?,'photo',1,3)").run(companyId, `${POISON_MARK} item`);
  control.prepare("UPDATE checklist_versions SET state='PUBLISHED',is_current=1,published_at=datetime('now') WHERE id='cv-poison'").run();
  control.prepare("INSERT INTO form_field_configs(id,company_id,form_kind,field_key,label,answer_type,required,active,position) VALUES ('ff-poison',?,'price','campo_poison',?,'text',0,1,1)").run(companyId, `${POISON_MARK} campo`);
  control.prepare("INSERT INTO user_devices(id,company_id,user_id,device_hash,label) VALUES ('ud-poison',?,'pm-poison','hash-poison',?)").run(companyId, `${POISON_MARK} Android`);
  control.exec("PRAGMA foreign_keys=ON");
}

export type IsolationWorld = {
  h: AppHarness;
  /** Empresa A, a que faz as requisições. */
  a: { admin: TestUser; supervisor: TestUser; promotor: TestUser; diretoria: TestUser; ids: SeededIds };
  /** Empresa B: nunca deve aparecer para a A. */
  b: { token: string; adminId: string; ids: SeededIds; db: DatabaseSync };
};

/**
 * Duas Empresas no mesmo ambiente, mais dado envenenado no banco de controle.
 * A Empresa A: Admin, Supervisor da Região dela, Promotor e Diretoria entram de verdade.
 */
export function buildIsolationWorld(): IsolationWorld {
  const h = createAppHarness("c1");
  h.addRegion("rg-home", `${OWN_MARK} Regiao Casa`);
  h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id,latitude,longitude) VALUES (?,?,?,?,?,?,?)").run("pd-home", "c1", `${OWN_MARK} Loja Casa`, "clifor-home", "rg-home", -23.5, -46.6);
  const admin = h.addUser({ role: "admin", username: `${OWN_MARK} Admin` });
  const supervisor = h.addUser({ role: "supervisor", regionId: "rg-home", username: `${OWN_MARK} Supervisor Login` });
  const promotor = h.addUser({ role: "promotor", regionId: "rg-home", username: `${OWN_MARK} Promotor Login` });
  const diretoria = h.addUser({ role: "diretoria", username: `${OWN_MARK} Diretoria` });
  // O semeio cria uma segunda Região da A ("rg-AlfaFora"), fora do alcance do Supervisor, para provar o escopo dele.
  const aIds = seedCompanyData(h.company.sqlite, { companyId: "c1", tag: OUT_OF_SCOPE_MARK, adminId: admin.id });
  // Visita, Jornada e posição de um Promotor da Região da casa: o Supervisor da A precisa ter o que ver.
  const home = h.company.sqlite;
  home.prepare("INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at,started_latitude,started_longitude,started_accuracy) VALUES ('jo-home','c1',?,'rg-home',?,'America/Sao_Paulo',datetime('now','-2 hours'),-23.5,-46.6,10)").run(promotor.id, today());
  home.prepare("INSERT INTO live_locations(user_id,company_id,journey_id,latitude,longitude,accuracy,received_at) VALUES (?,'c1','jo-home',-23.5,-46.6,10,datetime('now'))").run(promotor.id);
  home.prepare("INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date,time_zone,journey_id,boxes_generated) VALUES ('vi-home','c1',?,'pd-home','COMPLETED',datetime('now','-90 minutes'),datetime('now','-60 minutes'),?,'America/Sao_Paulo','jo-home',1)").run(promotor.id, today());
  const second = addSecondCompany(h, "c2");
  const bIds = seedCompanyData(second.db.sqlite, { companyId: "c2", tag: OTHER_COMPANY_MARK, adminId: second.userId });
  poisonControlDatabase(h.control.sqlite, "c1");
  return { h, a: { admin, supervisor, promotor, diretoria, ids: aIds }, b: { token: second.token, adminId: second.userId, ids: bIds, db: second.db.sqlite } };
}
