/**
 * Colunas filtráveis de Usuários, PDVs e Produtos (ticket 30), as mesmas na tela e no servidor.
 * As opções de Região vêm do cadastro e a tela as acrescenta.
 */
import type { PdvListRow, ProductListRow, UserListRow } from "./cadastro-lists";
import type { Column, ColumnOption } from "./column-view";
import { roleLabels } from "./app-types";

const activeOptions: readonly ColumnOption[] = [{ value: "1", label: "Ativo" }, { value: "0", label: "Inativo" }];
const classOptions: readonly ColumnOption[] = ["A", "B", "C"].map((value) => ({ value, label: value }));

type UserRow = Pick<UserListRow, "username" | "email" | "role" | "region_id" | "region_name" | "active">;
type PdvRow = Pick<PdvListRow, "name" | "clifor" | "address" | "city" | "state" | "latitude" | "region_id" | "region_name" | "pdv_class" | "active">;
type ProductRow = Pick<ProductListRow, "name" | "brand" | "sku" | "suggested_price" | "active">;

export const USER_COLUMNS: readonly Column<UserRow>[] = [
  { key: "name", label: "Nome", kind: "text", value: (row) => row.username },
  { key: "email", label: "E-mail", kind: "text", value: (row) => row.email },
  { key: "role", label: "Perfil", kind: "choice", allLabel: "Todos", value: (row) => row.role, options: Object.entries(roleLabels).map(([value, label]) => ({ value, label })) },
  { key: "region", label: "Região", kind: "choice", value: (row) => row.region_id, sortValue: (row) => row.region_name },
  { key: "status", label: "Status", kind: "choice", allLabel: "Todos", value: (row) => row.active, options: activeOptions },
  { key: "actions", label: "Ação" },
];

export const PDV_COLUMNS: readonly Column<PdvRow>[] = [
  { key: "name", label: "PDV", kind: "text", value: (row) => row.name },
  { key: "clifor", label: "Clifor", kind: "text", value: (row) => row.clifor },
  { key: "address", label: "Endereço", kind: "text", value: (row) => row.address || [row.city, row.state].filter(Boolean).join(" / ") },
  { key: "coordinates", label: "Coordenada", kind: "choice", value: (row) => (row.latitude === null || row.latitude === undefined ? "none" : "set"), options: [{ value: "set", label: "Com" }, { value: "none", label: "Sem" }] },
  { key: "region", label: "Região", kind: "choice", value: (row) => row.region_id, sortValue: (row) => row.region_name },
  { key: "class", label: "Classe", kind: "choice", value: (row) => row.pdv_class ?? "C", options: classOptions },
  { key: "status", label: "Status", kind: "choice", allLabel: "Todos", value: (row) => row.active, options: activeOptions },
  { key: "actions", label: "Ação", hideLabel: true },
];

export const PRODUCT_COLUMNS: readonly Column<ProductRow>[] = [
  { key: "name", label: "Produto", kind: "text", value: (row) => row.name },
  { key: "brand", label: "Marca", kind: "text", value: (row) => row.brand },
  { key: "sku", label: "SKU", kind: "text", value: (row) => row.sku },
  { key: "price", label: "Preço sugerido", kind: "number", value: (row) => row.suggested_price },
  { key: "status", label: "Status", kind: "choice", allLabel: "Todos", value: (row) => row.active, options: activeOptions },
];
