import { StrictMode, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { AlertTriangle, BarChart3, CalendarDays, CheckCircle2, Database, Eye, EyeOff, FileText, LayoutDashboard, LockKeyhole, LogIn, LogOut, MapPin, Package, Plus, Route, ShieldCheck, Sparkles, Store, UserRound, Users, X, type LucideIcon } from "lucide-react";
import brandMark from "../design/marca/primor-tecla.svg";
import "./styles.css";
import { RoutesScreenDetailed } from "./routes-screen";

type Role = "admin" | "admin_terceiro" | "supervisor" | "promotor" | "promotor_terceiro" | "diretoria";
type User = { id: string; companyId: string; companyName: string; username: string; email?: string | null; role: Role; mustChangePassword: boolean };
type Summary = { visitsToday: number; pendingReview: number; activePromoters: number; coverage: number };
type Screen = "Resumo" | "Visitas" | "GPS" | "Rotas" | "Usuários" | "PDVs" | "Produtos" | "Revisão" | "Desempenho" | "Conteúdo" | "Degustação" | "Auditoria";
type Pdv = { id: string; name: string; clifor: string; address: string; city: string; state: string; active: number };
type Product = { id: string; name: string; brand: string; sku: string; suggested_price: number | null; active: number };
type RouteRow = { id: string; route_date: string; promoter_id: string; promoter_name: string; pdv_id: string; pdv_name: string; clifor: string; order_index: number };
type Visit = { id: string; status: string; started_at: string; completed_at: string | null; promoter_name: string; pdv_name: string; clifor: string; boxes_generated: number | null; sequence_justification: string | null; end_latitude?: number | null; end_longitude?: number | null; end_accuracy?: number | null };
type Journey = { id: string; started_at: string; started_latitude: number | null; started_longitude: number | null; started_accuracy: number | null };

const roleLabels: Record<Role, string> = { admin: "Admin", admin_terceiro: "Admin terceiro", supervisor: "Supervisor", promotor: "Promotor", promotor_terceiro: "Promotor terceiro", diretoria: "Diretoria" };
const roleIsPromoter = (role: Role) => role === "promotor" || role === "promotor_terceiro";
const roleIsAdmin = (role: Role) => role === "admin" || role === "admin_terceiro";
const navItems: Array<{ label: Screen; icon: typeof LayoutDashboard; group: string }> = [
  { label: "Resumo", icon: LayoutDashboard, group: "Visão geral" },
  { label: "Rotas", icon: Route, group: "Operação de campo" },
  { label: "Visitas", icon: CheckCircle2, group: "Operação de campo" },
  { label: "GPS", icon: MapPin, group: "Operação de campo" },
  { label: "Revisão", icon: AlertTriangle, group: "Operação de campo" },
  { label: "PDVs", icon: Store, group: "Cadastros" },
  { label: "Produtos", icon: Package, group: "Cadastros" },
  { label: "Usuários", icon: Users, group: "Cadastros" },
  { label: "Desempenho", icon: BarChart3, group: "Indicadores" },
  { label: "Conteúdo", icon: FileText, group: "Configuração" },
  { label: "Degustação", icon: Sparkles, group: "Indicadores" },
  { label: "Auditoria", icon: ShieldCheck, group: "Segurança" },
];

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const payload = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Não foi possível concluir a operação");
  return payload;
}

function readCurrentPosition(): Promise<{ latitude: number; longitude: number; accuracy: number } | null> {
  if (!navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => navigator.geolocation.getCurrentPosition(
    (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy }),
    () => resolve(null),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 },
  ));
}
function today() { return new Date().toISOString().slice(0, 10); }
function formatDate(value: string | null) { return value ? new Date(value.replace(" ", "T") + (value.length === 19 ? "Z" : "")).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—"; }
function LoadingScreen() { return <main className="auth-shell"><div className="loading-card"><img className="brand-mark" src={brandMark} alt="" /><p>Carregando Primor...</p></div></main>; }

function PasswordField({ label, value, onChange, autoComplete, required = true }: { label: string; value: string; onChange: (value: string) => void; autoComplete?: string; required?: boolean }) {
  const [visible, setVisible] = useState(false);
  return <label>{label}<span className="password-field auth-input-wrap"><LockKeyhole size={18} aria-hidden="true" /><input value={value} onChange={(event) => onChange(event.target.value)} type={visible ? "text" : "password"} autoComplete={autoComplete} required={required} /><button className="password-toggle" type="button" aria-label={visible ? "Ocultar senha" : "Mostrar senha"} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></label>;
}

function LoginScreen({ onAuthenticated }: { onAuthenticated: (user: User) => void }) {
  const [setupMode, setSetupMode] = useState(false); const [initialized, setInitialized] = useState<boolean | null>(null); const [username, setUsername] = useState(""); const [password, setPassword] = useState(""); const [companyName, setCompanyName] = useState(""); const [email, setEmail] = useState(""); const [createdCredentials, setCreatedCredentials] = useState<{ username: string; password: string; expiresInDays: number } | null>(null); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { requestJson<{ initialized: boolean }>("/api/setup-status").then(({ initialized: value }) => { setInitialized(value); setSetupMode(!value); }).catch(() => setError("Não foi possível conectar ao servidor.")); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setError(""); setBusy(true); try { if (setupMode) { const payload = await requestJson<{ user: User; temporaryPassword: string; expiresInDays: number }>("/api/setup", { method: "POST", body: JSON.stringify({ username, email, companyName }) }); setCreatedCredentials({ username: payload.user.username, password: payload.temporaryPassword, expiresInDays: payload.expiresInDays }); setSetupMode(false); setInitialized(true); } else { const payload = await requestJson<{ user: User }>("/api/login", { method: "POST", body: JSON.stringify({ username, password }) }); onAuthenticated(payload.user); } } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Erro ao entrar"); } finally { setBusy(false); } }
  return <main className="auth-shell"><section className="auth-card" aria-labelledby="login-title"><div className="auth-decor" /><div className="auth-mark"><img className="brand-mark" src={brandMark} alt="" /><span>Primor</span></div><p className="eyebrow">Sistema de execução no PDV</p><h1 id="login-title">{setupMode ? "Crie o primeiro acesso" : "Entre no Primor"}</h1><p className="auth-copy">{setupMode ? "O sistema vai gerar uma senha provisória para o Admin." : "Use o nome da pessoa e a senha para acessar."}</p>{initialized === false ? <div className="auth-tabs" role="tablist" aria-label="Acesso"><button className={!setupMode ? "auth-tab active" : "auth-tab"} type="button" onClick={() => { setSetupMode(false); setError(""); }}>Entrar</button><button className={setupMode ? "auth-tab active" : "auth-tab"} type="button" onClick={() => { setSetupMode(true); setError(""); }}>Criar empresa</button></div> : null}{createdCredentials ? <div className="credential-box"><strong>Acesso criado uma única vez</strong><span>Usuário: <b>{createdCredentials.username}</b></span><code>{createdCredentials.password}</code><button className="ghost-button" type="button" onClick={() => navigator.clipboard?.writeText(createdCredentials.password)}>Copiar senha</button><small>Válida por {createdCredentials.expiresInDays} dias. Entregue ao usuário e não armazene em tela.</small></div> : null}<form onSubmit={submit}>{setupMode ? <><label>Empresa<input value={companyName} onChange={(event) => setCompanyName(event.target.value)} placeholder="Nome da empresa" required /></label><label>E-mail do Admin<input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" placeholder="admin@empresa.com" /></label></> : null}<label>Nome da pessoa<span className="auth-input-wrap"><UserRound size={18} aria-hidden="true" /><input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Ex.: Nome completo" autoComplete="username" required /></span></label>{!setupMode ? <PasswordField label="Senha" value={password} onChange={setPassword} autoComplete="current-password" /> : null}{error ? <p className="form-error" role="alert">{error}</p> : null}<button className="primary-button full-width auth-submit" type="submit" disabled={busy || initialized === null}>{busy ? "Aguarde..." : <><LogIn size={20} aria-hidden="true" />{setupMode ? "Gerar acesso" : "Entrar"}</>}</button></form><p className="security-note"><ShieldCheck size={20} aria-hidden="true" /><span>Sessão protegida por cookie seguro. Nunca compartilhe sua senha.</span></p><footer className="auth-footer">© Primor · Sistema de execução no PDV</footer></section></main>;
}

function ChangePasswordScreen({ user, onChanged }: { user: User; onChanged: (user: User) => void }) { const [password, setPassword] = useState(""); const [confirmation, setConfirmation] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setError(""); try { const payload = await requestJson<{ user: User }>("/api/change-password", { method: "POST", body: JSON.stringify({ password, confirmation }) }); onChanged(payload.user); } catch (e) { setError(e instanceof Error ? e.message : "Erro ao trocar a senha"); } finally { setBusy(false); } } return <main className="auth-shell"><section className="auth-card"><div className="auth-decor" /><div className="auth-mark"><img className="brand-mark" src={brandMark} alt="" /><span>Primor</span></div><p className="eyebrow">Primeiro acesso</p><h1>Crie sua senha</h1><p className="auth-copy">A senha provisória funcionou. Crie uma senha pessoal para continuar.</p><form onSubmit={submit}><PasswordField label="Nova senha" value={password} onChange={setPassword} autoComplete="new-password" /><PasswordField label="Repita a nova senha" value={confirmation} onChange={setConfirmation} autoComplete="new-password" />{error ? <p className="form-error">{error}</p> : null}<button className="primary-button full-width" disabled={busy}>{busy ? "Aguarde..." : "Salvar senha"}</button></form></section></main>; }

function PanelHeading({ eyebrow, title, action, icon: Icon = LayoutDashboard }: { eyebrow?: string; title: string; action?: React.ReactNode; icon?: LucideIcon }) { return <div className="panel-heading"><div className="panel-title"><span className="page-icon"><Icon size={18} /></span><div>{eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}<h2>{title}</h2></div></div>{action}</div>; }
function EmptyState({ title, description }: { title: string; description: string }) { return <div className="empty-state"><span className="empty-icon"><Sparkles size={22} aria-hidden="true" /></span><h3>{title}</h3><p>{description}</p></div>; }
function ErrorNotice({ error }: { error: string }) { return error ? <p className="form-error" role="alert">{error}</p> : null; }

function SummaryScreen({ user, open }: { user: User; open: (screen: Screen) => void }) {
  const [summary, setSummary] = useState<Summary | null>(null); const [error, setError] = useState("");
  useEffect(() => { requestJson<Summary>("/api/summary").then(setSummary).catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar resumo")); }, []);
  const metrics: Array<[string, string | number, string, Screen, LucideIcon]> = [["Visitas hoje", summary?.visitsToday ?? 0, "execução", "Visitas", CalendarDays], ["Em andamento", summary?.pendingReview ?? 0, "atenção", "Visitas", AlertTriangle], ["Promotores ativos", summary?.activePromoters ?? 0, "equipe", "Usuários", Users], ["Cobertura", `${summary?.coverage ?? 0}%`, "visitas concluídas", "Visitas", CheckCircle2]];
  return <><section className="page-heading"><div className="page-heading-copy"><span className="page-heading-icon"><LayoutDashboard size={22} /></span><div><p className="eyebrow">Painel de operação</p><h1>Bom dia, {user.username}.</h1><p className="lede">Acompanhe a execução nas lojas e resolva o que pede atenção.</p></div></div><button className="primary-button" type="button" onClick={() => open("Rotas")}><Plus size={18} /> Nova rota</button></section><ErrorNotice error={error} /><section className="metrics" aria-label="Resumo do dia">{metrics.map(([label, value, note, target, Icon]) => <button className="metric-card metric-card-button" key={label} type="button" onClick={() => open(target)}><span className="metric-icon"><Icon size={20} /></span><span className="metric-label">{label}</span><strong>{value}</strong><small>{note}</small></button>)}</section><section className="content-grid"><article className="panel panel-wide"><PanelHeading eyebrow="Acompanhe" title="Operação hoje" action={<button className="ghost-button" type="button" onClick={() => open("Visitas")}>Ver visitas</button>} /><EmptyState title={summary?.visitsToday ? "Visitas registradas" : "Primeiro dia pela frente"} description={summary?.visitsToday ? "Abra Visitas para acompanhar cada execução." : "Cadastre PDVs, crie usuários e monte uma rota para começar."} /></article><aside className="panel"><p className="eyebrow">Ações rápidas</p><h2>Próximos passos</h2><div className="action-list"><button type="button" onClick={() => open("PDVs")}><span>01</span>Cadastrar PDV</button><button type="button" onClick={() => open("Usuários")}><span>02</span>Criar usuário</button><button type="button" onClick={() => open("Rotas")}><span>03</span>Montar uma rota</button></div></aside></section><section className="dashboard-lower-grid"><article className="panel institutional-card"><PanelHeading eyebrow="Empresa" title="Resumo institucional" icon={ShieldCheck} /><div className="institutional-content"><strong>{user.companyName}</strong><span>Conta protegida por sessão segura</span><span>Perfil ativo: {roleLabels[user.role]}</span><span>Operação pronta para receber dados reais</span></div></article><article className="panel degustation-card"><PanelHeading eyebrow="Semana" title="Degustações" action={<button className="ghost-button" type="button" onClick={() => open("Degustação")}>Abrir tela</button>} icon={Sparkles} /><EmptyState title="Nenhuma solicitação nesta semana" description="Pedidos públicos de degustação aparecerão aqui após o primeiro envio." /></article></section></>;
}

function UsersScreen({ user }: { user: User }) {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("promotor");
  const [credential, setCredential] = useState<{ username: string; password: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const data = await requestJson<{ users: Array<Record<string, unknown>> }>("/api/users");
    setRows(data.users);
  }

  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar usuários"));
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const username = name.trim();
      const data = await requestJson<{ temporaryPassword: string }>("/api/users", {
        method: "POST",
        body: JSON.stringify({ username: name, email, role }),
      });
      setCredential({ username, password: data.temporaryPassword });
      setName("");
      setEmail("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao criar usuário");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(id: string, username: string) {
    if (!window.confirm("Redefinir a senha de " + username + "? As sessões atuais serão encerradas.")) return;
    setBusy(true);
    setError("");
    try {
      const data = await requestJson<{ temporaryPassword: string }>("/api/users/" + id + "/reset-password", { method: "POST" });
      setCredential({ username, password: data.temporaryPassword });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao redefinir senha");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(id: string, active: boolean) {
    try {
      await requestJson("/api/users/" + id, { method: "PATCH", body: JSON.stringify({ active: !active }) });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao atualizar usuário");
    }
  }

  return (
    <section className="panel data-panel">
      <PanelHeading eyebrow="Cadastros" title="Usuários" />
      <p className="lede compact">Admin cria o acesso. A senha provisória aparece uma vez e exige troca no primeiro login.</p>
      <form className="inline-form" onSubmit={create}>
        <label>Nome da pessoa<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome completo" required /></label>
        <label>E-mail<input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="opcional" /></label>
        <label>Perfil<select value={role} onChange={(e) => setRole(e.target.value as Role)}>{Object.entries(roleLabels).filter(([key]) => key !== "diretoria" || user.role === "admin").map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <button className="primary-button" disabled={busy}><Plus size={17} /> Criar</button>
      </form>
      <ErrorNotice error={error} />
      {credential ? <div className="credential-box compact-credential"><strong>Senha provisória de {credential.username} — copie agora</strong><code>{credential.password}</code><button className="ghost-button" type="button" onClick={() => navigator.clipboard?.writeText(credential.password)}>Copiar</button><small>Válida por 7 dias. Entregue por um canal privado e peça para a pessoa criar uma senha pessoal.</small></div> : null}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Status</th><th>Ação</th></tr></thead>
          <tbody>{rows.map((row) => {
            const id = String(row.id);
            const username = String(row.username);
            const rowRole = String(row.role);
            const active = Number(row.active) === 1;
            return <tr key={id}>
              <td>{username}</td>
              <td>{String(row.email ?? "Não cadastrado")}</td>
              <td><span className="status-chip">{roleLabels[row.role as Role] ?? rowRole}</span></td>
              <td>{active ? "Ativo" : "Inativo"}</td>
              <td>
                {active && id !== user.id && rowRole !== "diretoria" ? <button className="link-button" type="button" disabled={busy} onClick={() => resetPassword(id, username)}>Redefinir senha</button> : null}
                <button className="link-button" type="button" disabled={id === user.id || busy} onClick={() => toggle(id, active)}>{active ? "Desativar" : "Ativar"}</button>
              </td>
            </tr>;
          })}</tbody>
        </table>
        {!rows.length ? <EmptyState title="Nenhum usuário" description="Crie o primeiro acesso da equipe." /> : null}
      </div>
    </section>
  );
}

function PdvsScreen() { const [rows, setRows] = useState<Pdv[]>([]); const [form, setForm] = useState({ name: "", clifor: "", address: "", city: "", state: "" }); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); async function load() { setRows((await requestJson<{ pdvs: Pdv[] }>("/api/pdvs")).pdvs); } useEffect(() => { load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar PDVs")); }, []); async function create(event: FormEvent) { event.preventDefault(); setBusy(true); try { await requestJson("/api/pdvs", { method: "POST", body: JSON.stringify(form) }); setForm({ name: "", clifor: "", address: "", city: "", state: "" }); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Erro ao criar PDV"); } finally { setBusy(false); } } async function deactivate(id: string) { try { await requestJson(`/api/pdvs/${id}`, { method: "DELETE" }); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Erro ao desativar PDV"); } } return <section className="panel data-panel"><PanelHeading eyebrow="Cadastros" title="PDVs" /><form className="record-form" onSubmit={create}><label>Nome<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label><label>Código Clifor<input value={form.clifor} onChange={(e) => setForm({ ...form, clifor: e.target.value })} required /></label><label>Endereço<input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label><label>Cidade<input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label><label>UF<input maxLength={2} value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value.toUpperCase() })} /></label><button className="primary-button" disabled={busy}><Plus size={17} /> Adicionar PDV</button></form><ErrorNotice error={error} /><div className="table-wrap"><table><thead><tr><th>PDV</th><th>Clifor</th><th>Endereço</th><th>Status</th><th /></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.name}</td><td>{row.clifor}</td><td>{row.address || [row.city, row.state].filter(Boolean).join(" / ") || "—"}</td><td>{row.active ? "Ativo" : "Inativo"}</td><td>{row.active ? <button className="link-button" type="button" onClick={() => deactivate(row.id)}>Desativar</button> : null}</td></tr>)}</tbody></table>{!rows.length ? <EmptyState title="Nenhum PDV" description="Cadastre o primeiro ponto de venda." /> : null}</div></section>; }

function ProductsScreen() { const [rows, setRows] = useState<Product[]>([]); const [form, setForm] = useState({ name: "", brand: "", sku: "" }); const [error, setError] = useState(""); async function load() { setRows((await requestJson<{ products: Product[] }>("/api/products")).products); } useEffect(() => { load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar produtos")); }, []); async function create(event: FormEvent) { event.preventDefault(); try { await requestJson("/api/products", { method: "POST", body: JSON.stringify(form) }); setForm({ name: "", brand: "", sku: "" }); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Erro ao criar produto"); } } return <section className="panel data-panel"><PanelHeading eyebrow="Cadastros" title="Produtos" /><form className="inline-form" onSubmit={create}><label>Nome<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label><label>Marca<input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></label><label>SKU<input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></label><button className="primary-button"><Plus size={17} /> Adicionar</button></form><ErrorNotice error={error} /><div className="table-wrap"><table><thead><tr><th>Produto</th><th>Marca</th><th>SKU</th><th>Status</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.name}</td><td>{row.brand || "—"}</td><td>{row.sku || "—"}</td><td>{row.active ? "Ativo" : "Inativo"}</td></tr>)}</tbody></table>{!rows.length ? <EmptyState title="Nenhum produto" description="Cadastre produtos para usar nas visitas." /> : null}</div></section>; }

function RoutesScreen() { const [promoters, setPromoters] = useState<Array<{ id: string; username: string }>>([]); const [pdvs, setPdvs] = useState<Pdv[]>([]); const [routes, setRoutes] = useState<RouteRow[]>([]); const [promoterId, setPromoterId] = useState(""); const [routeDate, setRouteDate] = useState(today()); const [selected, setSelected] = useState<string[]>([]); const [error, setError] = useState(""); async function load() { const [p, d, r] = await Promise.all([requestJson<{ promoters: Array<{ id: string; username: string }> }>("/api/promoters"), requestJson<{ pdvs: Pdv[] }>("/api/pdvs"), requestJson<{ routes: RouteRow[] }>(`/api/routes?date=${routeDate}`)]); setPromoters(p.promoters); setPdvs(d.pdvs); setRoutes(r.routes); if (!promoterId && p.promoters[0]) setPromoterId(p.promoters[0].id); } useEffect(() => { load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar rotas")); }, [routeDate]); async function create(event: FormEvent) { event.preventDefault(); try { await requestJson("/api/routes", { method: "POST", body: JSON.stringify({ promoterId, routeDate, pdvIds: selected }) }); setSelected([]); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Erro ao criar rota"); } } return <section className="panel data-panel"><PanelHeading eyebrow="Operação de campo" title="Montar rotas" /><form className="route-builder" onSubmit={create}><label>Promotor<select value={promoterId} onChange={(e) => setPromoterId(e.target.value)}>{promoters.map((p) => <option key={p.id} value={p.id}>{p.username}</option>)}</select></label><label>Data<input type="date" value={routeDate} onChange={(e) => setRouteDate(e.target.value)} required /></label><div className="pdv-picker"><strong>PDVs da rota</strong>{pdvs.filter((pdv) => pdv.active).map((pdv) => <label className="check-row" key={pdv.id}><input type="checkbox" checked={selected.includes(pdv.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, pdv.id] : selected.filter((id) => id !== pdv.id))} />{pdv.name} <small>{pdv.clifor}</small></label>)}</div><button className="primary-button" disabled={!promoterId || !selected.length}><Route size={17} /> Salvar rota</button></form><ErrorNotice error={error} /><div className="route-list"><h3>Rotas em {routeDate}</h3>{routes.length ? routes.map((row) => <div className="route-row" key={`${row.id}-${row.pdv_id}`}><span className="order-badge">{row.order_index}</span><div><strong>{row.pdv_name}</strong><small>{row.promoter_name} · {row.clifor}</small></div></div>) : <EmptyState title="Sem rota nesta data" description="Selecione um promotor e PDVs para montar a sequência." />}</div></section>; }

function VisitsScreen({ user }: { user: User }) {
  const [rows, setRows] = useState<Visit[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    requestJson<{ visits: Visit[] }>("/api/visits" + (roleIsAdmin(user.role) ? "?audit=1" : "")).then((data) => setRows(data.visits))
      .catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar visitas"));
  }, []);
  const canSeeCoordinates = roleIsAdmin(user.role);
  return <section className="panel data-panel">
    <PanelHeading eyebrow="Operação de campo" title="Visitas" />
    <ErrorNotice error={error} />
    <div className="table-wrap"><table>
      <thead><tr><th>Promotor</th><th>PDV</th><th>Início</th><th>Fim</th><th>Status</th><th>Caixas</th>{canSeeCoordinates ? <th>Posição final</th> : null}</tr></thead>
      <tbody>{rows.map((row) => {
        const hasPosition = typeof row.end_latitude === "number" && typeof row.end_longitude === "number";
        const mapUrl = hasPosition ? "https://www.openstreetmap.org/?mlat=" + row.end_latitude + "&mlon=" + row.end_longitude + "#map=17/" + row.end_latitude + "/" + row.end_longitude : "";
        return <tr key={row.id}>
          <td>{row.promoter_name}</td><td>{row.pdv_name}<small>{row.clifor}</small></td>
          <td>{formatDate(row.started_at)}</td><td>{formatDate(row.completed_at)}</td>
          <td><span className={"status-chip status-" + row.status.toLowerCase()}>{row.status === "IN_PROGRESS" ? "Em andamento" : row.status === "COMPLETED" ? "Concluída" : row.status}</span></td>
          <td>{row.boxes_generated ?? "—"}</td>
          {canSeeCoordinates ? <td>{hasPosition ? <><span>{row.end_latitude!.toFixed(5)}, {row.end_longitude!.toFixed(5)}</span>{row.end_accuracy == null ? null : <small>Precisão ±{Math.round(row.end_accuracy)} m</small>}<a className="link-button" href={mapUrl} target="_blank" rel="noreferrer">Abrir no mapa</a></> : "Sem posição"}</td> : null}
        </tr>;
      })}</tbody>
    </table>{!rows.length ? <EmptyState title="Nenhuma visita" description="As visitas dos promotores aparecerão aqui." /> : null}</div>
  </section>;
}
type LiveLocation = { user_id: string; username: string; latitude: number; longitude: number; accuracy: number | null; received_at: string; journey_started_at: string };
type GpsHistoryLocation = { id: string; user_id: string; username: string; event: string; captured_at: string; latitude: number; longitude: number; accuracy: number | null };
function GpsScreen() {
  const [view, setView] = useState<"Ao vivo" | "Histórico">("Ao vivo");
  const [liveRows, setLiveRows] = useState<LiveLocation[]>([]);
  const [historyRows, setHistoryRows] = useState<GpsHistoryLocation[]>([]);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");

  async function loadLive(audit = false) {
    const data = await requestJson<{ locations: LiveLocation[] }>("/api/gps/live" + (audit ? "?audit=1" : ""));
    setLiveRows(data.locations);
    setUpdatedAt(new Date().toISOString());
    setError("");
  }

  async function loadHistory(audit = false) {
    const data = await requestJson<{ locations: GpsHistoryLocation[] }>("/api/gps/history" + (audit ? "?audit=1" : ""));
    setHistoryRows(data.locations);
    setUpdatedAt(new Date().toISOString());
    setError("");
  }

  useEffect(() => {
    if (view === "Histórico") {
      loadHistory(true).catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar posições"));
      return;
    }
    loadLive(true).catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar posições"));
    const timer = window.setInterval(() => loadLive().catch((e) => setError(e instanceof Error ? e.message : "Erro ao atualizar posições")), 15000);
    return () => window.clearInterval(timer);
  }, [view]);

  const refresh = () => (view === "Ao vivo" ? loadLive(true) : loadHistory(true))
    .catch((e) => setError(e instanceof Error ? e.message : "Erro ao atualizar posições"));

  return <section className="panel data-panel">
    <PanelHeading eyebrow="Operação de campo" title="Monitoramento GPS" action={<button className="ghost-button" type="button" onClick={refresh}>Atualizar</button>} />
    <div className="auth-tabs gps-tabs" role="tablist" aria-label="Posições GPS">
      {(["Ao vivo", "Histórico"] as const).map((item) => <button className={view === item ? "auth-tab active" : "auth-tab"} type="button" role="tab" aria-selected={view === item} key={item} onClick={() => setView(item)}>{item}</button>)}
    </div>
    {view === "Ao vivo" ? <>
      <p className="lede compact">Última posição recebida de cada Jornada aberta. O PWA atualiza enquanto está aberto e visível; a posição pode ficar desatualizada em segundo plano.</p>
      <p className="form-note">Painel consultado: {updatedAt ? formatDate(updatedAt) : "—"}. Posição com mais de 2 minutos é marcada como desatualizada.</p>
      <div className="table-wrap"><table><thead><tr><th>Promotor</th><th>Última posição</th><th>Precisão</th><th>Atualizada</th><th>Status</th><th /></tr></thead><tbody>
        {liveRows.map((row) => {
          const captured = new Date(row.received_at.replace(" ", "T") + (row.received_at.includes("Z") ? "" : "Z")).getTime();
          const age = Date.now() - captured;
          const fresh = Number.isFinite(age) && age <= 120000;
          const mapUrl = "https://www.openstreetmap.org/?mlat=" + row.latitude + "&mlon=" + row.longitude + "#map=17/" + row.latitude + "/" + row.longitude;
          return <tr key={row.user_id}><td>{row.username}</td><td>{row.latitude.toFixed(5)}, {row.longitude.toFixed(5)}</td><td>{row.accuracy == null ? "—" : "±" + Math.round(row.accuracy) + " m"}</td><td>{formatDate(row.received_at)}</td><td><span className={fresh ? "status-chip status-completed" : "status-chip status-incomplete"}>{fresh ? "Atual" : "Desatualizada"}</span></td><td><a className="link-button" href={mapUrl} target="_blank" rel="noreferrer">Abrir no mapa</a></td></tr>;
        })}
      </tbody></table>{!liveRows.length ? <EmptyState title="Nenhum Promotor enviando localização" description="A posição aparece quando a Jornada está aberta e o PWA está visível." /> : null}</div>
    </> : <>
      <p className="lede compact">Inícios e encerramentos de Jornada registrados. A tela mostra até 100 posições mais recentes.</p>
      <p className="form-note">Consulta registrada na Auditoria. Última consulta: {updatedAt ? formatDate(updatedAt) : "—"}.</p>
      <div className="table-wrap"><table><thead><tr><th>Promotor</th><th>Evento</th><th>Data e hora</th><th>Posição</th><th>Precisão</th><th /></tr></thead><tbody>
        {historyRows.map((row) => {
          const mapUrl = "https://www.openstreetmap.org/?mlat=" + row.latitude + "&mlon=" + row.longitude + "#map=17/" + row.latitude + "/" + row.longitude;
          return <tr key={row.id}><td>{row.username}</td><td>{row.event}</td><td>{formatDate(row.captured_at)}</td><td>{row.latitude.toFixed(5)}, {row.longitude.toFixed(5)}</td><td>{row.accuracy == null ? "—" : "±" + Math.round(row.accuracy) + " m"}</td><td><a className="link-button" href={mapUrl} target="_blank" rel="noreferrer">Abrir no mapa</a></td></tr>;
        })}
      </tbody></table>{!historyRows.length ? <EmptyState title="Nenhuma posição registrada" description="Inícios e finais de Jornada aparecerão aqui quando houver coordenadas." /> : null}</div>
    </>}
    <ErrorNotice error={error} />
  </section>;
}
function PromoterApp({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [tab, setTab] = useState<"Rota" | "Jornada" | "Histórico" | "Perfil">("Rota");
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [error, setError] = useState("");
  const [active, setActive] = useState<Visit | null>(null);
  const [journey, setJourney] = useState<Journey | null>(null);
  const [gpsStatus, setGpsStatus] = useState("Jornada fechada");
  const [gpsConsent, setGpsConsent] = useState(false);
  const [pendingPdv, setPendingPdv] = useState<string | null>(null);
  const [justification, setJustification] = useState("");
  const [boxes, setBoxes] = useState("0");
  const [noProducts, setNoProducts] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const date = today();

  async function load() {
    const [routeData, visitData, journeyData] = await Promise.all([
      requestJson<{ routes: RouteRow[] }>("/api/routes?date=" + date),
      requestJson<{ visits: Visit[] }>("/api/visits"),
      requestJson<{ journey: Journey | null }>("/api/journeys/current"),
    ]);
    setRoutes(routeData.routes);
    setVisits(visitData.visits);
    setActive(visitData.visits.find((visit) => visit.status === "IN_PROGRESS") ?? null);
    setJourney(journeyData.journey);
  }

  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar sua rota"));
    const onlineHandler = () => setOnline(true);
    const offlineHandler = () => setOnline(false);
    window.addEventListener("online", onlineHandler);
    window.addEventListener("offline", offlineHandler);
    return () => {
      window.removeEventListener("online", onlineHandler);
      window.removeEventListener("offline", offlineHandler);
    };
  }, []);

  useEffect(() => {
    if (!journey) {
      setGpsStatus("Jornada fechada");
      return;
    }
    if (!online) {
      setGpsStatus("Sem conexão; posição não atualizada");
      return;
    }
    if (!navigator.geolocation) {
      setGpsStatus("GPS indisponível neste navegador");
      return;
    }

    let timerId: number | undefined;
    let capturing = false;
    const capturePosition = () => {
      if (document.visibilityState !== "visible") {
        setGpsStatus("Pausado: PWA em segundo plano");
        return;
      }
      if (capturing) return;
      capturing = true;
      setGpsStatus("Lendo posição");
      navigator.geolocation.getCurrentPosition((position) => {
        if (document.visibilityState !== "visible") {
          capturing = false;
          setGpsStatus("Pausado: PWA em segundo plano");
          return;
        }
        setGpsStatus("Enviando posição");
        requestJson("/api/journeys/location", {
          method: "POST",
          body: JSON.stringify({
            journeyId: journey.id,
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
          }),
        }).then(() => setGpsStatus("Posição atualizada"))
          .catch(() => setGpsStatus("Falha ao enviar posição"))
          .finally(() => { capturing = false; });
      }, () => {
        capturing = false;
        setGpsStatus("Sem acesso ao GPS; confira a permissão do navegador");
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
    };
    const startPolling = () => {
      if (document.visibilityState !== "visible") {
        setGpsStatus("Pausado: PWA em segundo plano");
        return;
      }
      setGpsStatus("Aguardando posição");
      capturePosition();
      timerId = window.setInterval(capturePosition, 30000);
    };
    const onVisibilityChange = () => {
      if (timerId !== undefined) {
        window.clearInterval(timerId);
        timerId = undefined;
      }
      if (document.visibilityState === "visible") startPolling();
      else setGpsStatus("Pausado: PWA em segundo plano");
    };
    startPolling();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      if (timerId !== undefined) window.clearInterval(timerId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [journey?.id, online]);

  async function startJourney() {
    setError("");
    try {
      const position = await readCurrentPosition();
      const data = await requestJson<{ journey: Journey }>("/api/journeys/start", {
        method: "POST",
        body: JSON.stringify({ locationNoticeAccepted: true, ...(position ?? {}) }),
      });
      setJourney(data.journey);
      setGpsStatus(position ? "Jornada aberta; iniciando GPS" : "Jornada aberta sem posição inicial");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível iniciar a Jornada");
    }
  }

  async function finishJourney() {
    if (active) {
      setError("Finalize a Visita antes de encerrar a Jornada.");
      return;
    }
    if (!journey) return;
    setError("");
    try {
      const position = await readCurrentPosition();
      await requestJson("/api/journeys/finish", {
        method: "POST",
        body: JSON.stringify({ journeyId: journey.id, ...(position ?? {}) }),
      });
      setJourney(null);
      setGpsStatus("Jornada encerrada");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível encerrar a Jornada");
    }
  }

  async function start(pdvId: string, reason = "") {
    if (!journey) {
      setError("Abra a Jornada antes de iniciar uma Visita.");
      setTab("Jornada");
      return;
    }
    setError("");
    try {
      await requestJson("/api/visits", { method: "POST", body: JSON.stringify({ pdvId, justification: reason }) });
      setPendingPdv(null);
      setJustification("");
      await load();
      setTab("Jornada");
    } catch (e) {
      const message = e instanceof Error ? e.message : "Não foi possível iniciar";
      if (message.includes("justificativa")) setPendingPdv(pdvId);
      else setError(message);
    }
  }

  async function finish(event: FormEvent) {
    event.preventDefault();
    if (!active) return;
    try {
      const position = await readCurrentPosition();
      await requestJson("/api/visits/" + active.id + "/finish", {
        method: "PATCH",
        body: JSON.stringify({ boxesGenerated: Number(boxes), noProductsFound: noProducts, ...(position ?? {}) }),
      });
      await load();
      setTab("Rota");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível finalizar");
    }
  }

  const doneIds = new Set(visits.filter((v) => v.status === "COMPLETED").map((v) => v.pdv_name));
  return <div className="promoter-shell">
    <header className="promoter-header"><a className="brand" href="#rota"><img className="brand-mark" src={brandMark} alt="" /><span>Primor</span></a><div className="user-menu"><span className={"status-dot " + (online ? "online" : "offline")} />{online ? "Online" : "Offline"}<button className="logout-button" onClick={onLogout}><LogOut size={16} /> Sair</button></div></header>
    <main className="promoter-main">
      <p className="eyebrow">{user.companyName}</p>
      <h1>{tab === "Rota" ? "Olá, " + user.username + "." : tab}</h1>
      <p className="lede">{tab === "Rota" ? "Veja seus PDVs e inicie a próxima visita." : tab === "Jornada" ? "Sua jornada e visita em andamento." : tab === "Histórico" ? "Suas visitas concluídas aparecem nesta lista." : "Seu acesso e estado da conexão."}</p>
      <ErrorNotice error={error} />
      {!online ? <p className="form-note" role="status">Sem conexão. A localização ao vivo será retomada quando a conexão voltar.</p> : null}
      {tab === "Rota" ? <section className="promoter-list">{routes.length ? routes.map((row) => { const done = doneIds.has(row.pdv_name); return <article className="route-card" key={row.pdv_id}><span className="order-badge">{row.order_index}</span><div className="route-card-body"><p className="eyebrow">PDV {row.clifor}</p><h3>{row.pdv_name}</h3><p>{row.pdv_name}</p>{done ? <span className="status-chip status-completed">Concluída</span> : <button className="primary-button" type="button" disabled={Boolean(active) || !journey || !online} onClick={() => start(row.pdv_id)}>Iniciar visita</button>}</div></article>; }) : <EmptyState title="Sem rota hoje" description="Seu administrador ainda não montou uma rota para hoje." />}</section> : null}
      {tab === "Jornada" ? <section className="panel visit-panel"><PanelHeading eyebrow="Jornada" title={journey ? "Em andamento" : "Encerrada"} />{journey ? <><p>Início: {formatDate(journey.started_at)}</p><p className="form-note" role="status"><MapPin size={16} /> GPS: {gpsStatus}. O PWA atualiza a posição enquanto fica aberto nesta tela.</p><button className="ghost-button" type="button" disabled={Boolean(active) || !online} onClick={finishJourney}>Encerrar Jornada</button></> : <><p>Abra a Jornada para compartilhar sua localização com o Admin enquanto o PWA estiver aberto. A coleta pausa quando o navegador fica em segundo plano.</p><label className="check-row"><input type="checkbox" checked={gpsConsent} onChange={(event) => setGpsConsent(event.target.checked)} /> Entendo e concordo com o envio da minha última posição durante a Jornada.</label><button className="primary-button" type="button" disabled={!online || !gpsConsent} onClick={startJourney}>Iniciar Jornada</button></>}{active ? <><PanelHeading eyebrow="Visita em andamento" title={active.pdv_name} /><p>Início: {formatDate(active.started_at)}</p><form className="record-form" onSubmit={finish}><label>Caixas abertas<input type="number" min="0" step="1" value={boxes} onChange={(e) => setBoxes(e.target.value)} required /></label><label className="check-row"><input type="checkbox" checked={noProducts} onChange={(e) => setNoProducts(e.target.checked)} /> Não encontrei produtos</label><button className="primary-button" type="submit" disabled={!online}><CheckCircle2 size={17} /> Finalizar visita</button></form></> : <EmptyState title="Nenhuma visita em andamento" description={journey ? "Abra sua Rota e inicie um PDV." : "Inicie a Jornada antes de abrir um PDV."} />}</section> : null}
      {tab === "Histórico" ? <section className="panel data-panel"><div className="table-wrap"><table><thead><tr><th>PDV</th><th>Data</th><th>Status</th><th>Caixas</th></tr></thead><tbody>{visits.filter((v) => v.status !== "IN_PROGRESS").map((visit) => <tr key={visit.id}><td>{visit.pdv_name}</td><td>{formatDate(visit.started_at)}</td><td>{visit.status === "COMPLETED" ? "Concluída" : visit.status}</td><td>{visit.boxes_generated ?? "—"}</td></tr>)}</tbody></table></div></section> : null}
      {tab === "Perfil" ? <section className="panel profile-panel"><h2>{user.username}</h2><p>{roleLabels[user.role]} · {user.companyName}</p><p className="form-note">A Jornada compartilha a última posição somente enquanto aberta; esse envio não funciona com o PWA em segundo plano.</p></section> : null}
    </main>
    <nav className="bottom-nav" aria-label="Área do promotor">{(["Rota", "Jornada", "Histórico", "Perfil"] as const).map((item) => <button className={tab === item ? "active" : ""} key={item} type="button" onClick={() => setTab(item)}>{item === "Rota" ? <Route size={18} /> : item === "Jornada" ? <CalendarDays size={18} /> : item === "Histórico" ? <FileText size={18} /> : <Users size={18} />}{item}</button>)}</nav>
    {pendingPdv ? <div className="modal-backdrop"><section className="modal-card"><button className="modal-close" onClick={() => setPendingPdv(null)}><X size={18} /></button><p className="eyebrow">Quebra de sequência</p><h2>Explique antes de iniciar</h2><p>O sistema identificou que este não é o próximo PDV esperado. Informe o motivo para continuar.</p><textarea value={justification} onChange={(e) => setJustification(e.target.value)} minLength={10} maxLength={500} placeholder="Mínimo de 10 caracteres" /><button className="primary-button full-width" disabled={justification.trim().length < 10} onClick={() => start(pendingPdv, justification)}>Continuar visita</button></section></div> : null}
  </div>;
}
function AdminApp({ user, onLogout }: { user: User; onLogout: () => void }) { const allowed = user.role === "diretoria" ? navItems.filter((item) => ["Resumo", "Visitas", "Desempenho", "Auditoria"].includes(item.label)) : user.role === "supervisor" ? navItems.filter((item) => ["Resumo", "Visitas", "Revisão", "Desempenho"].includes(item.label)) : navItems.filter((item) => item.label !== "GPS" || roleIsAdmin(user.role)); const [screen, setScreen] = useState<Screen>(user.role === "supervisor" ? "Revisão" : "Resumo"); const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ "Visão geral": true, "Operação de campo": true, Cadastros: true, Indicadores: true, Configuração: false, Segurança: false }); const groups = useMemo(() => [...new Set(allowed.map((item) => item.group))], [allowed]); function render() { if (screen === "Resumo") return <SummaryScreen user={user} open={setScreen} />; if (screen === "Usuários") return <UsersScreen user={user} />; if (screen === "PDVs") return <PdvsScreen />; if (screen === "Produtos") return <ProductsScreen />; if (screen === "Rotas") return <RoutesScreenDetailed />; if (screen === "Visitas") return <VisitsScreen user={user} />; if (screen === "GPS" && roleIsAdmin(user.role)) return <GpsScreen />; return <section className="panel single-panel"><EmptyState title={`${screen} em preparação`} description="Esta área já está protegida por perfil e aparecerá na navegação quando a regra de negócio for implementada." /></section>; } return <div className="app-layout"><aside className="sidebar"><a className="brand" href="#resumo" onClick={() => setScreen("Resumo")}><img className="brand-mark" src={brandMark} alt="" /><span>Primor</span></a><p className="sidebar-system">Sistema de execução no PDV</p><div className="company-switch"><span>Empresa</span><strong>{user.companyName}</strong><small>{roleLabels[user.role]}</small></div><nav aria-label="Navegação principal">{groups.map((group) => <div className="nav-group" key={group}><button className="nav-group-title" type="button" onClick={() => setOpenGroups({ ...openGroups, [group]: !openGroups[group] })}>{group}<span>{openGroups[group] ? "−" : "+"}</span></button>{openGroups[group] ? allowed.filter((item) => item.group === group).map((item) => { const Icon = item.icon; return <button className={screen === item.label ? "nav-item active" : "nav-item"} key={item.label} onClick={() => setScreen(item.label)} type="button"><span><Icon size={16} /></span>{item.label}</button>; }) : null}</div>)}</nav><div className="sidebar-account"><span className="user-avatar" aria-hidden="true">{user.username.charAt(0).toUpperCase()}</span><div><strong>{user.username}</strong><span>{user.email || "E-mail não cadastrado"}</span><small>{roleLabels[user.role]}</small></div></div><div className="sidebar-footer"><span className="status-dot online" />Sessão ativa<button className="logout-button" onClick={onLogout}>Sair do sistema</button></div><p className="sidebar-legal">© Primor · Uso interno</p></aside><main className="main-content"><header className="mobile-header"><a className="brand" href="#resumo" onClick={() => setScreen("Resumo")}><img className="brand-mark" src={brandMark} alt="" /><span>Primor</span></a><span className="mobile-user">{user.username}</span><button className="logout-button" onClick={onLogout}>Sair</button></header>{render()}</main><nav className="bottom-nav admin-bottom-nav" aria-label="Navegação rápida">{allowed.filter((item) => ["Resumo", "Rotas", "Visitas", "GPS", "Usuários"].includes(item.label)).slice(0, 5).map((item) => { const Icon = item.icon; return <button className={screen === item.label ? "active" : ""} key={item.label} type="button" onClick={() => setScreen(item.label)}><Icon size={18} />{item.label}</button>; })}</nav></div>; }

function App() { const [auth, setAuth] = useState<{ status: "loading" | "login" | "password" | "app"; user?: User }>({ status: "loading" }); useEffect(() => { requestJson<{ user: User }>("/api/me").then(({ user }) => setAuth({ status: user.mustChangePassword ? "password" : "app", user })).catch(() => setAuth({ status: "login" })); }, []); if (auth.status === "loading") return <LoadingScreen />; if (auth.status === "login") return <LoginScreen onAuthenticated={(user) => setAuth({ status: user.mustChangePassword ? "password" : "app", user })} />; if (auth.status === "password") return <ChangePasswordScreen user={auth.user!} onChanged={(user) => setAuth({ status: "app", user })} />; return roleIsPromoter(auth.user!.role) ? <PromoterApp user={auth.user!} onLogout={() => setAuth({ status: "login" })} /> : <AdminApp user={auth.user!} onLogout={() => setAuth({ status: "login" })} />; }
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
