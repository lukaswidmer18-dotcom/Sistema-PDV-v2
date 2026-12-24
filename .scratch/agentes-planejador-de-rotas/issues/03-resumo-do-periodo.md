# 03: Resumo do período, Classe e completude

**What to build:** O Admin vê, por período e Região ou Promotor, o total de Rotas, km estimado, combustível estimado, Visitas completas e km por Visita completa, a distribuição de km e Visitas por Classe A, B e C, os PDVs de Classe C visitados antes do vencimento da Frequência, e o indicador de completude ("Planejador de Rotas: 40%") com o que falta. O retorno é dito "pela Classe" enquanto não houver venda. Spec: `agentes-planejador-de-rotas`, funções `kmByClass`, `classCAboveFrequency`, `completeness` e `GET /summary`.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] `kmByClass`: o km de cada perna é atribuído ao PDV de chegada e somado por Classe, junto com as Visitas completas por Classe.
- [ ] `classCAboveFrequency`: lista a Visita completa a PDV de Classe C cujo intervalo desde a Visita completa anterior ao mesmo PDV é menor que o intervalo da Classe C da Empresa (`frequency_settings`, padrão 30 dias, reaproveitando `src/visit-frequency.ts`).
- [ ] `completeness`: 70% pela fração de PDVs ativos com coordenada e 30% pelos parâmetros de combustível; devolve também a lista do que falta, em texto; constantes ajustáveis.
- [ ] `GET /api/route-planner/summary?from=&to=&regionId=&promoterId=` valida datas, IDs e período de até 92 dias; separa Rotas fechadas de Rotas de hoje em diante ("planejadas"), que nunca entram em nada que seja Cobertura.
- [ ] Toda resposta traz `source` e `calculatedAt`; o campo de retorno diz "pela Classe, sem venda no sistema" e nunca calcula retorno financeiro.
- [ ] Visão Período na aba Planejador: cartões, tabela por Classe, lista de Classe C acima da Frequência, indicador de completude no topo.
- [ ] Sem ranking de Promotores por km ou deslocamento; km por Visita aparece por Região ou período, e por Promotor só dentro do filtro escolhido, sem ordenação por esse número (ADR 0007).
- [ ] Testes: Classe C com intervalo menor, igual e maior que a Frequência; Empresa com Frequência própria e com a padrão; período maior que 92 dias recusado; isolamento entre Empresas; completude com 0%, parcial e 100% de coordenadas.
