# 04: PDVs fora do caminho e ordem mais curta (só sugestão)

**What to build:** Na visão Rota, o Admin vê quais paradas estão "fora do caminho" (o desvio que cada uma causa) e pode pedir uma ordem de paradas mais curta, com os km economizados. Nada muda sozinho: "Aplicar na Rota" chama a edição de Rota que já existe (`PUT /routes/:id/stops`), que gera Revisão com o Admin como autor. Spec: `agentes-planejador-de-rotas`, funções `outOfWayStops` e `shorterOrder`.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] `outOfWayStops`: desvio = d(anterior, parada) + d(parada, próxima) − d(anterior, próxima); marca a parada com desvio ≥ `OUT_OF_WAY_MIN_KM` (5) e ≥ `OUT_OF_WAY_SHARE` (0,30) do km da Rota; primeira e última medem pela perna única. Constantes do sistema, a calibrar.
- [ ] `shorterOrder`: vizinho mais próximo a partir da primeira parada atual, melhorado por 2-opt; no máximo 40 paradas (acima disso não sugere e diz o motivo); a ordem sugerida nunca é pior que a atual; devolve a nova ordem e os km economizados.
- [ ] `POST /api/route-planner/routes/:routeId/suggest-order` não grava nada; só `admin`; Rota de outra Empresa responde "não encontrado".
- [ ] A tela mostra a ordem atual e a sugerida lado a lado, com os km economizados e "estimativa".
- [ ] "Aplicar na Rota" só aparece para Rota de hoje ou futura (dia fechado é travado) e usa a edição de Rota existente; a Revisão registra o Admin como autor e a origem "Planejador".
- [ ] Parada sem coordenada fica fora do cálculo e mantém a posição dela na ordem sugerida, com aviso.
- [ ] Testes: Rota já ótima não sugere troca; Rota com um PDV distante marca o PDV; empate de distância; mais de 40 paradas; aplicar a ordem gera Revisão (reaproveitando os testes de `route-revision`); Rota de dia fechado recusa aplicar.
