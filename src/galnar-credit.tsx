import horizontalNegative from "../design/marca/galnar/GALNAR_horizontal_negativo.svg";
import horizontalPrincipal from "../design/marca/galnar/GALNAR_horizontal_principal.svg";
import symbolNegative from "../design/marca/galnar/GALNAR_simbolo_negativo.svg";
import symbolPrincipal from "../design/marca/galnar/GALNAR_simbolo_principal.svg";
import "./galnar-credit.css";

/** "light" = fundo claro (logotipo principal); "dark" = fundo escuro (logotipo negativo). */
export type GalnarTone = "light" | "dark";
/** "symbol" = monograma ao lado do texto (compacto); "horizontal" = assinatura completa, para espaços largos. */
export type GalnarVariant = "symbol" | "horizontal";

export interface GalnarCreditProps {
  tone?: GalnarTone;
  variant?: GalnarVariant;
  className?: string;
}

const LOGOS: Record<GalnarVariant, Record<GalnarTone, string>> = {
  symbol: { light: symbolPrincipal, dark: symbolNegative },
  horizontal: { light: horizontalPrincipal, dark: horizontalNegative },
};

/** Só o símbolo oficial, para marca d'água sobre foto. Fica sobre placa clara, por isso é sempre a versão principal. */
export function GalnarMark({ className }: { className?: string }) {
  return <img className={className} src={symbolPrincipal} alt="GALNAR" />;
}

/**
 * Crédito de autoria: "Desenvolvido por GALNAR" com o logotipo oficial do kit de marca, sem alteração.
 * No símbolo o texto identifica a marca, então a imagem é decorativa (alt vazio); na assinatura horizontal a imagem identifica a marca (alt "GALNAR").
 */
export function GalnarCredit({ tone = "light", variant = "symbol", className }: GalnarCreditProps) {
  const classes = ["galnar-credit", `galnar-credit-${variant}`, `galnar-credit-${tone}`, className].filter(Boolean).join(" ");
  const logo = LOGOS[variant][tone];
  if (variant === "horizontal") {
    return (
      <p className={classes}>
        <span className="galnar-credit-label">Desenvolvido por</span>
        <img className="galnar-credit-logo" src={logo} alt="GALNAR" />
      </p>
    );
  }
  return (
    <p className={classes}>
      <img className="galnar-credit-logo" src={logo} alt="" />
      <span className="galnar-credit-label">Desenvolvido por <strong>GALNAR</strong></span>
    </p>
  );
}
