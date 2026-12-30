import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { roleIsAdmin, roleLabels, type Screen, type User } from "./app-types";
import { addressOutsideContent, visibleNavItems } from "./admin-nav";
import { EmptyState, PanelHeading, ScreenSkeleton } from "./app-shared";
import { SummaryScreen } from "./admin-summary-screen";
import { UsersScreen } from "./admin-users-screen";
import { PdvsScreen } from "./admin-pdvs-screen";
import { RegionsScreen } from "./admin-regions-screen";
import { ProductAssignments, ProductsScreen } from "./admin-products-screen";
import { VisitsScreen } from "./admin-visits-screen";
import brandMark from "../design/marca/primor-tecla.svg";
import { GalnarCredit } from "./galnar-credit";
import { VersionStamp } from "./version-stamp";
import { requestJson } from "./app-helpers";
import { badgeText, type PendingType } from "./pending-domain";
import { usePendingTotal } from "./use-pending-total";
import { OverviewPanel } from "./overview-panel";
import { DirectorateScreen } from "./directorate-screen";
import { PasskeyButton } from "./passkey-dialog";

const RoutesScreenDetailed = lazy(() => import("./routes-screen").then((module) => ({ default: module.RoutesScreenDetailed })));

const ChecklistScreen = lazy(() => import("./checklist-screen").then((module) => ({ default: module.ChecklistScreen })));

const FormFieldsScreen = lazy(() => import("./form-fields-screen").then((module) => ({ default: module.FormFieldsScreen })));

const PerformanceScreen = lazy(() => import("./performance-screen").then((module) => ({ default: module.PerformanceScreen })));

const ScoreWeightsScreen = lazy(() => import("./score-weights-screen").then((module) => ({ default: module.ScoreWeightsScreen })));

const PendingScreen = lazy(() => import("./pending-screen").then((module) => ({ default: module.PendingScreen })));

const ContentScreen = lazy(() => import("./content-screen").then((module) => ({ default: module.ContentScreen })));

const OverdueScreen = lazy(() => import("./overdue-screen").then((module) => ({ default: module.OverdueScreen })));
const AgentsScreen = lazy(() => import("./agents-screen").then((module) => ({ default: module.AgentsScreen })));

const JustificationsScreen = lazy(() => import("./justifications-screen").then((module) => ({ default: module.JustificationsScreen })));
const ReviewScreen = lazy(() => import("./review-screen").then((module) => ({ default: module.ReviewScreen })));

const DegustationScreen = lazy(() => import("./degustation-screen").then((module) => ({ default: module.DegustationScreen })));

const DeviceScreen = lazy(() => import("./device-screen").then((module) => ({ default: module.DeviceScreen })));

const GpsScreen = lazy(() => import("./gps-screen").then((module) => ({ default: module.GpsScreen })));

const ImportScreen = lazy(() => import("./import-screen").then((module) => ({ default: module.ImportScreen })));

const SecurityLogScreen = lazy(() => import("./security-log-screen").then((module) => ({ default: module.SecurityLogScreen })));

function leaveContentAddress(screen: Screen) {
  const address = addressOutsideContent(screen, window.location.pathname, window.location.search);
  if (address) window.history.replaceState(window.history.state, "", address);
}

export function AdminApp({ user, onLogout }: { user: User; onLogout: () => void }) {
  const allowed = visibleNavItems(user.role);
  // Link de um recorte do Conteúdo (`?tela=conteudo&...`): reabre a tela com os mesmos filtros.
  const opensContent = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tela") === "conteudo" && allowed.some((item) => item.label === "Conteúdo");
  const [screen, setScreen] = useState<Screen>(opensContent ? "Conteúdo" : user.role === "supervisor" ? "Revisão" : "Resumo");
  const [productsVersion, setProductsVersion] = useState(0);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    "Visão geral": true,
    "Operação de campo": true,
    Cadastros: true,
    Indicadores: true,
    Configuração: opensContent,
    Segurança: false,
  });
  const groups = useMemo(() => [...new Set(allowed.map((item) => item.group))], [allowed]);
  const pending = usePendingTotal(allowed.some((item) => item.label === "Pendências"), screen);
  const pendingBadge = badgeText(pending.total);
  const badgeFor = (label: Screen) =>
    label === "Pendências" && pendingBadge ? <em className="nav-badge" aria-label={`${pending.total} pendências`}>{pendingBadge}</em> : null;
  // Contador do "Precisa de ação" do Resumo: abre a Pendências já na lista daquele tipo.
  const [pendingType, setPendingType] = useState<PendingType | null>(null);
  const openPending = (type: PendingType) => {
    setPendingType(type);
    setScreen("Pendências");
  };
  useEffect(() => {
    if (screen !== "Pendências") setPendingType(null);
  }, [screen]);
  useEffect(() => leaveContentAddress(screen), [screen]);
  /** Sair também limpa o endereço: a próxima entrada começa no Resumo, não no recorte de quem saiu. */
  const logout = () => {
    leaveContentAddress("Resumo");
    onLogout();
  };
  function render() {
    if (screen === "Resumo")
      return user.role === "diretoria" ? (
        <DirectorateScreen companyName={user.companyName} />
      ) : user.role === "supervisor" ? (
        <>
          <PanelHeading eyebrow="Visão geral" title="Resumo" />
          <OverviewPanel onOpenPending={openPending} onOpenOverdue={() => setScreen("PDVs em atraso")} />
        </>
      ) : (
        <SummaryScreen user={user} open={setScreen} openPending={openPending} />
      );
    if (screen === "Pendências" && user.role !== "diretoria")
      return <PendingScreen role={user.role} initialType={pendingType} allowed={allowed.map((item) => item.label)} onOpen={setScreen} onTotal={pending.setTotal} />;
    if (screen === "Usuários") return <UsersScreen user={user} />;
    if (screen === "Aparelhos" && roleIsAdmin(user.role)) return <DeviceScreen />;
    if (screen === "PDVs") return <PdvsScreen />;
    if (screen === "Regiões") return <RegionsScreen />;
    if (screen === "Produtos")
      return (
        <>
          <ProductsScreen onCreated={() => setProductsVersion((version) => version + 1)} />
          <ProductAssignments refreshKey={productsVersion} />
        </>
      );
    if (screen === "Rotas") return <RoutesScreenDetailed userId={user.id} />;
    if (screen === "Importar planilhas" && roleIsAdmin(user.role)) return <ImportScreen />;
    if (screen === "Checklist") return <ChecklistScreen />;
    if (screen === "Campos dos Formulários") return <FormFieldsScreen />;
    if (screen === "Desempenho") return <PerformanceScreen aggregateOnly={user.role === "diretoria"} />;
    if (screen === "Pesos da Nota" && roleIsAdmin(user.role)) return <ScoreWeightsScreen />;
    if (screen === "PDVs em atraso") return <OverdueScreen aggregateOnly={user.role === "diretoria"} canEdit={roleIsAdmin(user.role)} />;
    if (screen === "Agentes" && user.role === "admin") return <AgentsScreen />;
    if (screen === "Conteúdo" && user.role !== "diretoria") return <ContentScreen />;
    if (screen === "Revisão") return <ReviewScreen />;
    if (screen === "Justificativas") return <JustificationsScreen />;
    if (screen === "Degustação") return <DegustationScreen companyId={user.companyId} canDecide={roleIsAdmin(user.role)} />;
    if (screen === "Visitas") return <VisitsScreen userId={user.id} canPickPromoter={roleIsAdmin(user.role)} />;
    if (screen === "GPS" && roleIsAdmin(user.role)) return <GpsScreen />;
    if (screen === "Auditoria" && roleIsAdmin(user.role)) return <SecurityLogScreen />;
    return (
      <section className="panel single-panel">
        <EmptyState
          title={`${screen} em preparação`}
          description="Esta área já está protegida por perfil e aparecerá na navegação quando a regra de negócio for implementada."
        />
      </section>
    );
  }
  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-head">
          <a className="brand" href="#resumo" onClick={() => setScreen("Resumo")}>
            <img className="brand-mark" src={brandMark} alt="" />
            <span>Primor</span>
          </a>
          <p className="sidebar-system">Sistema de execução no PDV</p>
        </div>
        <div className="company-switch">
          <span>Empresa</span>
          <strong>{user.companyName}</strong>
          <small>{roleLabels[user.role]}</small>
        </div>
        <nav aria-label="Navegação principal">
          {groups.map((group) => (
            <div className="nav-group" key={group}>
              <button
                className="nav-group-title"
                type="button"
                aria-expanded={Boolean(openGroups[group])}
                onClick={() => setOpenGroups({ ...openGroups, [group]: !openGroups[group] })}
              >
                {group}
                <span>{openGroups[group] ? "−" : "+"}</span>
              </button>
              {openGroups[group]
                ? allowed
                    .filter((item) => item.group === group)
                    .map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          className={screen === item.label ? "nav-item active" : "nav-item"}
                          aria-current={screen === item.label ? "page" : undefined}
                          key={item.label}
                          onClick={() => setScreen(item.label)}
                          type="button"
                        >
                          <span>
                            <Icon size={16} />
                          </span>
                          {item.label}
                          {badgeFor(item.label)}
                        </button>
                      );
                    })
                : null}
            </div>
          ))}
        </nav>
        <div className="sidebar-account">
          <span className="user-avatar" aria-hidden="true">
            {user.username.charAt(0).toUpperCase()}
          </span>
          <div>
            <strong>{user.username}</strong>
            <span>{user.email || "E-mail não cadastrado"}</span>
            <small>{roleLabels[user.role]}</small>
          </div>
        </div>
        <div className="sidebar-footer">
          <span className="status-dot online" />
          Sessão ativa
          {user.support ? null : <PasskeyButton />}
          <button className="logout-button" onClick={logout}>
            Sair do sistema
          </button>
        </div>
        <GalnarCredit tone="dark" className="sidebar-credit" />
        <p className="sidebar-legal">© Primor · Uso interno</p>
        <VersionStamp tone="dark" className="sidebar-version" />
      </aside>
      <main className="main-content">
        {user.support ? (
          <div className="support-banner">
            <strong>Sessão de suporte Master ativa · {user.companyName}</strong>
            <button
              className="ghost-button"
              type="button"
              onClick={async () => {
                await requestJson("/api/master/support/end", { method: "POST" });
                window.location.reload();
              }}
            >
              Encerrar suporte e voltar à Central
            </button>
          </div>
        ) : null}
        <header className="mobile-header">
          <a className="brand" href="#resumo" onClick={() => setScreen("Resumo")}>
            <img className="brand-mark" src={brandMark} alt="" />
            <span>Primor</span>
          </a>
          <span className="mobile-user">{user.username}</span>
          {user.support ? null : <PasskeyButton label="Rosto" />}
          <button className="logout-button" onClick={logout}>
            Sair
          </button>
        </header>
        <Suspense fallback={<ScreenSkeleton />}>{render()}</Suspense>
      </main>
      <nav className="bottom-nav admin-bottom-nav" aria-label="Navegação rápida">
        {allowed
          .filter((item) => ["Resumo", "Pendências", "Rotas", "Visitas", "GPS", "Usuários"].includes(item.label))
          .slice(0, 5)
          .map((item) => {
            const Icon = item.icon;
            return (
              <button
                className={screen === item.label ? "active" : ""}
                aria-current={screen === item.label ? "page" : undefined}
                key={item.label}
                type="button"
                onClick={() => setScreen(item.label)}
              >
                <Icon size={18} />
                {item.label}
                {badgeFor(item.label)}
              </button>
            );
          })}
      </nav>
    </div>
  );
}
