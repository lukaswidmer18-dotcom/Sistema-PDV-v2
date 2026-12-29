import { useCallback, useEffect, useRef, useState } from "react";
import { ClipboardList } from "lucide-react";
import { errorMessage, requestJson } from "./api-client";
import { EmptyState, ErrorNotice, PanelHeading } from "./app-shared";
import type { Role, Screen } from "./app-types";
import { dataUntilText } from "./content-report-domain";
import { ExportButtons } from "./export-buttons";
import { PENDING_DEFINITIONS, type PendingList, type PendingSummary, type PendingType } from "./pending-domain";
import "./pending-screen.css";

const formatDay = (value: string) => value.split("-").reverse().join("/");

type Props = {
  role: Role;
  /** Lista já aberta ao entrar (vinda do Resumo). */
  initialType?: PendingType | null;
  allowed: readonly Screen[];
  onOpen: (screen: Screen) => void;
  onTotal: (total: number) => void;
};

/** Página Pendências: um contador por tipo; o contador abre, aqui mesmo, a lista exata que ele conta. */
export function PendingScreen({ role, initialType, allowed, onOpen, onTotal }: Props) {
  const [summary, setSummary] = useState<PendingSummary | null>(null);
  const [selected, setSelected] = useState<PendingType | null>(null);
  const [list, setList] = useState<PendingList | null>(null);
  const [error, setError] = useState("");
  const [listError, setListError] = useState("");
  const latest = useRef(0);
  const detail = useRef<HTMLElement>(null);
  const isAdmin = role !== "supervisor";

  const load = useCallback(async () => {
    try {
      const next = await requestJson<PendingSummary>("/api/pending");
      setSummary(next);
      onTotal(next.total);
      setError("");
    } catch (cause) {
      setError(errorMessage(cause, "Não foi possível carregar as Pendências"));
    }
  }, [onTotal]);
  useEffect(() => { void load(); }, [load]);

  async function show(type: PendingType, page = 1) {
    const request = ++latest.current;
    setSelected(type);
    setList(null);
    setListError("");
    try {
      const next = await requestJson<PendingList>(`/api/pending/${type}?page=${page}`);
      if (request !== latest.current) return;
      setList(next);
    } catch (cause) {
      if (request === latest.current) setListError(errorMessage(cause, "Não foi possível carregar a lista"));
    }
  }

  useEffect(() => { if (initialType) void show(initialType); }, [initialType]);

  function toggle(type: PendingType) {
    if (selected !== type) return void show(type);
    latest.current += 1;
    setSelected(null);
  }
  // Com muitos contadores a lista abre fora da tela, principalmente no celular.
  useEffect(() => { if (selected) detail.current?.scrollIntoView({ block: "nearest" }); }, [selected, list]);

  const definition = selected ? PENDING_DEFINITIONS[selected] : null;

  return (
    <>
      <PanelHeading
        eyebrow="Visão geral"
        title="Pendências"
        icon={ClipboardList}
        action={<button className="ghost-button pending-refresh" type="button" onClick={() => { void load(); if (selected) void show(selected, list?.page ?? 1); }}>Atualizar</button>}
      />
      <p className="lede">
        O que pede ação sua{summary ? `, ${dataUntilText(summary.generatedAt)}` : ""}. O painel só mostra o que já foi sincronizado: o que está só no
        celular do Promotor não aparece aqui.
      </p>
      <ErrorNotice error={error} />
      {summary ? (
        <ul className="pending-grid">
          {summary.types.map(({ type, count }) => {
            const item = PENDING_DEFINITIONS[type];
            const classes = ["pending-card", item.urgent && count > 0 ? "is-urgent" : "", count === 0 ? "is-empty" : "", selected === type ? "is-open" : ""];
            return (
              <li key={type}>
                <button type="button" className={classes.filter(Boolean).join(" ")} aria-expanded={selected === type} onClick={() => toggle(type)}>
                  <strong>{count.toLocaleString("pt-BR")}</strong>
                  <span>{item.label}</span>
                  {isAdmin && item.adminNote ? <small>{item.adminNote}</small> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : error ? null : (
        <div className="visits-table-skeleton" aria-label="Carregando Pendências"><span className="skeleton-line" /><span className="skeleton-line" /></div>
      )}
      {selected && definition ? (
        <section className="panel pending-detail" ref={detail} aria-label={definition.label}>
          <header>
            <h3>{definition.label}</h3>
            <ExportButtons report="pending" query={`type=${selected}`} disabled={!list?.items.length} />
            {definition.screen && allowed.includes(definition.screen) ? (
              <button className="primary-button" type="button" onClick={() => onOpen(definition.screen as Screen)}>Abrir {definition.screen}</button>
            ) : null}
          </header>
          <ErrorNotice error={listError} />
          <p className="pending-loading" role="status">{list ? `${list.items.length} na lista` : listError ? "" : "Carregando…"}</p>
          {!list ? null : list.items.length === 0 ? (
            <EmptyState title="Nada pendente" description="Não há item deste tipo agora." />
          ) : (
            <ul className="pending-items">
              {list.items.map((item) => (
                <li key={item.id}>
                  <strong>{item.title}</strong>
                  {item.detail ? <span>{item.detail}</span> : null}
                  {item.date ? <time dateTime={item.date}>{formatDay(item.date)}</time> : null}
                </li>
              ))}
            </ul>
          )}
          {list && (list.page > 1 || list.hasMore) ? (
            <nav className="pending-pages" aria-label="Páginas">
              <button className="ghost-button" type="button" disabled={list.page <= 1} onClick={() => void show(selected, list.page - 1)}>Anterior</button>
              <span>Página {list.page}</span>
              <button className="ghost-button" type="button" disabled={!list.hasMore} onClick={() => void show(selected, list.page + 1)}>Próxima</button>
            </nav>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
