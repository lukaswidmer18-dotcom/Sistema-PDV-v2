import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { type FieldPackage } from "./field-package";
import { formatCurrency, formatDate, requestJson } from "./app-helpers";
import { VisitScorePanel } from "./app-shared";
import { formSections } from "./form-fields-model";
import { VisitInfo } from "./visit-info";
import "./visit-detail.css";

const VisitPhotosPanel = lazy(() => import("./visit-photos-panel").then((module) => ({ default: module.VisitPhotosPanel })));

export type VisitDetailTarget = { id: string; pdv_name: string; promoter_name: string; started_at: string | null };

/** Detalhe de uma Visita para Admin e Supervisor: registros dos formulários, Nota e fotos. Usado pela tela Visitas e pelos relatórios de Conteúdo. */
export function VisitDetailPanel({ visit, onClose, onChanged }: { visit: VisitDetailTarget; onClose: () => void; onChanged?: () => void }) {
  const [records, setRecords] = useState<FieldPackage["formRecords"]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const panel = useRef<HTMLElement>(null);
  // O detalhe abre abaixo de listas compridas: sem rolar até ele, o clique parece não fazer nada.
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
      <div className="visit-detail-head">
        <div>
          <p className="eyebrow">Registros da visita</p>
          <h3>{visit.pdv_name}</h3>
          <p>
            {visit.promoter_name} · {formatDate(visit.started_at)}
          </p>
        </div>
        <button className="ghost-button" type="button" onClick={onClose}>
          Fechar
        </button>
      </div>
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
