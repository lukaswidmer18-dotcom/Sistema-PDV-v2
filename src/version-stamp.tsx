import "./version-stamp.css";
import { useEffect, useState } from "react";
import { loadEnvironmentInfo, versionStampText } from "./environment-info";

type Props = {
  /** "light" = fundo claro; "dark" = barra lateral escura. */
  tone?: "light" | "dark";
  className?: string;
};

/**
 * Carimbo discreto com o ambiente e a versão publicada ("Produção · versão 93a647f"), para saber, em qualquer tela, o que está no ar.
 * Sem rede ou sem versão informada (Worker antigo, desenvolvimento local) não desenha nada: o app abre offline e o carimbo nunca atrapalha.
 */
export function VersionStamp({ tone = "light", className }: Props) {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadEnvironmentInfo().then((info) => {
      if (active) setText(versionStampText(info));
    });
    return () => {
      active = false;
    };
  }, []);

  if (!text) return null;
  return <p className={["version-stamp", `version-stamp-${tone}`, className].filter(Boolean).join(" ")}>{text}</p>;
}
