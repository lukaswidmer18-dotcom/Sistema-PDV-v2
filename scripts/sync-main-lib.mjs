// Regras do script `sync-main.mjs`: o que fazer com o `main` local depois de um `git fetch`. Funções puras: sem git, sem disco, sem rede.
// Princípio: só adianta (fast-forward) o que é seguro. Nunca descarta nada, nunca força, nunca troca de branch.

/** Lê a saída de `git rev-list --left-right --count main...origin/main` ("<à frente>\t<atrás>"). */
export function parseAheadBehind(output) {
  const match = String(output).trim().match(/^(\d+)\s+(\d+)$/);
  if (!match) throw new Error(`Saída inesperada do git rev-list: ${JSON.stringify(output)}`);
  return { ahead: Number(match[1]), behind: Number(match[2]) };
}

/**
 * Decide a ação para o `main` local.
 * state: { branch: string|null (null = HEAD solto), clean: boolean, ahead: number, behind: number }
 * `ahead` = commits que só o main local tem; `behind` = commits que só o origin/main tem.
 * Ações: "none" (nada a fazer), "merge-ff" (main está na branch atual e limpa), "update-ref" (main não está em uso: adianta só a referência),
 * "skip-dirty" (main em uso com alterações locais) e "diverged" (histórico dos dois lados).
 */
export function planSync({ branch, clean, ahead, behind }) {
  if (ahead > 0 && behind > 0) {
    return { action: "diverged", message: `main local e origin/main divergiram (${ahead} só aqui, ${behind} só no origin). Nada foi alterado: resolva à mão antes de continuar.` };
  }
  if (behind === 0) {
    return { action: "none", message: ahead > 0 ? `main local tem ${ahead} commit(s) que o origin/main ainda não tem.` : "main local já está igual ao origin/main." };
  }
  if (branch === "main") {
    return clean
      ? { action: "merge-ff", message: `main local estava ${behind} commit(s) atrás do origin/main: atualizada.` }
      : { action: "skip-dirty", message: `main local está ${behind} commit(s) atrás do origin/main, mas há alterações locais: nada foi alterado. Guarde ou comite e rode git pull --ff-only.` };
  }
  return { action: "update-ref", message: `main local estava ${behind} commit(s) atrás do origin/main: atualizada (a branch ${branch ?? "(HEAD solto)"} não mudou).` };
}

/** Avisos extras sobre o que mudou no intervalo atualizado (lista de caminhos do `git diff --name-only`). */
export function changeNotes(changedFiles) {
  const notes = [];
  if (changedFiles.includes("package-lock.json")) notes.push("package-lock.json mudou: rode npm install.");
  if (changedFiles.some((file) => file.startsWith("db/migrations/"))) notes.push("Há migrations novas em db/migrations/.");
  return notes;
}
