/**
 * No celular cada linha de tabela vira um cartão e o cabeçalho some (styles.css). O nome da coluna vai para o `data-label`
 * da célula, de onde o CSS o lê. Quem já escreve `data-label` na própria tela continua valendo.
 */

interface HeaderCell {
  text: string;
  span: number;
}

/** Rótulo de cada célula de uma linha. Célula que atravessa colunas (aviso de lista vazia) fica sem rótulo. */
export function cellLabels(headers: HeaderCell[], cellSpans: number[]): string[] {
  const columns = headers.flatMap(({ text, span }) => Array<string>(span).fill(text.replace(/[▲▼]/g, "").trim()));
  let column = 0;
  return cellSpans.map((span) => {
    const label = span > 1 ? "" : (columns[column] ?? "");
    column += span;
    return label;
  });
}

/** Linha com os nomes das colunas: a última do cabeçalho, pulando as de filtro (column-head.tsx). */
export function headerRowIndex(rowClasses: readonly string[]): number {
  return rowClasses.map((name) => !name.split(" ").includes("column-extra-row")).lastIndexOf(true);
}

function labelTable(table: HTMLTableElement): void {
  const rows = Array.from(table.tHead?.rows ?? []);
  const head = rows[headerRowIndex(rows.map((row) => row.className))];
  if (!head) return;
  const headers = Array.from(head.cells, (cell) => ({ text: cell.textContent ?? "", span: cell.colSpan }));
  for (const body of Array.from(table.tBodies)) {
    for (const row of Array.from(body.rows)) {
      const cells = Array.from(row.cells);
      cellLabels(headers, cells.map((cell) => cell.colSpan)).forEach((label, index) => {
        const cell = cells[index];
        const writtenByScreen = cell.dataset.label !== undefined && cell.dataset.autoLabel === undefined;
        if (writtenByScreen || cell.dataset.label === label) return;
        cell.dataset.label = label;
        cell.dataset.autoLabel = "";
      });
    }
  }
}

/** Rotula as tabelas que já estão na tela e as que aparecerem depois. Só mexe em atributo, que o observador não escuta. */
export function installTableLabels(root: HTMLElement): void {
  const run = () => root.querySelectorAll<HTMLTableElement>(".table-wrap table").forEach(labelTable);
  new MutationObserver(run).observe(root, { childList: true, subtree: true, characterData: true });
  run();
}
