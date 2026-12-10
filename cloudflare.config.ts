import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  accountId: "dd38be20f03b79799b8dbbe3d18aacb4",
  worker: {
    name: "sistema-pdv-v2",
    entrypoint,
    compatibilityDate: "2026-12-09",
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      DB: bindings.d1({
        id: "d798e3ac-d102-4df7-a8f0-377e144454dd",
        name: "sistema-pdv-v2-control",
      }),
    },
    observability: {
      enabled: true,
      traces: { enabled: true },
    },
  },
});
