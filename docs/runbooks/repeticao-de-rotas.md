# Repetição de Rotas

O Admin monta, para um Promotor, uma grade de 1 a 4 semanas (segunda a domingo, cada dia uma lista ordenada de PDVs) e uma data de início do ciclo. O Worker cria as Rotas reais (Promotor e data) de amanhã até 14 dias à frente. Spec: `.scratch/rotas-nota-e-importacao/spec.md`, seção "Repetição". Ticket: `rotas-nota-e-importacao/02`. Migration: `db/migrations/0044_route_repetition.sql`.

Código: `src/route-repetition-domain.ts` (ciclo, janela, validação), `src/route-repetition-generation.ts` (leitura, salvamento, geração, "voltar à repetição", etapa da rotina agendada), `src/route-repetition-routes.ts` (API), `src/repetition-editor.tsx` e `src/repetition-copy-dialog.tsx` (tela, aberta pelo botão "Repetição" na tela de Rotas).

## Como funciona

- **Grade.** Tabelas `route_repetitions` (uma por Promotor), `route_repetition_entries` (semana 0 a 3, dia 1 a 7, PDV, posição) e `route_repetition_saves` (quem e quando salvou; só o resumo, sem versões restauráveis). Salvar troca a grade inteira numa `batch()`.
- **Ciclo.** As semanas contam de segunda a domingo a partir da segunda-feira da semana da data de início, então o ciclo encaixa na semana certa mesmo que o início caia no meio dela. Antes da data de início não há Rota.
- **Janela.** Amanhã até 14 dias à frente, no dia local da Região do Promotor (`REPETITION_HORIZON_DAYS`, constante do sistema). A Rota de hoje nunca é criada nem refeita.
- **Geração (uma só função, `generateForPromoter`).** Roda ao salvar, ao copiar, depois de mudança de Região ou situação do Promotor, depois de PDV reativado ou trocado de Região, e na rotina agendada. Compara o que a grade pede com o que cada Rota tem e escreve só a diferença: rodar duas vezes seguidas não duplica Rota nem cria revisão à toa. Dia sem PDV na grade não cria Rota vazia.
- **Rota criada** é uma Rota comum, com revisão 1 de origem `repetition` ("Repetição"). Na rotina agendada a revisão fica sem autor ("pelo sistema") e a Rota consta como criada pelo último Admin que salvou a grade.

**Dia sem Rota:** nas datas marcadas a Repetição não cria Rota e mantém vazia a que já existe (ver `docs/runbooks/dia-sem-rota.md`). `day_off` não é revisão de intenção: a Rota esvaziada continua da Repetição, ou exceção, como era.

**Copiar Rota:** a revisão `copy` é intenção do Admin, então a Rota criada por cópia é exceção (a Repetição não a sobrescreve; "Voltar à repetição" a devolve à grade). Ver `docs/runbooks/copiar-rota.md`.

## Quem manda em cada Rota (exceção)

Sem coluna nova: vale a **última revisão de intenção** da Rota (`repetition`, `created`, `manual_edit`, `import`, `backfill`, `copy`, `planner`).

| Última intenção | Situação | A Repetição |
|---|---|---|
| `repetition` | Da Repetição | refaz quando a grade ou o cadastro muda, com revisão nova |
| `created`, `manual_edit`, `import`, `backfill`, `copy`, `planner` | Exceção | não toca |
| Rota apagada (`deleted_at`) | Exceção | não recria |

`region_transfer`, `pdv_deactivated`, `pdv_reactivated` e `route_deleted` não são intenção: retirada feita pelo sistema não transforma a Rota em exceção. **Voltar à repetição** (`POST /api/routes/:id/back-to-repetition`) refaz a Rota conforme a grade, com revisão `repetition`; se a Rota estava apagada, ela volta. Só de amanhã em diante; recusa dia sem PDV válido na grade (422) e Promotor sem Repetição (409).

## Entradas suspensas

Troca de Região e PDV desativado **nunca** apagam nem editam a grade. A entrada fica guardada e a geração a pula; o editor a mostra tracejada com o motivo: "PDV desativado", "PDV fora da Região do Promotor" ou "Promotor sem Região". Ao reativar o PDV, ou o Promotor voltar à Região, a geração roda de novo e as Rotas da Repetição voltam a incluí-lo; as exceções ficam como o Admin deixou. Salvar a grade de novo mantém as entradas suspensas que já estavam nela (PDV novo precisa estar ativo e na Região do Promotor).

Promotor inativo ou sem Região não recebe Rota automática (e o Admin não consegue salvar Repetição para ele). As Rotas futuras já criadas de um Promotor inativo **não** são esvaziadas por este ticket (ver "Decisões e lacunas").

## API

| Chamada | Quem | O quê |
|---|---|---|
| `GET /api/repetitions/:promoterId` | Admin; Supervisor só da Região dele | grade com entradas suspensas, `upcoming` (14 dias: `none`, `pending`, `generated`, `exception`, `deleted`), `canEdit`, aviso da rotina |
| `PUT /api/repetitions/:promoterId` | Admin | cria ou troca a Repetição e gera as Rotas; devolve os contadores |
| `POST /api/repetitions/:promoterId/copy` | Admin | copia para outro Promotor; só leva PDVs ativos da Região do destino (`dropped` diz quantas entradas ficaram); destino com Repetição pede `confirmReplace: true` (409 `destination_has_repetition`) |
| `POST /api/routes/:id/back-to-repetition` | Admin | volta a exceção à grade |
| `GET /api/repetition-route-states?from&to` | Admin | quais Rotas do período são da Repetição ou exceção (a tela de Rotas marca) |

Promotor e Diretoria recebem 403; Admin de outra Empresa recebe 404 (Supervisor de outra Região também).

## Rotina agendada (limitação a registrar)

A etapa `repetition` da rotina agendada (`docs/runbooks/rotinas-agendadas.md`) confere a Repetição dos Promotores ativos. O Cron roda de hora em hora e cada execução cuida de uma fatia (`rowid % 24 = hora UTC`), então cada Promotor é conferido uma vez por dia e o custo de consultas D1 se espalha; o disparo manual do Master confere todos (até 100 por Empresa, `more` avisa que sobraram).

**O Cron só existe na homologação.** Em produção a rotina não está ligada (decisão do dono do produto): lá as Rotas só são criadas **ao salvar a Repetição** (e depois de mudança de cadastro). A janela de 14 dias não anda sozinha até ligar a rotina em produção. A tela da Repetição mostra esse aviso.

## Decisões e lacunas (o dono do produto confirma)

- **Rotas futuras de Promotor inativo.** A spec manda esvaziá-las com lista de confirmação ao desativar o Promotor. Hoje a desativação não faz isso (só a troca de Região remove paradas, com confirmação); não mexi nesse fluxo. Este ticket só garante que a Repetição não cria Rota para Promotor inativo.
- **Planilha para preencher a grade.** A spec cita "sugestão, cópia e planilha". A grade usa a sugestão pela Frequência e a cópia entre Promotores; planilha de Repetição não foi feita.
- **Importação de PDVs (planilha) que reativa PDV ou troca Região** não dispara a conferência na hora: a rotina agendada ou o próximo salvamento conferem.
- **Rota de data posterior à janela** que o Admin criou à mão não é tocada nem marcada (a marca só vale dentro da janela de geração e do período visto na tela).
- **Cron em produção** depende de ligar a rotina agendada (ver acima).
- **Tela para o Supervisor** não existe: ele lê pela API (como o histórico de revisões, ticket 01, critério 9).
- Editar a grade com Rotas futuras refaz todas as Rotas da Repetição de uma vez; se um dia a lista de uma Rota for esvaziada pela grade, a Rota fica sem paradas (revisão `repetition`), não é apagada.

## Como conferir na homologação

1. Tela Rotas, botão "Repetição", escolha um Promotor ativo com Região, ciclo de 1 semana, início hoje, ponha PDVs em todos os dias e salve. Confira a mensagem (14 Rotas criadas) e a lista "Próximos 14 dias".
2. Na tela de Rotas, as Rotas de amanhã em diante mostram "Da Repetição". Edite uma à mão: passa a "Exceção da Repetição". Mude a grade e salve: só as outras são refeitas.
3. "Voltar à repetição" na exceção refaz a Rota; confira o histórico (origem "Repetição").
4. Desative um PDV da grade: a entrada aparece tracejada e "Suspenso: PDV desativado"; reative e a Rota volta a incluí-lo.
5. Dispare a rotina (`POST /api/master/scheduled/run`) e confira a etapa `repetition`; rode de novo e `created` volta 0.
