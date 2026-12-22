// Atualiza o `main` local com o `origin/main` (fast-forward) ao abrir uma sessão ou quando você rodar `npm run sync`.
// O merge no GitHub não atualiza o clone local; sem isto o clone fica para trás e o trabalho parece "atrás do que foi feito".
// Seguro por construção: só adianta o que é fast-forward, não descarta, não força, não troca de branch. Sem rede ou com erro, avisa e sai com 0
// (um hook de sessão nunca deve travar o trabalho).
import { spawnSync } from "node:child_process";
import { changeNotes, parseAheadBehind, planSync } from "./sync-main-lib.mjs";

const FETCH_TIMEOUT_MS = 25_000;

function git(args, timeout = 15_000) {
  const result = spawnSync("git", args, { encoding: "utf8", windowsHide: true, timeout });
  return { ok: result.status === 0, out: (result.stdout ?? "").trim(), err: (result.stderr ?? "").trim() };
}

function say(message) {
  console.log(`[sync-main] ${message}`);
}

function main() {
  if (!git(["rev-parse", "--is-inside-work-tree"]).ok) return say("não é um repositório git: nada a fazer.");
  const fetched = git(["fetch", "origin", "--prune"], FETCH_TIMEOUT_MS);
  if (!fetched.ok) return say(`não consegui consultar o origin (${fetched.err.split("\n")[0] || "sem resposta"}): main local NÃO foi conferida.`);
  if (!git(["rev-parse", "--verify", "-q", "refs/heads/main"]).ok) return say("não existe branch main local: nada a fazer.");

  const counts = git(["rev-list", "--left-right", "--count", "main...origin/main"]);
  if (!counts.ok) return say(`não consegui comparar main com origin/main: ${counts.err}`);
  const { ahead, behind } = parseAheadBehind(counts.out);
  const branch = git(["symbolic-ref", "--short", "-q", "HEAD"]).out || null;
  const clean = git(["status", "--porcelain"]).out === "";
  const plan = planSync({ branch, clean, ahead, behind });

  const before = git(["rev-parse", "main"]).out;
  if (plan.action === "merge-ff") {
    const merged = git(["merge", "--ff-only", "origin/main"], 60_000);
    if (!merged.ok) return say(`fast-forward recusado, nada foi alterado: ${merged.err.split("\n")[0]}`);
  } else if (plan.action === "update-ref") {
    const updated = git(["fetch", "origin", "main:main"]);
    if (!updated.ok) return say(`não consegui adiantar a referência main (talvez ela esteja aberta em outra pasta de trabalho): ${updated.err.split("\n")[0]}`);
  }

  say(plan.message);
  if (plan.action === "merge-ff" || plan.action === "update-ref") {
    const recent = git(["log", "--format=%h %s", "-5", `${before}..main`]).out.split("\n").filter(Boolean);
    if (recent.length) say(`últimos commits novos:\n${recent.map((line) => `  ${line}`).join("\n")}`);
    const changed = git(["diff", "--name-only", before, "main"]).out.split("\n").filter(Boolean);
    for (const note of changeNotes(changed)) say(note);
  }
}

try {
  main();
} catch (error) {
  say(`erro inesperado, nada foi alterado: ${error instanceof Error ? error.message : String(error)}`);
}
