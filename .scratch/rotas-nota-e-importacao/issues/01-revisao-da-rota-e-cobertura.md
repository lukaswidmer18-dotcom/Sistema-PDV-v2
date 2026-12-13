# 01: Edição de Rota com Revisão e Cobertura pela revisão entregue

**What to build:** O Admin edita uma Rota de hoje ou futura (incluir, retirar e reordenar PDVs) e cada edição vira uma Revisão da Rota com quem, quando e o que mudou. O pacote do dia registra qual revisão cada Aparelho recebeu, e a Cobertura (Desempenho, Ranking e "Seu mês") passa a usar a última revisão entregue até o fechamento do dia da Rota. Hoje a Rota só se cria uma vez e não se edita, e a Cobertura lê a lista atual de entradas; este ticket entrega a edição e a Revisão juntas, porque uma não existe sem a outra. Spec: `rotas-nota-e-importacao`, seção "Revisão da Rota e Cobertura".

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] O Admin inclui, retira e reordena PDVs de uma Rota de hoje ou futura; cada salvamento gera uma revisão numerada, a partir da 1, com autor, hora e resumo do que mudou.
- [ ] Um PDV retirado pode voltar à mesma Rota (a entrada retirada é reativada); o mesmo PDV nunca entra duas vezes na mesma Rota. Em Rotas de Promotores diferentes no mesmo dia pode, com aviso ao Admin.
- [ ] Rota de dia fechado (depois das 03:00 locais do dia seguinte, no fuso da Região) é travada: a edição responde recusa clara, para qualquer perfil.
- [ ] Só o Admin edita. Supervisor lê as revisões das Rotas da Região dele; Promotor e Diretoria não veem revisões; Admin de outra Empresa recebe "não encontrado".
- [ ] A importação de Rotas por planilha, a troca de Região do Promotor ou do PDV e a desativação de PDV também geram revisão, com a origem da mudança registrada, e a importação consegue devolver um PDV que já saiu daquela Rota.
- [ ] O pacote do dia registra, por Promotor e Rota, a revisão entregue e quando; entregar de novo a mesma revisão não duplica o registro.
- [ ] A Cobertura de uma Rota fechada usa a última revisão entregue até o fechamento; se nenhuma foi entregue, usa a vigente às 00:00 do dia; Rota de hoje e futura continua fora do denominador. Os números do Ranking e do "Seu mês" mudam de acordo, sem mudar o contrato deles.
- [ ] A Visita guarda a revisão que o app tinha ao iniciar; uma Visita iniciada num PDV depois retirado continua "na rota".
- [ ] Admin e Supervisor veem o histórico de revisões de uma Rota na tela de Rotas.
- [ ] Testes pela API cobrem edição, dia fechado, permissões e isolamento, entrega e escolha da revisão, e a Cobertura com e sem entrega.
