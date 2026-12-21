# 04: Copiar Rota de um dia ou semana para outras datas e outro Promotor

**What to build:** Já existe o botão "Replicar semana", que roda no navegador, copia só a semana visível para a seguinte, para o Promotor selecionado, faz uma criação de Rota por dia e para na primeira falha, deixando a cópia pela metade. Este ticket o troca por uma operação única no servidor: copiar a Rota de um dia ou de uma semana para outras datas e/ou outro Promotor, com aviso do que ficou de fora e resumo do que foi criado. Spec: `rotas-nota-e-importacao`, seção "Copiar Rota".

**Blocked by:** None (can start immediately).

**Status:** implementado e mergeado em `main` pelo PR #50 (16/12/2026); falta a conferência em navegador logado e em aparelho (ticket 17)

- [x] O Admin escolhe a origem (um dia ou uma semana de um Promotor), as datas de destino e o Promotor de destino (o mesmo ou outro), e a cópia roda como uma só operação no servidor, que devolve o resumo: Rotas criadas, Rotas puladas e o motivo de cada uma.
- [x] Só se copia para hoje em diante (dia local da Região do Promotor de destino); data de dia fechado é pulada com aviso.
- [x] Copia só as entradas e a ordem. PDV fora da Região do Promotor de destino ou desativado fica de fora com aviso; Rota de destino que ficaria vazia não é criada.
- [x] Destino que já tem entradas ativas é pulado com aviso, nunca sobrescrito.
- [x] Cada Rota criada nasce com a revisão 1 (origem: cópia); quando a Revisão da Rota do ticket 01 existir, a cópia usa o mesmo registro de revisão.
- [x] O botão "Replicar semana" é substituído pela nova ação na tela de Rotas, e a falha no meio não deixa metade copiada sem que o resumo diga qual metade.
- [x] O mesmo PDV continua entrando uma vez por Rota; no mesmo dia em Rotas de Promotores diferentes pode, com aviso.
- [x] Só o Admin copia; Admin de outra Empresa recebe "não encontrado" ao apontar Rota ou Promotor alheio.
- [x] Testes pela API cobrem cópia de dia, de semana, para outro Promotor, PDV de outra Região, PDV desativado, destino ocupado e data de dia fechado.

## Andamento (16/12/2026)

- **Entregue** (branch `feat/copiar-rota`, sem migration): `POST /api/routes/copy` (só Admin), cópia de um dia ou de uma semana (até 7 dias) para até 12 datas de destino, no mesmo Promotor ou em outro; resumo com Rotas criadas, puladas (com código e motivo) e avisos de PDV que ficou de fora. Tela "Copiar Rota" no lugar de "Replicar semana".
- **Verificação:** testes pela API (`tests/route-copy-api.test.ts`) e de regras puras (`tests/route-copy-domain.test.ts`); runbook `docs/runbooks/copiar-rota.md`.
- **Decisões que tomei e o dono do produto deve confirmar:**
  1. Origem de até 7 dias e até 12 datas de destino por pedido (no máximo 84 Rotas); data de destino até um ano à frente.
  2. A revisão da Rota copiada tem origem `copy` e conta como **intenção do Admin**: a Rota vira exceção da Repetição (não é sobrescrita; "Voltar à repetição" a devolve à grade).
  3. Data de destino em **Dia sem Rota** do Promotor de destino é pulada (`day_off`), não criada.
  4. Rota de destino que já existia sem entradas (apagada ou esvaziada) volta pela mesma linha, com a trilha continuando.
  5. Duas datas de destino do mesmo pedido que caem no mesmo dia: vale a primeira, a outra é dita como `duplicate_target`.
  6. Sem pré-visualização: a cópia nunca sobrescreve, e o resumo depois diz tudo.
- **Fica de fora:** pré-visualização antes de copiar; copiar a partir do calendário (clicar num dia e escolher destino); copiar Região inteira de uma vez.
