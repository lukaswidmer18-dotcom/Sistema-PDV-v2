import { defineConfig, mergeConfig } from "vitest/config";
import baseConfig from "./vitest.config";
import rules from "./coverage-rules.json" with { type: "json" };

/**
 * Mesma suíte de `npm test`, com a cobertura Istanbul ligada só nos módulos de regra de negócio.
 * A lista mora em coverage-rules.json; o portão (meta de 80% e resumo do check) é `scripts/coverage-gate.mjs`.
 * Execução única, sem watch, sem segredo: roda com `npm run test:coverage`.
 */
export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      coverage: {
        provider: "istanbul",
        include: rules.modules.map((module) => module.file),
        reporter: ["text-summary", "json-summary"],
        reportsDirectory: "./coverage",
        clean: true,
      },
    },
  }),
);
