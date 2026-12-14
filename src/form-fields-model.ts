export type FormKind = "validity" | "stockout" | "price";
export type AnswerType = "product" | "date" | "integer" | "money" | "text" | "yes_no" | "number";
/** `locked`: campo do sistema (não sai nem muda de tipo). `adjustable`: campo do sistema que a Empresa ainda pode desativar ou tornar obrigatório. */
export type FormField = { key: string; label: string; answerType: AnswerType; required: boolean; active: boolean; locked: boolean; adjustable?: boolean };

export const formSections: Array<{kind: FormKind; title: string; description: string}> = [
  { kind: "validity", title: "Registrar Validade", description: "Campos do registro de validade de produto." },
  { kind: "stockout", title: "Registrar Ruptura", description: "Campos do registro de ruptura de estoque." },
  { kind: "price", title: "Pesquisa de Preço", description: "Campos da pesquisa de preços no PDV." },
];

export const coreFields: Record<FormKind, FormField[]> = {
  validity: [
    { key: "product_id", label: "Produto", answerType: "product", required: true, active: true, locked: true },
    { key: "expiration_date", label: "Data de validade", answerType: "date", required: true, active: true, locked: true },
    { key: "quantity", label: "Quantidade", answerType: "integer", required: true, active: true, locked: true },
  ],
  stockout: [
    { key: "product_id", label: "Produto", answerType: "product", required: true, active: true, locked: true },
    { key: "observation", label: "Observação", answerType: "text", required: false, active: true, locked: true, adjustable: true },
  ],
  price: [
    { key: "product_id", label: "Produto", answerType: "product", required: true, active: true, locked: true },
    { key: "observed_price", label: "Preço observado", answerType: "money", required: true, active: true, locked: true },
    { key: "competitor_name", label: "Concorrente", answerType: "text", required: false, active: true, locked: true, adjustable: true },
    { key: "competitor_price", label: "Preço do concorrente", answerType: "money", required: false, active: true, locked: true, adjustable: true },
  ],
};

export const extraAnswerTypes: Array<{value: AnswerType; label: string}> = [
  { value: "text", label: "Texto" }, { value: "number", label: "Número" },
  { value: "date", label: "Data" }, { value: "yes_no", label: "Sim ou não" },
];
