import { lazy, Suspense, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { type FieldPackage } from "./field-package";
import { formatCurrency, formatDate, requestJson } from "./app-helpers";
import { VisitScorePanel } from "./app-shared";
import { formSections } from "./form-fields-model";
import { VisitInfo } from "./visit-info";
import { useBackLayer } from "./use-back-layer";
import "./visit-detail.css";

const VisitPhotosPanel = lazy(() => import("./visit-photos-panel").then((module) => ({ default: module.VisitPhotosPanel })));
const VisitDossierDialog = lazy(() => import("./visit-dossier").then((module) => ({ default: module.VisitDossierDialog })));

export type VisitDetailTarget = { id: string; pdv_name: string; promoter_name: string; started_at: string | null };

type VisitDetailSwapProps = { visit: VisitDetailTarget | null; onClose: () => void; onChanged?: () => void; children: ReactNode };

/**
 * Lista ou detalhe, um de cada vez. A lista continua montada, só escondida: ao voltar, filtros, página e
 * dados estão como estavam, na mesma posição da página e com o foco no botão que abriu o detalhe. O Voltar do navegador também fecha.
 */
export function VisitDetailSwap({ visit, onClose, onChanged, children }: VisitDetailSwapProps) {
  const opener = useRef<HTMLElement | null>(null);
  const position = useRef(0);
  const wasOpen = useRef(false);
  useBackLayer(visit !== null, () => { onClose(); });
  useEffect(() => {
    if (visit) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    window.scrollTo(0, position.current);
    // Depois de uma ação no detalhe a lista pode ter sido refeita, e o botão antigo não existe mais.
    if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
  }, [visit]);
  const remember = (event: MouseEvent<HTMLDivElement>) => {
    // O navegador gravaria a rolagem do detalhe na entrada da lista e a devolveria ao voltar, por cima da nossa.
    window.history.scrollRestoration = "manual";
    position.current = window.scrollY;
    opener.current = (event.target as HTMLElement).closest("button");
  };
  return (
    <>
      <div hidden={visit !== null} onClickCapture={remember}>
        {children}
      </div>
      {visit ? <VisitDetailPanel visit={visit} onClose={onClose} onChanged={onChanged} /> : null}
    </>
  );
}

/** Detalhe de uma Visita para Admin e Supervisor: registros dos formulários, Nota e fotos. Usado pela tela Visitas e pelos relatórios de Conteúdo. */
function VisitDetailPanel({ visit, onClose, onChanged }: { visit: VisitDetailTarget; onClose: () => void; onChanged?: () => void }) {
  const [records, setRecords] = useState<FieldPackage["formRecords"]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [dossier, setDossier] = useState(false);
  const panel = useRef<HTMLElement>(null);
  // Quem clicou estava no meio de uma lista comprida: o detalhe começa do topo.
  useEffect(() => {
    panel.current?.scrollIntoView({ block: "start" });
  }, [visit]);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    requestJson<{ records: FieldPackage["formRecords"] }>(`/api/visits/${visit.id}/form-records`)
      .then((data) => {
        if (current) setRecords(data.records);
      })
      .catch((cause) => {
        if (current) setError(cause instanceof Error ? cause.message : "Não foi possível carregar os registros");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [visit.id]);
  return (
    <section ref={panel} className="visit-detail" aria-label={`Registros da visita em ${visit.pdv_name}`}>
      <button className="ghost-button visit-detail-back" type="button" onClick={onClose}>
        ← Voltar para a lista
      </button>
      <div className="visit-detail-head">
        <div>
          <p className="eyebrow">Detalhes da Visita</p>
          <h3>{visit.pdv_name}</h3>
          <p>
            {visit.promoter_name} · {formatDate(visit.started_at)}
          </p>
        </div>
        <button className="ghost-button" type="button" onClick={() => setDossier(true)}>
          Exportar
        </button>
      </div>
      {dossier ? (
        <Suspense fallback={null}>
          <VisitDossierDialog visitId={visit.id} onClose={() => setDossier(false)} />
        </Suspense>
      ) : null}
      <VisitInfo visitId={visit.id} onChanged={() => { setRevision((previous) => previous + 1); onChanged?.(); }} />
      {loading ? (
        <div className="visits-table-skeleton" aria-label="Carregando registros">
          <span className="skeleton-line" />
          <span className="skeleton-line" />
        </div>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {!loading && !error ? (
        records.length ? (
          <div className="visit-detail-list">
            {records.map((record) => (
              <article key={record.id}>
                <div>
                  <span className="visit-detail-kind">{formSections.find((section) => section.kind === record.kind)?.title ?? record.kind}</span>
                  <strong>{record.product_name ?? "Produto"}</strong>
                  <small>{formatDate(record.created_at)}</small>
                </div>
                <p>
                  {record.kind === "validity"
                    ? `Validade ${record.expiration_date?.split("-").reverse().join("/") ?? "—"} · ${record.quantity} unidade(s)`
                    : record.kind === "stockout"
                      ? record.observation || "Ruptura registrada"
                      : `Preço observado ${formatCurrency(record.observed_price)}${record.competitor_name ? ` · ${record.competitor_name}: ${formatCurrency(record.competitor_price)}` : ""}`}
                </p>
                {record.extras.length ? (
                  <dl>
                    {record.extras.map((answer) => (
                      <div key={answer.key}>
                        <dt>{answer.label}</dt>
                        <dd>{typeof answer.value === "boolean" ? (answer.value ? "Sim" : "Não") : String(answer.value)}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <p className="form-note">Nenhum formulário registrado nesta Visita.</p>
        )
      ) : null}
      <Suspense
        fallback={
          <div className="visits-table-skeleton" aria-label="Carregando nota">
            <span className="skeleton-line" />
          </div>
        }
      >
        <VisitScorePanel key={revision} visitId={visit.id} />
      </Suspense>
      <Suspense
        fallback={
          <div className="visits-table-skeleton" aria-label="Carregando fotos">
            <span className="skeleton-line" />
          </div>
        }
      >
        <VisitPhotosPanel visitId={visit.id} context={`${visit.pdv_name} · ${visit.promoter_name}`} />
      </Suspense>
    </section>
  );
}
