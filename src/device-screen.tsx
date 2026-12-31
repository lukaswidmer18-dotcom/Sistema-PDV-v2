import { useEffect, useState } from "react";
import { History, Smartphone, Unlink } from "lucide-react";
import { requestJson } from "./api-client";
import { useSystemConfirm } from "./system-dialog";
import "./device-screen.css";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnView } from "./use-column-view";
import type { Column } from "./column-view";

type PendingRequest = { id: string; label: string; code: string; requestedAt: string; lastAttemptAt: string; attempts: number };
type PromoterDevice = { userId: string; username: string; regionName: string | null; device: { label: string; boundAt: string; lastSeenAt: string | null } | null; pendingRequest: PendingRequest | null; syncUntil: string | null };
type DeviceEvent = { id: string; type: string; deviceLabel: string | null; actorLabel: string; detail: string | null; createdAt: string };

const EVENT_LABELS: Record<string, string> = {
  bound: "Aparelho vinculado", release_requested: "Pedido de Liberação", released: "Aparelho liberado", unbound: "Aparelho desvinculado", request_dismissed: "Pedido recusado",
};
const dateTime = (value: string | null) => value ? new Date(value.replace(" ", "T") + (value.length === 19 ? "Z" : "")).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";

const COLUMNS: readonly Column<PromoterDevice>[] = [
  { key: "promoter", label: "Promotor", kind: "text", value: (row) => `${row.username} ${row.regionName ?? "Sem Região"}`, sortValue: (row) => row.username },
  { key: "device", label: "Aparelho vinculado", kind: "text", value: (row) => row.device?.label ?? "Nenhum Aparelho vinculado" },
  { key: "request", label: "Pedido de Liberação", kind: "text", value: (row) => (row.pendingRequest ? `${row.pendingRequest.label} ${row.pendingRequest.code}` : null) },
  { key: "actions", label: "Ações" },
];

export function DeviceScreen() {
  const { confirm, dialog } = useSystemConfirm();
  const [rows, setRows] = useState<PromoterDevice[]>([]);
  const view = useColumnView(rows, COLUMNS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [cutSync, setCutSync] = useState(false);
  const [history, setHistory] = useState<{ username: string; events: DeviceEvent[] } | null>(null);

  async function load() {
    setLoading(true); setError("");
    try { setRows((await requestJson<{ promoters: PromoterDevice[] }>("/api/devices")).promoters); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível carregar os Aparelhos"); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function act(task: () => Promise<string>) {
    setBusy(true); setError(""); setNotice("");
    try { setNotice(await task()); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível concluir a ação"); }
    finally { setBusy(false); }
  }
  async function grant(row: PromoterDevice) {
    const request = row.pendingRequest; if (!request) return;
    const accepted = await confirm({ title: `Liberar Aparelho: ${row.username}`, description: `O Aparelho "${request.label}" passa a ser o de ${row.username}. O Aparelho anterior perde o acesso e só envia registros pendentes por 7 dias.`, confirmLabel: "Liberar Aparelho" });
    if (accepted) await act(async () => { await requestJson(`/api/devices/requests/${request.id}/grant`, { method: "POST" }); return `Aparelho liberado para ${row.username}.`; });
  }
  async function dismiss(row: PromoterDevice) {
    const request = row.pendingRequest; if (!request) return;
    await act(async () => { await requestJson(`/api/devices/requests/${request.id}/dismiss`, { method: "POST" }); return "Pedido recusado. O vínculo continua como estava."; });
  }
  async function unbind(row: PromoterDevice) {
    const accepted = await confirm({ title: `Desvincular Aparelho: ${row.username}`, description: cutSync ? "O Aparelho perde o acesso agora e não poderá enviar registros pendentes. Um novo Aparelho só entra com a sua Liberação." : "O Aparelho perde o acesso agora e só envia registros pendentes por 7 dias. Um novo Aparelho só entra com a sua Liberação.", confirmLabel: "Desvincular", destructive: true });
    if (accepted) await act(async () => { await requestJson(`/api/devices/users/${row.userId}/unbind`, { method: "POST", body: JSON.stringify({ keepPendingSync: !cutSync }) }); return `Aparelho de ${row.username} desvinculado.`; });
  }
  async function showHistory(row: PromoterDevice) {
    setError("");
    try { setHistory({ username: row.username, events: (await requestJson<{ events: DeviceEvent[] }>(`/api/devices/users/${row.userId}/history`)).events }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível carregar o histórico"); }
  }

  const pendingCount = rows.filter((row) => row.pendingRequest).length;
  return <section className="device-page">
    <header className="device-header"><p className="eyebrow">Cadastros</p><h1><Smartphone aria-hidden="true" /> Aparelhos</h1>
      <p>Cada Promotor usa um só Aparelho. Entrar em outro pede a sua Liberação. {pendingCount ? <strong>{pendingCount} pedido(s) esperando.</strong> : null}</p></header>
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    {notice ? <p className="device-notice" role="status">{notice}</p> : null}
    <label className="device-cut"><input type="checkbox" checked={cutSync} onChange={(event) => setCutSync(event.target.checked)} /> Ao desvincular, cortar também o envio de pendências do Aparelho antigo (perda ou roubo)</label>
    {loading && !rows.length ? <div className="device-skeleton" aria-label="Carregando Aparelhos"><span /><span /><span /></div> : null}
    {!loading && !rows.length && !error ? <p className="device-empty">Nenhum Promotor ativo nesta Empresa.</p> : null}
    {rows.length ? <><div className="device-table-wrap"><table><ColumnHead columns={COLUMNS} state={view.state} onFilter={view.setFilter} onSort={view.toggleSort} /><tbody>
      {!view.rows.length && view.active ? <ColumnEmptyRow span={COLUMNS.length} active onClear={view.clear} message="" /> : null}
      {view.rows.map((row) => <tr key={row.userId}>
        <td><strong>{row.username}</strong><small>{row.regionName ?? "Sem Região"}</small></td>
        <td>{row.device ? <><strong>{row.device.label}</strong><small>Vinculado em {dateTime(row.device.boundAt)} · último acesso {dateTime(row.device.lastSeenAt)}</small></> : <small>Nenhum Aparelho vinculado: o primeiro login vincula; depois de um desvínculo, só com Liberação.</small>}{row.syncUntil ? <small>Aparelho anterior envia pendências até {dateTime(row.syncUntil)}</small> : null}</td>
        <td>{row.pendingRequest ? <><strong>{row.pendingRequest.label}</strong><small>Código {row.pendingRequest.code}: confira com a pessoa antes de liberar</small><small>Pedido em {dateTime(row.pendingRequest.requestedAt)} · {row.pendingRequest.attempts} tentativa(s)</small></> : <small>—</small>}</td>
        <td className="device-actions">
          {row.pendingRequest ? <><button className="primary-button" type="button" disabled={busy} onClick={() => void grant(row)}>Liberar</button><button className="ghost-button" type="button" disabled={busy} onClick={() => void dismiss(row)}>Recusar</button></> : null}
          {row.device ? <button className="ghost-button" type="button" disabled={busy} onClick={() => void unbind(row)}><Unlink size={15} /> Desvincular</button> : null}
          <button className="ghost-button" type="button" onClick={() => void showHistory(row)}><History size={15} /> Histórico</button>
        </td></tr>)}
    </tbody></table></div>
      <TableFooter label="Páginas de Aparelhos" active={view.active} onClear={view.clear} page={view.page} hasMore={view.hasMore} loading={loading} onPage={view.goToPage} /></> : null}
    {history ? <section className="device-history" aria-label={`Histórico de Aparelhos de ${history.username}`}><div className="device-history-head"><h2>Histórico: {history.username}</h2><button className="ghost-button" type="button" onClick={() => setHistory(null)}>Fechar</button></div>
      {history.events.length ? <ol>{history.events.map((event) => <li key={event.id}><strong>{EVENT_LABELS[event.type] ?? event.type}</strong>{event.deviceLabel ? ` · ${event.deviceLabel}` : ""}<small>{dateTime(event.createdAt)} · por {event.actorLabel}{event.detail ? ` · ${event.detail}` : ""}</small></li>)}</ol> : <p className="device-empty">Sem registros ainda.</p>}</section> : null}
    {dialog}
  </section>;
}
