import { type FieldPackage } from "./field-package";

export type DeviceState = "not_applicable" | "bound" | "pending_bind" | "sync_only";

export type Role = "admin" | "admin_terceiro" | "supervisor" | "promotor" | "promotor_terceiro" | "diretoria";

export type User = {
  id: string;
  companyId: string;
  companyName: string;
  username: string;
  email?: string | null;
  role: Role;
  mustChangePassword: boolean;
  /** Admin e Diretoria entram com a senha mas ainda não configuraram o autenticador: só a tela de configuração abre. */
  mfaSetupRequired?: boolean;
  support?: boolean;
  /** Estado do Aparelho da sessão (login e `/me`); só o Promotor é vinculado. */
  deviceState?: DeviceState;
  /** Fim do prazo em que este Aparelho, já substituído, ainda envia pendências. */
  syncOnlyUntil?: string;
};

export type Summary = { visitsToday: number; inProgress: number; activePromoters: number; coverage: number };

export type Screen =
  | "Resumo"
  | "Visitas"
  | "GPS"
  | "Rotas"
  | "Usuários"
  | "Aparelhos"
  | "PDVs"
  | "Produtos"
  | "Regiões"
  | "Revisão"
  | "Justificativas"
  | "Checklist"
  | "Campos dos Formulários"
  | "Desempenho"
  | "Pesos da Nota"
  | "PDVs em atraso"
  | "Planejador"
  | "Agentes"
  | "Conteúdo"
  | "Pendências"
  | "Degustação"
  | "Auditoria"
  | "Importar planilhas";

export type Region = { id: string; name: string; time_zone: string; active: number };

export type Pdv = {
  id: string;
  name: string;
  clifor: string;
  address: string;
  city: string;
  state: string;
  active: number;
  pdv_class?: string;
  latitude?: number | null;
  longitude?: number | null;
  region_id?: string | null;
  region_name?: string | null;
};

export type Product = { id: string; name: string; brand: string; sku: string; suggested_price: number | null; active: number };

export type Journey = {
  id: string;
  local_date: string;
  time_zone: string;
  started_at: string;
  started_latitude?: number | null;
  started_longitude?: number | null;
  started_accuracy?: number | null;
  location_notice_accepted_at?: string | null;
  ended_at: string | null;
};

export type RouteRow = FieldPackage["routes"][number];

export type Visit = FieldPackage["visits"][number];

export const roleLabels: Record<Role, string> = {
  admin: "Admin",
  admin_terceiro: "Admin terceiro",
  supervisor: "Supervisor",
  promotor: "Promotor",
  promotor_terceiro: "Promotor terceiro",
  diretoria: "Diretoria",
};

export const roleIsPromoter = (role: Role) => role === "promotor" || role === "promotor_terceiro";

export const roleIsAdmin = (role: Role) => role === "admin" || role === "admin_terceiro";
