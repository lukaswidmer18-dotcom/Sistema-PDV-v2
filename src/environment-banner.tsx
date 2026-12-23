import "./environment-banner.css";
import { useEffect, useState } from "react";
import { loadEnvironmentBanner, titleWithEnvironment } from "./environment-info";

/** Faixa no topo de toda tela da homologação. Em produção não desenha nada. */
export function EnvironmentBanner() {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadEnvironmentBanner().then((banner) => {
      if (!active || !banner) return;
      document.title = titleWithEnvironment(document.title, banner);
      setText(banner);
    });
    return () => {
      active = false;
    };
  }, []);

  return text ? (
    <p className="environment-banner" role="status">
      {text}
    </p>
  ) : null;
}
