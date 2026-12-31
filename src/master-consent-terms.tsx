import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ApiError, requestJson } from "./api-client";
import type { SystemDialogRequest } from "./system-dialog";
import {
  DEFAULT_TERM_TITLE, checkTermForm, latestVersion, publishTermDialog, termPublishedLabel, termStatusLabel, type MasterTermVersion,
} from "./master-consent-term-copy";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnView } from "./use-column-view";
import type { Column } from "./column-view";

type CompanyRow = { id: string; name: string; customer_name: string; d1_provisioned: number };

interface MasterConsentTermsProps {
  companies: readonly CompanyRow[];
  ask: (request: SystemDialogRequest) => void;
}

/** O termo vigente é lido linha a linha, por Empresa: só Cliente e Empresa filtram. */
const COLUMNS: readonly Column<CompanyRow>[] = [
  { key: "customer", label: "Cliente", kind: "text", value: (company) => company.customer_name },
  { key: "company", label: "Empresa", kind: "text", value: (company) => company.name },
  { key: "term", label: "Termo vigente" },
  { key: "published", label: "Publicado" },
  { key: "actions", label: "Ações" },
];

/** Seção "Termo de ciência" da Central: a versão vigente de cada Empresa e o formulário que publica a seguinte. Só o Master chega aqui. */
export function MasterConsentTerms({ companies, ask }: MasterConsentTermsProps) {
  const view = useColumnView(companies, COLUMNS);
  return <section className="panel data-panel master-list">
    <p className="eyebrow">Política da Empresa</p>
    <h2>Termo de ciência</h2>
    <p className="lede compact">Sem o termo da versão vigente aceito, o Promotor não abre Jornada e o app não lê a localização. Cada Empresa tem o seu, com versão; só o Master publica. Antes do aval do jurídico, use texto de teste.</p>
    <div className="table-wrap"><table>
      <ColumnHead columns={COLUMNS} state={view.state} onFilter={view.setFilter} onSort={view.toggleSort} />
      <tbody>{!view.rows.length && view.active ? <ColumnEmptyRow span={COLUMNS.length} active onClear={view.clear} message="" /> : null}{view.rows.map((company) => <ConsentTermRow key={company.id} company={company} ask={ask} />)}</tbody>
    </table></div>
    <TableFooter label="Páginas de termos" active={view.active} onClear={view.clear} page={view.page} hasMore={view.hasMore} loading={false} onPage={view.goToPage} />
  </section>;
}

function ConsentTermRow({ company, ask }: { company: CompanyRow; ask: (request: SystemDialogRequest) => void }) {
  const [terms, setTerms] = useState<MasterTermVersion[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const ready = Boolean(company.d1_provisioned);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    setLoadError(null);
    requestJson<{ terms: MasterTermVersion[] }>(`/api/master/companies/${company.id}/consent-terms`)
      .then((result) => { if (alive) setTerms(result.terms); })
      .catch((cause: unknown) => { if (alive) setLoadError(cause instanceof Error ? cause.message : "Falha de rede"); });
    return () => { alive = false; };
  }, [company.id, ready, reload]);

  const cells = (content: ReactNode) => <tr><td>{company.customer_name}</td><td>{company.name}</td>{content}</tr>;
  if (!ready) return cells(<td colSpan={3}>Valide o banco da Empresa para publicar o termo.</td>);
  const retry = <button type="button" className="link-button" onClick={() => setReload((count) => count + 1)}>Tentar de novo</button>;
  if (loadError && terms === null) return cells(<td colSpan={3}>Não foi possível ler o termo desta Empresa: {loadError} {retry}</td>);

  const latest = terms ? latestVersion(terms) : null;

  function publish() {
    if (terms === null) return;
    ask({
      ...publishTermDialog(company.name, latest),
      fields: [
        { name: "title", label: "Título", required: true, placeholder: DEFAULT_TERM_TITLE },
        { name: "body", label: "Texto do termo", type: "textarea", required: true, placeholder: "Cole aqui o texto aprovado (ou um texto de teste)." },
      ],
      initialValues: { title: latest?.title ?? DEFAULT_TERM_TITLE },
      onSubmit: async (values) => {
        const checked = checkTermForm(values);
        if (!checked.ok) throw new Error(checked.error);
        try {
          await requestJson(`/api/master/companies/${company.id}/consent-terms`, { method: "POST", body: JSON.stringify(checked.value) });
        } catch (cause) {
          // Resposta perdida (tempo esgotado, rede) não prova que a versão não saiu: reler a lista antes de qualquer reenvio.
          setReload((count) => count + 1);
          // Recusa clara do servidor (4xx) não publicou nada; as demais falhas podem ter publicado.
          const unsure = cause instanceof ApiError ? cause.kind !== "client" && cause.kind !== "auth" : cause instanceof Error;
          throw unsure && cause instanceof Error ? new Error(`${cause.message} Confira a lista antes de publicar de novo: a versão pode ter sido publicada.`) : cause;
        }
        setReload((count) => count + 1);
      },
    });
  }

  return cells(<>
    <td role="status">{termStatusLabel(terms)}{loadError ? <> · desatualizado ({loadError}) {retry}</> : null}</td>
    <td>{latest ? `${termPublishedLabel(latest.publishedAt)} · ${latest.publishedBy}` : "—"}</td>
    <td><button type="button" className="link-button" disabled={terms === null} aria-label={`${latest ? "Publicar nova versão" : "Publicar termo"} de ${company.name}`} onClick={publish}>{latest ? "Publicar nova versão" : "Publicar termo"}</button></td>
  </>);
}
