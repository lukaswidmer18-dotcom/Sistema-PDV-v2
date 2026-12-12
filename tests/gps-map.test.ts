import { describe,expect,it } from "vitest";
import { openStreetMapEmbedUrl } from "../src/gps-map";

describe("mapa GPS",()=>{
  it("gera um mapa limitado à localização selecionada",()=>{
    const url=new URL(openStreetMapEmbedUrl(-22.9,-47.1));
    expect(url.origin).toBe("https://www.openstreetmap.org");
    expect(url.searchParams.get("marker")).toBe("-22.9,-47.1");
    const bounds=url.searchParams.get("bbox")?.split(",").map(Number)??[];
    expect(bounds).toHaveLength(4);
    expect(bounds[0]).toBeLessThan(-47.1);
    expect(bounds[1]).toBeLessThan(-22.9);
    expect(bounds[2]).toBeGreaterThan(-47.1);
    expect(bounds[3]).toBeGreaterThan(-22.9);
  });
  it("rejeita coordenadas fora da Terra",()=>{
    expect(()=>openStreetMapEmbedUrl(100,0)).toThrow("Coordenadas inválidas");
  });
});
