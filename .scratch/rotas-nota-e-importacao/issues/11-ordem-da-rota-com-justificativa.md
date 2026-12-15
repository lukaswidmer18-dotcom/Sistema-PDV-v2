# 11: Ordem da Rota com justificativa

**What to build:** Fechar a regra da ordem da Rota. O Promotor segue a ordem que o Admin montou; iniciar outro PDV da Rota exige uma justificativa e a Visita fica "a revisar", sem bloquear o trabalho e sem efeito em Cobertura ou Nota. O servidor e o app do Promotor já fazem isso (mensagem "A sequência esperada começa em ..."), mas a decisão escrita dizia o contrário (ticket 13, item 7, revisado em 15/12/2026) e o comportamento não tem teste nem motivo próprio na lista de revisão.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] O PDV esperado é o primeiro da ordem que ainda não teve Visita completa; iniciar esse PDV não pede justificativa.
- [ ] Iniciar outro PDV da Rota exige justificativa de 10 a 500 caracteres; sem ela a API devolve 422 com o nome do PDV esperado e o app abre a janela de justificativa.
- [ ] Com a justificativa a Visita começa; nunca há bloqueio.
- [ ] A Visita fora de ordem nasce "a revisar" com motivo próprio "Fora de ordem", distinto de "Desvio da Rota" (PDV que nem está na Rota); a lista de revisão filtra pelos dois e mostra a justificativa em "Justificativa da Rota". Supervisor só vê as Regiões dele.
- [ ] PDV retirado da Rota (`removed_at`) não é mais esperado; Visita completa avança a ordem; PDV com Visita incompleta continua esperado.
- [ ] A ordem não muda Cobertura nem Nota.
- [ ] A justificativa não aceita foto e não é confundida com a Justificativa de PDV da Rota sem Visita (`revisao-e-antifraude/07`).
- [ ] A regra também vale offline quando `fila-offline/06` permitir iniciar Visita sem rede: o app decide pela Rota do pacote e o servidor confere pela versão do pacote, sem recusar o que o app já aceitou com justificativa.
- [ ] Testes pela API (`createAppHarness`) cobrem PDV esperado, fora de ordem com e sem justificativa, texto curto e longo, Rota com PDV retirado, Visita incompleta, PDV fora da Rota, a marca "a revisar" e o motivo na lista de revisão.
- [ ] O guia de Frequência e Rotas e o de revisão citam a regra.

## Decisões para o dono do produto confirmar

- Hoje fora de ordem e fora da Rota usam o mesmo motivo (`route_deviation`, "Desvio da Rota"); separar em dois facilita o filtro e a calibração.
