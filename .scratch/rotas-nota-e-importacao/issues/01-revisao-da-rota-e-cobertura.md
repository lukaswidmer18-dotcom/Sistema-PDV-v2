# 01: Edição de Rota com Revisão e Cobertura pela revisão entregue

**What to build:** O Admin edita uma Rota de hoje ou futura (incluir, retirar e reordenar PDVs) e cada edição vira uma Revisão da Rota com quem, quando e o que mudou. O pacote do dia registra qual revisão cada Aparelho recebeu, e a Cobertura (Desempenho, Ranking e "Seu mês") passa a usar a última revisão entregue até o fechamento do dia da Rota. Hoje a Rota só se cria uma vez e não se edita, e a Cobertura lê a lista atual de entradas; este ticket entrega a edição e a Revisão juntas, porque uma não existe sem a outra. Spec: `rotas-nota-e-importacao`, seção "Revisão da Rota e Cobertura".

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [x] O Admin inclui, retira e reordena PDVs de uma Rota de hoje ou futura; cada salvamento gera uma revisão numerada, a partir da 1, com autor, hora e resumo do que mudou.
- [x] Um PDV retirado pode voltar à mesma Rota (a entrada retirada é reativada); o mesmo PDV nunca entra duas vezes na mesma Rota. Em Rotas de Promotores diferentes no mesmo dia pode, com aviso ao Admin.
- [x] Rota de dia fechado (depois das 03:00 locais do dia seguinte, no fuso da Região) é travada: a edição responde recusa clara, para qualquer perfil.
- [x] Só o Admin edita. Supervisor lê as revisões das Rotas da Região dele; Promotor e Diretoria não veem revisões; Admin de outra Empresa recebe "não encontrado".
- [x] A importação de Rotas por planilha, a troca de Região do Promotor ou do PDV e a desativação de PDV também geram revisão, com a origem da mudança registrada, e a importação consegue devolver um PDV que já saiu daquela Rota.
- [ ] O pacote do dia registra, por Promotor e Rota, a revisão entregue e quando; entregar de novo a mesma revisão não duplica o registro.
- [ ] A Cobertura de uma Rota fechada usa a última revisão entregue até o fechamento; se nenhuma foi entregue, usa a vigente às 00:00 do dia; Rota de hoje e futura continua fora do denominador. Os números do Ranking e do "Seu mês" mudam de acordo, sem mudar o contrato deles.
- [ ] A Visita guarda a revisão que o app tinha ao iniciar; uma Visita iniciada num PDV depois retirado continua "na rota".
- [ ] Admin e Supervisor veem o histórico de revisões de uma Rota na tela de Rotas.
- [ ] Testes pela API cobrem edição, dia fechado, permissões e isolamento, entrega e escolha da revisão, e a Cobertura com e sem entrega.

## Andamento (16/12/2026)

- **1ª parte entregue** (branch `feat/revisao-da-rota`, migration 0041): tabela `route_revisions` só de acréscimo, edição `PUT /api/routes/:id/stops`, histórico `GET /api/routes/:id/revisions`, revisão ao criar, importar, trocar Região (Promotor e PDV) e desativar ou reativar PDV; telas Editar e Histórico em Rotas. Guia: `docs/runbooks/revisao-da-rota.md`.
- Critérios 1 a 5 feitos. O 5 inclui a importação devolver PDV que já saiu da Rota (antes dava erro). Dia fechado = antes de hoje no dia local da Região, a mesma conta da importação (mais estrita que "03:00 do dia seguinte": entre 00:00 e 03:00 o dia anterior já não edita).
- **2ª parte pendente** (próximo PR): entrega da revisão no pacote do dia, Visita guarda a revisão do início, Cobertura pela revisão entregue (critérios 6, 7 e 8). O critério 9 fica aberto até o Supervisor ter tela: hoje lê só pela API; o Admin já tem a tela.
- Desativar PDV ainda não pede lista de confirmação (a spec cita lista para troca de Região e desativação; a troca de Região já tem). Decisão a confirmar com o dono do produto.
- Não verificado: as janelas Editar e Histórico no navegador (sem ferramenta de teste de tela).
