import { StrictMode, Suspense, lazy, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { AlertTriangle, BarChart3, CalendarDays, CheckCircle2, SlidersHorizontal, Database, Eye, EyeOff, FileText, LayoutDashboard, LockKeyhole, LogIn, LogOut, MapPin, Package, Plus, Route, ShieldCheck, Sparkles, Store, UserRound, Users, X, type LucideIcon } from "lucide-react";
import brandMark from "../design/marca/primor-tecla.svg";
import "./styles.css";
import { readFieldPackage, saveFieldPackage, type FieldPackage } from "./field-package";
import { coreFields, formSections } from "./form-fields-model";
import type { MapSelection } from "./gps-map";
import { useSystemConfirm } from "./system-dialog";
import { describeApiError, requestJson as sharedRequestJson } from "./api-client";
import type { PhotoGate } from "./visit-checklist";

const RoutesScreenDetailed = lazy(() => import("./routes-screen").then((module) => ({ default: module.RoutesScreenDetailed })));
const ChecklistScreen = lazy(() => import("./checklist-screen").then((module) => ({ default: module.ChecklistScreen })));
const FormFieldsScreen = lazy(() => import("./form-fields-screen").then((module) => ({ default: module.FormFieldsScreen })));
const VisitForms = lazy(() => import("./visit-forms").then((module) => ({ default: module.VisitForms })));
const VisitChecklist = lazy(() => import("./visit-checklist").then((module) => ({ default: module.VisitChecklist })));
const VisitPhotosPanel = lazy(() => import("./visit-photos-panel").then((module) => ({ default: module.VisitPhotosPanel })));
const PerformanceScreen = lazy(() => import("./performance-screen").then((module) => ({ default: module.PerformanceScreen })));
const ReviewScreen = lazy(() => import("./review-screen").then((module) => ({ default: module.ReviewScreen })));
const DegustationScreen = lazy(() => import("./degustation-screen").then((module) => ({ default: module.DegustationScreen })));
const DegustationPublic = lazy(() => import("./degustation-public").then((module) => ({ default: module.DegustationPublic })));
const GpsMap = lazy(() => import("./gps-map").then((module) => ({ default: module.GpsMap })));
const MasterCenter = lazy(() => import("./master-center").then((module) => ({ default: module.MasterCenter })));

type Role = "admin" | "admin_terceiro" | "supervisor" | "promotor" | "promotor_terceiro" | "diretoria";
type User = { id: string; companyId: string; companyName: string; username: string; email?: string | null; role: Role; mustChangePassword: boolean; support?: boolean };
type Summary = { visitsToday: number; inProgress: number; activePromoters: number; coverage: number };
type Screen = "Resumo" | "Visitas" | "GPS" | "Rotas" | "Usuários" | "PDVs" | "Produtos" | "Regiões" | "Revisão" | "Checklist" | "Campos dos Formulários" | "Desempenho" | "Conteúdo" | "Degustação" | "Auditoria";
type Region = { id: string; name: string; time_zone: string; active: number };
type Pdv = { id: string; name: string; clifor: string; address: string; city: string; state: string; active: number; region_id?: string | null; region_name?: string | null };
type Product = { id: string; name: string; brand: string; sku: string; suggested_price: number | null; active: number };
type Journey = { id: string; local_date: string; time_zone: string; started_at: string; started_latitude?: number | null; started_longitude?: number | null; started_accuracy?: number | null; location_notice_accepted_at?: string | null; ended_at: string | null };
type LiveLocation = { user_id: string; username: string; latitude: number; longitude: number; accuracy: number | null; received_at: string; journey_started_at: string };
type GpsHistoryLocation = { id: string; user_id: string; username: string; event: string; captured_at: string; latitude: number; longitude: number; accuracy: number | null };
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
  { label: "Desempenho", icon: BarChart3, group: "Indicadores" },
  { label: "Conteúdo", icon: FileText, group: "Configuração" },
  { label: "Degustação", icon: Sparkles, group: "Indicadores" },
  { label: "Auditoria", icon: ShieldCheck, group: "Segurança" },
];

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> { return sharedRequestJson<T>(url, init); }
function readCurrentPosition(): Promise<{ latitude: number; longitude: number; accuracy: number } | undefined> {
  if (!navigator.geolocation) return Promise.resolve(undefined);
  return new Promise((resolve) => navigator.geolocation.getCurrentPosition(
    (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy }),
    () => resolve(undefined),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 12_000 },
  ));
}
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
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setError(""); setBusy(true); try { if (setupMode) { const payload = await requestJson<{ user: User; temporaryPassword: string; expiresInDays: number }>("/api/setup", { method: "POST", body: JSON.stringify({ username, email, companyName }) }); setCreatedCredentials({ username: payload.user.username, password: payload.temporaryPassword, expiresInDays: payload.expiresInDays }); setSetupMode(false); setInitialized(true); } else { const payload = await requestJson<{ user: User }>("/api/login", { method: "POST", body: JSON.stringify({ username, password }) }); onAuthenticated(payload.user); } } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Erro ao entrar"); } finally { setBusy(false); } }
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
  const [form, setForm] = useState({ name: "", clifor: "", address: "", city: "", state: "", regionId: "" });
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
    event.preventDefault(); setBusy(true); setError("");
    try {
      await requestJson("/api/pdvs", { method: "POST", body: JSON.stringify(form) });
      setForm((current) => ({ ...current, name: "", clifor: "", address: "", city: "", state: "" })); await load();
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
      <label>Endereço<input value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></label>
      <label>Cidade<input value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} /></label>
      <label>UF<input maxLength={2} value={form.state} onChange={(event) => setForm({ ...form, state: event.target.value.toUpperCase() })} /></label>
      <button className="primary-button" disabled={busy || !form.regionId}><Plus size={17} />Adicionar PDV</button>
    </form>
    <ErrorNotice error={error} />
    <div className="table-wrap"><table><thead><tr><th>PDV</th><th>Clifor</th><th>Endereço</th><th>Região</th><th>Status</th><th /></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id}><td>{row.name}</td><td>{row.clifor}</td><td>{row.address || [row.city, row.state].filter(Boolean).join(" / ") || "—"}</td>
        <td><select value={row.region_id ?? ""} aria-label={`Região de ${row.name}`} onChange={(event) => updateRegion(row.id, event.target.value)}>
          {!row.region_id ? <option value="">Selecione uma Região</option> : null}{regions.filter((region) => region.active || region.id === row.region_id).map((region) => <option key={region.id} value={region.id}>{region.name}{region.active ? "" : " (inativa)"}</option>)}
        </select></td>
        <td>{row.active ? "Ativo" : "Inativo"}</td><td>{row.active ? <button className="link-button" type="button" onClick={() => deactivate(row.id)}>Desativar</button> : null}</td></tr>)}</tbody>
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
      <Suspense fallback={<div className="visits-table-skeleton" aria-label="Carregando fotos"><span className="skeleton-line"/></div>}><VisitPhotosPanel visitId={selected.id}/></Suspense>
    </section>:null}
  </section>;
}


function GpsScreen() {
  const [view, setView] = useState<"Ao vivo" | "Histórico">("Ao vivo");
  const [selectedLocation,setSelectedLocation] = useState<MapSelection|null>(null);
  const [liveRows, setLiveRows] = useState<LiveLocation[]>([]);
  const [historyRows, setHistoryRows] = useState<GpsHistoryLocation[]>([]);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");

  async function loadLive(audit = false) {
    const data = await requestJson<{ locations: LiveLocation[] }>("/api/gps/live" + (audit ? "?audit=1" : ""));
    setLiveRows(data.locations); setUpdatedAt(new Date().toISOString()); setError("");
  }
  async function loadHistory(audit = false) {
    const data = await requestJson<{ locations: GpsHistoryLocation[] }>("/api/gps/history" + (audit ? "?audit=1" : ""));
    setHistoryRows(data.locations); setUpdatedAt(new Date().toISOString()); setError("");
  }
  useEffect(() => {
    if (view === "Histórico") {
      loadHistory(true).catch((cause) => setError(cause instanceof Error ? cause.message : "Erro ao carregar posições"));
      return;
    }
    loadLive(true).catch((cause) => setError(cause instanceof Error ? cause.message : "Erro ao carregar posições"));
    const timer = window.setInterval(() => loadLive().catch((cause) => setError(cause instanceof Error ? cause.message : "Erro ao atualizar posições")), 15000);
    return () => window.clearInterval(timer);
  }, [view]);
  const refresh = () => (view === "Ao vivo" ? loadLive(true) : loadHistory(true))
    .catch((cause) => setError(cause instanceof Error ? cause.message : "Erro ao atualizar posições"));
  const freshness = (value: string) => Date.now() - new Date(value.replace(" ", "T") + (value.includes("Z") ? "" : "Z")).getTime() <= 120000;

  return <section className="panel data-panel">
    <PanelHeading eyebrow="Operação de campo" title="Monitoramento GPS" action={<button className="ghost-button" type="button" onClick={() => void refresh()}>Atualizar</button>} />
    <div className="auth-tabs gps-tabs" role="tablist" aria-label="Posições GPS">{(["Ao vivo", "Histórico"] as const).map((item) =>
      <button className={view === item ? "auth-tab active" : "auth-tab"} type="button" role="tab" aria-selected={view === item} key={item} onClick={() => setView(item)}>{item}</button>)}</div>
    {view === "Ao vivo" ? <>
      <p className="lede compact">Última posição recebida de cada Jornada aberta. O PWA tenta atualizar a cada 30 segundos; o navegador pode limitar a localização em segundo plano.</p>
      <p className="form-note">Consulta registrada. Atualizada em: {updatedAt ? formatDate(updatedAt) : "—"}. Posições com mais de 2 minutos ficam desatualizadas.</p>
      <div className="table-wrap"><table><thead><tr><th>Promotor</th><th>Posição</th><th>Precisão</th><th>Recebida</th><th>Status</th><th>Mapa</th></tr></thead><tbody>
        {liveRows.map((row) => <tr key={row.user_id}><td>{row.username}</td><td>{row.latitude.toFixed(5)}, {row.longitude.toFixed(5)}</td><td>{row.accuracy == null ? "—" : `±${Math.round(row.accuracy)} m`}</td><td>{formatDate(row.received_at)}</td><td><span className={`status-chip ${freshness(row.received_at) ? "status-completed" : "status-incomplete"}`}>{freshness(row.received_at) ? "Atual" : "Desatualizada"}</span></td><td><button className="ghost-button" type="button" onClick={()=>setSelectedLocation({name:row.username,latitude:row.latitude,longitude:row.longitude,capturedAt:row.received_at})}>Ver mapa</button></td></tr>)}
      </tbody></table>{!liveRows.length ? <EmptyState title="Nenhum Promotor enviando localização" description="A posição aparece quando uma Jornada está aberta e o navegador consegue obtê-la." /> : null}</div>
    </> : <>
      <p className="lede compact">Inícios e encerramentos de Jornada registrados, até 100 posições recentes.</p>
      <p className="form-note">Consulta registrada na Auditoria. Última consulta: {updatedAt ? formatDate(updatedAt) : "—"}.</p>
      <div className="table-wrap"><table><thead><tr><th>Promotor</th><th>Evento</th><th>Data e hora</th><th>Posição</th><th>Precisão</th><th>Mapa</th></tr></thead><tbody>
        {historyRows.map((row) => <tr key={row.id}><td>{row.username}</td><td>{row.event}</td><td>{formatDate(row.captured_at)}</td><td>{row.latitude.toFixed(5)}, {row.longitude.toFixed(5)}</td><td>{row.accuracy == null ? "—" : `±${Math.round(row.accuracy)} m`}</td><td><button className="ghost-button" type="button" onClick={()=>setSelectedLocation({name:row.username,latitude:row.latitude,longitude:row.longitude,capturedAt:row.captured_at})}>Ver mapa</button></td></tr>)}
      </tbody></table>{!historyRows.length ? <EmptyState title="Nenhuma posição registrada" description="Inícios e finais de Jornada aparecerão aqui quando houver coordenadas." /> : null}</div>
    </>}
    {selectedLocation?<Suspense fallback={<div className="screen-skeleton" aria-label="Carregando mapa"><span className="skeleton-block large"/></div>}><GpsMap selection={selectedLocation} onClose={()=>setSelectedLocation(null)}/></Suspense>:null}
    <ErrorNotice error={error} />
  </section>;
}

function PromoterApp({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [tab, setTab] = useState<"Rota" | "Jornada" | "Histórico" | "Perfil">("Rota");
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [fieldProducts, setFieldProducts] = useState<FieldPackage["products"]>([]);
  const [formFields,setFormFields] = useState<FieldPackage["formFields"]>(coreFields);
  const [formRecords,setFormRecords] = useState<FieldPackage["formRecords"]>([]);
  const [journey, setJourney] = useState<Journey | null>(null);
  const [journeyBusy, setJourneyBusy] = useState(false);
  const [gpsConsent, setGpsConsent] = useState(false);
  const [gpsStatus, setGpsStatus] = useState("Jornada fechada");
  const [error, setError] = useState("");
  const [active, setActive] = useState<Visit | null>(null);
  const [pendingPdv, setPendingPdv] = useState<string | null>(null);
  const [justification, setJustification] = useState("");
  const [incompleteReason, setIncompleteReason] = useState("");
  const [showIncomplete, setShowIncomplete] = useState(false);
  const [boxes, setBoxes] = useState("0");
  const [noProducts, setNoProducts] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [cacheNotice, setCacheNotice] = useState("");
  const [persistentStorage, setPersistentStorage] = useState<boolean | null>(null);
  const [photoGate, setPhotoGate] = useState<PhotoGate>({ ready: false, missing: [] });

  useEffect(() => { setBoxes("0"); setNoProducts(false); }, [active?.id]);

  function applyPackage(data: FieldPackage) {
    setRoutes(data.routes.filter((route) => route.route_date === data.promoter.localDate));
    setVisits(data.visits);
    setFieldProducts(data.products);
    setFormFields(data.formFields??coreFields);
    setFormRecords(data.formRecords??[]);
    setActive(data.visits.find((visit) => visit.status === "IN_PROGRESS") ?? null);
  }

  async function load() {
    setError("");
    try {
      const data = await requestJson<FieldPackage>("/api/field/package");
      applyPackage(data);
      try { await saveFieldPackage(data); setCacheNotice(""); }
      catch { setCacheNotice("Rota carregada, mas não foi possível salvá-la neste aparelho."); }
      try {
        const current = await requestJson<{ journey: Journey | null }>("/api/journeys/current");
        setJourney(current.journey);
      } catch { setJourney(null); }
    } catch (cause) {
      if (navigator.onLine && !(cause instanceof TypeError)) throw cause;
      const cached = await readFieldPackage(user.id);
      if (!cached) throw new Error("Sem conexão e sem uma Rota salva válida para este usuário.");
      applyPackage(cached);
      const savedAt = new Date(cached.generatedAt).toLocaleString("pt-BR");
      setCacheNotice(`Sem resposta do servidor. Rota salva em ${savedAt}; iniciar e finalizar Visitas ainda exige conexão.`);
    }
  }

  useEffect(() => {
    void checkPersistentStorage();
    load().catch((cause) => setError(cause instanceof Error ? cause.message : "Erro ao carregar sua Rota"));
    const onlineHandler = () => { setOnline(true); load().catch((cause) => setError(cause instanceof Error ? cause.message : "Erro ao atualizar sua Rota")); };
    const offlineHandler = () => { setOnline(false); load().catch((cause) => setError(cause instanceof Error ? cause.message : "Erro ao abrir a Rota salva")); };
    window.addEventListener("online", onlineHandler);
    window.addEventListener("offline", offlineHandler);
    return () => { window.removeEventListener("online", onlineHandler); window.removeEventListener("offline", offlineHandler); };
  }, [user.id]);

  useEffect(() => {
    if (!journey) { setGpsStatus("Jornada fechada"); return; }
    if (!journey.location_notice_accepted_at) { setGpsStatus("Aviso de localização não confirmado"); return; }
    if (!online) { setGpsStatus("Sem conexão; posição não atualizada"); return; }
    if (!navigator.geolocation) { setGpsStatus("GPS indisponível neste navegador"); return; }
    let timerId: number | undefined;
    let capturing = false;
    const capturePosition = () => {
      if (capturing) return;
      capturing = true;
      setGpsStatus("Lendo posição");
      navigator.geolocation.getCurrentPosition((position) => {
        setGpsStatus("Enviando posição");
        requestJson("/api/journeys/location", { method: "POST", body: JSON.stringify({
          journeyId: journey.id, latitude: position.coords.latitude,
          longitude: position.coords.longitude, accuracy: position.coords.accuracy,
        }) }).then(() => setGpsStatus("Posição atualizada"))
          .catch(() => setGpsStatus("Falha ao enviar posição"))
          .finally(() => { capturing = false; });
      }, () => {
        capturing = false;
        setGpsStatus("Sem acesso ao GPS; confira a permissão do navegador");
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 12_000 });
    };
    setGpsStatus("Aguardando posição; o navegador pode limitar o GPS em segundo plano");
    capturePosition();
    timerId = window.setInterval(capturePosition, 30_000);
    return () => { if (timerId !== undefined) window.clearInterval(timerId); };
  }, [journey?.id, online]);

  async function startJourney() {
    setJourneyBusy(true); setError("");
    try {
      const position = await readCurrentPosition();
      const data = await requestJson<{ journey: Journey }>("/api/journeys", { method: "POST", body: JSON.stringify({ locationNoticeAccepted: true, ...(position ?? {}) }) });
      setJourney(data.journey); setTab("Jornada");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível iniciar a Jornada"); }
    finally { setJourneyBusy(false); }
  }

  async function finishJourney() {
    if (!journey) return;
    setJourneyBusy(true); setError("");
    try {
      const position = await readCurrentPosition();
      await requestJson(`/api/journeys/${journey.id}/finish`, { method: "PATCH", body: JSON.stringify(position ?? {}) });
      setJourney(null); setGpsConsent(false); setGpsStatus("Jornada encerrada"); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível encerrar a Jornada"); }
    finally { setJourneyBusy(false); }
  }

  async function start(pdvId: string, reason = "") {
    setError("");
    if (!online) { setError("Conecte-se à internet para iniciar uma Visita."); return; }
    if (!journey) { setError("Inicie a Jornada antes da Visita."); setTab("Jornada"); return; }
    try {
      await requestJson("/api/visits", { method: "POST", body: JSON.stringify({ pdvId, justification: reason }) });
      setPendingPdv(null); setJustification(""); await load(); setTab("Jornada");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Não foi possível iniciar a Visita";
      if (message.toLocaleLowerCase("pt-BR").includes("justificativa")) setPendingPdv(pdvId);
      else setError(message);
    }
  }

  async function finish(event: FormEvent) {
    event.preventDefault();
    if (!active) return;
    if (!online) { setError("Conecte-se à internet para finalizar a Visita."); return; }
    try {
      const position = await readCurrentPosition();
      await requestJson(`/api/visits/${active.id}/finish`, { method: "PATCH", body: JSON.stringify({ boxesGenerated: Number(boxes), noProductsFound: noProducts, ...(position ?? {}) }) });
      await load(); setTab("Rota");
    } catch (cause) { setError(describeApiError(cause, "Não foi possível finalizar a Visita")); }
  }

  async function finishIncomplete(event: FormEvent) {
    event.preventDefault();
    if (!active) return;
    try {
      await requestJson(`/api/visits/${active.id}/incomplete`, { method: "PATCH", body: JSON.stringify({ reason: incompleteReason }) });
      setShowIncomplete(false); setIncompleteReason(""); await load(); setTab("Rota");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível encerrar a Visita"); }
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

  const doneIds = new Set(visits.filter((visit) => visit.status === "COMPLETED").map((visit) => visit.pdv_id));
  const activeProducts = active ? fieldProducts.filter((product) => product.pdv_id === active.pdv_id) : [];
  return <div className="promoter-shell">
    <header className="promoter-header"><a className="brand" href="#rota"><img className="brand-mark" src={brandMark} alt="" /><span>Primor</span></a>
      <div className="user-menu"><span className={`status-dot ${online ? "online" : "offline"}`} />{online ? "Online" : "Offline"}<button className="logout-button" onClick={onLogout}><LogOut size={16} /> Sair</button></div>
    </header>
    <main className="promoter-main"><p className="eyebrow">{user.companyName}</p>
      <h1>{tab === "Rota" ? `Olá, ${user.username}.` : tab}</h1>
      <p className="lede">{tab === "Rota" ? "Veja seus PDVs e inicie a próxima Visita." : tab === "Jornada" ? "Registre o começo e o fim da sua atividade de campo." : tab === "Histórico" ? "Suas Visitas concluídas aparecem nesta lista." : "Seu acesso e estado da conexão."}</p>
      <ErrorNotice error={error} />{cacheNotice ? <p className="form-note" role="status">{cacheNotice}</p> : null}
      {tab === "Rota" ? <>
        {!journey ? <p className="form-note">Inicie a Jornada antes de abrir uma Visita.</p> : null}
        <section className="promoter-list">{routes.length ? routes.map((row) => {
          const done = doneIds.has(row.pdv_id);
          return <article className="route-card" key={row.pdv_id}><span className="order-badge">{row.order_index}</span><div className="route-card-body">
            <p className="eyebrow">PDV {row.clifor}</p><h3>{row.pdv_name}</h3><p>{row.pdv_name}</p>
            {done ? <span className="status-chip status-completed">Concluída</span> : <button className="primary-button" type="button" disabled={Boolean(active) || !online || !journey} onClick={() => start(row.pdv_id)}>Iniciar Visita</button>}
          </div></article>;
        }) : <EmptyState title="Sem Rota hoje" description="Seu Admin ainda não montou uma Rota para hoje." />}</section>
      </> : null}
      {tab === "Jornada" ? <section className="panel visit-panel">
        {active ? <><PanelHeading eyebrow="Visita em andamento" title={active.pdv_name} /><p>Início: {formatDate(active.started_at)}</p>
          {journey ? <p className="form-note" role="status"><MapPin size={16} /> GPS: {gpsStatus}. O PWA tenta atualizar a posição durante a Jornada.</p> : null}
          <section className="expected-products" aria-label="Produtos do PDV"><p className="eyebrow">Produtos vinculados</p>
            {activeProducts.length ? <ul>{activeProducts.map((product) => <li key={product.id}><strong>{product.name}</strong>{product.brand ? <span>{product.brand}</span> : null}</li>)}</ul> : <p className="form-note">Nenhum Produto vinculado a este PDV.</p>}
          </section>
          <Suspense fallback={<div className="screen-skeleton" aria-label="Carregando formulários"><span className="skeleton-block large"/></div>}><VisitForms key={active.id} visitId={active.id} products={activeProducts} fields={formFields} records={formRecords} online={online} onSaved={async()=>{setNoProducts(false);await load();}}/></Suspense>
          <Suspense fallback={<div className="screen-skeleton" aria-label="Carregando etapas"><span className="skeleton-block large"/></div>}><VisitChecklist key={active.id} visitId={active.id} online={online} onReadinessChange={setPhotoGate}/></Suspense>
          <form className="record-form" onSubmit={finish}><label>Caixas abertas<input type="number" min="0" step="1" value={boxes} onChange={(event) => setBoxes(event.target.value)} required /></label>
            <label className="check-row"><input type="checkbox" checked={noProducts} disabled={formRecords.length>0} onChange={(event) => setNoProducts(event.target.checked)} /> Não encontrei produtos</label>
            {formRecords.length>0?<p className="form-note">Já há Produtos registrados nesta Visita; mantenha essa opção desmarcada.</p>:null}
            <button className="primary-button" type="submit" disabled={!online || !photoGate.ready}><CheckCircle2 size={17} /> Finalizar Visita</button>
            {!photoGate.ready ? <p className="form-note">Complete as fotos e etapas acima para finalizar a Visita.</p> : null}
          </form>
          <button className="ghost-button" type="button" onClick={() => setShowIncomplete(true)}>Não consegui concluir</button>
        </> : journey ? <>
          <PanelHeading eyebrow="Jornada ativa" title="Você está em campo" icon={CalendarDays} />
          <div className="institutional-content"><span>Início: {formatDate(journey.started_at)}</span><span>Data local: {journey.local_date}</span><span>Fuso: {journey.time_zone}</span></div>
          <p className="form-note" role="status"><MapPin size={16} /> GPS: {gpsStatus}. O navegador pode limitar a localização em segundo plano.</p>
          <button className="primary-button" type="button" onClick={() => void finishJourney()} disabled={!online || journeyBusy}><CheckCircle2 size={17} />{journeyBusy ? "Encerrando..." : "Encerrar Jornada"}</button>
        </> : <>
          <PanelHeading eyebrow="Jornada" title="Ainda não iniciada" icon={CalendarDays} />
          <p>Durante a Jornada, o app tenta enviar sua última posição enquanto está aberto. O navegador pode limitar esse envio quando o app fica em segundo plano; sem permissão de GPS, a Jornada continua sem posição.</p>
          <label className="check-row"><input type="checkbox" checked={gpsConsent} onChange={(event) => setGpsConsent(event.target.checked)} /> Li e entendi que o app tenta enviar minha última posição enquanto a Jornada estiver aberta.</label>
          <button className="primary-button" type="button" onClick={() => void startJourney()} disabled={!online || journeyBusy || !gpsConsent}><CalendarDays size={17} />{journeyBusy ? "Iniciando..." : "Iniciar Jornada"}</button>
        </>}
      </section> : null}
      {tab === "Histórico" ? <section className="panel data-panel"><div className="table-wrap"><table><thead><tr><th>PDV</th><th>Data</th><th>Status</th><th>Caixas</th><th>Motivo</th></tr></thead><tbody>
        {visits.filter((visit) => visit.status !== "IN_PROGRESS").map((visit) => <tr key={visit.id}><td>{visit.pdv_name}</td><td>{formatDate(visit.started_at)}</td><td>{visitStatusLabel(visit.status)}</td><td>{visit.boxes_generated ?? "—"}</td><td>{visit.incomplete_reason || "—"}</td></tr>)}
      </tbody></table></div></section> : null}
      {tab === "Perfil" ? <section className="panel profile-panel"><h2>{user.username}</h2><p>{roleLabels[user.role]} · {user.companyName}</p>
        <p className="form-note">A Rota salva pode ser consultada sem conexão. Registrar Visitas ainda exige internet.</p>
        <p className="form-note" role="status">{persistentStorage === null ? "Verificando armazenamento do navegador..." : persistentStorage ? "Armazenamento persistente ativado." : "Armazenamento persistente não confirmado."}</p>
        <button className="primary-button" type="button" onClick={requestPersistentStorage}>Pedir armazenamento persistente</button>
      </section> : null}
    </main>
    <nav className="bottom-nav" aria-label="Área do Promotor">{(["Rota", "Jornada", "Histórico", "Perfil"] as const).map((item) => <button className={tab === item ? "active" : ""} key={item} type="button" onClick={() => setTab(item)}>
      {item === "Rota" ? <Route size={18} /> : item === "Jornada" ? <CalendarDays size={18} /> : item === "Histórico" ? <FileText size={18} /> : <Users size={18} />}{item}
    </button>)}</nav>
    {pendingPdv ? <div className="modal-backdrop"><section className="modal-card"><button className="modal-close" onClick={() => setPendingPdv(null)}><X size={18} /></button>
      <p className="eyebrow">Quebra de sequência</p><h2>Explique antes de iniciar</h2><p>O sistema identificou que este não é o próximo PDV esperado. Informe o motivo para continuar.</p>
      <textarea value={justification} onChange={(event) => setJustification(event.target.value)} minLength={10} maxLength={500} placeholder="Mínimo de 10 caracteres" />
      <button className="primary-button full-width" disabled={!online || justification.trim().length < 10} onClick={() => start(pendingPdv, justification)}>Continuar Visita</button>
    </section></div> : null}
    {showIncomplete && active ? <div className="modal-backdrop"><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="incomplete-title">
      <button className="modal-close" type="button" aria-label="Fechar" onClick={() => setShowIncomplete(false)}><X size={18} /></button>
      <p className="eyebrow">Encerrar Visita</p><h2 id="incomplete-title">O que impediu a conclusão?</h2>
      <form className="record-form" onSubmit={finishIncomplete}><label>Motivo<textarea value={incompleteReason} onChange={(event) => setIncompleteReason(event.target.value)} minLength={1} maxLength={500} required /></label>
        <button className="primary-button" type="submit" disabled={!online || !incompleteReason.trim()}>Encerrar como incompleta</button>
      </form>
    </section></div> : null}
  </div>;
}
function AdminApp({ user, onLogout }: { user: User; onLogout: () => void }) { const allowed = user.role === "diretoria" ? navItems.filter((item) => ["Resumo", "Desempenho", "Auditoria"].includes(item.label)) : user.role === "supervisor" ? navItems.filter((item) => ["Resumo", "Visitas", "Revisão", "Desempenho"].includes(item.label)) : navItems.filter((item) => item.label !== "GPS" || roleIsAdmin(user.role)); const [screen, setScreen] = useState<Screen>(user.role === "supervisor" ? "Revisão" : "Resumo"); const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ "Visão geral": true, "Operação de campo": true, Cadastros: true, Indicadores: true, Configuração: false, Segurança: false }); const groups = useMemo(() => [...new Set(allowed.map((item) => item.group))], [allowed]); function render() { if (screen === "Resumo") return user.role === "diretoria" || user.role === "supervisor" ? <section className="panel single-panel"><EmptyState title={user.role === "diretoria" ? "Painel agregado em preparação" : "Resumo regional em preparação"} description={user.role === "diretoria" ? "A visão da Diretoria será exibida quando os dados agregados por Empresa e Região estiverem disponíveis." : "O resumo da Região será exibido quando os indicadores regionais estiverem disponíveis."} /></section> : <SummaryScreen user={user} open={setScreen} />; if (screen === "Usuários") return <UsersScreen user={user} />; if (screen === "PDVs") return <PdvsScreen />; if (screen === "Regiões") return <RegionsScreen />; if (screen === "Produtos") return <><ProductsScreen /><ProductAssignments /></>; if (screen === "Rotas") return <RoutesScreenDetailed />; if (screen === "Checklist") return <ChecklistScreen />; if (screen === "Campos dos Formulários") return <FormFieldsScreen />; if (screen === "Desempenho") return <PerformanceScreen aggregateOnly={user.role === "diretoria"} />; if (screen === "Revisão") return <ReviewScreen />; if (screen === "Degustação") return <DegustationScreen companyId={user.companyId} canDecide={roleIsAdmin(user.role)} />; if (screen === "Visitas") return <VisitsScreen />; if (screen === "GPS" && roleIsAdmin(user.role)) return <GpsScreen />; return <section className="panel single-panel"><EmptyState title={`${screen} em preparação`} description="Esta área já está protegida por perfil e aparecerá na navegação quando a regra de negócio for implementada." /></section>; } return <div className="app-layout"><aside className="sidebar"><a className="brand" href="#resumo" onClick={() => setScreen("Resumo")}><img className="brand-mark" src={brandMark} alt="" /><span>Primor</span></a><p className="sidebar-system">Sistema de execução no PDV</p><div className="company-switch"><span>Empresa</span><strong>{user.companyName}</strong><small>{roleLabels[user.role]}</small></div><nav aria-label="Navegação principal">{groups.map((group) => <div className="nav-group" key={group}><button className="nav-group-title" type="button" onClick={() => setOpenGroups({ ...openGroups, [group]: !openGroups[group] })}>{group}<span>{openGroups[group] ? "−" : "+"}</span></button>{openGroups[group] ? allowed.filter((item) => item.group === group).map((item) => { const Icon = item.icon; return <button className={screen === item.label ? "nav-item active" : "nav-item"} key={item.label} onClick={() => setScreen(item.label)} type="button"><span><Icon size={16} /></span>{item.label}</button>; }) : null}</div>)}</nav><div className="sidebar-account"><span className="user-avatar" aria-hidden="true">{user.username.charAt(0).toUpperCase()}</span><div><strong>{user.username}</strong><span>{user.email || "E-mail não cadastrado"}</span><small>{roleLabels[user.role]}</small></div></div><div className="sidebar-footer"><span className="status-dot online" />Sessão ativa<button className="logout-button" onClick={onLogout}>Sair do sistema</button></div><p className="sidebar-legal">© Primor · Uso interno</p></aside><main className="main-content">{user.support ? <div className="support-banner"><strong>Sessão de suporte Master ativa · {user.companyName}</strong><button className="ghost-button" type="button" onClick={async()=>{await requestJson("/api/master/support/end",{method:"POST"});window.location.reload();}}>Encerrar suporte e voltar à Central</button></div> : null}<header className="mobile-header"><a className="brand" href="#resumo" onClick={() => setScreen("Resumo")}><img className="brand-mark" src={brandMark} alt="" /><span>Primor</span></a><span className="mobile-user">{user.username}</span><button className="logout-button" onClick={onLogout}>Sair</button></header><Suspense fallback={<ScreenSkeleton/>}>{render()}</Suspense></main><nav className="bottom-nav admin-bottom-nav" aria-label="Navegação rápida">{allowed.filter((item) => ["Resumo", "Rotas", "Visitas", "GPS", "Usuários"].includes(item.label)).slice(0, 4).map((item) => { const Icon = item.icon; return <button className={screen === item.label ? "active" : ""} key={item.label} type="button" onClick={() => setScreen(item.label)}><Icon size={18} />{item.label}</button>; })}</nav></div>; }

function App() {
  const [auth,setAuth]=useState<{status:"loading"|"login"|"password"|"app"|"master-password"|"master";user?:User;master?:{id:string;username:string;email:string;mustChangePassword?:boolean}}>({status:"loading"});
  const [masterMode,setMasterMode]=useState(false);
  useEffect(()=>{requestJson<{user:User}>("/api/me").then(({user})=>setAuth({status:user.mustChangePassword?"password":"app",user})).catch(async()=>{try{const result=await requestJson<{user:{id:string;username:string;email:string;mustChangePassword:boolean}}>("/api/master/me");setAuth({status:result.user.mustChangePassword?"master-password":"master",master:result.user});}catch{setAuth({status:"login"});}});},[]);
  async function logout(){try{await requestJson("/api/logout",{method:"POST"});await requestJson("/api/master/logout",{method:"POST"});}catch{/* Clear local view even if server is unavailable. */}finally{setMasterMode(false);setAuth({status:"login"});}}
  if(auth.status==="loading")return <LoadingScreen/>;
  if(auth.status==="login")return masterMode?<MasterLoginScreen onBack={()=>setMasterMode(false)} onAuthenticated={user=>setAuth({status:user.mustChangePassword?"master-password":"master",master:user})}/>:<LoginScreen onMaster={()=>setMasterMode(true)} onAuthenticated={user=>setAuth({status:user.mustChangePassword?"password":"app",user})}/>;
  if(auth.status==="master-password")return <MasterChangePasswordScreen username={auth.master!.username} onChanged={()=>setAuth({status:"master",master:{...auth.master!,mustChangePassword:false}})}/>;
  if(auth.status==="master")return <Suspense fallback={<ScreenSkeleton/>}><MasterCenter id={auth.master!.id} username={auth.master!.username} onLogout={()=>{void logout();}}/></Suspense>;
  if(auth.status==="password")return <ChangePasswordScreen user={auth.user!} onChanged={user=>setAuth({status:"app",user})}/>;
  return roleIsPromoter(auth.user!.role)?<PromoterApp user={auth.user!} onLogout={()=>{void logout();}}/>:<AdminApp user={auth.user!} onLogout={()=>{void logout();}}/>;
}
function Root() {
  const match = window.location.pathname.match(/^\/solicitar-degustacao\/([0-9a-f-]{36})(\/minhas)?\/?$/i);
  return match ? <Suspense fallback={<LoadingScreen/>}><DegustationPublic companyId={match[1]} history={Boolean(match[2])}/></Suspense> : <App/>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><Root /></StrictMode>);
