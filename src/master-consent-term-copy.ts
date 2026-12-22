/**
 * Textos e validação (puros) da tela "Termo de ciência" da Central Master (ticket acesso-e-termo/01, que deixou a tela de fora).
 * A publicação em si é `POST /api/master/companies/:id/consent-terms` (src/consent-routes.ts); aqui só ficam o que a tela diz e a
 * conferência do formulário, para testar sem navegador.
 */
import { validateTermInput } from "./consent-term-domain";
import type { TermInput } from "./consent-term-domain";

export const DEFAULT_TERM_TITLE = "Termo de ciência de localização";

/** Uma versão como a lista do Master a devolve (sem o texto). */
export interface MasterTermVersion {
  id: string;
  versionNumber: number;
  title: string;
  publishedAt: string;
  publishedBy: string;
}

export interface PublishTermDialogCopy {
  title: string;
  description: string;
  confirmLabel: string;
  destructive: boolean;
}

/** A vigente é a de maior número; a lista já vem ordenada, mas a tela não depende disso. */
export function latestVersion(terms: readonly MasterTermVersion[]): MasterTermVersion | null {
  return terms.reduce<MasterTermVersion | null>((best, term) => (best && best.versionNumber >= term.versionNumber ? best : term), null);
}

export function termStatusLabel(terms: readonly MasterTermVersion[] | null): string {
  if (terms === null) return "Carregando…";
  const latest = latestVersion(terms);
  return latest ? `Versão ${latest.versionNumber} · ${latest.title}` : "Sem termo publicado";
}

/** "22/12/2026 09:40" no fuso de Brasília; aceita o formato do banco (`2026-12-22 12:40:00`, em UTC) e o ISO. */
export function termPublishedLabel(publishedAt: string): string {
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(publishedAt) ? publishedAt : `${publishedAt.replace(" ", "T")}Z`;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return publishedAt;
  const parts = Object.fromEntries(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

export function publishTermDialog(companyName: string, latest: MasterTermVersion | null): PublishTermDialogCopy {
  const effect = latest
    ? `As versões anteriores continuam guardadas e não mudam. Todo Promotor de ${companyName} volta a "termo pendente" e precisa aceitar a nova versão antes da próxima Jornada.`
    : `${companyName} ainda não tem termo: enquanto ele não existir, nenhum Promotor abre Jornada.`;
  const rules = "Uma versão publicada não se edita nem se apaga; só uma versão mais nova a substitui. O texto aparece na tela do Promotor como veio, com as quebras de linha (só espaços no começo e no fim são cortados). A publicação fica na auditoria Master, sem o texto.";
  const test = "Antes do aval do jurídico, use só texto de teste.";
  return {
    title: latest ? `Publicar nova versão do termo · ${companyName}` : `Publicar o primeiro termo · ${companyName}`,
    description: `${effect} ${rules} ${test}`,
    confirmLabel: latest ? "Publicar nova versão" : "Publicar termo",
    destructive: false,
  };
}

/** Confere o formulário com a mesma regra do servidor (título 1 a 160, texto 1 a 20.000), para avisar antes de enviar. */
export function checkTermForm(values: Readonly<Record<string, string>>): { ok: true; value: TermInput } | { ok: false; error: string } {
  return validateTermInput({ title: values.title, body: values.body });
}
