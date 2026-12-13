# 04: Copiar Rota de um dia ou semana para outras datas e outro Promotor

**What to build:** Já existe o botão "Replicar semana", que roda no navegador, copia só a semana visível para a seguinte, para o Promotor selecionado, faz uma criação de Rota por dia e para na primeira falha, deixando a cópia pela metade. Este ticket o troca por uma operação única no servidor: copiar a Rota de um dia ou de uma semana para outras datas e/ou outro Promotor, com aviso do que ficou de fora e resumo do que foi criado. Spec: `rotas-nota-e-importacao`, seção "Copiar Rota".

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] O Admin escolhe a origem (um dia ou uma semana de um Promotor), as datas de destino e o Promotor de destino (o mesmo ou outro), e a cópia roda como uma só operação no servidor, que devolve o resumo: Rotas criadas, Rotas puladas e o motivo de cada uma.
- [ ] Só se copia para hoje em diante (dia local da Região do Promotor de destino); data de dia fechado é pulada com aviso.
- [ ] Copia só as entradas e a ordem. PDV fora da Região do Promotor de destino ou desativado fica de fora com aviso; Rota de destino que ficaria vazia não é criada.
- [ ] Destino que já tem entradas ativas é pulado com aviso, nunca sobrescrito.
- [ ] Cada Rota criada nasce com a revisão 1 (origem: cópia); quando a Revisão da Rota do ticket 01 existir, a cópia usa o mesmo registro de revisão.
- [ ] O botão "Replicar semana" é substituído pela nova ação na tela de Rotas, e a falha no meio não deixa metade copiada sem que o resumo diga qual metade.
- [ ] O mesmo PDV continua entrando uma vez por Rota; no mesmo dia em Rotas de Promotores diferentes pode, com aviso.
- [ ] Só o Admin copia; Admin de outra Empresa recebe "não encontrado" ao apontar Rota ou Promotor alheio.
- [ ] Testes pela API cobrem cópia de dia, de semana, para outro Promotor, PDV de outra Região, PDV desativado, destino ocupado e data de dia fechado.
