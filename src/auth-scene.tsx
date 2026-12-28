/** Fundo das telas de acesso: o mapa de uma Rota, com PDVs e paradas. Decoração apenas; os nomes e números são fictícios. */
import { CARD, EDGE, Line, paint, Pin, RED, Store } from "./auth-scene-parts";
import "./auth-scene.css";

const ROADS = [
  "M-40 190L520 150L900 40L1960 110", "M-40 560L300 520L760 700L1100 650L1960 720",
  "M140 -40L250 420L200 960", "M1760 -40L1700 470L1800 960",
];
const LEFT_ROUTE = "M150 680C160 640 200 622 250 610S420 560 380 450S200 420 190 330S330 250 470 220";
const RIGHT_ROUTE = "M80 180C180 230 330 200 390 320S330 530 420 670";

const Route = ({ d }: { d: string }) => <Line d={d} color={RED} width={6} dash="4 14" />;

function Streets() {
  return (
    <svg className="auth-scene-streets" viewBox="0 0 1907 912" preserveAspectRatio="xMidYMid slice" focusable="false">
      {ROADS.map((d) => <Line key={d} d={d} color={EDGE} width={34} />)}
      {ROADS.map((d) => <Line key={d} d={d} color={CARD} width={26} />)}
    </svg>
  );
}

function LeftSide() {
  return (
    <svg className="auth-scene-side auth-scene-left" viewBox="0 0 600 900" preserveAspectRatio="xMinYMax meet" focusable="false">
      <Route d={LEFT_ROUTE} />
      <Store x={60} y={660} w={190} h={200} name="MERCADO" />
      <Pin x={250} y={610} done />
      <Pin x={380} y={450} done />
      <Pin x={190} y={330} label="3" />
    </svg>
  );
}

function RightSide() {
  return (
    <svg className="auth-scene-side auth-scene-right" viewBox="0 0 600 900" preserveAspectRatio="xMaxYMax meet" focusable="false">
      <Route d={RIGHT_ROUTE} />
      <Pin x={150} y={214} label="4" />
      <Pin x={390} y={320} label="5" />
      <Store x={330} y={660} w={190} h={200} name="ATACADO" />
    </svg>
  );
}

export function AuthScene() {
  return (
    <div className="auth-scene" aria-hidden="true">
      <Streets />
      <svg className="auth-scene-corner" viewBox="0 0 476 374" focusable="false">
        <path d="M0 0H476L0 374Z" style={{ fill: EDGE }} />
        <path d="M0 0H340L0 255Z" style={{ fill: RED }} />
      </svg>
      <LeftSide />
      <RightSide />
    </div>
  );
}
