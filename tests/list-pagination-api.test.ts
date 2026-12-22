import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
const TOTAL = 27;
const pad = (n: number) => String(n).padStart(2, "0");

beforeEach(async () => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  admin = h.addUser({ role: "admin", username: "Admin Um" });
  for (let n = 1; n <= TOTAL; n++) {
    await post("/api/pdvs", { name: `Mercado ${pad(n)}`, clifor: `CL${pad(n)}`, regionId: "r1", city: n % 2 ? "Campinas" : "Sorocaba" });
    await post("/api/products", { name: `Produto ${pad(n)}`, brand: n % 2 ? "Alfa" : "Beta", sku: `SKU${pad(n)}`, suggestedPrice: null });
    h.addUser({ role: "promotor", regionId: "r1", username: `Promotor ${pad(n)}` });
  }
});

const post = (path: string, body: unknown) => h.request(path, { method: "POST", token: admin.token, body });
const get = (path: string, token = admin.token) => h.request(path, { token });

describe.each([
  { name: "PDVs", path: "/api/pdvs", key: "pdvs", firstLabel: "Mercado 01", search: "CL07", searchHit: "Mercado 07", expectedTotal: TOTAL },
  { name: "Produtos", path: "/api/products", key: "products", firstLabel: "Produto 01", search: "SKU07", searchHit: "Produto 07", expectedTotal: TOTAL },
  { name: "Usuários", path: "/api/users", key: "users", firstLabel: "Admin Um", search: "Promotor 07", searchHit: "Promotor 07", expectedTotal: TOTAL + 1 },
])("Lista de $name paginada", ({ path, key, firstLabel, search, searchHit, expectedTotal }) => {
  const label = (row: Record<string, unknown>) => String(row.name ?? row.username);

  it("sem page nem q devolve a lista inteira, como antes (telas que usam a lista como escolha)", async () => {
    const res = await get(path);
    expect(res.status).toBe(200);
    expect(res.json[key]).toHaveLength(expectedTotal);
    expect(res.json.page).toBeUndefined();
    expect(res.json.hasMore).toBeUndefined();
  });

  it("devolve a página pedida, em ordem, com hasMore até a última", async () => {
    const first = await get(`${path}?page=1&pageSize=10`);
    expect(first.status).toBe(200);
    expect(first.json[key]).toHaveLength(10);
    expect(first.json).toMatchObject({ page: 1, pageSize: 10, hasMore: true });
    expect(label(first.json[key][0])).toBe(firstLabel);

    // Soma de todas as páginas = a lista inteira, na mesma ordem, sem repetir nem pular linha.
    const walked: string[] = [];
    let page = 1;
    for (;;) {
      const res = await get(`${path}?page=${page}&pageSize=10`);
      walked.push(...res.json[key].map((row: Record<string, unknown>) => String(row.id)));
      if (!res.json.hasMore) break;
      page += 1;
    }
    const whole = (await get(path)).json[key].map((row: Record<string, unknown>) => String(row.id));
    expect(page).toBe(Math.ceil(expectedTotal / 10));
    expect(walked).toHaveLength(expectedTotal);
    expect(new Set(walked).size).toBe(expectedTotal);
    expect(walked).toEqual(whole);
  });

  it("a última página vem sem hasMore e página além do fim vem vazia", async () => {
    const beyond = await get(`${path}?page=99&pageSize=100`);
    expect(beyond.status).toBe(200);
    expect(beyond.json[key]).toEqual([]);
    expect(beyond.json.hasMore).toBe(false);
  });

  it("busca por texto filtra no servidor", async () => {
    const res = await get(`${path}?q=${encodeURIComponent(search)}`);
    expect(res.status).toBe(200);
    expect(res.json[key]).toHaveLength(1);
    expect(label(res.json[key][0])).toBe(searchHit);
    expect(res.json).toMatchObject({ page: 1, hasMore: false });
  });

  it("% e _ na busca valem como letras, não como curinga", async () => {
    const res = await get(`${path}?q=${encodeURIComponent("%")}`);
    expect(res.json[key]).toEqual([]);
    expect((await get(`${path}?q=${encodeURIComponent("_")}`)).json[key]).toEqual([]);
  });

  it("recusa page e pageSize inválidos", async () => {
    for (const query of ["page=0", "page=abc", "page=1&pageSize=5", "page=1&pageSize=101", "page=1&pageSize=x"]) {
      expect((await get(`${path}?${query}`)).status).toBe(400);
    }
  });

  it("segue exigindo Admin", async () => {
    const promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Quem Pede" });
    expect((await get(`${path}?page=1`, promoter.token)).status).toBe(403);
  });
});

describe("Lista de PDVs: busca por cidade", () => {
  it("encontra pela cidade e pagina o resultado", async () => {
    const res = await get(`/api/pdvs?q=Sorocaba&page=1&pageSize=10`);
    const sorocaba = Math.floor(TOTAL / 2);
    expect(res.json.pdvs).toHaveLength(Math.min(10, sorocaba));
    expect(res.json.hasMore).toBe(sorocaba > 10);
  });
});
