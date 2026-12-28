import { roleLabels, type Screen, type Summary, type User, type Visit } from "./app-types";
import { useEffect, useState } from "react";
import { formatDate, greetingForHour, requestJson, today, visitStatusLabel } from "./app-helpers";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  LayoutDashboard,
  type LucideIcon,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { EmptyState, ErrorNotice, PanelHeading } from "./app-shared";
import { OverviewPanel } from "./overview-panel";
import type { PendingType } from "./pending-domain";

export function SummaryScreen({ user, open, openPending }: { user: User; open: (screen: Screen) => void; openPending: (type: PendingType) => void }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [recentVisits, setRecentVisits] = useState<Visit[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    Promise.all([requestJson<Summary>(`/api/summary?date=${today()}`), requestJson<{ visits: Visit[] }>("/api/visits")])
      .then(([metrics, data]) => {
        setSummary(metrics);
        setRecentVisits(data.visits.slice(0, 5));
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar resumo"))
      .finally(() => setLoading(false));
  }, []);
  const metrics: Array<[string, string | number, string, Screen, LucideIcon]> = [
    ["Visitas hoje", summary?.visitsToday ?? 0, "execução", "Visitas", CalendarDays],
    ["Em andamento", summary?.inProgress ?? 0, "atenção", "Visitas", AlertTriangle],
    ["Promotores ativos", summary?.activePromoters ?? 0, "equipe", "Usuários", Users],
    ["Cobertura", `${summary?.coverage ?? 0}%`, "visitas concluídas", "Visitas", CheckCircle2],
  ];
  return (
    <>
      <section className="page-heading">
        <div className="page-heading-copy">
          <span className="page-heading-icon">
            <LayoutDashboard size={22} />
          </span>
          <div>
            <p className="eyebrow">Painel de operação</p>
            <h1>{greetingForHour(new Date().getHours())}, {user.username}.</h1>
            <p className="lede">Acompanhe a execução nas lojas e resolva o que pede atenção.</p>
          </div>
        </div>
        <button className="primary-button" type="button" onClick={() => open("Rotas")}>
          <Plus size={18} /> Nova rota
        </button>
      </section>
      <ErrorNotice error={error} />
      <section className="metrics" aria-label="Resumo do dia">
        {metrics.map(([label, value, note, target, Icon]) => (
          <button className="metric-card metric-card-button" key={label} type="button" onClick={() => open(target)}>
            <span className="metric-icon">
              <Icon size={20} />
            </span>
            <span className="metric-label">{label}</span>
            <strong>{loading ? <span className="metric-skeleton" /> : value}</strong>
            <small>{note}</small>
          </button>
        ))}
      </section>
      <OverviewPanel onOpenPending={openPending} onOpenOverdue={() => open("PDVs em atraso")} />
      <section className="content-grid">
        <article className="panel panel-wide">
          <PanelHeading
            eyebrow="Acompanhe"
            title="Operação hoje"
            action={
              <button className="ghost-button" type="button" onClick={() => open("Visitas")}>
                Ver visitas
              </button>
            }
          />
          {loading ? (
            <div className="summary-visits-skeleton" aria-hidden="true">
              <span className="skeleton-line" />
              <span className="skeleton-line" />
              <span className="skeleton-line" />
            </div>
          ) : recentVisits.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Promotor</th>
                    <th>PDV</th>
                    <th>Início</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentVisits.map((visit) => (
                    <tr key={visit.id}>
                      <td>{visit.promoter_name}</td>
                      <td>{visit.pdv_name}</td>
                      <td>{formatDate(visit.started_at)}</td>
                      <td>{visitStatusLabel(visit.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="Primeiro dia pela frente" description="Cadastre PDVs, crie usuários e monte uma rota para começar." />
          )}
        </article>
        <aside className="panel">
          <p className="eyebrow">Ações rápidas</p>
          <h2>Próximos passos</h2>
          <div className="action-list">
            <button type="button" onClick={() => open("PDVs")}>
              <span>01</span>Cadastrar PDV
            </button>
            <button type="button" onClick={() => open("Usuários")}>
              <span>02</span>Criar usuário
            </button>
            <button type="button" onClick={() => open("Rotas")}>
              <span>03</span>Montar uma rota
            </button>
          </div>
        </aside>
      </section>
      <section className="dashboard-lower-grid">
        <article className="panel institutional-card">
          <PanelHeading eyebrow="Empresa" title="Resumo institucional" icon={ShieldCheck} />
          <div className="institutional-content">
            <strong>{user.companyName}</strong>
            <span>Conta protegida por sessão segura</span>
            <span>Perfil ativo: {roleLabels[user.role]}</span>
            <span>Ambiente de demonstração · use dados fictícios</span>
          </div>
        </article>
        <article className="panel degustation-card">
          <PanelHeading
            eyebrow="Semana"
            title="Degustações"
            action={
              <button className="ghost-button" type="button" onClick={() => open("Degustação")}>
                Abrir tela
              </button>
            }
            icon={Sparkles}
          />
          <EmptyState
            title="Nenhuma solicitação nesta semana"
            description="Pedidos públicos de degustação aparecerão aqui após o primeiro envio."
          />
        </article>
      </section>
    </>
  );
}
