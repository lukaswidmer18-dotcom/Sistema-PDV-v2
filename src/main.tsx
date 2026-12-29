import "./styles.css";
import "./motion.css";
import "./consistency.css";
import { installTableLabels } from "./table-labels";
import { lazy, StrictMode, Suspense, useEffect, useState } from "react";
import { roleIsPromoter, type User } from "./app-types";
import { forgetPromoter, offlinePromoterSession, rememberPromoter } from "./offline-session";
import { startUpdateWatch } from "./app-update";
import { browserStorage } from "./promoter-drafts";
import { clearPersistedFilters } from "./persisted-filters";
import { requestJson } from "./app-helpers";
import { isNetworkFailure, onSessionExpired, SESSION_EXPIRED_MESSAGE } from "./api-client";
import { clearFieldPackage, readFieldPackage } from "./field-package";
import { LoadingScreen, ScreenSkeleton } from "./app-shared";
import { ChangePasswordScreen, LoginScreen } from "./auth-screens";
import { PasswordResetScreen } from "./password-recovery-screens";
import { decideEntry, loadProgress, roleHasFirstAccess, saveProgress, startProgress, stepPosition } from "./first-access-flow";
import { FirstAccessFlow } from "./first-access-screens";
import { SyncOnlyScreen } from "./entry-screens";
import { MasterChangePasswordScreen, MasterLoginScreen, type MasterUser } from "./master-auth-screens";
import { PromoterApp } from "./promoter-app";
import { AdminApp } from "./admin-app";
import { EnvironmentBanner } from "./environment-banner";
import { createRoot } from "react-dom/client";
import { browserServiceWorkerHost, registerServiceWorker } from "./offline-shell";

const DegustationPublic = lazy(() => import("./degustation-public").then((module) => ({ default: module.DegustationPublic })));

const MasterCenter = lazy(() => import("./master-center").then((module) => ({ default: module.MasterCenter })));

/** Com senha provisória o Master cria a dele antes de a Central abrir. */
function masterStatus(user: Pick<MasterUser, "mustChangePassword">) {
  return user.mustChangePassword ? ("master-password" as const) : ("master" as const);
}

type EntryStatus = "password" | "app" | "first-access" | "sync-only";

/**
 * Que tela abre para o usuário que acabou de entrar (ou de reabrir o app): Aparelho que só envia, senha provisória, o resto
 * do primeiro acesso em etapas, ou o app de sempre. Quando a tela "Criar senha" abre, o primeiro acesso começa a ser guardado
 * no aparelho; é isso que permite retomar no passo em que parou.
 */
function resolveEntry(user: User): EntryStatus {
  const storage = browserStorage();
  const progress = roleHasFirstAccess(user.role) ? loadProgress(storage, user.id) : null;
  const entry = decideEntry({ user, consent: null, progress });
  if (entry.screen === "sync_only") return "sync-only";
  if (entry.screen === "first_access" && entry.step === "password") {
    saveProgress(storage, user.id, startProgress(progress, user));
    return "password";
  }
  if (entry.screen !== "app") return "first-access";
  return user.mustChangePassword ? "password" : "app";
}

function App() {
  const [auth, setAuth] = useState<{
    status: "loading" | "login" | "password" | "app" | "first-access" | "sync-only" | "master-password" | "master";
    user?: User;
    master?: MasterUser;
    offlineStart?: boolean;
  }>({ status: "loading" });
  const [masterMode, setMasterMode] = useState(false);
  const [sessionNotice, setSessionNotice] = useState("");
  const enterApp = (user: User) => {
    if (roleIsPromoter(user.role)) rememberPromoter(browserStorage(), user);
    setSessionNotice("");
    setAuth({ status: resolveEntry(user), user });
  };
  useEffect(() => {
    requestJson<{ user: User }>("/api/me")
      .then(({ user }) => {
        if (roleIsPromoter(user.role)) rememberPromoter(browserStorage(), user);
        setAuth({ status: resolveEntry(user), user });
      })
      .catch(async (cause) => {
        if (isNetworkFailure(cause)) {
          // Abertura a frio sem rede: um Promotor que já entrou antes vê a Rota salva; os demais precisam de conexão para entrar.
          const offlineUser = await offlinePromoterSession(browserStorage(), async (id) => Boolean(await readFieldPackage(id)));
          if (offlineUser) {
            setAuth({ status: "app", user: offlineUser, offlineStart: true });
            return;
          }
          setSessionNotice("Sem conexão. Conecte-se à internet para entrar.");
          setAuth({ status: "login" });
          return;
        }
        try {
          const result = await requestJson<{ user: MasterUser }>("/api/master/me");
          setAuth({ status: masterStatus(result.user), master: result.user });
        } catch {
          setAuth({ status: "login" });
        }
      });
  }, []);
  // Sessão vencida no meio do uso: volta ao login. O que o Promotor digitou continua guardado no aparelho.
  useEffect(() => {
    if (auth.status !== "app" && auth.status !== "password" && auth.status !== "first-access" && auth.status !== "sync-only") return;
    const promoter = auth.user ? roleIsPromoter(auth.user.role) : false;
    return onSessionExpired(() => {
      setSessionNotice(promoter ? SESSION_EXPIRED_MESSAGE : "Sua sessão expirou. Entre de novo para continuar.");
      setAuth({ status: "login" });
    });
  }, [auth.status, auth.user?.role]);
  async function logout() {
    const leaving = auth.user;
    try {
      await requestJson("/api/logout", { method: "POST" });
      await requestJson("/api/master/logout", { method: "POST" });
    } catch {
      /* Clear local view even if server is unavailable. */
    } finally {
      if (leaving) clearPersistedFilters(browserStorage(), leaving.id);
      if (leaving && roleIsPromoter(leaving.role)) {
        forgetPromoter(browserStorage());
        clearFieldPackage(leaving.id).catch(() => undefined);
      }
      setMasterMode(false);
      setSessionNotice("");
      setAuth({ status: "login" });
    }
  }
  if (auth.status === "loading") return <LoadingScreen />;
  if (auth.status === "login")
    return (
      <>
        {sessionNotice ? (
          <p className="session-banner" role="alert">
            {sessionNotice}
          </p>
        ) : null}
        {masterMode ? (
          <MasterLoginScreen
            onBack={() => setMasterMode(false)}
            onAuthenticated={(user) => setAuth({ status: masterStatus(user), master: user })}
          />
        ) : (
          <LoginScreen onMaster={() => setMasterMode(true)} onAuthenticated={enterApp} />
        )}
      </>
    );
  if (auth.status === "master-password")
    return (
      <MasterChangePasswordScreen
        username={auth.master!.username}
        onChanged={() => setAuth({ status: "master", master: { ...auth.master!, mustChangePassword: false } })}
      />
    );
  if (auth.status === "master")
    return (
      <Suspense fallback={<ScreenSkeleton />}>
        <MasterCenter
          id={auth.master!.id}
          username={auth.master!.username}
          onLogout={() => {
            void logout();
          }}
        />
      </Suspense>
    );
  if (auth.status === "password") {
    const user = auth.user!;
    const place = roleHasFirstAccess(user.role) ? stepPosition(user.role, loadProgress(browserStorage(), user.id), "password") : undefined;
    return <ChangePasswordScreen user={user} place={place} onChanged={enterApp} />;
  }
  if (auth.status === "sync-only")
    return (
      <SyncOnlyScreen
        user={auth.user!}
        until={auth.user!.syncOnlyUntil ?? ""}
        onLogout={() => {
          void logout();
        }}
      />
    );
  if (auth.status === "first-access")
    return (
      <FirstAccessFlow
        user={auth.user!}
        onFinished={() => setAuth((current) => (current.status === "first-access" ? { ...current, status: "app" } : current))}
        onLogout={() => {
          void logout();
        }}
      />
    );
  return roleIsPromoter(auth.user!.role) ? (
    <PromoterApp
      user={auth.user!}
      offlineStart={auth.offlineStart}
      onLogout={() => {
        void logout();
      }}
    />
  ) : (
    <AdminApp
      user={auth.user!}
      onLogout={() => {
        void logout();
      }}
    />
  );
}

function Root() {
  const match = window.location.pathname.match(/^\/solicitar-degustacao\/([0-9a-f-]{36})(\/minhas)?\/?$/i);
  const recovering = window.location.pathname === "/redefinir-senha";
  return (
    <>
      <EnvironmentBanner />
      {recovering ? (
        <PasswordResetScreen />
      ) : match ? (
        <Suspense fallback={<LoadingScreen />}>
          <DegustationPublic companyId={match[1]} history={Boolean(match[2])} />
        </Suspense>
      ) : (
        <App />
      )}
    </>
  );
}

// Observa a troca de versão do app desde o carregamento: o service worker novo pode assumir com a pessoa ainda no login.
startUpdateWatch();
installTableLabels(document.body);
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
void registerServiceWorker(browserServiceWorkerHost());
