import { defineConfig } from "vitest/config";

/** Suíte de contrato: o que nunca pode quebrar. Roda sozinha com `npm run test:contracts`. */
export default defineConfig({
  test: {
    include: [
      "tests/contracts/**/*.contract.test.ts",
      // prova completa do contrato (a), entregue no ticket 04 da infra-e-entrega
      "tests/isolation-api.test.ts",
      "tests/company-database-fail-closed.test.ts",
      "tests/control-database-usage.test.ts",
      "tests/company-creation-flow.test.ts",
    ],
    environment: "node",
    pool: "threads",
    maxWorkers: 1,
    fileParallelism: false,
  },
});
