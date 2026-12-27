import { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { requestJson } from "./app-helpers";
import { ErrorNotice, PanelHeading } from "./app-shared";
import { ContentBoxesTab } from "./content-boxes-tab";
import { ContentPhotoTab } from "./content-photo-tab";
import { ContentPriceTab } from "./content-price-tab";
import { EMPTY_OPTIONS, type ContentOptions } from "./content-report-parts";
import { ContentStockoutTab } from "./content-stockout-tab";
import { ContentValidityTab } from "./content-validity-tab";
import "./content-screen.css";

type TabKey = "caixas" | "validade" | "ruptura" | "preco" | "fotos";
const TABS: ReadonlyArray<{ key: TabKey; label: string }> = [{ key: "caixas", label: "Caixas abertas" }, { key: "validade", label: "Validade" }, { key: "ruptura", label: "Ruptura" }, { key: "preco", label: "Preço" }, { key: "fotos", label: "Fotos" }];
/** Filtros que valem para qualquer aba e por isso seguem junto quando a pessoa troca de aba. */
const SHARED_PARAMS = ["from", "to", "regionId", "promoterId", "pdvId", "productId", "q", "situation"];

function tabFromAddress(): TabKey {
  const requested = new URLSearchParams(window.location.search).get("aba");
  return TABS.find((tab) => tab.key === requested)?.key ?? "caixas";
}

/** Troca a aba mantendo o período e os filtros comuns; visão, ordem e página voltam ao padrão da aba nova. */
function addressForTab(tab: TabKey): string {
  const current = new URLSearchParams(window.location.search);
  const next = new URLSearchParams({ tela: "conteudo" });
  if (tab !== "caixas") next.set("aba", tab);
  for (const key of SHARED_PARAMS) { const value = current.get(key); if (value && (key !== "productId" || (tab !== "caixas" && tab !== "fotos"))) next.set(key, value); }
  return `${window.location.pathname}?${next}`;
}

/** Área Conteúdo: abas de relatório do que o Promotor registra, todas com os mesmos filtros comuns. */
export function ContentScreen() {
  const [tab, setTab] = useState<TabKey>(tabFromAddress);
  const [options, setOptions] = useState<ContentOptions>(EMPTY_OPTIONS);
  const [optionsError, setOptionsError] = useState("");

  useEffect(() => {
    requestJson<ContentOptions>("/api/content/filters").then(setOptions).catch((cause) => setOptionsError(cause instanceof Error ? cause.message : "Não foi possível carregar os filtros"));
  }, []);

  function switchTab(next: TabKey) {
    if (next === tab) return;
    window.history.replaceState(window.history.state, "", addressForTab(next));
    setTab(next);
  }

  return (
    <section className="panel data-panel content-screen">
      <PanelHeading eyebrow="Conteúdo" title="Relatórios do que o Promotor registra" icon={FileText} />
      <div className="content-tabs" role="tablist" aria-label="Relatórios de Conteúdo">
        {TABS.map((item) => (
          <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} className={`content-tab${tab === item.key ? " is-active" : ""}`} onClick={() => switchTab(item.key)}>{item.label}</button>
        ))}
      </div>
      <ErrorNotice error={optionsError} />
      {tab === "caixas" ? <ContentBoxesTab key="caixas" options={options} /> : null}
      {tab === "validade" ? <ContentValidityTab key="validade" options={options} /> : null}
      {tab === "ruptura" ? <ContentStockoutTab key="ruptura" options={options} /> : null}
      {tab === "preco" ? <ContentPriceTab key="preco" options={options} /> : null}
      {tab === "fotos" ? <ContentPhotoTab key="fotos" options={options} /> : null}
    </section>
  );
}
