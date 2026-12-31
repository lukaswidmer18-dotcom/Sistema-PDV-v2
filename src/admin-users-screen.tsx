import { type Region, type Role, roleIsPromoter, roleLabels, type User } from "./app-types";
import { SystemDialog, type SystemDialogRequest, useSystemConfirm } from "./system-dialog";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { requestJson } from "./app-helpers";
import { EmptyState, ErrorNotice, PanelHeading } from "./app-shared";
import { Plus } from "lucide-react";
import { ListSearch } from "./list-pager";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnState } from "./use-column-view";
import { USER_COLUMNS } from "./cadastro-columns";
import { ExportButtons } from "./export-buttons";
import { usePagedList } from "./use-paged-list";
import { PromoterTransportFields } from "./promoter-transport-fields";
import { draftToBody, emptyTransportDraft, type TransportDraft } from "./promoter-transport-draft";
import { emailEditRefusal, emailRequiredFor } from "./user-email";

export function UsersScreen({ user }: { user: User }) {
  const { confirm, dialog } = useSystemConfirm();
  type UserRow = {
    id: string;
    username: string;
    email: string | null;
    role: Role;
    region_id: string | null;
    region_name: string | null;
    active: number;
    consent_pending?: boolean;
  };
  const columns = useColumnState(300);
  const list = usePagedList<UserRow>("/api/users", "users", undefined, columns.query);
  const rows = list.rows;
  const [regions, setRegions] = useState<Region[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("promotor");
  const [regionId, setRegionId] = useState("");
  const [transportDraft, setTransportDraft] = useState<TransportDraft>(emptyTransportDraft);
  const [credential, setCredential] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [emailDialog, setEmailDialog] = useState<SystemDialogRequest | null>(null);
  // Referência estável: a janela zera o que foi digitado quando ela muda.
  const closeEmailDialog = useCallback(() => setEmailDialog(null), []);
  useEffect(() => {
    requestJson<{ regions: Region[] }>("/api/regions")
      .then((regionData) => {
        setRegions(regionData.regions);
        const activeRegion = regionData.regions.find((region) => region.active);
        if (activeRegion) setRegionId((current) => current || activeRegion.id);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar as Regiões"));
  }, []);
  const needsRegion = role === "supervisor" || roleIsPromoter(role);
  // O transporte do Promotor é do Planejador de Rotas e só o Admin o cadastra (ficha 08); é opcional.
  const asksTransport = roleIsPromoter(role) && user.role === "admin";
  async function create(event: FormEvent) {
    event.preventDefault();
    const transport = asksTransport ? draftToBody(transportDraft) : { ok: true as const, body: null };
    if (!transport.ok) {
      setError(transport.error);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = await requestJson<{ temporaryPassword: string; user: { id: string } }>("/api/users", {
        method: "POST",
        body: JSON.stringify({ username: name, email, role, regionId: needsRegion ? regionId : undefined }),
      });
      setCredential(data.temporaryPassword);
      list.showMatching(name);
      setName("");
      setEmail("");
      setTransportDraft(emptyTransportDraft);
      if (transport.body) {
        try {
          await requestJson(`/api/route-planner/promoters/${encodeURIComponent(data.user.id)}/transport`, { method: "PUT", body: JSON.stringify(transport.body) });
        } catch (e) {
          setError(`Usuário criado, mas o transporte não foi salvo (${e instanceof Error ? e.message : "erro"}). Cadastre em Agentes > Planejador de Rotas > O que o agente já sabe.`);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao criar usuário");
    } finally {
      setBusy(false);
    }
  }
  function editEmail(row: UserRow) {
    setEmailDialog({
      title: `E-mail de ${row.username}`,
      description: "Serve para recuperar o acesso: confira se é mesmo da pessoa. A troca fica no registro de segurança.",
      fields: [
        { name: "email", label: "E-mail", type: "email", required: emailRequiredFor(row.role) },
        { name: "password", label: "Sua senha, para confirmar", type: "password", required: true },
      ],
      initialValues: { email: row.email ?? "" },
      confirmLabel: "Salvar",
      onSubmit: async (values) => {
        await requestJson(`/api/users/${row.id}/email`, { method: "PUT", body: JSON.stringify({ email: values.email ?? "", password: values.password ?? "" }) });
        list.reload();
      },
    });
  }
  async function resetPassword(row: UserRow) {
    const accepted = await confirm({
      title: `Redefinir senha: ${row.username}`,
      description: "A sessao atual sera encerrada e uma senha temporaria sera gerada. Entregue o codigo ao titular por um canal seguro.",
      confirmLabel: "Gerar codigo temporario",
      destructive: true,
    });
    if (!accepted) return;
    setBusy(true);
    setError("");
    try {
      const result = await requestJson<{ temporaryPassword: string; expiresInDays: number }>(`/api/users/${row.id}/reset-password`, {
        method: "POST",
      });
      setCredential(`${row.username}: ${result.temporaryPassword}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao redefinir a senha");
    } finally {
      setBusy(false);
    }
  }
  async function update(id: string, changes: { active?: boolean; regionId?: string | null }) {
    setError("");
    try {
      let confirmedRouteStopIds: string[] = [];
      if (changes.regionId) {
        const impact = await requestJson<{ routeStops: Array<{ route_stop_id: string; route_date: string; pdv_name: string }> }>(
          `/api/users/${id}/region-impact`,
        );
        if (impact.routeStops.length) {
          const accepted = await confirm({
            title: "Confirmar mudança de Região",
            description: (
              <>
                <p>A transferência vai retirar estas paradas das Rotas de hoje e futuras:</p>
                <ul className="system-dialog-list">
                  {impact.routeStops.map((stop) => (
                    <li key={stop.route_stop_id}>
                      {stop.route_date} · {stop.pdv_name}
                    </li>
                  ))}
                </ul>
              </>
            ),
            confirmLabel: "Continuar",
          });
          if (!accepted) return;
        }
        confirmedRouteStopIds = impact.routeStops.map((stop) => stop.route_stop_id);
      }
      await requestJson(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify({ ...changes, confirmedRouteStopIds }) });
      list.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao atualizar usuário");
    }
  }
  const regionOptions = regions.map((region) => ({ value: region.id, label: region.name }));
  const headColumns = USER_COLUMNS.map((column) => (column.key === "region" ? { ...column, options: regionOptions } : column));
  return (
    <section className="panel data-panel">
      <PanelHeading eyebrow="Cadastros" title="Usuários" />
      <p className="lede compact">Admin cria o acesso. A senha provisória aparece uma vez e exige troca no primeiro login.</p>
      <form className="inline-form" onSubmit={create}>
        <label>
          Nome da pessoa
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nome completo" required />
        </label>
        <label>
          E-mail
          <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" required={emailRequiredFor(role)} placeholder={emailRequiredFor(role) ? "obrigatório" : "opcional"} />
        </label>
        <label>
          Perfil
          <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
            {Object.entries(roleLabels)
              .filter(([key]) => key !== "diretoria" || user.role === "admin")
              .map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
          </select>
        </label>
        {needsRegion ? (
          <label>
            Região
            <select value={regionId} onChange={(event) => setRegionId(event.target.value)} required>
              <option value="">Selecione</option>
              {regions
                .filter((region) => region.active)
                .map((region) => (
                  <option key={region.id} value={region.id}>
                    {region.name}
                  </option>
                ))}
            </select>
          </label>
        ) : null}
        {asksTransport ? <PromoterTransportFields draft={transportDraft} onChange={setTransportDraft} disabled={busy} /> : null}
        <button className="primary-button" disabled={busy || (needsRegion && !regionId)}>
          <Plus size={17} />
          Criar
        </button>
      </form>
      <ErrorNotice error={error || list.error} />
      <ListSearch label="Buscar usuário (nome ou e-mail)" value={list.search} onChange={list.setSearch} />
      <ExportButtons report="users" query={[new URLSearchParams({ q: list.appliedSearch }).toString(), columns.query].filter(Boolean).join("&")} disabled={!rows.length} />
      {credential ? (
        <div className="credential-box compact-credential">
          <strong>Senha provisória — copie agora</strong>
          <code>{credential}</code>
          <button className="ghost-button" type="button" onClick={() => navigator.clipboard?.writeText(credential)}>
            Copiar
          </button>
        </div>
      ) : null}
      <div className="table-wrap">
        <table>
          <ColumnHead columns={headColumns} state={columns.state} onFilter={columns.setFilter} onSort={columns.toggleSort} />
          <tbody>
            {!rows.length && !list.loading && columns.active ? <ColumnEmptyRow span={headColumns.length} active onClear={columns.clear} message="" /> : null}
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.username}</td>
                <td>
                  <span className="email-cell">
                    <span>{row.email ?? "Não cadastrado"}</span>
                    {!row.email && row.active && emailRequiredFor(row.role) ? (
                      <span className="status-chip" title="Sem e-mail, esta pessoa não vai conseguir recuperar a senha sozinha">Falta o e-mail</span>
                    ) : null}
                    {emailEditRefusal(user, row) === null ? (
                      <button className="link-button" type="button" disabled={busy} aria-label={`${row.email ? "Alterar" : "Informar"} e-mail de ${row.username}`} onClick={() => editEmail(row)}>
                        {row.email ? "Alterar" : "Informar"}
                      </button>
                    ) : null}
                  </span>
                </td>
                <td>
                  <span className="status-chip">{roleLabels[row.role]}</span>
                </td>
                <td>
                  {row.role === "supervisor" || roleIsPromoter(row.role) ? (
                    <select
                      value={row.region_id ?? ""}
                      aria-label={`Região de ${row.username}`}
                      onChange={(event) => update(row.id, { regionId: event.target.value || null })}
                    >
                      {!row.region_id ? <option value="">Selecione uma Região</option> : null}
                      {regions
                        .filter((region) => region.active || region.id === row.region_id)
                        .map((region) => (
                          <option key={region.id} value={region.id}>
                            {region.name}
                            {region.active ? "" : " (inativa)"}
                          </option>
                        ))}
                    </select>
                  ) : (
                    "—"
                  )}
                </td>
                <td>
                  {row.active ? "Ativo" : "Inativo"}
                  {row.active && row.consent_pending ? (
                    <>
                      {" "}
                      <span className="status-chip" title="Ainda não aceitou a versão vigente do Termo de ciência: não abre Jornada">Termo pendente</span>
                    </>
                  ) : null}
                </td>
                <td>
                  <button
                    className="link-button"
                    type="button"
                    disabled={row.id === user.id || busy}
                    onClick={() => update(row.id, { active: !row.active })}
                  >
                    {row.active ? "Desativar" : "Ativar"}
                  </button>
                  {row.active && row.id !== user.id && row.role !== "diretoria" ? (
                    <button className="link-button" type="button" disabled={busy} onClick={() => resetPassword(row)}>
                      Redefinir senha
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && !list.loading && !columns.active ? (list.appliedSearch
          ? <EmptyState title="Nenhum usuário encontrado" description="Nenhum usuário combina com a busca." />
          : <EmptyState title="Nenhum usuário" description="Crie o primeiro acesso da equipe." />) : null}
      </div>
      <TableFooter label="Páginas de usuários" active={columns.active} onClear={columns.clear} page={list.page} hasMore={list.hasMore} loading={list.loading} onPage={list.goToPage} truncated={list.truncated} />
      {dialog}
      <SystemDialog request={emailDialog} onCancel={closeEmailDialog} />
    </section>
  );
}
