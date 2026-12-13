import { describe, it } from "vitest";

/**
 * Suíte de contrato: o que nunca pode quebrar. Cada contrato é um `describe` nomeado "Contrato (x) ...",
 * e o relatório (`npm run test:contracts`) lista o estado de cada um: verde, falhando ou pendente de funcionalidade.
 * Para acrescentar um contrato novo, veja docs/runbooks/suite-de-contrato.md.
 */
export const CONTRACT_PREFIX = "Contrato";
export const PENDING_PREFIX = "[pendente de funcionalidade]";

export function contract(id: string, title: string, body: () => void) {
  describe(`${CONTRACT_PREFIX} (${id}) ${title}`, body);
}

/**
 * Contrato escrito antes da funcionalidade existir. Fica como teste "todo": aparece no relatório como pendente,
 * nunca como verde. Quando a funcionalidade entrar, troque por `it(...)` no mesmo PR.
 */
export function pendingFeature(title: string, details: { criterion: string; dependsOn: string }) {
  it.todo(`${PENDING_PREFIX} ${title} | critério: ${details.criterion} | depende de: ${details.dependsOn}`);
}
