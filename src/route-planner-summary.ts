/**
 * Resumo do período do Planejador de Rotas (spec agentes-planejador-de-rotas, ficha 03). Funções puras: sem banco e sem rede.
 *
 * Só distribuição pela Classe: nenhuma função calcula venda ou retorno financeiro (ticket 32, decisão 9).
 * Sem ranking de Promotores por km ou deslocamento (ADR 0007).
 */
import { PDV_CLASSES, type PdvClass } from "./visit-frequency";
import { isRealCalendarDate } from "./visit-domain";

/** Pesos do indicador de completude. Pontos de partida, não medição (spec, "Constantes"). */
export const COMPLETENESS_WEIGHT_COORDINATES = 70;
export const COMPLETENESS_WEIGHT_FUEL = 30;
/** Período máximo do resumo, em dias corridos, contando o primeiro e o último. */
export const MAX_SUMMARY_DAYS = 92;

export type ClassKm = Record<PdvClass, { meters: number; completedVisits: number }>;
export type ClassLeg = { toPdvClass: PdvClass; meters: number };

/** O km de cada perna vai para o PDV de chegada; soma por Classe, junto com as Visitas completas de cada Classe. */
export function kmByClass(legs: readonly ClassLeg[], completedVisitClasses: readonly PdvClass[]): ClassKm {
  const result = Object.fromEntries(PDV_CLASSES.map((pdvClass) => [pdvClass, { meters: 0, completedVisits: 0 }])) as ClassKm;
  for (const leg of legs) result[leg.toPdvClass].meters += leg.meters;
  for (const pdvClass of completedVisitClasses) result[pdvClass].completedVisits += 1;
  return result;
}

/** Km por Visita completa, a 0,1 km. Sem Visita completa ou sem km não há número: nunca zero nem infinito. */
export function kmPerCompletedVisit(totalMeters: number | null, completedVisits: number): number | null {
  if (totalMeters === null || completedVisits <= 0) return null;
  return Math.round(totalMeters / completedVisits / 100) / 10;
}

/** `inScope: false` marca a Visita de fora do filtro (Região ou Promotor): ela ainda vale como Visita anterior, mas não é listada. */
export type CompletedVisit = { pdvId: string; name: string; date: string; inScope?: boolean };
export type AboveFrequencyOccurrence = { date: string; previousDate: string; daysBetween: number };
export type ClassCAboveFrequency = { pdvId: string; name: string; count: number; occurrences: AboveFrequencyOccurrence[] };

function dayNumber(value: string): number {
  const [year, month, day] = value.split("-").map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / 86_400_000);
}

/**
 * Visita completa a PDV de Classe C cujo intervalo desde a Visita completa anterior ao mesmo PDV (de qualquer Promotor) é MENOR
 * que a Frequência da Classe C da Empresa. Intervalo igual ou maior estava no prazo. `visits` traz o histórico dos PDVs de Classe C,
 * inclusive Visitas anteriores ao período; só a Visita atual precisa cair dentro dele.
 */
export function classCAboveFrequency(visits: readonly CompletedVisit[], limitDays: number, period: { from: string; to: string }): ClassCAboveFrequency[] {
  const byPdv = new Map<string, CompletedVisit[]>();
  for (const visit of visits) byPdv.set(visit.pdvId, [...(byPdv.get(visit.pdvId) ?? []), visit]);

  const found: ClassCAboveFrequency[] = [];
  for (const [pdvId, list] of byPdv) {
    const ordered = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const occurrences: AboveFrequencyOccurrence[] = [];
    ordered.forEach((visit, index) => {
      if (index === 0 || visit.inScope === false || visit.date < period.from || visit.date > period.to) return;
      const previousDate = ordered[index - 1].date;
      const daysBetween = dayNumber(visit.date) - dayNumber(previousDate);
      if (daysBetween < limitDays) occurrences.push({ date: visit.date, previousDate, daysBetween });
    });
    if (occurrences.length > 0) found.push({ pdvId, name: ordered[0].name, count: occurrences.length, occurrences });
  }
  return found.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));
}

export type CompletenessInput = { activePdvs: number; pdvsWithCoordinates: number; hasFuelSettings: boolean };
export type Completeness = { percent: number; label: string; coordinatesPercent: number; missing: string[] };

/** Quanto confiar no Planejador: 70% pela fração de PDVs ativos com coordenada e 30% pelos parâmetros de combustível. */
export function completeness(input: CompletenessInput): Completeness {
  const { activePdvs, pdvsWithCoordinates, hasFuelSettings } = input;
  const withCoordinates = Math.min(Math.max(pdvsWithCoordinates, 0), activePdvs);
  const fraction = activePdvs > 0 ? withCoordinates / activePdvs : 0;
  const percent = Math.round(COMPLETENESS_WEIGHT_COORDINATES * fraction + (hasFuelSettings ? COMPLETENESS_WEIGHT_FUEL : 0));
  const missing: string[] = [];
  if (activePdvs === 0) missing.push("Nenhum PDV ativo cadastrado");
  else if (withCoordinates < activePdvs) missing.push(`${activePdvs - withCoordinates} de ${activePdvs} PDVs ativos sem coordenada`);
  if (!hasFuelSettings) missing.push("Preço do litro e consumo médio não cadastrados");
  return { percent, label: `Planejador de Rotas: ${percent}%`, coordinatesPercent: Math.round(fraction * 100), missing };
}

export type PeriodCheck = { ok: true; from: string; to: string } | { ok: false; error: string };

export function validateSummaryPeriod(from: string | undefined, to: string | undefined): PeriodCheck {
  if (!from || !to || !isRealCalendarDate(from) || !isRealCalendarDate(to)) return { ok: false, error: "Informe datas reais no formato aaaa-mm-dd" };
  if (from > to) return { ok: false, error: "A data inicial não pode ser depois da final" };
  if (dayNumber(to) - dayNumber(from) + 1 > MAX_SUMMARY_DAYS) return { ok: false, error: `O período do resumo vai até ${MAX_SUMMARY_DAYS} dias` };
  return { ok: true, from, to };
}
