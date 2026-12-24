# 02: Análise de uma Rota (km e combustível estimados)

**What to build:** O Admin escolhe uma Rota (Promotor e data) e vê o km estimado perna a perna, na ordem em que a Rota está, o combustível estimado e as paradas que ficaram de fora por falta de coordenada. A distância vem da interface própria `DistanceProvider`, com a estimativa própria (linha reta vezes fator de circuidade 1,3) como única implementação. Tudo rotulado "estimativa", com origem e data do cálculo. Spec: `agentes-planejador-de-rotas`, seções "Provedor de matriz", "Análise por código", "API" e "Tela".

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Módulo puro `src/route-planner-analysis.ts` com `estimateRouteKm` e `fuelCost`, sem banco e sem rede; `DistanceProvider` como interface injetada e `StraightLineProvider` usando `haversineMeters` de `src/gps-points.ts` vezes `ROUTE_CIRCUITY_FACTOR = 1.3`.
- [x] Parada sem coordenada sai do cálculo e volta numa lista; o resultado diz `partial` quando há alguma; Rota só com paradas sem coordenada responde sem número, com o motivo.
- [x] Combustível em inteiros (centavos), arredondando uma vez no fim; sem parâmetros da ficha 01, mostra o km e o aviso "combustível não calculado: cadastre preço e consumo".
- [x] `GET /api/route-planner/routes/:routeId/analysis` devolve km, pernas, combustível, paradas sem coordenada, `source` ("estimativa"), `calculatedAt`; usa a Revisão vigente da Rota (Rota fechada usa a Revisão entregue, a mesma da Cobertura).
- [x] Só `admin`; Rota ou PDV de outra Empresa responde "não encontrado".
- [x] Aba "Planejador" no painel, visão Rota: escolhe Promotor e data e mostra pernas, km, combustível e a lista de PDVs sem coordenada; o texto "estimativa" fica ao lado de todo km e custo.
- [x] Sem ranking, sem comparação de Promotores por km e sem campo de hora (ADR 0007).
- [x] Testes: funções puras (uma parada, duas, muitas, sem coordenada, todas sem coordenada, arredondamento) e pela API (perfis, isolamento, Revisão vigente, Rota inexistente).

## Andamento (23/12/2026)

- **Entregue** (branch `feat/planejador-analise-de-rota`, sem migration): `src/route-planner-analysis.ts` (puro: `DistanceProvider`, `StraightLineProvider`, `estimateRouteKm`, `fuelCost`), `GET /api/route-planner/routes/:routeId/analysis` (`src/route-planner-routes.ts`, só `admin`) e a visão **Rota** na tela Planejador (Promotor, data, pernas, km, combustível, PDVs sem coordenada).
- **Revisão:** Rota de dia fechado, no fuso da Região do Promotor, e com entrega usa a última Revisão entregue; todo o resto usa a última. A resposta diz qual (`revision.basis`: `entregue` ou `vigente`).
- **Decisões de borda:** uma única parada com coordenada entre várias sem coordenada não vira "0 km" (responde sem número, "Menos de duas paradas com coordenada"); parada sem coordenada sai e as vizinhas com coordenada se ligam, com `partial: true`; o km é arredondado a 0,1 só na resposta, e o combustível sai da distância exata, arredondado uma vez em centavos.
- Feito com TDD: testes vermelhos primeiro (módulo puro, API, visão, painel), depois o código.
- **Não testado num navegador:** a tela foi verificada por teste de renderização e typecheck, não aberta no painel.
