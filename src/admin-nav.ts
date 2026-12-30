import { roleIsAdmin, type Role, type Screen } from "./app-types";
import {
  AlarmClock,
  AlertTriangle,
  BarChart3,
  Bot,
  Scale,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  MapPin,
  MessageSquareText,
  Package,
  Route,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Store,
  Users,
} from "lucide-react";

export const navItems: Array<{ label: Screen; icon: typeof LayoutDashboard; group: string }> = [
  { label: "Resumo", icon: LayoutDashboard, group: "Visão geral" },
  { label: "Pendências", icon: ClipboardList, group: "Visão geral" },
  { label: "Agentes", icon: Bot, group: "Visão geral" },
  { label: "Rotas", icon: Route, group: "Operação de campo" },
  { label: "Visitas", icon: CheckCircle2, group: "Operação de campo" },
  { label: "Checklist", icon: CheckCircle2, group: "Operação de campo" },
  { label: "Campos dos Formulários", icon: SlidersHorizontal, group: "Operação de campo" },
  { label: "GPS", icon: MapPin, group: "Operação de campo" },
  { label: "Revisão", icon: AlertTriangle, group: "Operação de campo" },
  { label: "Justificativas", icon: MessageSquareText, group: "Operação de campo" },
  { label: "PDVs", icon: Store, group: "Cadastros" },
  { label: "Produtos", icon: Package, group: "Cadastros" },
  { label: "Regiões", icon: MapPin, group: "Cadastros" },
  { label: "Usuários", icon: Users, group: "Cadastros" },
  { label: "Aparelhos", icon: Smartphone, group: "Cadastros" },
  { label: "Desempenho", icon: BarChart3, group: "Indicadores" },
  { label: "PDVs em atraso", icon: AlarmClock, group: "Indicadores" },
  { label: "Pesos da Nota", icon: Scale, group: "Indicadores" },
  { label: "Conteúdo", icon: FileText, group: "Configuração" },
  { label: "Importar planilhas", icon: FileSpreadsheet, group: "Configuração" },
  { label: "Degustação", icon: Sparkles, group: "Indicadores" },
  { label: "Auditoria", icon: ShieldCheck, group: "Segurança" },
];

const DIRECTORATE_SCREENS: readonly Screen[] = ["Resumo", "Desempenho", "PDVs em atraso"];
const SUPERVISOR_SCREENS: readonly Screen[] = ["Resumo", "Pendências", "Visitas", "Revisão", "Justificativas", "Desempenho", "PDVs em atraso", "Conteúdo"];

/**
 * O recorte do Conteúdo fica no endereço para o link reabrir a tela. Fora dela o endereço volta ao limpo (devolve o
 * endereço novo, ou `null` se não há o que mudar): sem isso, recarregar o sistema reabria o Conteúdo.
 */
export function addressOutsideContent(screen: Screen, pathname: string, search: string): string | null {
  if (screen === "Conteúdo" || new URLSearchParams(search).get("tela") !== "conteudo") return null;
  return pathname;
}

/** Itens do menu de cada perfil. A Diretoria não tem Conteúdo; o Supervisor tem, só nas Regiões dele (o servidor limita os dados). */
export function visibleNavItems(role: Role): typeof navItems {
  if (role === "diretoria") return navItems.filter((item) => DIRECTORATE_SCREENS.includes(item.label));
  if (role === "supervisor") return navItems.filter((item) => SUPERVISOR_SCREENS.includes(item.label));
  return navItems.filter((item) => (item.label !== "GPS" || roleIsAdmin(role)) && (item.label !== "Agentes" || role === "admin"));
}
