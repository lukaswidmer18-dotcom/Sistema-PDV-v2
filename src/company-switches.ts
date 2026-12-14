/**
 * Leitura e gravação das chaves por Empresa (migration 0039; o Almoço fica em `lunch_settings`, migration 0038).
 * Sem linha vale o padrão do catálogo. Todo SQL é parametrizado e filtrado por `company_id`; só o Master grava.
 */
import { COMPANY_SWITCHES, STORED_SWITCH_KEYS, type CompanySwitchKey, type StoredSwitchKey } from "./company-switch-catalog";
import { isLunchEnabled, setLunchEnabled } from "./lunch";

export type CompanySwitchValues = Record<CompanySwitchKey, boolean>;

export async function readCompanySwitches(db: D1Database, companyId: string): Promise<CompanySwitchValues> {
  const [rows, lunch] = await Promise.all([
    db.prepare("SELECT switch_key,enabled FROM company_switches WHERE company_id=?1").bind(companyId).all<{ switch_key: string; enabled: number }>(),
    isLunchEnabled(db, companyId),
  ]);
  const values = { lunch } as CompanySwitchValues;
  for (const key of STORED_SWITCH_KEYS) values[key] = COMPANY_SWITCHES[key].defaultEnabled;
  for (const row of rows.results) {
    if ((STORED_SWITCH_KEYS as readonly string[]).includes(row.switch_key)) values[row.switch_key as StoredSwitchKey] = row.enabled === 1;
  }
  return values;
}

export async function isCompanySwitchOn(db: D1Database, companyId: string, key: CompanySwitchKey): Promise<boolean> {
  if (key === "lunch") return isLunchEnabled(db, companyId);
  const row = await db.prepare("SELECT enabled FROM company_switches WHERE company_id=?1 AND switch_key=?2").bind(companyId, key).first<{ enabled: number }>();
  return row ? row.enabled === 1 : COMPANY_SWITCHES[key].defaultEnabled;
}

/** Liga ou desliga uma chave. Só o Master chama isto. Devolve o valor anterior, para a trilha dizer o que mudou. */
export async function setCompanySwitch(db: D1Database, companyId: string, key: CompanySwitchKey, enabled: boolean, updatedBy: string): Promise<{ previous: boolean }> {
  if (key === "lunch") return setLunchEnabled(db, companyId, enabled, updatedBy);
  const previous = await isCompanySwitchOn(db, companyId, key);
  await db.prepare(`INSERT INTO company_switches (company_id,switch_key,enabled,updated_by,updated_at) VALUES (?1,?2,?3,?4,datetime('now'))
    ON CONFLICT(company_id,switch_key) DO UPDATE SET enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .bind(companyId, key, enabled ? 1 : 0, updatedBy).run();
  return { previous };
}
