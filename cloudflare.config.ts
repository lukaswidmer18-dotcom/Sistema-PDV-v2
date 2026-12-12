import { bindings, defineConfig } from "cf/config";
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

export default defineConfig(({ mode }) => {
  const isStaging = mode === "staging";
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
        DB: bindings.d1(database),
        ...(isStaging ? { TURNSTILE_SITE_KEY: bindings.text(stagingTurnstileSiteKey) } : {}),
        ...Object.fromEntries(tenantDatabases.map(({ binding, id, name }) => [binding, bindings.d1({ id, name })])),
      },
      observability: {
        enabled: true,
        traces: { enabled: true },
      },
    },
  };
});
