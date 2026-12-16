# 01: Edição de Rota com Revisão e Cobertura pela revisão entregue

**What to build:** O Admin edita uma Rota de hoje ou futura (incluir, retirar e reordenar PDVs) e cada edição vira uma Revisão da Rota com quem, quando e o que mudou. O pacote do dia registra qual revisão cada Aparelho recebeu, e a Cobertura (Desempenho, Ranking e "Seu mês") passa a usar a última revisão entregue até o fechamento do dia da Rota. Hoje a Rota só se cria uma vez e não se edita, e a Cobertura lê a lista atual de entradas; este ticket entrega a edição e a Revisão juntas, porque uma não existe sem a outra. Spec: `rotas-nota-e-importacao`, seção "Revisão da Rota e Cobertura".

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [x] O Admin inclui, retira e reordena PDVs de uma Rota de hoje ou futura; cada salvamento gera uma revisão numerada, a partir da 1, com autor, hora e resumo do que mudou.
- [x] Um PDV retirado pode voltar à mesma Rota (a entrada retirada é reativada); o mesmo PDV nunca entra duas vezes na mesma Rota. Em Rotas de Promotores diferentes no mesmo dia pode, com aviso ao Admin.
- [x] Rota de dia fechado (depois das 03:00 locais do dia seguinte, no fuso da Região) é travada: a edição responde recusa clara, para qualquer perfil.
- [x] Só o Admin edita. Supervisor lê as revisões das Rotas da Região dele; Promotor e Diretoria não veem revisões; Admin de outra Empresa recebe "não encontrado".
- [x] A importação de Rotas por planilha, a troca de Região do Promotor ou do PDV e a desativação de PDV também geram revisão, com a origem da mudança registrada, e a importação consegue devolver um PDV que já saiu daquela Rota.
- [x] O pacote do dia registra, por Promotor e Rota, a revisão entregue e quando; entregar de novo a mesma revisão não duplica o registro.
- [x] A Cobertura de uma Rota fechada usa a última revisão entregue até o fechamento; se nenhuma foi entregue, usa a vigente às 00:00 do dia; Rota de hoje e futura continua fora do denominador. Os números do Ranking e do "Seu mês" mudam de acordo, sem mudar o contrato deles.
- [x] A Visita guarda a revisão que o app tinha ao iniciar; uma Visita iniciada num PDV depois retirado continua "na rota".
- [ ] Admin e Supervisor veem o histórico de revisões de uma Rota na tela de Rotas.
- [x] Testes pela API cobrem edição, dia fechado, permissões e isolamento, entrega e escolha da revisão, e a Cobertura com e sem entrega.

## Andamento (16/12/2026)

- **1ª parte entregue** (branch `feat/revisao-da-rota`, migration 0041): tabela `route_revisions` só de acréscimo, edição `PUT /api/routes/:id/stops`, histórico `GET /api/routes/:id/revisions`, revisão ao criar, importar, trocar Região (Promotor e PDV) e desativar ou reativar PDV; telas Editar e Histórico em Rotas. Guia: `docs/runbooks/revisao-da-rota.md`.
- Critérios 1 a 5 feitos. O 5 inclui a importação devolver PDV que já saiu da Rota (antes dava erro). Dia fechado = antes de hoje no dia local da Região, a mesma conta da importação (mais estrita que "03:00 do dia seguinte": entre 00:00 e 03:00 o dia anterior já não edita).
- **2ª parte entregue** (branch `feat/revisao-da-rota-entrega-e-cobertura`, migration 0042): o pacote do dia registra a revisão entregue (`route_revision_deliveries`, só Rotas de hoje em diante, idempotente); a Visita guarda `route_revision_id` e começa pela Rota que o app recebeu (PDV retirado depois da entrega continua "na rota"); a Cobertura de Rota fechada usa a última revisão entregue, senão a vigente às 00:00 locais, senão a revisão 1. Critérios 6, 7, 8 e 10 feitos. Guia: `docs/runbooks/revisao-da-rota.md`.
- O critério 9 fica aberto até o Supervisor ter tela: hoje lê só pela API; o Admin já tem a tela.
- Decisões que tomei e o dono do produto deve confirmar: (a) a Visita decide "na rota" pela revisão **entregue**, e não por um campo que o app mande ao iniciar: sem entrega registrada, vale a lista atual; (b) Rota criada depois das 00:00 sem entrega usa a revisão 1; (c) "00:00 locais" usa o deslocamento do fuso no instante da consulta (certo para fusos sem horário de verão); (d) `/api/summary` (progresso de hoje) segue pela lista atual.
- Desativar PDV ainda não pede lista de confirmação (a spec cita lista para troca de Região e desativação; a troca de Região já tem). Decisão a confirmar com o dono do produto.
- Não verificado: as janelas Editar e Histórico no navegador (sem ferramenta de teste de tela).
