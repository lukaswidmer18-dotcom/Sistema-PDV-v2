# Ordem da Rota com justificativa

Regra do início da Visita (`POST /api/visits`, lógica pura em `src/route-order.ts`). Ticket `rotas-nota-e-importacao/11`.

## O que o Promotor vê

- A ordem da Rota é a que o Admin montou. O PDV **esperado** é o primeiro da ordem que ainda não teve Visita completa.
- Começar o PDV esperado não pede nada.
- Começar **outro PDV da Rota** abre a janela "Fora de ordem": o app pede o motivo (10 a 500 caracteres, só texto, sem foto).
- Começar um PDV **que não está na Rota de hoje** (ou num Dia sem Rota) abre a janela "Fora da Rota", com o mesmo pedido.
- Nunca há bloqueio: com o motivo, a Visita começa. A janela exige internet, como todo início de Visita.

## O que o servidor faz

| Situação | Resposta sem justificativa | Pendência de revisão (para Admin e Supervisor) |
|---|---|---|
| PDV esperado | Visita começa | nenhuma |
| Outro PDV da Rota | 422, `code: "out_of_order"`, "A sequência esperada começa em ..." | `out_of_order` ("Fora de ordem") |
| PDV fora da Rota | 422, `code: "off_route"`, "Visita fora da rota exige justificativa ..." | `route_deviation` ("Desvio da Rota") |

- O texto fica na Visita (`sequence_justification`) e aparece na tela Revisão como "Justificativa da Rota".
- Visita **incompleta** não avança a ordem: o PDV continua esperado. Visita **completa** avança. PDV retirado da Rota deixa de ser esperado.
- Só a Rota do próprio Promotor no dia local da Jornada conta.
- A ordem **não muda** a Cobertura nem a Nota. É só sinal para revisão (ADR 0006: antifraude marca, nunca bloqueia).
- Não há migration: o motivo da pendência é texto livre.

## Mudança de 15/12/2026

Antes, o ticket 13 (item 7) e o glossário diziam que a ordem era "só sugestão". O código já pedia justificativa; a decisão escrita foi revisada e a pendência ganhou o motivo próprio "Fora de ordem", separado de "Desvio da Rota". Pendências antigas de ordem seguem como "Desvio da Rota".

## Fora do que existe hoje

- Filtro da lista de Revisão por motivo: `revisao-e-antifraude/01`.
- Iniciar Visita sem rede (a regra precisaria rodar no app pelo pacote e o servidor conferir pela versão do pacote): `fila-offline/06`.
