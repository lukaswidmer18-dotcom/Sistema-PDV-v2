import { useEffect, useState } from "react";
import type { PromoterTransport } from "./promoter-transport";
import { describeTransport, draftFromTransport, draftToBody, type TransportDraft } from "./promoter-transport-draft";
import { PromoterTransportFields } from "./promoter-transport-fields";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnView } from "./use-column-view";
import type { Column } from "./column-view";

/** Resposta de `GET /api/route-planner/promoters/transport` (src/route-planner-transport-routes.ts). */
export type TransportListResponse = {
  promoters: Array<{ id: string; name: string; regionName: string | null; transport: PromoterTransport | null }>;
  totals: { promoters: number; registered: number };
};

function Row({ promoter, editing, saving, onEdit, onCancel, onSave }: {
  promoter: TransportListResponse["promoters"][number];
  editing: boolean;
  saving: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: (body: Record<string, unknown>) => void;
}) {
  const [draft, setDraft] = useState<TransportDraft>(() => draftFromTransport(promoter.transport));
  const [localError, setLocalError] = useState("");

  function submit() {
    const result = draftToBody(draft);
    if (!result.ok) { setLocalError(result.error); return; }
    if (result.body === null) { setLocalError("Escolha como o Promotor se desloca."); return; }
    setLocalError("");
    onSave(result.body);
  }

  return <>
    <tr>
      <th scope="row">{promoter.name}</th>
      <td>{promoter.regionName ?? "Sem Região"}</td>
      <td>{transportText(promoter)}</td>
      <td>{editing ? null : <button type="button" className="ghost-button compact-button" onClick={() => { setDraft(draftFromTransport(promoter.transport)); onEdit(); }}>{promoter.transport ? "Editar" : "Cadastrar"}</button>}</td>
    </tr>
    {editing ? <tr className="route-planner-transport-edit"><td colSpan={4}>
      <form className="route-planner-form" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <PromoterTransportFields draft={draft} onChange={setDraft} disabled={saving} skipLabel="Escolha o meio de transporte" />
        <button className="primary-button" type="submit" disabled={saving}>{saving ? "Salvando..." : "Salvar transporte"}</button>
        <button className="ghost-button" type="button" disabled={saving} onClick={onCancel}>Cancelar</button>
      </form>
      {localError ? <p className="form-error" role="alert">{localError}</p> : null}
    </td></tr> : null}
  </>;
}

type Promoter = TransportListResponse["promoters"][number];

const transportText = (promoter: Promoter) => (promoter.transport ? describeTransport(promoter.transport) : "Não cadastrado");

const COLUMNS: readonly Column<Promoter>[] = [
  { key: "name", label: "Promotor", kind: "text", value: (row) => row.name },
  { key: "region", label: "Região", kind: "text", value: (row) => row.regionName ?? "Sem Região" },
  { key: "transport", label: "Transporte", kind: "text", value: transportText },
  { key: "action", label: "Ação", hideLabel: true },
];

/** Transporte de cada Promotor ativo (ticket 32, decisão 15; ficha 08). Só o Admin vê. Sem salário nem horas, e sem comparar Promotores (ADR 0007). */
export function RoutePlannerTransportPanel({ data, error, savingId, savedId, onSave }: {
  data: TransportListResponse;
  error: string;
  savingId: string | null;
  savedId: string | null;
  onSave: (promoterId: string, body: Record<string, unknown>) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  // `savedId` é "<promotor>#<quando>": salvar um Promotor (pela pergunta do agente) não fecha a edição aberta de outro.
  useEffect(() => { if (savedId !== null) setEditingId((current) => (current !== null && savedId.startsWith(`${current}#`) ? null : current)); }, [savedId]);
  const { totals } = data;
  const view = useColumnView(data.promoters, COLUMNS);

  return <section className="route-planner-panel" aria-labelledby="route-planner-transport-title">
    <div><p className="eyebrow">Configuração dos Promotores</p><h2 id="route-planner-transport-title">Transporte dos Promotores</h2></div>
    <p className="route-planner-help">Como cada Promotor se desloca: carro e moto gastam combustível, transporte público tem passagem e quem anda a pé não tem custo. O Planejador usa isso para estimar o gasto de cada Rota. Só o Admin vê. Não é salário nem horas, e o Planejador nunca compara um Promotor com outro.</p>
    {totals.promoters === 0
      ? <p className="route-planner-notice" role="status">Nenhum Promotor ativo cadastrado ainda.</p>
      : <>
        <p className="route-planner-help" role="status">{`${totals.registered} de ${totals.promoters} Promotores com transporte cadastrado.`}</p>
        <table className="route-planner-class-table">
          <caption>Promotores ativos, em ordem de nome</caption>
          <ColumnHead columns={COLUMNS} state={view.state} onFilter={view.setFilter} onSort={view.toggleSort} />
          <tbody>{!view.rows.length && view.active ? <ColumnEmptyRow span={COLUMNS.length} active onClear={view.clear} message="" /> : null}{view.rows.map((promoter) => <Row key={`${promoter.id}-${promoter.transport ? "ok" : "novo"}`} promoter={promoter} editing={editingId === promoter.id}
            saving={savingId === promoter.id} onEdit={() => setEditingId(promoter.id)} onCancel={() => setEditingId(null)} onSave={(body) => onSave(promoter.id, body)} />)}</tbody>
        </table>
        <TableFooter label="Páginas do transporte" active={view.active} onClear={view.clear} page={view.page} hasMore={view.hasMore} loading={false} onPage={view.goToPage} />
      </>}
    {error ? <p className="form-error" role="alert">{error}</p> : null}
  </section>;
}
