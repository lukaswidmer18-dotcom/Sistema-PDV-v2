/** Personagem do agente (ficha 10): a tecla do Primor com rosto. Só o desenho; cor e movimento ficam em src/agent-character.css. */
import type { ReactNode } from "react";
import type { AgentKey } from "./agent-catalog";

export type AgentMood = "still" | "idle" | "thinking" | "talking";

/** O que cada agente leva na cabeça. Agente novo no catálogo obriga um desenho aqui. */
const HATS: Readonly<Record<AgentKey, ReactNode>> = {
  route_planner: (
    <>
      <path className="agent-pin" d="M98 8c-15 0-26 11-26 25 0 18 26 36 26 36s26-18 26-36c0-14-11-25-26-25z" />
      <circle className="agent-pin-dot" cx="98" cy="33" r="9" />
    </>
  ),
};

export function AgentCharacter({ agent, mood }: { agent: AgentKey; mood: AgentMood }) {
  return (
    <svg className={`agent-character is-${mood}`} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <rect className="agent-key-shadow" x="44" y="70" width="128" height="120" rx="28" />
      <g className="agent-breathe">
        <g className="agent-press">
          <rect className="agent-key" x="34" y="60" width="128" height="120" rx="28" />
          <rect className="agent-key-bevel" x="47" y="71" width="102" height="88" rx="19" />
          <g className="agent-blink">
            <circle className="agent-eye" cx="76" cy="110" r="15" />
            <circle className="agent-eye" cx="120" cy="110" r="15" />
            <g className="agent-look">
              <circle className="agent-pupil" cx="78" cy="111" r="7" />
              <circle className="agent-pupil" cx="122" cy="111" r="7" />
            </g>
          </g>
          <path className="agent-smile" d="M82 137Q98 151 114 137" />
          <ellipse className="agent-mouth" cx="98" cy="141" rx="14" ry="10" />
          <g className="agent-hat">{HATS[agent]}</g>
        </g>
      </g>
    </svg>
  );
}
