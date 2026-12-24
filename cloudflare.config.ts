import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };
import companyDatabases from "./db/company-databases.json" with { type: "json" };

const accountId = "dd38be20f03b79799b8dbbe3d18aacb4";
const productionDatabase = {
  id: "d798e3ac-d102-4df7-a8f0-377e144454dd",
  name: "sistema-pdv-v2-control",
};
const stagingDatabase = {
  id: "ab281915-7e45-4328-a5e8-1b7d7eaf3c3f",
  name: "sistema-pdv-v2-staging",
};

// Chave pública (site key) do widget Turnstile da homologação. Chave de site é pública por definição; o segredo nunca entra aqui.
// O segredo TURNSTILE_SECRET é gravado direto no Worker (docs/runbooks/degustacao-turnstile.md). Produção só ganha o formulário depois de criar o próprio widget.
const stagingTurnstileSiteKey = "0x4AAAAAAGrv2db8CEJvMDll";

// Rotinas agendadas (docs/runbooks/rotinas-agendadas.md): encerramento de Jornada esquecida e retenção de 12 meses.
// Só a homologação recebe o Cron Trigger. Produção fica sem trigger até o dono do produto decidir ligar (o handler existe nos dois ambientes).
// "7 * * * *" = minuto 7 de cada hora, em UTC (fora do minuto 0, que costuma ficar congestionado).
const stagingScheduledJobs = triggers.scheduled({ schedule: "7 * * * *" });

// Commit que está sendo publicado. O deploy (GitHub Actions) já tem GITHUB_SHA; fora dele (cf dev, build local) cai em "dev", que o
// /api/health não trata como versão. O arquivo não tem os tipos do Node, por isso o acesso a `process` passa por globalThis.
const publishedCommit = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.GITHUB_SHA || "dev";

export default defineConfig(({ mode }) => {
  const isStaging = mode === "staging";
  // `npm run dev` sem --mode. Build e publicação usam "production" ou "staging".
  const isLocalDev = mode === "development";
  const database = isStaging ? stagingDatabase : productionDatabase;
  const tenantDatabases = companyDatabases[isStaging ? "staging" : "production"];

  return {
    accountId,
    worker: {
      name: isStaging ? "sistema-pdv-v2-staging" : "sistema-pdv-v2",
      entrypoint,
      compatibilityDate: "2026-12-09",
      assets: {
        notFoundHandling: "single-page-application",
        runWorkerFirst: ["/api/*"],
      },
      env: {
        // Fotos da Visita no R2 (docs/runbooks/fotos-no-r2.md): o código já usa o binding `PHOTOS` quando ele existe e, sem ele, grava na D1.
        // Depois de habilitar o R2 na conta (ticket 18) e criar os buckets, acrescentar aqui `PHOTOS: bindings.r2({ name: ... })`, um bucket por ambiente.
        DB: bindings.d1(database),
        // Ambiente declarado nos dois lados: o /api/health devolve este valor e o app mostra a faixa "Homologação" só no staging.
        // Homologação e produção têm bancos, Masters e Empresas separados; a faixa evita configurar um achando que é o outro.
        APP_ENV: bindings.text(isStaging ? "staging" : "production"),
        // Versão publicada (commit). Mostra em qual versão cada ambiente está: /api/health, carimbo na tela e `npm run versoes`.
        APP_VERSION: bindings.text(publishedCommit),
        // Limite por IP no login (ticket 03 de acesso-e-termo): 30 tentativas por minuto e por IP, separado para pessoas e Master.
        // Camada a mais, não o único freio: o bloqueio por nome digitado e o Turnstile vivem no banco (docs/runbooks/bloqueio-de-login.md).
        // O `namespace` é um número da conta Cloudflare; um por ambiente para os contadores não se misturarem.
        LOGIN_RATE_LIMIT: bindings.rateLimit({ namespace: isStaging ? "2001" : "2002", simple: { limit: 30, period: 60 } }),
        ...(isStaging ? { TURNSTILE_SITE_KEY: bindings.text(stagingTurnstileSiteKey) } : {}),
        // Conversa dos agentes (ficha 05 de agentes-planejador-de-rotas): Workers AI só na homologação. Produção fica sem o binding,
        // e a conversa responde "indisponível", até o parecer do ticket 19 (dado fora do Brasil).
        ...(isStaging ? { AI: bindings.ai() } : {}),
        // Teste dos agentes na máquina local pela Groq (docs/runbooks/agente-planejador.md): a chave vem de `.dev.vars` e nunca é publicada.
        // Só com dado fictício (ticket 19). Sem estas duas linhas publicadas, produção e homologação ignoram a chave.
        // USER_MFA_ENCRYPTION_KEY: sem ela o Admin não entra; na máquina local o script dos dados fictícios gera uma.
        ...(isLocalDev ? { AGENT_TEST_PROVIDER: bindings.text("groq"), GROQ_API_KEY: bindings.secret(), USER_MFA_ENCRYPTION_KEY: bindings.secret() } : {}),
        ...Object.fromEntries(tenantDatabases.map(({ binding, id, name }) => [binding, bindings.d1({ id, name })])),
      },
      ...(isStaging ? { triggers: [stagingScheduledJobs] } : {}),
      observability: {
        enabled: true,
        traces: { enabled: true },
      },
    },
  };
});
