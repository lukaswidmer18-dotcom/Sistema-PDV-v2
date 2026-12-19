import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const motion = readFileSync(join(root, "src", "motion.css"), "utf8");
const tokens = readFileSync(join(root, "design", "tokens.css"), "utf8");

/** Corpo (entre as chaves) do primeiro bloco que começa em `header`, ou null. */
function block(css: string, header: string): string | null {
  const start = css.indexOf(header);
  if (start < 0) return null;
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === "{") depth += 1;
    if (css[index] === "}") depth -= 1;
    if (depth === 0) return css.slice(open + 1, index);
  }
  return null;
}

function declaredProperties(body: string): Set<string> {
  return new Set([...body.matchAll(/([a-z-]+)\s*:/g)].map((match) => match[1]));
}

/** Todos os blocos `@media (prefers-reduced-motion: no-preference)`, juntos. */
function motionAllowedCss(css: string): string {
  const header = "@media (prefers-reduced-motion: no-preference)";
  let rest = css;
  let joined = "";
  for (;;) {
    const body = block(rest, header);
    if (body === null) return joined;
    joined += `${body}\n`;
    rest = rest.slice(rest.indexOf(header) + header.length + body.length);
  }
}

describe("motion tokens", () => {
  it("defines the shake and stamp durations as tokens", () => {
    expect(tokens).toMatch(/--pdv-motion-shake:\s*\d+ms/);
    expect(tokens).toMatch(/--pdv-motion-stamp:\s*calc\(/);
  });
});

describe("motion cues", () => {
  const shakeA = block(motion, "@keyframes motion-shake-a");
  const shakeB = block(motion, "@keyframes motion-shake-b");
  const stamp = block(motion, "@keyframes motion-stamp");
  const allowed = motionAllowedCss(motion);

  it("declares the shake and the stamp keyframes", () => {
    expect(shakeA).not.toBeNull();
    expect(shakeB).not.toBeNull();
    expect(stamp).not.toBeNull();
  });

  it("keeps the two shake keyframes identical, so only the name changes between failures", () => {
    expect(shakeA?.replace(/\s+/g, " ").trim()).toBe(shakeB?.replace(/\s+/g, " ").trim());
  });

  it("picks the shake by the phase the component sets, never by aria-invalid alone", () => {
    expect(motion).toMatch(/\.field-shake\[data-shake="1"\][^{]*\{[^}]*animation:\s*motion-shake-b/);
    expect(motion).toMatch(/\.field-shake\[data-shake="0"\][^{]*\{[^}]*animation:\s*motion-shake-a/);
    expect(motion).not.toMatch(/field-shake\[aria-invalid/);
  });

  it("moves only transform and box-shadow", () => {
    const permitted = new Set(["transform", "box-shadow"]);

    for (const body of [shakeA ?? "", shakeB ?? "", stamp ?? ""]) {
      for (const property of declaredProperties(body)) expect(permitted.has(property)).toBe(true);
    }
  });

  it("shakes on the horizontal axis only, in hard steps", () => {
    expect(shakeA).not.toMatch(/translateY|translate\(/);
    expect(motion).toMatch(/animation:\s*motion-shake-a[^;]*step-end/);
    expect(motion).toMatch(/animation:\s*motion-shake-b[^;]*step-end/);
  });

  it("starts every new cue only when the person did not ask for reduced motion", () => {
    for (const name of ["motion-shake-a", "motion-shake-b", "motion-stamp"]) {
      const starts = [...motion.matchAll(new RegExp(`animation:\\s*${name}\\b`, "g"))].length;
      const startsAllowed = [...allowed.matchAll(new RegExp(`animation:\\s*${name}\\b`, "g"))].length;

      expect(starts).toBeGreaterThan(0);
      expect(startsAllowed).toBe(starts);
    }
  });

  it("takes durations from the tokens, never from a literal time", () => {
    const rules = [...motion.matchAll(/animation:\s*motion-(?:shake|stamp)[^;]*;/g)].map((match) => match[0]);

    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      expect(rule).toMatch(/var\(--pdv-motion-(shake|stamp)\)/);
      expect(rule).not.toMatch(/\d+m?s\b/);
    }
  });

  it("keeps the global kill switch for reduced motion", () => {
    const reduce = block(motion, "@media (prefers-reduced-motion: reduce)") ?? "";

    expect(reduce).toMatch(/animation:\s*none\s*!important/);
  });
});
