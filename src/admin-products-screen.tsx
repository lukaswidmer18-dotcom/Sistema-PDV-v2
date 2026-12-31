import { type FormEvent, useEffect, useState } from "react";
import { type Pdv, type Product } from "./app-types";
import { formatCurrency, requestJson } from "./app-helpers";
import { EmptyState, ErrorNotice, PanelHeading } from "./app-shared";
import { CheckCircle2, Plus } from "lucide-react";
import { ListSearch } from "./list-pager";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnState } from "./use-column-view";
import { PRODUCT_COLUMNS } from "./cadastro-columns";
import { ExportButtons } from "./export-buttons";
import { usePagedList } from "./use-paged-list";

export function ProductsScreen({ onCreated }: { onCreated?: () => void } = {}) {
  const columns = useColumnState(300);
  const list = usePagedList<Product>("/api/products", "products", undefined, columns.query);
  const rows = list.rows;
  const [form, setForm] = useState({ name: "", brand: "", sku: "", suggestedPrice: "" });
  const [error, setError] = useState("");
  async function create(event: FormEvent) {
    event.preventDefault();
    try {
      await requestJson("/api/products", {
        method: "POST",
        body: JSON.stringify({ ...form, suggestedPrice: form.suggestedPrice === "" ? null : Number(form.suggestedPrice) }),
      });
      list.showMatching(form.sku);
      onCreated?.();
      setForm({ name: "", brand: "", sku: "", suggestedPrice: "" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao criar produto");
    }
  }
  return (
    <section className="panel data-panel">
      <PanelHeading eyebrow="Cadastros" title="Produtos" />
      <form className="inline-form" onSubmit={create}>
        <label>
          Nome
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        </label>
        <label>
          Marca
          <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
        </label>
        <label>
          Código do Produto
          <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} required />
        </label>
        <label>
          Preço sugerido
          <input
            type="number"
            min="0"
            step="0.01"
            value={form.suggestedPrice}
            onChange={(e) => setForm({ ...form, suggestedPrice: e.target.value })}
          />
        </label>
        <button className="primary-button">
          <Plus size={17} /> Adicionar
        </button>
      </form>
      <ErrorNotice error={error || list.error} />
      <ListSearch label="Buscar produto (nome, marca ou código)" value={list.search} onChange={list.setSearch} />
      <ExportButtons report="products" query={[new URLSearchParams({ q: list.appliedSearch }).toString(), columns.query].filter(Boolean).join("&")} disabled={!rows.length} />
      <div className="table-wrap">
        <table>
          <ColumnHead columns={PRODUCT_COLUMNS} state={columns.state} onFilter={columns.setFilter} onSort={columns.toggleSort} />
          <tbody>
            {!rows.length && !list.loading && columns.active ? <ColumnEmptyRow span={PRODUCT_COLUMNS.length} active onClear={columns.clear} message="" /> : null}
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td>{row.brand || "—"}</td>
                <td>{row.sku || "—"}</td>
                <td>{formatCurrency(row.suggested_price)}</td>
                <td>{row.active ? "Ativo" : "Inativo"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && !list.loading && !columns.active ? (list.appliedSearch
          ? <EmptyState title="Nenhum produto encontrado" description="Nenhum produto combina com a busca." />
          : <EmptyState title="Nenhum produto" description="Cadastre produtos para usar nas visitas." />) : null}
      </div>
      <TableFooter label="Páginas de produtos" active={columns.active} onClear={columns.clear} page={list.page} hasMore={list.hasMore} loading={list.loading} onPage={list.goToPage} truncated={list.truncated} />
    </section>
  );
}

/** Produtos por PDV escolhe entre os Produtos cadastrados: relê a lista quando `refreshKey` muda (Produto novo). */
export function ProductAssignments({ refreshKey = 0 }: { refreshKey?: number } = {}) {
  const [pdvs, setPdvs] = useState<Pdv[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [pdvId, setPdvId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [linksLoaded, setLinksLoaded] = useState(false);

  useEffect(() => {
    Promise.all([requestJson<{ pdvs: Pdv[] }>("/api/pdvs"), requestJson<{ products: Product[] }>("/api/products")])
      .then(([pdvData, productData]) => {
        const activePdvs = pdvData.pdvs.filter((pdv) => pdv.active);
        setPdvs(activePdvs);
        setProducts(productData.products.filter((product) => product.active));
        setPdvId((current) => (activePdvs.some((pdv) => pdv.id === current) ? current : (activePdvs[0]?.id ?? "")));
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Erro ao carregar os cadastros"));
  }, [refreshKey]);

  useEffect(() => {
    setLinksLoaded(false);
    if (!pdvId) {
      setSelectedIds([]);
      return;
    }
    requestJson<{ products: Product[] }>(`/api/pdvs/${pdvId}/products`)
      .then(({ products: linked }) => {
        const ids = linked.map((product) => product.id);
        setSelectedIds(ids);
        setSavedCount(ids.length);
        setError("");
        setLinksLoaded(true);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Erro ao carregar Produtos do PDV"));
  }, [pdvId]);

  async function save() {
    if (!pdvId) return;
    setBusy(true);
    setError("");
    try {
      const result = await requestJson<{ linkedProducts: number }>(`/api/pdvs/${pdvId}/products`, {
        method: "PUT",
        body: JSON.stringify({ productIds: selectedIds }),
      });
      setSavedCount(result.linkedProducts);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Erro ao salvar Produtos do PDV");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel data-panel">
      <PanelHeading eyebrow="Preparação de campo" title="Produtos por PDV" />
      <p className="lede compact">Escolha os Produtos que o Promotor deve encontrar em cada ponto de venda.</p>
      <label className="route-control-label">
        PDV
        <select
          value={pdvId}
          onChange={(event) => {
            setPdvId(event.target.value);
            setSavedCount(null);
            setLinksLoaded(false);
          }}
          disabled={!pdvs.length}
        >
          {pdvs.map((pdv) => (
            <option key={pdv.id} value={pdv.id}>
              {pdv.name} · {pdv.clifor}
            </option>
          ))}
        </select>
      </label>
      <ErrorNotice error={error} />
      {products.length ? (
        <div className="pdv-picker" aria-label="Produtos vinculados ao PDV">
          {products.map((product) => (
            <label className="check-row" key={product.id}>
              <input
                type="checkbox"
                checked={selectedIds.includes(product.id)}
                onChange={(event) =>
                  setSelectedIds((current) => (event.target.checked ? [...current, product.id] : current.filter((id) => id !== product.id)))
                }
              />
              <span>
                {product.name}
                {product.brand ? ` · ${product.brand}` : ""}
              </span>
              {product.sku ? <small>{product.sku}</small> : null}
            </label>
          ))}
        </div>
      ) : (
        <EmptyState title="Cadastre Produtos primeiro" description="Depois, vincule cada Produto aos PDVs atendidos." />
      )}
      <div className="section-actions">
        <button
          className="primary-button"
          type="button"
          onClick={() => void save()}
          disabled={!pdvId || !products.length || !linksLoaded || busy}
        >
          <CheckCircle2 size={17} />
          {busy ? "Salvando..." : "Salvar Produtos do PDV"}
        </button>
        {savedCount !== null ? (
          <p className="form-note" role="status">
            {savedCount} Produto(s) vinculado(s).
          </p>
        ) : null}
      </div>
      {!pdvs.length ? (
        <EmptyState title="Cadastre um PDV primeiro" description="O vínculo de Produtos fica disponível depois do cadastro do PDV." />
      ) : null}
    </section>
  );
}
