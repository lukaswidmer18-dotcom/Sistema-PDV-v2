# 11: Ordem da Rota com justificativa

**What to build:** Fechar a regra da ordem da Rota. O Promotor segue a ordem que o Admin montou; iniciar outro PDV da Rota exige uma justificativa e a Visita fica "a revisar", sem bloquear o trabalho e sem efeito em Cobertura ou Nota. O servidor e o app do Promotor já fazem isso (mensagem "A sequência esperada começa em ..."), mas a decisão escrita dizia o contrário (ticket 13, item 7, revisado em 15/12/2026) e o comportamento não tem teste nem motivo próprio na lista de revisão.

**Blocked by:** None (can start immediately).

**Status:** implementado em 15/12/2026; falta o aceite do dono do produto, a conferência das janelas no navegador e o primeiro run no CI. Dois critérios ficam para outros tickets (filtro por motivo e início offline).

- [x] O PDV esperado é o primeiro da ordem que ainda não teve Visita completa; iniciar esse PDV não pede justificativa.
- [x] Iniciar outro PDV da Rota exige justificativa de 10 a 500 caracteres; sem ela a API devolve 422 com o nome do PDV esperado e o app abre a janela de justificativa.
- [x] Com a justificativa a Visita começa; nunca há bloqueio.
- [x] A Visita fora de ordem nasce "a revisar" com motivo próprio "Fora de ordem", distinto de "Desvio da Rota" (PDV que nem está na Rota); a lista de revisão mostra o motivo e a justificativa em "Justificativa da Rota". Supervisor só vê a Região dele. O **filtro** da lista por motivo não entrou: é do `revisao-e-antifraude/01`.
- [x] PDV retirado da Rota (`removed_at`) não é mais esperado; Visita completa avança a ordem; PDV com Visita incompleta continua esperado.
- [x] A ordem não muda Cobertura nem Nota.
- [x] A justificativa não aceita foto e não é confundida com a Justificativa de PDV da Rota sem Visita (`revisao-e-antifraude/07`).
- [ ] **Não feito, depende de `fila-offline/06`.** A regra também vale offline quando `fila-offline/06` permitir iniciar Visita sem rede: o app decide pela Rota do pacote e o servidor confere pela versão do pacote, sem recusar o que o app já aceitou com justificativa.
- [x] Testes pela API (`createAppHarness`) cobrem PDV esperado, fora de ordem com e sem justificativa, texto curto e longo, Rota com PDV retirado, Visita incompleta, PDV fora da Rota, a marca "a revisar" e o motivo na lista de revisão.
- [x] O guia `docs/runbooks/ordem-da-rota.md` descreve a regra.

## Decisões para o dono do produto confirmar

- Hoje fora de ordem e fora da Rota usam o mesmo motivo (`route_deviation`, "Desvio da Rota"); separar em dois facilita o filtro e a calibração.

## Andamento (15/12/2026)

- Regra pura em `src/route-order.ts` (`classifyStart`); `POST /visits` monta as paradas do dia numa só consulta e usa a regra. Resposta 422 passou a trazer `code` (`out_of_order` ou `off_route`) e a mensagem de "fora da rota" deixou de falar em sequência.
- Motivo novo `out_of_order` na pendência de revisão (sem migration, o motivo é texto livre); "Fora de ordem" na tela Revisão. Pendências antigas seguem como "Desvio da Rota".
- A janela do app mostra "Fora de ordem" ou "Fora da Rota" conforme o `code`.
- Testes: `tests/route-order.test.ts` (regra pura) e `tests/route-order-api.test.ts` (14 testes pela API: esperado, Visita completa e incompleta, PDV retirado, Rota de outro Promotor, justificativa curta e só de espaços, fora da Rota, dia sem Rota, lista de Revisão para Admin e Supervisor).
- Guia: `docs/runbooks/ordem-da-rota.md`.
- Não verificado: as janelas no navegador (sem ferramenta de teste de tela no repositório).
