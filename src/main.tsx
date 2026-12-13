import { StrictMode, Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { AlarmClock, AlertTriangle, BarChart3, CalendarDays, CheckCircle2, FileSpreadsheet, SlidersHorizontal, Database, Eye, EyeOff, FileText, LayoutDashboard, LockKeyhole, LogIn, LogOut, MapPin, Package, Plus, Route, ShieldCheck, Smartphone, Sparkles, Store, UserRound, Users, X, type LucideIcon } from "lucide-react";
import brandMark from "../design/marca/primor-tecla.svg";
import "./styles.css";
import { clearFieldPackage, readFieldPackage, saveFieldPackage, type FieldPackage } from "./field-package";
import { coreFields, formSections } from "./form-fields-model";
import { useSystemConfirm } from "./system-dialog";
import { ApiError, SESSION_EXPIRED_MESSAGE, describeApiError, errorMessage, isAuthError, isNetworkFailure, isRetryableLater, onSessionExpired, requestJson as sharedRequestJson } from "./api-client";
import { describeGps, geoFailureMessage, positionFields, readPositionResult, type GeoResult } from "./geo-position";
import { completedPdvIds, pdvIdsWithStatusToday, promoterToday, routeLoadState, routesForDay, stalePackageNotice, startBlockReason } from "./promoter-logic";
import { browserStorage, clearFinishDraft, closingPendingForVisit, closingPendingId, pruneDrafts, readFinishDraft, saveFinishDraft, type PendingItem } from "./promoter-drafts";
import { describeResend } from "./pending-sync";
import { forgetPromoter, offlinePromoterSession, rememberPromoter } from "./offline-session";
import { useOutbox } from "./use-outbox";
import { useJourneyGps } from "./use-journey-gps";
import { useBackLayer, useBeforeUnloadGuard, useRootBackGuard } from "./use-back-layer";
import { IncompleteDialog, JustificationDialog, PendingSheet } from "./promoter-dialogs";
import { InProgressBanner, StatusStrip } from "./promoter-status";
import { browserServiceWorkerHost, registerServiceWorker, warmPromoterChunks } from "./offline-shell";
import type { PhotoGate } from "./visit-checklist";
import { CoordinatesField, PdvCoordinatesCell } from "./pdv-coordinates-field";
import { parseLatLng } from "./pdv-coordinates";
import { getInstallId } from "./device-id";

const RoutesScreenDetailed = lazy(() => import("./routes-screen").then((module) => ({ default: module.RoutesScreenDetailed })));
const ChecklistScreen = lazy(() => import("./checklist-screen").then((module) => ({ default: module.ChecklistScreen })));
const FormFieldsScreen = lazy(() => import("./form-fields-screen").then((module) => ({ default: module.FormFieldsScreen })));
const VisitForms = lazy(() => import("./visit-forms").then((module) => ({ default: module.VisitForms })));
const VisitChecklist = lazy(() => import("./visit-checklist").then((module) => ({ default: module.VisitChecklist })));
const VisitPhotosPanel = lazy(() => import("./visit-photos-panel").then((module) => ({ default: module.VisitPhotosPanel })));
const MonthCard = lazy(() => import("./promoter-month-card").then((module) => ({ default: module.MonthCard })));
const VisitScorePanel = lazy(() => import("./visit-score-panel").then((module) => ({ default: module.VisitScorePanel })));
const PerformanceScreen = lazy(() => import("./performance-screen").then((module) => ({ default: module.PerformanceScreen })));
const OverdueScreen = lazy(() => import("./overdue-screen").then((module) => ({ default: module.OverdueScreen })));
const ReviewScreen = lazy(() => import("./review-screen").then((module) => ({ default: module.ReviewScreen })));
const DegustationScreen = lazy(() => import("./degustation-screen").then((module) => ({ default: module.DegustationScreen })));
const DegustationPublic = lazy(() => import("./degustation-public").then((module) => ({ default: module.DegustationPublic })));
const DeviceScreen = lazy(() => import("./device-screen").then((module) => ({ default: module.DeviceScreen })));
const GpsScreen = lazy(() => import("./gps-screen").then((module) => ({ default: module.GpsScreen })));
const ImportScreen = lazy(() => import("./import-screen").then((module) => ({ default: module.ImportScreen })));
const MasterCenter = lazy(() => import("./master-center").then((module) => ({ default: module.MasterCenter })));

type Role = "admin" | "admin_terceiro" | "supervisor" | "promotor" | "promotor_terceiro" | "diretoria";
type User = { id: string; companyId: string; companyName: string; username: string; email?: string | null; role: Role; mustChangePassword: boolean; support?: boolean };
type Summary = { visitsToday: number; inProgress: number; activePromoters: number; coverage: number };
type Screen = "Resumo" | "Visitas" | "GPS" | "Rotas" | "Usuários" | "Aparelhos" | "PDVs" | "Produtos" | "Regiões" | "Revisão" | "Checklist" | "Campos dos Formulários" | "Desempenho" | "PDVs em atraso" | "Conteúdo" | "Degustação" | "Auditoria" | "Importar planilhas";
type Region = { id: string; name: string; time_zone: string; active: number };
type Pdv = { id: string; name: string; clifor: string; address: string; city: string; state: string; active: number; pdv_class?: string; latitude?: number | null; longitude?: number | null; region_id?: string | null; region_name?: string | null };
type Product = { id: string; name: string; brand: string; sku: string; suggested_price: number | null; active: number };
type Journey = { id: string; local_date: string; time_zone: string; started_at: string; started_latitude?: number | null; started_longitude?: number | null; started_accuracy?: number | null; location_notice_accepted_at?: string | null; ended_at: string | null };
type RouteRow = FieldPackage["routes"][number];
type Visit = FieldPackage["visits"][number];

const roleLabels: Record<Role, string> = { admin: "Admin", admin_terceiro: "Admin terceiro", supervisor: "Supervisor", promotor: "Promotor", promotor_terceiro: "Promotor terceiro", diretoria: "Diretoria" };
const roleIsPromoter = (role: Role) => role === "promotor" || role === "promotor_terceiro";
const roleIsAdmin = (role: Role) => role === "admin" || role === "admin_terceiro";
const navItems: Array<{ label: Screen; icon: typeof LayoutDashboard; group: string }> = [
  { label: "Resumo", icon: LayoutDashboard, group: "Visão geral" },
  { label: "Rotas", icon: Route, group: "Operação de campo" },
  { label: "Visitas", icon: CheckCircle2, group: "Operação de campo" },
  { label: "Checklist", icon: CheckCircle2, group: "Operação de campo" },
  { label: "Campos dos Formulários", icon: SlidersHorizontal, group: "Operação de campo" },
  { label: "GPS", icon: MapPin, group: "Operação de campo" },
  { label: "Revisão", icon: AlertTriangle, group: "Operação de campo" },
  { label: "PDVs", icon: Store, group: "Cadastros" },
  { label: "Produtos", icon: Package, group: "Cadastros" },
  { label: "Regiões", icon: MapPin, group: "Cadastros" },
  { label: "Usuários", icon: Users, group: "Cadastros" },
  { label: "Aparelhos", icon: Smartphone, group: "Cadastros" },
  { label: "Desempenho", icon: BarChart3, group: "Indicadores" },
  { label: "PDVs em atraso", icon: AlarmClock, group: "Indicadores" },
  { label: "Conteúdo", icon: FileText, group: "Configuração" },
  { label: "Importar planilhas", icon: FileSpreadsheet, group: "Configuração" },
  { label: "Degustação", icon: Sparkles, group: "Indicadores" },
  { label: "Auditoria", icon: ShieldCheck, group: "Segurança" },
];

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> { return sharedRequestJson<T>(url, init); }
function today() { const date = new Date(); const year = date.getFullYear(); const month = String(date.getMonth() + 1).padStart(2, "0"); const day = String(date.getDate()).padStart(2, "0"); return `${year}-${month}-${day}`; }
function formatDate(value: string | null) { return value ? new Date(value.replace(" ", "T") + (value.length === 19 ? "Z" : "")).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—"; }
function formatCurrency(value: number | null) { return value === null ? "—" : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); }
function visitStatusLabel(status: string) { return status === "IN_PROGRESS" ? "Em andamento" : status === "COMPLETED" ? "Concluída" : status === "INCOMPLETE" ? "Incompleta" : status === "NOT_ATTENDED" ? "Não visitada" : status; }
function ScreenSkeleton() { return <section className="screen-skeleton" aria-label="Carregando conteúdo"><span className="skeleton-line title"/><div className="screen-skeleton-metrics">{Array.from({length:4},(_,index)=><span className="skeleton-block" key={index}/>)}</div><span className="skeleton-block large"/><span className="skeleton-block large"/></section>; }
function LoadingScreen() { return <main className="auth-shell"><div className="loading-card"><img className="brand-mark" src={brandMark} alt="" /><p>Carregando Primor...</p><ScreenSkeleton/></div></main>; }

function PasswordField({ label, value, onChange, autoComplete, required = true }: { label: string; value: string; onChange: (value: string) => void; autoComplete?: string; required?: boolean }) {
  const [visible, setVisible] = useState(false);
  return <label>{label}<span className="password-field auth-input-wrap"><LockKeyhole size={18} aria-hidden="true" /><input value={value} onChange={(event) => onChange(event.target.value)} type={visible ? "text" : "password"} autoComplete={autoComplete} required={required} /><button className="password-toggle" type="button" aria-label={visible ? "Ocultar senha" : "Mostrar senha"} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></label>;
}

function LoginScreen({ onAuthenticated, onMaster }: { onAuthenticated: (user: User) => void; onMaster: () => void }) {
  const [setupMode, setSetupMode] = useState(false); const [initialized, setInitialized] = useState<boolean | null>(null); const [username, setUsername] = useState(""); const [password, setPassword] = useState(""); const [companyName, setCompanyName] = useState(""); const [email, setEmail] = useState(""); const [createdCredentials, setCreatedCredentials] = useState<{ username: string; password: string; expiresInDays: number } | null>(null); const [showRecovery, setShowRecovery] = useState(false); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { requestJson<{ initialized: boolean }>("/api/setup-status").then(({ initialized: value }) => { setInitialized(value); setSetupMode(!value); }).catch(() => setError("Não foi possível conectar ao servidor.")); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setError(""); setBusy(true); try { if (setupMode) { const payload = await requestJson<{ user: User; temporaryPassword: string; expiresInDays: number }>("/api/setup", { method: "POST", body: JSON.stringify({ username, email, companyName }) }); setCreatedCredentials({ username: payload.user.username, password: payload.temporaryPassword, expiresInDays: payload.expiresInDays }); setSetupMode(false); setInitialized(true); } else { const payload = await requestJson<{ user: User }>("/api/login", { method: "POST", body: JSON.stringify({ username, password, deviceId: getInstallId(browserStorage()) ?? undefined }) }); onAuthenticated(payload.user); } } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Erro ao entrar"); } finally { setBusy(false); } }
  return <main className="auth-shell"><section className="auth-card" aria-labelledby="login-title"><div className="auth-decor" /><div className="auth-mark"><img className="brand-mark" src={brandMark} alt="" /><span>Primor</span></div><p className="eyebrow">Sistema de execução no PDV</p><h1 id="login-title">{setupMode ? "Crie o primeiro acesso" : "Entre no Primor"}</h1><p className="auth-copy">{setupMode ? "O sistema vai gerar uma senha provisória para o Admin." : "Use o nome da pessoa e a senha para acessar."}</p>{initialized === false ? <div className="auth-tabs" role="tablist" aria-label="Acesso"><button className={!setupMode ? "auth-tab active" : "auth-tab"} type="button" onClick={() => { setSetupMode(false); setError(""); }}>Entrar</button><button className={setupMode ? "auth-tab active" : "auth-tab"} type="button" onClick={() => { setSetupMode(true); setError(""); }}>Criar empresa</button></div> : null}{createdCredentials ? <div className="credential-box"><strong>Acesso criado uma única vez</strong><span>Usuário: <b>{createdCredentials.username}</b></span><code>{createdCredentials.password}</code><button className="ghost-button" type="button" onClick={() => navigator.clipboard?.writeText(createdCredentials.password)}>Copiar senha</button><small>Válida por {createdCredentials.expiresInDays} dias. Entregue ao usuário e não armazene em tela.</small></div> : null}<form onSubmit={submit}>{setupMode ? <><label>Empresa<input value={companyName} onChange={(event) => setCompanyName(event.target.value)} placeholder="Nome da empresa" required /></label><label>E-mail do Admin<input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" placeholder="admin@empresa.com" /></label></> : null}<label>Nome da pessoa<span className="auth-input-wrap"><UserRound size={18} aria-hidden="true" /><input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Ex.: Nome completo" autoComplete="username" required /></span></label>{!setupMode ? <PasswordField label="Senha" value={password} onChange={setPassword} autoComplete="current-password" /> : null}{error ? <p className="form-error" role="alert">{error}</p> : null}<button className="primary-button full-width auth-submit" type="submit" disabled={busy || initialized === null}>{busy ? "Aguarde..." : <><LogIn size={20} aria-hidden="true" />{setupMode ? "Gerar acesso" : "Entrar"}</>}</button></form>{!setupMode && initialized ? <><button className="link-button master-login-link" type="button" onClick={() => setShowRecovery(!showRecovery)}>Esqueci a senha</button>{showRecovery ? <p className="lede compact">Pe&#231;a a outro Administrador da sua Empresa para redefinir sua senha. Ele entregar&#225; um c&#243;digo tempor&#225;rio; entre com seu nome e esse c&#243;digo no campo de senha para criar uma nova senha.<br/>Mantenha pelo menos dois Administradores ativos na Empresa para evitar ficar sem acesso.</p> : null}</> : null}<p className="security-note"><ShieldCheck size={20} aria-hidden="true" /><span>Sessão protegida por cookie seguro. Nunca compartilhe sua senha.</span></p><button className="link-button master-login-link" type="button" onClick={onMaster}>Acesso interno · equipe Primor</button><footer className="auth-footer">© Primor · Sistema de execução no PDV</footer></section></main>;
}

function MasterLoginScreen({ onAuthenticated, onBack }: { onAuthenticated: (user: { id: string; username: string; email: string; mustChangePassword: boolean }) => void; onBack: () => void }) {
  const [initialized, setInitialized] = useState<boolean | null>(null); const [bootstrapAvailable, setBootstrapAvailable] = useState(false);
  const [username,setUsername] = useState(""); const [email,setEmail] = useState(""); const [password,setPassword] = useState(""); const [setupSecret,setSetupSecret] = useState(""); const [showRecovery,setShowRecovery] = useState(false); const [error,setError] = useState(""); const [busy,setBusy] = useState(false);
  useEffect(() => { requestJson<{initialized:boolean;bootstrapAvailable:boolean}>("/api/master/status").then((data) => {setInitialized(data.initialized);setBootstrapAvailable(data.bootstrapAvailable);}).catch((e) => setError(e instanceof Error ? e.message : "Falha ao verificar o acesso Master")); },[]);
  const bootstrap = initialized === false && bootstrapAvailable;
  async function submit(event: FormEvent) { event.preventDefault(); setBusy(true); setError(""); try { if (bootstrap) { await requestJson("/api/master/bootstrap",{method:"POST",body:JSON.stringify({setupSecret,username,email,password})}); setInitialized(true); setSetupSecret(""); setPassword(""); setError("Primeiro Master criado. Entre uma vez com seu nome e a senha temporaria; depois crie sua senha pessoal."); } else { const result=await requestJson<{user:{id:string;username:string;email:string;mustChangePassword:boolean}}>("/api/master/login",{method:"POST",body:JSON.stringify({username,password})}); onAuthenticated(result.user); } } catch(e) {setError(e instanceof Error ? e.message : "Nao foi possivel concluir");} finally {setBusy(false);} }
  return <main className="auth-shell"><section className="auth-card"><div className="auth-mark"><img className="brand-mark" src={brandMark} alt=""/><span>Primor</span></div><p className="eyebrow">Central interna</p><h1>{bootstrap ? "Criar primeiro Master" : "Acesso Master"}</h1><p className="auth-copy">{bootstrap ? "A chave inicial e usada uma vez para criar o primeiro Master. A senha desta etapa e temporaria; no primeiro login, crie sua senha pessoal." : "Entre na Central com seu nome e senha. Se recebeu um codigo temporario, informe-o no campo de senha."}</p><form onSubmit={submit}>{bootstrap ? <label>Chave de primeiro acesso<input type="password" value={setupSecret} onChange={e=>setSetupSecret(e.target.value)} autoComplete="off" required /></label> : null}<label>Nome<span className="auth-input-wrap"><UserRound size={18}/><input value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" required /></span></label>{bootstrap ? <label>E-mail<input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" required /></label> : null}<PasswordField label={bootstrap ? "Senha temporaria" : "Senha/codigo temporario"} value={password} onChange={setPassword} autoComplete={bootstrap ? "new-password" : "current-password"}/>{error ? <p className="form-error" role="alert">{error}</p> : null}<button className="primary-button full-width auth-submit" disabled={busy || initialized === null}>{busy ? "Aguarde..." : bootstrap ? "Criar primeiro Master" : "Entrar na Central"}</button></form>{!bootstrap && initialized !== false ? <button className="link-button master-login-link" type="button" onClick={()=>setShowRecovery(!showRecovery)}>Esqueci a senha</button> : null}{showRecovery ? <p className="lede compact">Peca a outro Master para gerar um codigo temporario. Informe seu nome e use o codigo neste campo de senha; depois o sistema pedira uma nova senha.</p> : null}{!bootstrap && initialized === false ? <p className="lede compact">O primeiro acesso Master ainda nao foi habilitado neste ambiente.</p> : null}<button className="link-button master-login-link" type="button" onClick={onBack}>Voltar ao acesso da Empresa</button></section></main>;
}

function MasterChangePasswordScreen({ username, onChanged }: { username: string; onChanged: () => void }) {
  const [password,setPassword]=useState(""); const [confirmation,setConfirmation]=useState(""); const [error,setError]=useState(""); const [busy,setBusy]=useState(false);
  async function submit(event:FormEvent){event.preventDefault();setBusy(true);setError("");try{await requestJson("/api/master/change-password",{method:"POST",body:JSON.stringify({password,confirmation})});onChanged();}catch(e){setError(e instanceof Error?e.message:"Nao foi possivel trocar a senha");}finally{setBusy(false);}}
  return <main className="auth-shell"><section className="auth-card"><div className="auth-decor"/><div className="auth-mark"><img className="brand-mark" src={brandMark} alt=""/><span>Primor</span></div><p className="eyebrow">Primeiro acesso Master</p><h1>Crie sua senha pessoal</h1><p className="auth-copy">O codigo temporario funcionou para {username}. Defina uma senha nova para abrir a Central.</p><form onSubmit={submit}><PasswordField label="Nova senha" value={password} onChange={setPassword} autoComplete="new-password"/><PasswordField label="Repita a nova senha" value={confirmation} onChange={setConfirmation} autoComplete="new-password"/>{error?<p className="form-error" role="alert">{error}</p>:null}<button className="primary-button full-width" disabled={busy}>{busy?"Aguarde...":"Salvar senha e abrir Central"}</button></form></section></main>;
}

function ChangePasswordScreen({ user, onChanged }: { user: User; onChanged: (user: User) => void }) { const [password, setPassword] = useState(""); const [confirmation, setConfirmation] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setError(""); try { const payload = await requestJson<{ user: User }>("/api/change-password", { method: "POST", body: JSON.stringify({ password, confirmation }) }); onChanged(payload.user); } catch (e) { setError(e instanceof Error ? e.message : "Erro ao trocar a senha"); } finally { setBusy(false); } } return <main className="auth-shell"><section className="auth-card"><div className="auth-decor" /><div className="auth-mark"><img className="brand-mark" src={brandMark} alt="" /><span>Primor</span></div><p className="eyebrow">Primeiro acesso</p><h1>Crie sua senha</h1><p className="auth-copy">A senha provisória funcionou. Crie uma senha pessoal para continuar.</p><form onSubmit={submit}><PasswordField label="Nova senha" value={password} onChange={setPassword} autoComplete="new-password" /><PasswordField label="Repita a nova senha" value={confirmation} onChange={setConfirmation} autoComplete="new-password" />{error ? <p className="form-error">{error}</p> : null}<button className="primary-button full-width" disabled={busy}>{busy ? "Aguarde..." : "Salvar senha"}</button></form></section></main>; }

function PanelHeading({ eyebrow, title, action, icon: Icon = LayoutDashboard }: { eyebrow?: string; title: string; action?: React.ReactNode; icon?: LucideIcon }) { return <div className="panel-heading"><div className="panel-title"><span className="page-icon"><Icon size={18} /></span><div>{eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}<h2>{title}</h2></div></div>{action}</div>; }
function EmptyState({ title, description }: { title: string; description: string }) { return <div className="empty-state"><span className="empty-icon"><Sparkles size={22} aria-hidden="true" /></span><h3>{title}</h3><p>{description}</p></div>; }
function ErrorNotice({ error }: { error: string }) { return error ? <p className="form-error" role="alert">{error}</p> : null; }

function SummaryScreen({ user, open }: { user: User; open: (screen: Screen) => void }) {
  const [summary, setSummary] = useState<Summary | null>(null); const [recentVisits, setRecentVisits] = useState<Visit[]>([]); const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  useEffect(() => { Promise.all([requestJson<Summary>(`/api/summary?date=${today()}`), requestJson<{ visits: Visit[] }>("/api/visits")]).then(([metrics, data]) => { setSummary(metrics); setRecentVisits(data.visits.slice(0, 5)); }).catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar resumo")).finally(() => setLoading(false)); }, []);
  const metrics: Array<[string, string | number, string, Screen, LucideIcon]> = [["Visitas hoje", summary?.visitsToday ?? 0, "execução", "Visitas", CalendarDays], ["Em andamento", summary?.inProgress ?? 0, "atenção", "Visitas", AlertTriangle], ["Promotores ativos", summary?.activePromoters ?? 0, "equipe", "Usuários", Users], ["Cobertura", `${summary?.coverage ?? 0}%`, "visitas concluídas", "Visitas", CheckCircle2]];
  return <><section className="page-heading"><div className="page-heading-copy"><span className="page-heading-icon"><LayoutDashboard size={22} /></span><div><p className="eyebrow">Painel de operação</p><h1>Bom dia, {user.username}.</h1><p className="lede">Acompanhe a execução nas lojas e resolva o que pede atenção.</p></div></div><button className="primary-button" type="button" onClick={() => open("Rotas")}><Plus size={18} /> Nova rota</button></section><ErrorNotice error={error} /><section className="metrics" aria-label="Resumo do dia">{metrics.map(([label, value, note, target, Icon]) => <button className="metric-card metric-card-button" key={label} type="button" onClick={() => open(target)}><span className="metric-icon"><Icon size={20} /></span><span className="metric-label">{label}</span><strong>{loading ? <span className="metric-skeleton" /> : value}</strong><small>{note}</small></button>)}</section><section className="content-grid"><article className="panel panel-wide"><PanelHeading eyebrow="Acompanhe" title="Operação hoje" action={<button className="ghost-button" type="button" onClick={() => open("Visitas")}>Ver visitas</button>} />{loading ? <div className="summary-visits-skeleton" aria-hidden="true"><span className="skeleton-line"/><span className="skeleton-line"/><span className="skeleton-line"/></div> : recentVisits.length ? <div className="table-wrap"><table><thead><tr><th>Promotor</th><th>PDV</th><th>Início</th><th>Status</th></tr></thead><tbody>{recentVisits.map((visit) => <tr key={visit.id}><td>{visit.promoter_name}</td><td>{visit.pdv_name}</td><td>{formatDate(visit.started_at)}</td><td>{visitStatusLabel(visit.status)}</td></tr>)}</tbody></table></div> : <EmptyState title="Primeiro dia pela frente" description="Cadastre PDVs, crie usuários e monte uma rota para começar." />}</article><aside className="panel"><p className="eyebrow">Ações rápidas</p><h2>Próximos passos</h2><div className="action-list"><button type="button" onClick={() => open("PDVs")}><span>01</span>Cadastrar PDV</button><button type="button" onClick={() => open("Usuários")}><span>02</span>Criar usuário</button><button type="button" onClick={() => open("Rotas")}><span>03</span>Montar uma rota</button></div></aside></section><section className="dashboard-lower-grid"><article className="panel institutional-card"><PanelHeading eyebrow="Empresa" title="Resumo institucional" icon={ShieldCheck} /><div className="institutional-content"><strong>{user.companyName}</strong><span>Conta protegida por sessão segura</span><span>Perfil ativo: {roleLabels[user.role]}</span><span>Ambiente de demonstração · use dados fictícios</span></div></article><article className="panel degustation-card"><PanelHeading eyebrow="Semana" title="Degustações" action={<button className="ghost-button" type="button" onClick={() => open("Degustação")}>Abrir tela</button>} icon={Sparkles} /><EmptyState title="Nenhuma solicitação nesta semana" description="Pedidos públicos de degustação aparecerão aqui após o primeiro envio." /></article></section></>;
}

function RegionsScreen() {
  const [rows, setRows] = useState<Region[]>([]);
  const [name, setName] = useState("");
  const [timeZone, setTimeZone] = useState("America/Sao_Paulo");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() { setRows((await requestJson<{ regions: Region[] }>("/api/regions")).regions); }
  useEffect(() => { load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar Regiões")); }, []);
  async function create(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await requestJson("/api/regions", { method: "POST", body: JSON.stringify({ name, timeZone }) });
      setName(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Erro ao criar Região"); }
    finally { setBusy(false); }
  }
  return <section className="panel data-panel"><PanelHeading eyebrow="Cadastros" title="Regiões" />
    <p className="lede compact">Cada Promotor, Supervisor e PDV pertence a uma Região. O fuso define o dia local da operação.</p>
    <form className="inline-form" onSubmit={create}>
      <label>Nome da Região<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: São Paulo capital" required /></label>
      <label>Fuso horário<select value={timeZone} onChange={(event) => setTimeZone(event.target.value)} required>
        <option value="America/Sao_Paulo">Brasília — America/Sao_Paulo</option>
        <option value="America/Manaus">Manaus — America/Manaus</option>
        <option value="America/Belem">Belém — America/Belem</option>
        <option value="America/Fortaleza">Fortaleza — America/Fortaleza</option>
        <option value="America/Recife">Recife — America/Recife</option>
        <option value="America/Rio_Branco">Rio Branco — America/Rio_Branco</option>
        <option value="America/Noronha">Fernando de Noronha — America/Noronha</option>
      </select></label>
      <button className="primary-button" disabled={busy || !name.trim()}><Plus size={17} />{busy ? "Salvando..." : "Adicionar Região"}</button>
    </form>
    <ErrorNotice error={error} />
    <div className="table-wrap"><table><thead><tr><th>Região</th><th>Fuso horário</th><th>Status</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id}><td>{row.name}</td><td>{row.time_zone}</td><td>{row.active ? "Ativa" : "Inativa"}</td></tr>)}</tbody>
    </table>{!rows.length ? <EmptyState title="Nenhuma Região" description="Cadastre uma Região antes de vincular Promotores, Supervisores e PDVs." /> : null}</div>
  </section>;
}

function UsersScreen({ user }: { user: User }) {
  const { confirm, dialog } = useSystemConfirm();
  type UserRow = { id: string; username: string; email: string | null; role: Role; region_id: string | null; region_name: string | null; active: number };
  const [rows, setRows] = useState<UserRow[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("promotor");
  const [regionId, setRegionId] = useState("");
  const [credential, setCredential] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    const [userData, regionData] = await Promise.all([
      requestJson<{ users: UserRow[] }>("/api/users"),
      requestJson<{ regions: Region[] }>("/api/regions"),
    ]);
    setRows(userData.users); setRegions(regionData.regions);
    const activeRegion = regionData.regions.find((region) => region.active);
    if (!regionId && activeRegion) setRegionId(activeRegion.id);
  }
  useEffect(() => { load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar usuários")); }, []);
  const needsRegion = role === "supervisor" || roleIsPromoter(role);
  async function create(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const data = await requestJson<{ temporaryPassword: string }>("/api/users", {
        method: "POST", body: JSON.stringify({ username: name, email, role, regionId: needsRegion ? regionId : undefined }),
      });
      setCredential(data.temporaryPassword); setName(""); setEmail(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Erro ao criar usuário"); }
    finally { setBusy(false); }
  }
  async function resetPassword(row: UserRow) {
    const accepted = await confirm({ title: `Redefinir senha: ${row.username}`, description: "A sessao atual sera encerrada e uma senha temporaria sera gerada. Entregue o codigo ao titular por um canal seguro.", confirmLabel: "Gerar codigo temporario", destructive: true });
    if (!accepted) return;
    setBusy(true); setError("");
    try {
      const result = await requestJson<{ temporaryPassword: string; expiresInDays: number }>(`/api/users/${row.id}/reset-password`, { method: "POST" });
      setCredential(`${row.username}: ${result.temporaryPassword}`);
    } catch (e) { setError(e instanceof Error ? e.message : "Erro ao redefinir a senha"); }
    finally { setBusy(false); }
  }
  async function update(id: string, changes: { active?: boolean; regionId?: string | null }) {
    setError("");
    try {
      let confirmedRouteStopIds: string[] = [];
      if (changes.regionId) {
        const impact = await requestJson<{ routeStops: Array<{ route_stop_id: string; route_date: string; pdv_name: string }> }>(`/api/users/${id}/region-impact`);
        if (impact.routeStops.length) {
          const accepted = await confirm({ title: "Confirmar mudança de Região", description: <><p>A transferência vai retirar estas paradas das Rotas de hoje e futuras:</p><ul className="system-dialog-list">{impact.routeStops.map((stop) => <li key={stop.route_stop_id}>{stop.route_date} · {stop.pdv_name}</li>)}</ul></>, confirmLabel: "Continuar" });
          if (!accepted) return;
        }
        confirmedRouteStopIds = impact.routeStops.map((stop) => stop.route_stop_id);
      }
      await requestJson(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify({ ...changes, confirmedRouteStopIds }) }); await load();
    }
    catch (e) { setError(e instanceof Error ? e.message : "Erro ao atualizar usuário"); }
  }
  return <section className="panel data-panel"><PanelHeading eyebrow="Cadastros" title="Usuários" />
    <p className="lede compact">Admin cria o acesso. A senha provisória aparece uma vez e exige troca no primeiro login.</p>
    <form className="inline-form" onSubmit={create}>
      <label>Nome da pessoa<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nome completo" required /></label>
      <label>E-mail<input value={email} onChange={(event) => setEmail(event.target.value)} type="email" placeholder="opcional" /></label>
      <label>Perfil<select value={role} onChange={(event) => setRole(event.target.value as Role)}>
        {Object.entries(roleLabels).filter(([key]) => key !== "diretoria" || user.role === "admin").map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      {needsRegion ? <label>Região<select value={regionId} onChange={(event) => setRegionId(event.target.value)} required>
        <option value="">Selecione</option>{regions.filter((region) => region.active).map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
      </select></label> : null}
      <button className="primary-button" disabled={busy || (needsRegion && !regionId)}><Plus size={17} />Criar</button>
    </form>
    <ErrorNotice error={error} />
    {credential ? <div className="credential-box compact-credential"><strong>Senha provisória — copie agora</strong><code>{credential}</code><button className="ghost-button" type="button" onClick={() => navigator.clipboard?.writeText(credential)}>Copiar</button></div> : null}
    <div className="table-wrap"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Região</th><th>Status</th><th>Ação</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id}><td>{row.username}</td><td>{row.email ?? "Não cadastrado"}</td><td><span className="status-chip">{roleLabels[row.role]}</span></td>
        <td>{row.role === "supervisor" || roleIsPromoter(row.role) ? <select value={row.region_id ?? ""} aria-label={`Região de ${row.username}`} onChange={(event) => update(row.id, { regionId: event.target.value || null })}>
          {!row.region_id ? <option value="">Selecione uma Região</option> : null}{regions.filter((region) => region.active || region.id === row.region_id).map((region) => <option key={region.id} value={region.id}>{region.name}{region.active ? "" : " (inativa)"}</option>)}
        </select> : "—"}</td>
        <td>{row.active ? "Ativo" : "Inativo"}</td><td><button className="link-button" type="button" disabled={row.id === user.id || busy} onClick={() => update(row.id, { active: !row.active })}>{row.active ? "Desativar" : "Ativar"}</button>{row.active && row.id !== user.id && row.role !== "diretoria" ? <button className="link-button" type="button" disabled={busy} onClick={() => resetPassword(row)}>Redefinir senha</button> : null}</td></tr>)}</tbody>
    </table>{!rows.length ? <EmptyState title="Nenhum usuário" description="Crie o primeiro acesso da equipe." /> : null}</div>
    {dialog}
  </section>;
}

function PdvsScreen() {
  const { confirm, dialog } = useSystemConfirm();
  const [rows, setRows] = useState<Pdv[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [form, setForm] = useState({ name: "", clifor: "", address: "", city: "", state: "", regionId: "", pdvClass: "C", coordinates: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    const [pdvData, regionData] = await Promise.all([
      requestJson<{ pdvs: Pdv[] }>("/api/pdvs"), requestJson<{ regions: Region[] }>("/api/regions"),
    ]);
    setRows(pdvData.pdvs); setRegions(regionData.regions);
    const activeRegion = regionData.regions.find((region) => region.active);
    if (!form.regionId && activeRegion) setForm((current) => ({ ...current, regionId: activeRegion.id }));
  }
  useEffect(() => { load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar PDVs")); }, []);
  async function create(event: FormEvent) {
    event.preventDefault(); setError("");
    const { coordinates, ...fields } = form;
    const parsed = parseLatLng(coordinates);
    if (parsed.kind === "error") { setError(parsed.message); return; }
    setBusy(true);
    try {
      await requestJson("/api/pdvs", { method: "POST", body: JSON.stringify(parsed.kind === "ok" ? { ...fields, latitude: parsed.latitude, longitude: parsed.longitude } : fields) });
      setForm((current) => ({ ...current, name: "", clifor: "", address: "", city: "", state: "", coordinates: "" })); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Erro ao criar PDV"); }
    finally { setBusy(false); }
  }
  async function updateRegion(id: string, regionId: string) {
    setError("");
    try {
      const impact = await requestJson<{ routeStops: Array<{ route_stop_id: string; route_date: string; promoter_name: string }> }>(`/api/pdvs/${id}/region-impact`);
      if (impact.routeStops.length) {
        const accepted = await confirm({ title: "Confirmar mudança de Região", description: <><p>A transferência vai retirar este PDV das seguintes paradas de hoje e futuras:</p><ul className="system-dialog-list">{impact.routeStops.map((stop) => <li key={stop.route_stop_id}>{stop.route_date} · {stop.promoter_name}</li>)}</ul></>, confirmLabel: "Continuar" });
        if (!accepted) return;
      }
      await requestJson(`/api/pdvs/${id}`, { method: "PATCH", body: JSON.stringify({ regionId, confirmedRouteStopIds: impact.routeStops.map((stop) => stop.route_stop_id) }) }); await load();
    }
    catch (e) { setError(e instanceof Error ? e.message : "Erro ao atualizar a Região do PDV"); }
  }
  async function updateClass(id: string, pdvClass: string) {
    setError("");
    try { await requestJson(`/api/pdvs/${id}`, { method: "PATCH", body: JSON.stringify({ pdvClass }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Erro ao atualizar a Classe do PDV"); }
  }
  async function saveCoordinates(id: string, coordinates: { latitude: number; longitude: number } | null) {
    await requestJson(`/api/pdvs/${id}`, { method: "PATCH", body: JSON.stringify(coordinates ?? { latitude: null, longitude: null }) }); await load();
  }
  async function deactivate(id: string) {
    try { await requestJson(`/api/pdvs/${id}`, { method: "DELETE" }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Erro ao desativar PDV"); }
  }
  return <section className="panel data-panel"><PanelHeading eyebrow="Cadastros" title="PDVs" />
    <form className="record-form" onSubmit={create}>
      <label>Nome<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
      <label>Código Clifor<input value={form.clifor} onChange={(event) => setForm({ ...form, clifor: event.target.value })} required /></label>
      <label>Região<select value={form.regionId} onChange={(event) => setForm({ ...form, regionId: event.target.value })} required>
        <option value="">Selecione</option>{regions.filter((region) => region.active).map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
      </select></label>
      <label>Classe<select value={form.pdvClass} onChange={(event) => setForm({ ...form, pdvClass: event.target.value })}><option value="A">A · mais importante</option><option value="B">B</option><option value="C">C · padrão</option></select></label>
      <label>Endereço<input value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></label>
      <label>Cidade<input value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} /></label>
      <label>UF<input maxLength={2} value={form.state} onChange={(event) => setForm({ ...form, state: event.target.value.toUpperCase() })} /></label>
      <CoordinatesField value={form.coordinates} onChange={(coordinates) => setForm({ ...form, coordinates })} />
      <button className="primary-button" disabled={busy || !form.regionId}><Plus size={17} />Adicionar PDV</button>
    </form>
    <ErrorNotice error={error} />
    <div className="table-wrap pdv-table"><table><thead><tr><th>PDV</th><th>Clifor</th><th>Endereço</th><th>Coordenada</th><th>Região</th><th>Classe</th><th>Status</th><th /></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id}><td data-label="PDV">{row.name}</td><td data-label="Clifor">{row.clifor}</td><td data-label="Endereço">{row.address || [row.city, row.state].filter(Boolean).join(" / ") || "—"}</td>
        <td data-label="Coordenada"><PdvCoordinatesCell name={row.name} latitude={row.latitude} longitude={row.longitude} onSave={(coordinates) => saveCoordinates(row.id, coordinates)} /></td>
        <td data-label="Região"><select value={row.region_id ?? ""} aria-label={`Região de ${row.name}`} onChange={(event) => updateRegion(row.id, event.target.value)}>
          {!row.region_id ? <option value="">Selecione uma Região</option> : null}{regions.filter((region) => region.active || region.id === row.region_id).map((region) => <option key={region.id} value={region.id}>{region.name}{region.active ? "" : " (inativa)"}</option>)}
        </select></td>
        <td data-label="Classe"><select value={row.pdv_class ?? "C"} aria-label={`Classe de ${row.name}`} onChange={(event) => updateClass(row.id, event.target.value)}><option value="A">A</option><option value="B">B</option><option value="C">C</option></select></td>
        <td data-label="Status">{row.active ? "Ativo" : "Inativo"}</td><td data-label="Ação">{row.active ? <button className="link-button" type="button" onClick={() => deactivate(row.id)}>Desativar</button> : null}</td></tr>)}</tbody>
    </table>{!rows.length ? <EmptyState title="Nenhum PDV" description="Cadastre o primeiro ponto de venda." /> : null}</div>
    {dialog}
  </section>;
}

function ProductsScreen() { const [rows, setRows] = useState<Product[]>([]); const [form, setForm] = useState({ name: "", brand: "", sku: "", suggestedPrice: "" }); const [error, setError] = useState(""); async function load() { setRows((await requestJson<{ products: Product[] }>("/api/products")).products); } useEffect(() => { load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar produtos")); }, []); async function create(event: FormEvent) { event.preventDefault(); try { await requestJson("/api/products", { method: "POST", body: JSON.stringify({ ...form, suggestedPrice: form.suggestedPrice === "" ? null : Number(form.suggestedPrice) }) }); setForm({ name: "", brand: "", sku: "", suggestedPrice: "" }); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Erro ao criar produto"); } } return <section className="panel data-panel"><PanelHeading eyebrow="Cadastros" title="Produtos" /><form className="inline-form" onSubmit={create}><label>Nome<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label><label>Marca<input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></label><label>Código do Produto<input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} required /></label><label>Preço sugerido<input type="number" min="0" step="0.01" value={form.suggestedPrice} onChange={(e) => setForm({ ...form, suggestedPrice: e.target.value })} /></label><button className="primary-button"><Plus size={17} /> Adicionar</button></form><ErrorNotice error={error} /><div className="table-wrap"><table><thead><tr><th>Produto</th><th>Marca</th><th>SKU</th><th>Preço sugerido</th><th>Status</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.name}</td><td>{row.brand || "—"}</td><td>{row.sku || "—"}</td><td>{formatCurrency(row.suggested_price)}</td><td>{row.active ? "Ativo" : "Inativo"}</td></tr>)}</tbody></table>{!rows.length ? <EmptyState title="Nenhum produto" description="Cadastre produtos para usar nas visitas." /> : null}</div></section>; }

function ProductAssignments() {
  const [pdvs, setPdvs] = useState<Pdv[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [pdvId, setPdvId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [linksLoaded, setLinksLoaded] = useState(false);

  useEffect(() => {
    Promise.all([
      requestJson<{ pdvs: Pdv[] }>("/api/pdvs"),
      requestJson<{ products: Product[] }>("/api/products"),
    ]).then(([pdvData, productData]) => {
      const activePdvs = pdvData.pdvs.filter((pdv) => pdv.active);
      setPdvs(activePdvs);
      setProducts(productData.products.filter((product) => product.active));
      if (activePdvs[0]) setPdvId(activePdvs[0].id);
    }).catch((cause) => setError(cause instanceof Error ? cause.message : "Erro ao carregar os cadastros"));
  }, []);

  useEffect(() => {
    setLinksLoaded(false);
    if (!pdvId) { setSelectedIds([]); return; }
    requestJson<{ products: Product[] }>(`/api/pdvs/${pdvId}/products`)
      .then(({ products: linked }) => { const ids = linked.map((product) => product.id); setSelectedIds(ids); setSavedCount(ids.length); setError(""); setLinksLoaded(true); })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Erro ao carregar Produtos do PDV"));
  }, [pdvId]);

  async function save() {
    if (!pdvId) return;
    setBusy(true); setError("");
    try {
      const result = await requestJson<{ linkedProducts: number }>(`/api/pdvs/${pdvId}/products`, {
        method: "PUT", body: JSON.stringify({ productIds: selectedIds }),
      });
      setSavedCount(result.linkedProducts);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Erro ao salvar Produtos do PDV"); }
    finally { setBusy(false); }
  }

  return <section className="panel data-panel"><PanelHeading eyebrow="Preparação de campo" title="Produtos por PDV" />
    <p className="lede compact">Escolha os Produtos que o Promotor deve encontrar em cada ponto de venda.</p>
    <label className="route-control-label">PDV<select value={pdvId} onChange={(event) => { setPdvId(event.target.value); setSavedCount(null); setLinksLoaded(false); }} disabled={!pdvs.length}>
      {pdvs.map((pdv) => <option key={pdv.id} value={pdv.id}>{pdv.name} · {pdv.clifor}</option>)}
    </select></label>
    <ErrorNotice error={error} />
    {products.length ? <div className="pdv-picker" aria-label="Produtos vinculados ao PDV">{products.map((product) => <label className="check-row" key={product.id}>
      <input type="checkbox" checked={selectedIds.includes(product.id)} onChange={(event) => setSelectedIds((current) => event.target.checked ? [...current, product.id] : current.filter((id) => id !== product.id))} />
      <span>{product.name}{product.brand ? ` · ${product.brand}` : ""}</span>{product.sku ? <small>{product.sku}</small> : null}
    </label>)}</div> : <EmptyState title="Cadastre Produtos primeiro" description="Depois, vincule cada Produto aos PDVs atendidos." />}
    <div className="section-actions"><button className="primary-button" type="button" onClick={() => void save()} disabled={!pdvId || !products.length || !linksLoaded || busy}><CheckCircle2 size={17} />{busy ? "Salvando..." : "Salvar Produtos do PDV"}</button>
      {savedCount !== null ? <p className="form-note" role="status">{savedCount} Produto(s) vinculado(s).</p> : null}
    </div>
    {!pdvs.length ? <EmptyState title="Cadastre um PDV primeiro" description="O vínculo de Produtos fica disponível depois do cadastro do PDV." /> : null}
  </section>;
}

function RoutesScreen() { const [promoters, setPromoters] = useState<Array<{ id: string; username: string }>>([]); const [pdvs, setPdvs] = useState<Pdv[]>([]); const [routes, setRoutes] = useState<RouteRow[]>([]); const [promoterId, setPromoterId] = useState(""); const [routeDate, setRouteDate] = useState(today()); const [selected, setSelected] = useState<string[]>([]); const [error, setError] = useState(""); async function load() { const [p, d, r] = await Promise.all([requestJson<{ promoters: Array<{ id: string; username: string }> }>("/api/promoters"), requestJson<{ pdvs: Pdv[] }>("/api/pdvs"), requestJson<{ routes: RouteRow[] }>(`/api/routes?date=${routeDate}`)]); setPromoters(p.promoters); setPdvs(d.pdvs); setRoutes(r.routes); if (!promoterId && p.promoters[0]) setPromoterId(p.promoters[0].id); } useEffect(() => { load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar rotas")); }, [routeDate]); async function create(event: FormEvent) { event.preventDefault(); try { await requestJson("/api/routes", { method: "POST", body: JSON.stringify({ promoterId, routeDate, pdvIds: selected }) }); setSelected([]); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Erro ao criar rota"); } } return <section className="panel data-panel"><PanelHeading eyebrow="Operação de campo" title="Montar rotas" /><form className="route-builder" onSubmit={create}><label>Promotor<select value={promoterId} onChange={(e) => setPromoterId(e.target.value)}>{promoters.map((p) => <option key={p.id} value={p.id}>{p.username}</option>)}</select></label><label>Data<input type="date" value={routeDate} onChange={(e) => setRouteDate(e.target.value)} required /></label><div className="pdv-picker"><strong>PDVs da rota</strong>{pdvs.filter((pdv) => pdv.active).map((pdv) => <label className="check-row" key={pdv.id}><input type="checkbox" checked={selected.includes(pdv.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, pdv.id] : selected.filter((id) => id !== pdv.id))} />{pdv.name} <small>{pdv.clifor}</small></label>)}</div><button className="primary-button" disabled={!promoterId || !selected.length}><Route size={17} /> Salvar rota</button></form><ErrorNotice error={error} /><div className="route-list"><h3>Rotas em {routeDate}</h3>{routes.length ? routes.map((row) => <div className="route-row" key={`${row.id}-${row.pdv_id}`}><span className="order-badge">{row.order_index}</span><div><strong>{row.pdv_name}</strong><small>{row.promoter_name} · {row.clifor}</small></div></div>) : <EmptyState title="Sem rota nesta data" description="Selecione um promotor e PDVs para montar a sequência." />}</div></section>; }

function VisitsScreen() {
  const [rows, setRows] = useState<Visit[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected,setSelected] = useState<Visit|null>(null);
  const [records,setRecords] = useState<FieldPackage["formRecords"]>([]);
  const [detailLoading,setDetailLoading] = useState(false);
  const [detailError,setDetailError] = useState("");
  useEffect(() => {
    let current = true;
    setLoading(true);
    requestJson<{ visits: Visit[]; hasMore: boolean }>(`/api/visits?audit=1&page=${page}&pageSize=50`)
      .then((data) => { if (current) { setRows(data.visits); setHasMore(data.hasMore); setError(""); } })
      .catch((e) => { if (current) setError(e instanceof Error ? e.message : "Erro ao carregar visitas"); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [page]);
  useEffect(() => {
    if(!selected){setRecords([]);setDetailError("");return;}
    let current=true;setDetailLoading(true);setDetailError("");
    requestJson<{records:FieldPackage["formRecords"]}>(`/api/visits/${selected.id}/form-records`)
      .then((data)=>{if(current)setRecords(data.records);})
      .catch((cause)=>{if(current)setDetailError(cause instanceof Error?cause.message:"Não foi possível carregar os registros");})
      .finally(()=>{if(current)setDetailLoading(false);});
    return()=>{current=false;};
  },[selected?.id]);
  return <section className="panel data-panel"><PanelHeading eyebrow="Operação de campo" title="Visitas" /><ErrorNotice error={error} />
    <div className="table-wrap">{loading && !rows.length ? <div className="visits-table-skeleton" aria-label="Carregando visitas"><span className="skeleton-line"/><span className="skeleton-line"/><span className="skeleton-line"/><span className="skeleton-line"/></div> : <table><thead><tr><th>Promotor</th><th>PDV</th><th>Início</th><th>Fim</th><th>Status</th><th>Caixas</th><th>Motivo</th><th>Posição final</th><th>Ações</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.promoter_name}</td><td>{row.pdv_name}<small>{row.clifor}</small></td><td>{formatDate(row.started_at)}</td><td>{formatDate(row.completed_at)}</td><td><span className={`status-chip status-${row.status.toLowerCase()}`}>{visitStatusLabel(row.status)}</span></td><td>{row.boxes_generated ?? "—"}</td><td>{row.incomplete_reason || "—"}</td><td>{row.end_latitude != null && row.end_longitude != null ? row.end_latitude.toFixed(5) + ", " + row.end_longitude.toFixed(5) + (row.end_accuracy == null ? "" : " (±" + Math.round(row.end_accuracy) + " m)") : "—"}</td><td><button className="ghost-button" type="button" onClick={() => setSelected(row)}>Detalhes</button></td></tr>)}</tbody></table>}{!loading && !rows.length ? <EmptyState title="Nenhuma visita" description="As visitas dos promotores aparecerão aqui." /> : null}</div>
    <nav className="pagination-controls" aria-label="Páginas de visitas"><button className="ghost-button" type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1 || loading}>Anterior</button><span>Página {page}</span><button className="ghost-button" type="button" onClick={() => setPage((current) => current + 1)} disabled={!hasMore || loading}>Próxima</button></nav>
    {selected?<section className="visit-detail" aria-label={`Registros da visita em ${selected.pdv_name}`}>
      <div className="visit-detail-head"><div><p className="eyebrow">Registros da visita</p><h3>{selected.pdv_name}</h3><p>{selected.promoter_name} · {formatDate(selected.started_at)}</p></div><button className="ghost-button" type="button" onClick={()=>setSelected(null)}>Fechar</button></div>
      {detailLoading?<div className="visits-table-skeleton" aria-label="Carregando registros"><span className="skeleton-line"/><span className="skeleton-line"/></div>:null}
      {detailError?<p className="form-error" role="alert">{detailError}</p>:null}
      {!detailLoading&&!detailError?(records.length?<div className="visit-detail-list">{records.map((record)=><article key={record.id}>
        <div><span className="visit-detail-kind">{formSections.find((section)=>section.kind===record.kind)?.title??record.kind}</span><strong>{record.product_name??"Produto"}</strong><small>{formatDate(record.created_at)}</small></div>
        <p>{record.kind==="validity"?`Validade ${record.expiration_date?.split("-").reverse().join("/")??"—"} · ${record.quantity} unidade(s)`:record.kind==="stockout"?(record.observation||"Ruptura registrada"):`Preço observado ${formatCurrency(record.observed_price)}${record.competitor_name?` · ${record.competitor_name}: ${formatCurrency(record.competitor_price)}`:""}`}</p>
        {record.extras.length?<dl>{record.extras.map((answer)=><div key={answer.key}><dt>{answer.label}</dt><dd>{typeof answer.value==="boolean"?(answer.value?"Sim":"Não"):String(answer.value)}</dd></div>)}</dl>:null}
      </article>)}</div>:<p className="form-note">Nenhum formulário registrado nesta Visita.</p>):null}
      <Suspense fallback={<div className="visits-table-skeleton" aria-label="Carregando nota"><span className="skeleton-line"/></div>}><VisitScorePanel visitId={selected.id}/></Suspense>
      <Suspense fallback={<div className="visits-table-skeleton" aria-label="Carregando fotos"><span className="skeleton-line"/></div>}><VisitPhotosPanel visitId={selected.id}/></Suspense>
    </section>:null}
  </section>;
}


type PromoterTab = "Rota" | "Jornada" | "Histórico" | "Perfil";
type ActionPhase = "reading" | "sending" | null;
const NO_POSITION_PREFIX = "Sem posição:";

function PromoterApp({ user, onLogout, offlineStart = false }: { user: User; onLogout: () => void; offlineStart?: boolean }) {
  const [tab, setTab] = useState<PromoterTab>("Rota");
  const [scoreVisitId, setScoreVisitId] = useState<string | null>(null);
  useEffect(() => { warmPromoterChunks([() => import("./visit-forms")]); }, []);
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [pdvs, setPdvs] = useState<FieldPackage["pdvs"]>([]);
  const [packageInfo, setPackageInfo] = useState<{ localDate: string; timeZone: string } | null>(null);
  const [fieldProducts, setFieldProducts] = useState<FieldPackage["products"]>([]);
  const [formFields,setFormFields] = useState<FieldPackage["formFields"]>(coreFields);
  const [formRecords,setFormRecords] = useState<FieldPackage["formRecords"]>([]);
  const [journey, setJourney] = useState<Journey | null>(null);
  const [journeyKnown, setJourneyKnown] = useState(false);
  const [journeyWarning, setJourneyWarning] = useState("");
  const [journeyPhase, setJourneyPhase] = useState<ActionPhase>(null);
  const [gpsConsent, setGpsConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [sessionVerified, setSessionVerified] = useState(!offlineStart);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [visitError, setVisitError] = useState("");
  const [active, setActive] = useState<Visit | null>(null);
  const [startingPdv, setStartingPdv] = useState<string | null>(null);
  const [visitPhase, setVisitPhase] = useState<ActionPhase>(null);
  const [pendingPdv, setPendingPdv] = useState<string | null>(null);
  const [showIncomplete, setShowIncomplete] = useState(false);
  const [showPending, setShowPending] = useState(false);
  const [pendingNotice, setPendingNotice] = useState("");
  const [boxes, setBoxes] = useState("0");
  const [noProducts, setNoProducts] = useState(false);
  const [allAvailable, setAllAvailable] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [cacheNotice, setCacheNotice] = useState("");
  const [persistentStorage, setPersistentStorage] = useState<boolean | null>(null);
  const outbox = useOutbox(user.id);
  const gps = useJourneyGps(journey, online);
  const { confirm, dialog } = useSystemConfirm();
  const busyRef = useRef(false);
  const actions = useRef({ resendPending: async () => {} });
  const [photoGate, setPhotoGate] = useState<PhotoGate>({ ready: false, missing: [] });

  // Voltar (Android) fecha a aba aberta e volta à central (Rota); com Visita em andamento nunca sai do app.
  useBackLayer(tab !== "Rota", () => { setTab("Rota"); });
  useRootBackGuard(Boolean(active), () => setNotice("Há uma Visita em andamento. Use Continuar ou encerre a Visita; o botão Voltar não sai do app."));
  useBeforeUnloadGuard(outbox.count > 0);

  useEffect(() => {
    const draft = active ? readFinishDraft(browserStorage(), user.id, active.id) : null;
    setBoxes(draft?.boxes || "0"); setNoProducts(draft?.noProducts ?? false); setAllAvailable(draft?.allAvailable ?? false); setVisitError("");
  }, [active?.id]);

  function applyPackage(data: FieldPackage, fromNetwork = false) {
    setRoutes(data.routes);
    setVisits(data.visits);
    setPdvs(data.pdvs ?? []);
    setPackageInfo({ localDate: data.promoter.localDate, timeZone: data.promoter.timeZone });
    setFieldProducts(data.products);
    setFormFields(data.formFields??coreFields);
    setFormRecords(data.formRecords??[]);
    const inProgress = data.visits.find((visit) => visit.status === "IN_PROGRESS") ?? null;
    setActive(inProgress);
    if (fromNetwork) pruneDrafts(browserStorage(), user.id, inProgress ? [inProgress.id] : []);
  }

  /** Consulta a Jornada aberta. Se falhar, mantém o último estado conhecido em vez de apagá-lo. */
  async function refreshJourney() {
    try {
      const current = await requestJson<{ journey: Journey | null }>("/api/journeys/current");
      setJourney(current.journey); setJourneyKnown(true); setJourneyWarning("");
    } catch (cause) {
      if (!isAuthError(cause)) setJourneyWarning("Não foi possível confirmar sua Jornada agora; mostrando o último estado conhecido.");
    }
  }

  async function load(options: { allowCache?: boolean } = {}) {
    setError("");
    try {
      const data = await requestJson<FieldPackage>("/api/field/package");
      applyPackage(data, true);
      setLoadError(""); setSessionVerified(true);
      try { await saveFieldPackage(data); setCacheNotice(""); }
      catch { setCacheNotice("Rota carregada, mas não foi possível salvá-la neste aparelho."); }
      await refreshJourney();
    } catch (cause) {
      if (options.allowCache === false || (navigator.onLine && !isNetworkFailure(cause))) throw cause;
      const cached = await readFieldPackage(user.id);
      if (!cached) throw new Error("Sem conexão e sem uma Rota salva válida para este usuário.");
      applyPackage(cached);
      setLoadError("");
      const savedAt = new Date(cached.generatedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
      setCacheNotice(`Sem resposta do servidor. Você está vendo a Rota salva em ${savedAt}. Iniciar Visitas exige conexão; registros e encerramentos ficam guardados e são enviados depois.`);
    }
  }

  /** Atualiza depois de uma gravação bem-sucedida: uma falha aqui não pode parecer falha da gravação. */
  async function refreshQuietly() {
    try { await load({ allowCache: false }); }
    catch { setNotice("Salvo no servidor, mas a tela não atualizou agora. Toque em Atualizar na Rota para conferir."); }
  }

  async function refreshNow() {
    setRefreshing(true); setNotice("");
    try { await load(); } catch (cause) { setLoadError(errorMessage(cause, "Erro ao atualizar sua Rota")); }
    finally { setRefreshing(false); }
  }

  async function resendPending() {
    const summary = await outbox.resend();
    if (!summary) return;
    const message = describeResend(summary);
    setPendingNotice(message);
    if (summary.sent > 0 || summary.already > 0) { setNotice(message); await refreshQuietly(); }
  }
  useEffect(() => { actions.current = { resendPending }; });

  useEffect(() => {
    void checkPersistentStorage();
    setLoading(true);
    load().then(() => actions.current.resendPending())
      .catch((cause) => setLoadError(errorMessage(cause, "Erro ao carregar sua Rota")))
      .finally(() => setLoading(false));
    const onlineHandler = () => {
      setOnline(true);
      load().then(() => actions.current.resendPending()).catch((cause) => setLoadError(errorMessage(cause, "Erro ao atualizar sua Rota")));
    };
    const offlineHandler = () => setOnline(false);
    window.addEventListener("online", onlineHandler);
    window.addEventListener("offline", offlineHandler);
    return () => { window.removeEventListener("online", onlineHandler); window.removeEventListener("offline", offlineHandler); };
  }, [user.id]);

  /** Nova Visita, Jornada e encerramentos usam o mesmo cadeado: um toque duplo nunca vira duas gravações. */
  async function withLock(action: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    try { await action(); } finally { busyRef.current = false; }
  }

  function noPositionNotice(result: GeoResult, doneText: string) {
    setNotice(result.ok ? "" : `${doneText} ${NO_POSITION_PREFIX} ${geoFailureMessage(result.reason)}`);
  }

  async function startJourney() {
    await withLock(async () => {
      setError(""); setNotice(""); setJourneyPhase("reading");
      try {
        const position = await readPositionResult();
        setJourneyPhase("sending");
        const data = await requestJson<{ journey: Journey }>("/api/journeys", { method: "POST", body: JSON.stringify({ locationNoticeAccepted: true, ...positionFields(position) }) });
        setJourney(data.journey); setJourneyKnown(true); setTab("Jornada");
        noPositionNotice(position, "Jornada iniciada.");
      } catch (cause) {
        setError(errorMessage(cause, "Não foi possível iniciar a Jornada"));
        if (isNetworkFailure(cause)) void refreshJourney();
      } finally { setJourneyPhase(null); }
    });
  }

  async function finishJourney() {
    if (!journey) return;
    await withLock(async () => {
      setError(""); setNotice(""); setJourneyPhase("reading");
      try {
        const position = await readPositionResult();
        setJourneyPhase("sending");
        try {
          await requestJson(`/api/journeys/${journey.id}/finish`, { method: "PATCH", body: JSON.stringify(positionFields(position)) });
        } catch (cause) {
          setError(errorMessage(cause, "Não foi possível encerrar a Jornada"));
          if (isNetworkFailure(cause) || (cause instanceof ApiError && cause.status === 404)) void refreshJourney();
          return;
        }
        setJourney(null); setGpsConsent(false);
        noPositionNotice(position, "Jornada encerrada.");
        await refreshQuietly();
      } finally { setJourneyPhase(null); }
    });
  }

  /** Devolve a mensagem de erro (para a janela de justificativa) ou null quando a Visita começou ou foi aberta a janela. */
  async function start(pdvId: string, reason = ""): Promise<string | null> {
    setError(""); setNotice("");
    if (!online) { const message = "Sem conexão: iniciar uma Visita exige internet."; setError(message); return message; }
    if (journeyKnown && !journey) { setTab("Jornada"); const message = "Inicie a Jornada antes da Visita."; setError(message); return message; }
    let outcome: string | null = null;
    await withLock(async () => {
      setStartingPdv(pdvId);
      try {
        await requestJson("/api/visits", { method: "POST", body: JSON.stringify({ pdvId, justification: reason }) });
      } catch (cause) {
        const message = errorMessage(cause, "Não foi possível iniciar a Visita");
        if (cause instanceof ApiError && cause.status === 422 && message.toLocaleLowerCase("pt-BR").includes("justificativa")) {
          if (reason) outcome = message; else setPendingPdv(pdvId);
        } else {
          outcome = message;
          setError(message);
          // Rede lenta ou 409: a Visita pode ter começado no servidor mesmo assim.
          if (isNetworkFailure(cause) || (cause instanceof ApiError && cause.status === 409)) void refreshQuietly();
        }
        return;
      } finally { setStartingPdv(null); }
      setPendingPdv(null);
      await refreshQuietly();
      setTab("Jornada");
    });
    return outcome;
  }

  function closeVisitLocally(visitId: string, status: "COMPLETED" | "INCOMPLETE", boxesGenerated: number | null) {
    const closedAt = new Date().toISOString();
    setVisits((current) => current.map((visit) => visit.id === visitId ? { ...visit, status, completed_at: closedAt, boxes_generated: boxesGenerated } : visit));
    setActive(null);
    clearFinishDraft(browserStorage(), user.id, visitId);
  }

  /** Guarda o encerramento neste aparelho quando a rede caiu ou a sessão venceu; a Visita segue aberta até o servidor confirmar. */
  function queueClosing(kind: "finish" | "incomplete", payload: Record<string, unknown>, cause: unknown): boolean {
    if (!active) return false;
    const kept = outbox.enqueue({
      id: closingPendingId(kind, active.id), kind, visitId: active.id, createdAt: new Date().toISOString(), attempts: 0, payload,
      label: `${kind === "finish" ? "Encerramento" : "Não consegui concluir"} · ${active.pdv_name}`, error: cause ? errorMessage(cause, "") : "Sem conexão",
    });
    if (!kept) { setVisitError("Não foi possível guardar o encerramento neste aparelho. Mantenha esta tela aberta e tente de novo."); return false; }
    setNotice("Encerramento guardado neste aparelho. Ele será enviado quando houver conexão e sessão.");
    return true;
  }

  // "Todos disponíveis" só vale sem Ruptura listada e sem "Não encontrei produtos" (ticket 12, item 4; ticket 09).
  const hasStockout = formRecords.some((record) => record.kind === "stockout");
  const allAvailableOn = allAvailable && !hasStockout && !noProducts;

  async function finish(event: FormEvent) {
    event.preventDefault();
    if (!active) return;
    if (!photoGate.ready) { setVisitError(`Complete as fotos e etapas da Visita antes de finalizar: ${photoGate.missing.join("; ") || "etapas pendentes"}.`); return; }
    const visit = active;
    await withLock(async () => {
      setVisitError(""); setNotice(""); setVisitPhase("reading");
      try {
        const position = await readPositionResult();
        const payload = { boxesGenerated: Number(boxes), noProductsFound: noProducts, allAvailable: allAvailableOn, ...positionFields(position) };
        if (!online) { queueClosing("finish", payload, null); return; }
        setVisitPhase("sending");
        try {
          await requestJson(`/api/visits/${visit.id}/finish`, { method: "PATCH", body: JSON.stringify(payload) });
        } catch (cause) {
          if (isRetryableLater(cause)) { queueClosing("finish", payload, cause); return; }
          setVisitError(errorMessage(cause, "Não foi possível finalizar a Visita"));
          if (cause instanceof ApiError && cause.status === 404) void refreshQuietly();
          return;
        }
        closeVisitLocally(visit.id, "COMPLETED", Number(boxes));
        noPositionNotice(position, "Visita finalizada.");
        await refreshQuietly(); setTab("Rota");
      } finally { setVisitPhase(null); }
    });
  }

  /** Devolve a mensagem de erro para a janela "Não consegui concluir" ou null quando deu certo. */
  async function submitIncomplete(reason: string): Promise<string | null> {
    if (!active) return null;
    const visit = active;
    let outcome: string | null = null;
    await withLock(async () => {
      setVisitError(""); setNotice(""); setVisitPhase("reading");
      try {
        const position = await readPositionResult();
        const payload = { reason, ...(position.ok ? { latitude: position.position.latitude, longitude: position.position.longitude } : {}) };
        if (!online) { if (queueClosing("incomplete", payload, null)) setShowIncomplete(false); return; }
        setVisitPhase("sending");
        try {
          await requestJson(`/api/visits/${visit.id}/incomplete`, { method: "PATCH", body: JSON.stringify(payload) });
        } catch (cause) {
          if (isRetryableLater(cause)) { if (queueClosing("incomplete", payload, cause)) setShowIncomplete(false); return; }
          outcome = errorMessage(cause, "Não foi possível encerrar a Visita");
          if (cause instanceof ApiError && cause.status === 404) void refreshQuietly();
          return;
        }
        closeVisitLocally(visit.id, "INCOMPLETE", null);
        setShowIncomplete(false);
        noPositionNotice(position, "Visita encerrada como incompleta.");
        await refreshQuietly(); setTab("Rota");
      } finally { setVisitPhase(null); }
    });
    return outcome;
  }

  async function checkPersistentStorage() {
    try { setPersistentStorage(navigator.storage?.persisted ? await navigator.storage.persisted() : false); }
    catch { setPersistentStorage(false); }
  }

  async function requestPersistentStorage() {
    try {
      if (!navigator.storage?.persist) { setPersistentStorage(false); setCacheNotice("Este navegador não oferece armazenamento persistente."); return; }
      const granted = await navigator.storage.persist(); setPersistentStorage(granted);
      setCacheNotice(granted ? "O navegador marcou os dados do Primor como persistentes." : "O navegador não garantiu a permanência dos dados locais.");
    } catch { setPersistentStorage(false); setCacheNotice("Não foi possível pedir armazenamento persistente neste navegador."); }
  }

  async function discardPending(item: PendingItem) {
    const accepted = await confirm({ title: "Descartar este envio?", description: `${item.label}: o servidor não o aceitou e ele não será enviado. Confira a Visita e refaça o registro se precisar.`, confirmLabel: "Descartar", destructive: true });
    if (accepted) outbox.discard(item.id);
  }

  async function requestLogout() {
    if (outbox.count > 0) {
      const accepted = await confirm({
        title: "Sair com envios pendentes?",
        description: `${outbox.count === 1 ? "1 envio ainda não chegou" : `${outbox.count} envios ainda não chegaram`} ao servidor. Eles ficam guardados neste aparelho e voltam a aparecer quando você entrar de novo; nada é apagado.`,
        confirmLabel: "Sair mesmo assim",
      });
      if (!accepted) return;
    }
    onLogout();
  }

  const timeZone = packageInfo?.timeZone;
  const today = packageInfo ? promoterToday(timeZone, packageInfo.localDate) : "";
  const todaysRoutes = routesForDay(routes, today);
  const doneIds = completedPdvIds(visits, today, timeZone);
  const incompleteIds = pdvIdsWithStatusToday(visits, "INCOMPLETE", today, timeZone);
  const pdvById = new Map(pdvs.map((pdv) => [pdv.id, pdv]));
  const routeState = routeLoadState({ loading, loadError, routeCount: todaysRoutes.length });
  const staleNotice = stalePackageNotice(packageInfo?.localDate ?? null, today);
  const startNote = active ? "" : startBlockReason({ online, activeVisitPdvName: null, journeyKnown, hasJourney: Boolean(journey) });
  const startBlocked = Boolean(active) || !online || (journeyKnown && !journey) || startingPdv !== null;
  const closingPending = active ? closingPendingForVisit(outbox.items, active.id) : undefined;
  const activeProducts = active ? fieldProducts.filter((product) => product.pdv_id === active.pdv_id) : [];
  const history = visits.filter((visit) => visit.status !== "IN_PROGRESS");
  const topError = error || (tab === "Rota" && routeState === "error" ? "" : loadError);
  const gpsDetail = describeGps(gps).detail;
  const finishLabel = visitPhase === "reading" ? "Lendo posição..." : visitPhase === "sending" ? "Enviando..." : "Finalizar Visita";

  return <div className="promoter-shell">
    <header className="promoter-header"><a className="brand" href="#rota" onClick={(event) => { event.preventDefault(); setTab("Rota"); }}><img className="brand-mark" src={brandMark} alt="" /><span>Primor</span></a>
      <div className="user-menu"><span className={`status-dot ${online ? "online" : "offline"}`} />{online ? "Online" : "Offline"}<button className="logout-button" type="button" onClick={() => void requestLogout()}><LogOut size={16} /> Sair</button></div>
    </header>
    <StatusStrip gps={gps} pendingCount={outbox.count} onOpenPending={() => { setPendingNotice(""); setShowPending(true); }} />
    <main className="promoter-main"><p className="eyebrow">{user.companyName}</p>
      <h1>{tab === "Rota" ? `Olá, ${user.username}.` : tab}</h1>
      <p className="lede">{tab === "Rota" ? "Veja seus PDVs e inicie a próxima Visita." : tab === "Jornada" ? "Registre o começo e o fim da sua atividade de campo." : tab === "Histórico" ? "Suas Visitas dos últimos 7 dias aparecem nesta lista." : "Seu acesso e estado da conexão."}</p>
      {!sessionVerified ? <p className="form-note offline-banner" role="status">Modo sem conexão: sua sessão ainda não foi conferida. Quando a conexão voltar, o app confere o acesso e atualiza a Rota.</p> : null}
      <ErrorNotice error={topError} />{notice ? <p className="form-note" role="status">{notice}</p> : null}{cacheNotice ? <p className="form-note" role="status">{cacheNotice}</p> : null}
      {tab === "Rota" ? <>
        {active ? <InProgressBanner pdvName={active.pdv_name} onContinue={() => setTab("Jornada")} /> : null}
        {staleNotice ? <p className="form-note" role="status">{staleNotice}</p> : null}
        {startNote ? <p className="form-note" role="status">{startNote}{journeyKnown && !journey ? <> <button className="link-button inline" type="button" onClick={() => setTab("Jornada")}>Ir para a Jornada</button></> : null}</p> : null}
        {journeyWarning ? <p className="form-note" role="status">{journeyWarning}</p> : null}
        {routeState === "loading" ? <div className="screen-skeleton" role="status" aria-label="Carregando sua Rota"><span className="skeleton-block large"/></div> : null}
        {routeState === "error" ? <section className="panel route-error" role="alert"><p className="eyebrow">Rota</p><h2>Não foi possível carregar sua Rota</h2><p>{loadError}</p><button className="primary-button" type="button" onClick={() => void refreshNow()} disabled={refreshing}>{refreshing ? "Tentando..." : "Tentar de novo"}</button></section> : null}
        {routeState === "ready" || routeState === "empty" ? <div className="route-toolbar"><button className="ghost-button" type="button" onClick={() => void refreshNow()} disabled={refreshing || !online}>{refreshing ? "Atualizando..." : "Atualizar Rota"}</button></div> : null}
        <Suspense fallback={null}><MonthCard online={online} refreshKey={history.length} /></Suspense>
        <section className="promoter-list">{routeState === "empty" ? <EmptyState title="Sem Rota hoje" description="Seu Admin ainda não montou uma Rota para hoje." /> : todaysRoutes.map((row) => {
          const done = doneIds.has(row.pdv_id);
          const here = active?.pdv_id === row.pdv_id;
          const retry = !done && !here && incompleteIds.has(row.pdv_id);
          const pdv = pdvById.get(row.pdv_id);
          const place = [pdv?.address, [pdv?.city, pdv?.state].filter(Boolean).join(" - ")].filter(Boolean).join(" · ");
          return <article className="route-card" key={row.pdv_id}><span className="order-badge">{row.order_index}</span><div className="route-card-body">
            <p className="eyebrow">PDV {row.clifor}</p><h3>{row.pdv_name}</h3>
            {place ? <p className="route-address"><MapPin size={14} aria-hidden="true" /> {place}</p> : null}
            {done ? <span className="status-chip status-completed">Concluída</span> : here ? <><span className="status-chip">Em andamento</span> <button className="primary-button" type="button" onClick={() => setTab("Jornada")}>Continuar</button></> : <>
              {retry ? <span className="status-chip">Incompleta hoje</span> : null}
              <button className="primary-button" type="button" disabled={startBlocked} onClick={() => void start(row.pdv_id)}>{startingPdv === row.pdv_id ? "Iniciando..." : retry ? "Tentar de novo" : "Iniciar Visita"}</button></>}
          </div></article>;
        })}</section>
      </> : null}
      {tab === "Jornada" ? <section className="panel visit-panel">
        {active ? <><PanelHeading eyebrow="Visita em andamento" title={active.pdv_name} /><p>Início: {formatDate(active.started_at)}</p>
          {journey ? <p className="form-note" role="status"><MapPin size={16} /> GPS: {gpsDetail}</p> : null}
          <section className="expected-products" aria-label="Produtos do PDV"><p className="eyebrow">Produtos vinculados</p>
            {activeProducts.length ? <ul>{activeProducts.map((product) => <li key={product.id}><strong>{product.name}</strong>{product.brand ? <span>{product.brand}</span> : null}</li>)}</ul> : <p className="form-note">Nenhum Produto vinculado a este PDV.</p>}
          </section>
          <Suspense fallback={<div className="screen-skeleton" aria-label="Carregando formulários"><span className="skeleton-block large"/></div>}><VisitForms key={active.id} visitId={active.id} userId={user.id} outbox={outbox} products={activeProducts} fields={formFields} records={formRecords} online={online} onSaved={async()=>{setNoProducts(false);await load({ allowCache: false });}} onRefresh={() => load({ allowCache: false })}/></Suspense>
          <Suspense fallback={<div className="screen-skeleton" aria-label="Carregando etapas"><span className="skeleton-block large"/></div>}><VisitChecklist key={active.id} visitId={active.id} online={online} onReadinessChange={setPhotoGate}/></Suspense>
          {closingPending ? <div className="closing-pending" role="status"><p><strong>Encerramento guardado neste aparelho.</strong> {closingPending.rejected ? closingPending.error : "Ele será enviado quando houver conexão e sessão."}</p><button className="ghost-button" type="button" onClick={() => { setPendingNotice(""); setShowPending(true); }}>Ver envios</button></div> : null}
          <form className="record-form" onSubmit={finish}><label>Caixas abertas<input type="number" min="0" step="1" inputMode="numeric" value={boxes} onChange={(event) => { setBoxes(event.target.value); saveFinishDraft(browserStorage(), user.id, active.id, { boxes: event.target.value }); }} required /></label>
            <label className="check-row"><input type="checkbox" checked={noProducts} disabled={formRecords.length>0} onChange={(event) => { setNoProducts(event.target.checked); if (event.target.checked) setAllAvailable(false); saveFinishDraft(browserStorage(), user.id, active.id, event.target.checked ? { noProducts: true, allAvailable: false } : { noProducts: false }); }} /> Não encontrei produtos</label>
            {formRecords.length>0?<p className="form-note">Já há Produtos registrados nesta Visita; mantenha essa opção desmarcada.</p>:null}
            <label className="check-row"><input type="checkbox" checked={allAvailableOn} disabled={noProducts || hasStockout} onChange={(event) => { setAllAvailable(event.target.checked); saveFinishDraft(browserStorage(), user.id, active.id, { allAvailable: event.target.checked }); }} /> Todos disponíveis (nenhum Produto em ruptura)</label>
            {hasStockout ? <p className="form-note">Há Ruptura registrada nesta Visita; "Todos disponíveis" fica desligado.</p> : !allAvailableOn && !noProducts ? <p className="form-note">Sem Ruptura listada nem "Todos disponíveis", a Disponibilidade da nota fica 0.</p> : null}
            <ErrorNotice error={visitError} />
            <button className="primary-button" type="submit" disabled={visitPhase !== null || Boolean(closingPending) || !photoGate.ready}><CheckCircle2 size={17} />{finishLabel}</button>
            {!photoGate.ready ? <p className="form-note">Complete as fotos e etapas acima para finalizar a Visita.</p> : null}
          </form>
          <button className="ghost-button" type="button" disabled={visitPhase !== null || Boolean(closingPending)} onClick={() => setShowIncomplete(true)}>Não consegui concluir</button>
        </> : journey ? <>
          <PanelHeading eyebrow="Jornada ativa" title="Você está em campo" icon={CalendarDays} />
          <div className="institutional-content"><span>Início: {formatDate(journey.started_at)}</span><span>Data local: {journey.local_date}</span><span>Fuso: {journey.time_zone}</span></div>
          <p className="form-note" role="status"><MapPin size={16} /> GPS: {gpsDetail}</p>
          {journeyWarning ? <p className="form-note" role="status">{journeyWarning}</p> : null}
          <button className="primary-button" type="button" onClick={() => void finishJourney()} disabled={!online || journeyPhase !== null}><CheckCircle2 size={17} />{journeyPhase === "reading" ? "Lendo posição..." : journeyPhase === "sending" ? "Encerrando..." : "Encerrar Jornada"}</button>
        </> : <>
          <PanelHeading eyebrow="Jornada" title="Ainda não iniciada" icon={CalendarDays} />
          {journeyWarning ? <p className="form-note" role="status">{journeyWarning}</p> : null}
          <p>Durante a Jornada, o app tenta enviar sua última posição enquanto está aberto. O navegador pode limitar esse envio quando o app fica em segundo plano; sem permissão de GPS, a Jornada continua sem posição.</p>
          <label className="check-row"><input type="checkbox" checked={gpsConsent} onChange={(event) => setGpsConsent(event.target.checked)} /> Li e entendi que o app tenta enviar minha última posição enquanto a Jornada estiver aberta.</label>
          <button className="primary-button" type="button" onClick={() => void startJourney()} disabled={!online || journeyPhase !== null || !gpsConsent}><CalendarDays size={17} />{journeyPhase === "reading" ? "Lendo posição..." : journeyPhase === "sending" ? "Iniciando..." : "Iniciar Jornada"}</button>
        </>}
      </section> : null}
      {tab === "Histórico" ? (history.length ? <section className="panel data-panel"><div className="table-wrap"><table><thead><tr><th>PDV</th><th>Data</th><th>Status</th><th>Caixas</th><th>Nota</th><th>Motivo</th></tr></thead><tbody>
        {history.map((visit) => <tr key={visit.id}><td>{visit.pdv_name}</td><td>{formatDate(visit.started_at)}</td><td>{visitStatusLabel(visit.status)}</td><td>{visit.boxes_generated ?? "—"}</td><td>{visit.status === "COMPLETED" ? <button className="link-button inline" type="button" aria-expanded={scoreVisitId === visit.id} onClick={() => setScoreVisitId(scoreVisitId === visit.id ? null : visit.id)}>{scoreVisitId === visit.id ? "Ocultar nota" : online ? "Ver nota" : "Nota ao voltar a conexão"}</button> : "Sem nota"}</td><td>{visit.incomplete_reason || "—"}</td></tr>)}
      </tbody></table></div>
      {scoreVisitId && history.some((visit) => visit.id === scoreVisitId) ? <Suspense fallback={<div className="visits-table-skeleton" aria-label="Carregando nota"><span className="skeleton-line"/></div>}><VisitScorePanel visitId={scoreVisitId} /></Suspense> : null}</section> : <section className="panel single-panel"><EmptyState title={loading ? "Carregando..." : "Nenhuma Visita nos últimos 7 dias"} description={loading ? "Buscando seu histórico." : "As Visitas que você concluir ou encerrar como incompleta aparecem aqui."} /></section>) : null}
      {tab === "Perfil" ? <section className="panel profile-panel"><h2>{user.username}</h2><p>{roleLabels[user.role]} · {user.companyName}</p>
        <p className="form-note">A Rota salva pode ser consultada sem conexão. Registros e encerramentos feitos sem conexão ficam guardados e são enviados depois.</p>
        {outbox.count > 0 ? <p className="form-note" role="status">{outbox.count} a enviar. <button className="link-button inline" type="button" onClick={() => { setPendingNotice(""); setShowPending(true); }}>Ver envios</button></p> : null}
        <p className="form-note" role="status">{persistentStorage === null ? "Verificando armazenamento do navegador..." : persistentStorage ? "Armazenamento persistente ativado." : "Armazenamento persistente não confirmado."}</p>
        <button className="primary-button" type="button" onClick={requestPersistentStorage}>Pedir armazenamento persistente</button>
      </section> : null}
    </main>
    <nav className="bottom-nav" aria-label="Área do Promotor">{(["Rota", "Jornada", "Histórico", "Perfil"] as const).map((item) => <button className={tab === item ? "active" : ""} key={item} type="button" aria-current={tab === item ? "page" : undefined} onClick={() => setTab(item)}>
      {item === "Rota" ? <Route size={18} /> : item === "Jornada" ? <CalendarDays size={18} /> : item === "Histórico" ? <FileText size={18} /> : <Users size={18} />}{item}
    </button>)}</nav>
    {pendingPdv ? <JustificationDialog online={online} onClose={() => setPendingPdv(null)} onSubmit={(reason) => start(pendingPdv, reason)} /> : null}
    {showIncomplete && active ? <IncompleteDialog initialReason={readFinishDraft(browserStorage(), user.id, active.id)?.incompleteReason ?? ""} onDraft={(reason) => { saveFinishDraft(browserStorage(), user.id, active.id, { incompleteReason: reason }); }} onClose={() => setShowIncomplete(false)} onSubmit={submitIncomplete} /> : null}
    {showPending ? <PendingSheet items={outbox.items} resending={outbox.resending} online={online} notice={pendingNotice} onResend={() => void resendPending()} onDiscard={(item) => void discardPending(item)} onClose={() => setShowPending(false)} /> : null}
    {dialog}
  </div>;
}


function AdminApp({ user, onLogout }: { user: User; onLogout: () => void }) { const allowed = user.role === "diretoria" ? navItems.filter((item) => ["Resumo", "Desempenho", "PDVs em atraso", "Auditoria"].includes(item.label)) : user.role === "supervisor" ? navItems.filter((item) => ["Resumo", "Visitas", "Revisão", "Desempenho", "PDVs em atraso"].includes(item.label)) : navItems.filter((item) => item.label !== "GPS" || roleIsAdmin(user.role)); const [screen, setScreen] = useState<Screen>(user.role === "supervisor" ? "Revisão" : "Resumo"); const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ "Visão geral": true, "Operação de campo": true, Cadastros: true, Indicadores: true, Configuração: false, Segurança: false }); const groups = useMemo(() => [...new Set(allowed.map((item) => item.group))], [allowed]); function render() { if (screen === "Resumo") return user.role === "diretoria" || user.role === "supervisor" ? <section className="panel single-panel"><EmptyState title={user.role === "diretoria" ? "Painel agregado em preparação" : "Resumo regional em preparação"} description={user.role === "diretoria" ? "A visão da Diretoria será exibida quando os dados agregados por Empresa e Região estiverem disponíveis." : "O resumo da Região será exibido quando os indicadores regionais estiverem disponíveis."} /></section> : <SummaryScreen user={user} open={setScreen} />; if (screen === "Usuários") return <UsersScreen user={user} />; if (screen === "Aparelhos" && roleIsAdmin(user.role)) return <DeviceScreen />; if (screen === "PDVs") return <PdvsScreen />; if (screen === "Regiões") return <RegionsScreen />; if (screen === "Produtos") return <><ProductsScreen /><ProductAssignments /></>; if (screen === "Rotas") return <RoutesScreenDetailed />; if (screen === "Importar planilhas" && roleIsAdmin(user.role)) return <ImportScreen />; if (screen === "Checklist") return <ChecklistScreen />; if (screen === "Campos dos Formulários") return <FormFieldsScreen />; if (screen === "Desempenho") return <PerformanceScreen aggregateOnly={user.role === "diretoria"} />; if (screen === "PDVs em atraso") return <OverdueScreen aggregateOnly={user.role === "diretoria"} canEdit={roleIsAdmin(user.role)} />; if (screen === "Revisão") return <ReviewScreen />; if (screen === "Degustação") return <DegustationScreen companyId={user.companyId} canDecide={roleIsAdmin(user.role)} />; if (screen === "Visitas") return <VisitsScreen />; if (screen === "GPS" && roleIsAdmin(user.role)) return <GpsScreen />; return <section className="panel single-panel"><EmptyState title={`${screen} em preparação`} description="Esta área já está protegida por perfil e aparecerá na navegação quando a regra de negócio for implementada." /></section>; } return <div className="app-layout"><aside className="sidebar"><div className="sidebar-head"><a className="brand" href="#resumo" onClick={() => setScreen("Resumo")}><img className="brand-mark" src={brandMark} alt="" /><span>Primor</span></a><p className="sidebar-system">Sistema de execução no PDV</p></div><div className="company-switch"><span>Empresa</span><strong>{user.companyName}</strong><small>{roleLabels[user.role]}</small></div><nav aria-label="Navegação principal">{groups.map((group) => <div className="nav-group" key={group}><button className="nav-group-title" type="button" onClick={() => setOpenGroups({ ...openGroups, [group]: !openGroups[group] })}>{group}<span>{openGroups[group] ? "−" : "+"}</span></button>{openGroups[group] ? allowed.filter((item) => item.group === group).map((item) => { const Icon = item.icon; return <button className={screen === item.label ? "nav-item active" : "nav-item"} key={item.label} onClick={() => setScreen(item.label)} type="button"><span><Icon size={16} /></span>{item.label}</button>; }) : null}</div>)}</nav><div className="sidebar-account"><span className="user-avatar" aria-hidden="true">{user.username.charAt(0).toUpperCase()}</span><div><strong>{user.username}</strong><span>{user.email || "E-mail não cadastrado"}</span><small>{roleLabels[user.role]}</small></div></div><div className="sidebar-footer"><span className="status-dot online" />Sessão ativa<button className="logout-button" onClick={onLogout}>Sair do sistema</button></div><p className="sidebar-legal">© Primor · Uso interno</p></aside><main className="main-content">{user.support ? <div className="support-banner"><strong>Sessão de suporte Master ativa · {user.companyName}</strong><button className="ghost-button" type="button" onClick={async()=>{await requestJson("/api/master/support/end",{method:"POST"});window.location.reload();}}>Encerrar suporte e voltar à Central</button></div> : null}<header className="mobile-header"><a className="brand" href="#resumo" onClick={() => setScreen("Resumo")}><img className="brand-mark" src={brandMark} alt="" /><span>Primor</span></a><span className="mobile-user">{user.username}</span><button className="logout-button" onClick={onLogout}>Sair</button></header><Suspense fallback={<ScreenSkeleton/>}>{render()}</Suspense></main><nav className="bottom-nav admin-bottom-nav" aria-label="Navegação rápida">{allowed.filter((item) => ["Resumo", "Rotas", "Visitas", "GPS", "Usuários"].includes(item.label)).slice(0, 4).map((item) => { const Icon = item.icon; return <button className={screen === item.label ? "active" : ""} key={item.label} type="button" onClick={() => setScreen(item.label)}><Icon size={18} />{item.label}</button>; })}</nav></div>; }

function App() {
  const [auth,setAuth]=useState<{status:"loading"|"login"|"password"|"app"|"master-password"|"master";user?:User;master?:{id:string;username:string;email:string;mustChangePassword?:boolean};offlineStart?:boolean}>({status:"loading"});
  const [masterMode,setMasterMode]=useState(false);
  const [sessionNotice,setSessionNotice]=useState("");
  const enterApp=(user:User)=>{if(roleIsPromoter(user.role))rememberPromoter(browserStorage(),user);setSessionNotice("");setAuth({status:user.mustChangePassword?"password":"app",user});};
  useEffect(()=>{requestJson<{user:User}>("/api/me").then(({user})=>{if(roleIsPromoter(user.role))rememberPromoter(browserStorage(),user);setAuth({status:user.mustChangePassword?"password":"app",user});}).catch(async(cause)=>{
    if(isNetworkFailure(cause)){
      // Abertura a frio sem rede: um Promotor que já entrou antes vê a Rota salva; os demais precisam de conexão para entrar.
      const offlineUser=await offlinePromoterSession(browserStorage(),async(id)=>Boolean(await readFieldPackage(id)));
      if(offlineUser){setAuth({status:"app",user:offlineUser,offlineStart:true});return;}
      setSessionNotice("Sem conexão. Conecte-se à internet para entrar.");setAuth({status:"login"});return;
    }
    try{const result=await requestJson<{user:{id:string;username:string;email:string;mustChangePassword:boolean}}>("/api/master/me");setAuth({status:result.user.mustChangePassword?"master-password":"master",master:result.user});}catch{setAuth({status:"login"});}});},[]);
  // Sessão vencida no meio do uso: volta ao login. O que o Promotor digitou continua guardado no aparelho.
  useEffect(()=>{
    if(auth.status!=="app"&&auth.status!=="password")return;
    const promoter=auth.user?roleIsPromoter(auth.user.role):false;
    return onSessionExpired(()=>{setSessionNotice(promoter?SESSION_EXPIRED_MESSAGE:"Sua sessão expirou. Entre de novo para continuar.");setAuth({status:"login"});});
  },[auth.status,auth.user?.role]);
  async function logout(){
    const leaving=auth.user;
    try{await requestJson("/api/logout",{method:"POST"});await requestJson("/api/master/logout",{method:"POST"});}catch{/* Clear local view even if server is unavailable. */}
    finally{
      if(leaving&&roleIsPromoter(leaving.role)){forgetPromoter(browserStorage());clearFieldPackage(leaving.id).catch(()=>undefined);}
      setMasterMode(false);setSessionNotice("");setAuth({status:"login"});
    }
  }
  if(auth.status==="loading")return <LoadingScreen/>;
  if(auth.status==="login")return <>{sessionNotice?<p className="session-banner" role="alert">{sessionNotice}</p>:null}{masterMode?<MasterLoginScreen onBack={()=>setMasterMode(false)} onAuthenticated={user=>setAuth({status:user.mustChangePassword?"master-password":"master",master:user})}/>:<LoginScreen onMaster={()=>setMasterMode(true)} onAuthenticated={enterApp}/>}</>;
  if(auth.status==="master-password")return <MasterChangePasswordScreen username={auth.master!.username} onChanged={()=>setAuth({status:"master",master:{...auth.master!,mustChangePassword:false}})}/>;
  if(auth.status==="master")return <Suspense fallback={<ScreenSkeleton/>}><MasterCenter id={auth.master!.id} username={auth.master!.username} onLogout={()=>{void logout();}}/></Suspense>;
  if(auth.status==="password")return <ChangePasswordScreen user={auth.user!} onChanged={enterApp}/>;
  return roleIsPromoter(auth.user!.role)?<PromoterApp user={auth.user!} offlineStart={auth.offlineStart} onLogout={()=>{void logout();}}/>:<AdminApp user={auth.user!} onLogout={()=>{void logout();}}/>;
}

function Root() {
  const match = window.location.pathname.match(/^\/solicitar-degustacao\/([0-9a-f-]{36})(\/minhas)?\/?$/i);
  return match ? <Suspense fallback={<LoadingScreen/>}><DegustationPublic companyId={match[1]} history={Boolean(match[2])}/></Suspense> : <App/>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><Root /></StrictMode>);
void registerServiceWorker(browserServiceWorkerHost());
