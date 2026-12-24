# 04: PDVs fora do caminho e ordem mais curta (só sugestão)

**What to build:** Na visão Rota, o Admin vê quais paradas estão "fora do caminho" (o desvio que cada uma causa) e pode pedir uma ordem de paradas mais curta, com os km economizados. Nada muda sozinho: "Aplicar na Rota" chama a edição de Rota que já existe (`PUT /routes/:id/stops`), que gera Revisão com o Admin como autor. Spec: `agentes-planejador-de-rotas`, funções `outOfWayStops` e `shorterOrder`.

**Blocked by:** 02

**Status:** ready-for-agent (entregue em 24/12/2026, aguardando PR)

- [x] `outOfWayStops`: desvio = d(anterior, parada) + d(parada, próxima) − d(anterior, próxima); marca a parada com desvio ≥ `OUT_OF_WAY_MIN_KM` (5) e ≥ `OUT_OF_WAY_SHARE` (0,30) do km da Rota; primeira e última medem pela perna única. Constantes do sistema, a calibrar.
- [x] `shorterOrder`: vizinho mais próximo a partir da primeira parada atual, melhorado por 2-opt; no máximo 40 paradas (acima disso não sugere e diz o motivo); a ordem sugerida nunca é pior que a atual; devolve a nova ordem e os km economizados.
- [x] `POST /api/route-planner/routes/:routeId/suggest-order` não grava nada; só `admin`; Rota de outra Empresa responde "não encontrado".
- [x] A tela mostra a ordem atual e a sugerida lado a lado, com os km economizados e "estimativa".
- [x] "Aplicar na Rota" só aparece para Rota de hoje ou futura (dia fechado é travado) e usa a edição de Rota existente; a Revisão registra o Admin como autor e a origem "Planejador".
- [x] Parada sem coordenada fica fora do cálculo e mantém a posição dela na ordem sugerida, com aviso.
- [x] Testes: Rota já ótima não sugere troca; Rota com um PDV distante marca o PDV; empate de distância; mais de 40 paradas; aplicar a ordem gera Revisão (reaproveitando os testes de `route-revision`); Rota de dia fechado recusa aplicar.

## Andamento (24/12/2026)

- **Entregue** (branch `feat/planejador-fora-do-caminho`, sem migration): `src/route-planner-order.ts` (puro: `outOfWayStops`, `shorterOrder`), `outOfWay` na análise da Rota, `POST /api/route-planner/routes/:routeId/suggest-order` (só `admin`, não grava) e, na visão Rota, o botão "Ver ordem mais curta" com as duas ordens lado a lado, a economia e "Aplicar na Rota" (com confirmação).
- **Origem "Planejador":** nova origem de Revisão `planner` (rótulo "Planejador de Rotas"), pedida pelo `PUT /routes/:id/stops` com `origin: "planner"`. A coluna `source` é texto livre, então não há migration.
- **Achado:** a Repetição só respeita como "exceção" as origens listadas em `INTENT_SOURCES`. Sem incluir `planner` ali, a próxima geração da Repetição poderia desfazer a ordem aplicada. Incluí e há teste de regressão em `tests/route-repetition-api.test.ts` (falha sem o ajuste).
- **Escolhas minhas:** o vizinho mais próximo parte da primeira parada atual, que fica fixa (a Rota não tem ponto de partida da casa do Promotor); com menos de 3 paradas com coordenada ou economia abaixo de 0,1 km não há sugestão; a regra de desvio manda a primeira e a última parada pela perna única, então numa Rota de 3 ou 4 paradas a primeira ou a última pode ser marcada só por ser uma perna longa. Calibrar com Rota real.
- Feito com TDD: testes vermelhos primeiro (puro, API, visão), depois o código.
- **Não testado num navegador:** a tela foi verificada por teste de renderização e typecheck, não aberta no painel.
