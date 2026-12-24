# 03: Resumo do período, Classe e completude

**What to build:** O Admin vê, por período e Região ou Promotor, o total de Rotas, km estimado, combustível estimado, Visitas completas e km por Visita completa, a distribuição de km e Visitas por Classe A, B e C, os PDVs de Classe C visitados antes do vencimento da Frequência, e o indicador de completude ("Planejador de Rotas: 40%") com o que falta. O retorno é dito "pela Classe" enquanto não houver venda. Spec: `agentes-planejador-de-rotas`, funções `kmByClass`, `classCAboveFrequency`, `completeness` e `GET /summary`.

**Blocked by:** 02

**Status:** ready-for-agent

- [x] `kmByClass`: o km de cada perna é atribuído ao PDV de chegada e somado por Classe, junto com as Visitas completas por Classe.
- [x] `classCAboveFrequency`: lista a Visita completa a PDV de Classe C cujo intervalo desde a Visita completa anterior ao mesmo PDV é menor que o intervalo da Classe C da Empresa (`frequency_settings`, padrão 30 dias, reaproveitando `src/visit-frequency.ts`).
- [x] `completeness`: 70% pela fração de PDVs ativos com coordenada e 30% pelos parâmetros de combustível; devolve também a lista do que falta, em texto; constantes ajustáveis.
- [x] `GET /api/route-planner/summary?from=&to=&regionId=&promoterId=` valida datas, IDs e período de até 92 dias; separa Rotas fechadas de Rotas de hoje em diante ("planejadas"), que nunca entram em nada que seja Cobertura.
- [x] Toda resposta traz `source` e `calculatedAt`; o campo de retorno diz "pela Classe, sem venda no sistema" e nunca calcula retorno financeiro.
- [x] Visão Período na aba Planejador: cartões, tabela por Classe, lista de Classe C acima da Frequência, indicador de completude no topo.
- [x] Sem ranking de Promotores por km ou deslocamento; km por Visita aparece por Região ou período, e por Promotor só dentro do filtro escolhido, sem ordenação por esse número (ADR 0007).
- [x] Testes: Classe C com intervalo menor, igual e maior que a Frequência; Empresa com Frequência própria e com a padrão; período maior que 92 dias recusado; isolamento entre Empresas; completude com 0%, parcial e 100% de coordenadas.

## Andamento (24/12/2026)

- **Entregue** (branch `feat/planejador-resumo-do-periodo`, sem migration): `src/route-planner-summary.ts` (puro: `kmByClass`, `classCAboveFrequency`, `completeness`, `kmPerCompletedVisit`, `validateSummaryPeriod`), `src/route-planner-summary-service.ts` (leitura em lote), `GET /api/route-planner/summary` (só `admin`) e a visão **Período** na tela Planejador, com a completude no topo.
- **Fechada x planejada:** a mesma regra da Cobertura (`route_date` anterior ao corte da Região do Promotor, `routeDayCutoffs`). Promotor sem Região não tem corte e a Rota dele fica "planejada". Rota fechada com entrega usa a Revisão entregue; as demais, a última. Dia sem Rota (`day_off`) e Rota apagada não contam.
- **Visitas completas** do resumo são só as de dias já fechados, pela Região da Jornada (ou a do Promotor), para o km por Visita comparar o mesmo conjunto de dias.
- **Classe C acima da Frequência:** intervalo desde a Visita completa anterior ao mesmo PDV (qualquer Promotor, inclusive de antes do período) menor que `class_c_days` da Empresa; intervalo igual ou maior está no prazo. Com filtro de Região ou Promotor, a Visita de fora do filtro serve de anterior mas não é listada. A resposta lista até 50 PDVs.
- **Teto de leitura:** acima de 50.000 linhas numa consulta, a API responde 422 pedindo período menor ou filtro, em vez de somar um pedaço e passar por total.
- **Sem ranking:** a resposta não tem lista por Promotor; o filtro por Promotor mostra só o recorte pedido (ADR 0007).
- Feito com TDD: testes vermelhos primeiro (puro, API, visão, painel), depois o código.
- **Não testado num navegador:** a tela foi verificada por teste de renderização e typecheck, não aberta no painel.
- **A conferir com dado real:** quantos PDVs ativos das Empresas reais têm coordenada. Com poucos, a completude baixa e o km sai parcial.
