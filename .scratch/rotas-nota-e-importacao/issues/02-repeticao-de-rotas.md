# 02: Repetição de Rotas de 1 a 4 semanas

**What to build:** O Admin monta, para um Promotor, uma Repetição: ciclo de 1 a 4 semanas, de segunda a domingo, cada dia uma lista ordenada de PDVs, com data de início do ciclo. O sistema cria Rotas reais (Promotor e data) até 14 dias à frente, ao salvar e todo dia, respeitando as exceções por edição manual. Spec: `rotas-nota-e-importacao`, seção "Repetição".

**Blocked by:** 01 (Edição de Rota com Revisão e Cobertura pela revisão entregue)

**Status:** ready-for-agent

- [x] O Admin cria e edita a Repetição de um Promotor (uma por Promotor), com ciclo de 1 a 4 semanas e data de início; a grade usa a sugestão de PDVs pela Frequência da montagem de Rota. Cada salvamento guarda quem e quando.
- [x] Ao salvar, o sistema cria as Rotas de amanhã até 14 dias à frente; o mesmo código roda na rotina agendada diária. Rodar duas vezes seguidas não duplica Rotas.
- [x] A Rota criada é Rota comum, com revisão 1; a Rota de hoje nunca é criada nem refeita pela Repetição.
- [x] Ao editar a Repetição, as Rotas de amanhã em diante que o Admin não editou à mão são refeitas, cada uma com nova revisão; a que o Admin editou à mão (ou por planilha) é exceção e não é sobrescrita.
- [x] Uma exceção tem o botão "voltar à repetição", que a refaz conforme a grade.
- [x] Retirada feita pelo sistema (troca de Região, desativação de PDV) não conta como edição à mão.
- [x] Troca de Região ou PDV desativado nunca apaga nem edita a Repetição: a geração pula a entrada e o editor a mostra como "suspensa" com o motivo; ao voltar à Região ou reativar o PDV, as Rotas de amanhã em diante não editadas voltam a incluí-lo.
- [x] Promotor inativo e Promotor sem Repetição não recebem Rota automática.
- [x] Só o Admin cria e edita; Supervisor lê a Repetição dos Promotores da Região dele; Promotor e Diretoria não veem; Admin de outra Empresa recebe "não encontrado".
- [x] Copiar a Repetição de um Promotor para outro funciona; a grade copiada respeita a Região do destino.
- [x] A geração diária depende da rotina agendada, hoje só na homologação; a limitação está registrada no runbook de rotinas agendadas e na tela.
- [x] Testes pela API cobrem geração em 14 dias, hoje intocado, exceção e "voltar à repetição", entradas suspensas e a rotina diária idempotente.

## Andamento (16/12/2026)

- **Entregue** (branch `feat/repeticao-de-rotas`, migration 0044): grade de 1 a 4 semanas por Promotor (`route_repetitions`, `route_repetition_entries`, `route_repetition_saves`); geração de amanhã a 14 dias à frente ao salvar, ao copiar, depois de mudança de Região/PDV e na rotina agendada (etapa `repetition`); exceção derivada da última revisão de intenção (sem coluna nova); "voltar à repetição"; entradas suspensas; cópia entre Promotores; API `/api/repetitions/*`, `/api/routes/:id/back-to-repetition`, `/api/repetition-route-states`; botão "Repetição" e editor na tela de Rotas, marca "Da Repetição"/"Exceção" nas Rotas. Detalhes e como conferir: `docs/runbooks/repeticao-de-rotas.md`.
- **Verificação:** testes pela API (`tests/route-repetition-api.test.ts`, 35 testes) e de regras puras (`tests/route-repetition-domain.test.ts`, 26), mais a etapa na rotina agendada. A tela não foi aberta em navegador real; a migration 0044 não foi aplicada na homologação.
- **Decisões que tomei e o dono do produto deve confirmar:**
  1. A origem da Rota (da Repetição ou exceção) sai da **última revisão de intenção**: `repetition` é da Repetição; `created`, `manual_edit`, `import` e `backfill` são exceção; retirada do sistema não conta; Rota apagada é exceção.
  2. Rota criada à mão **antes** de existir a Repetição, para uma data da janela, é exceção e não é sobrescrita.
  3. No Cron, cada Promotor é conferido uma vez por dia, na hora da fatia dele (`rowid % 24`), para espalhar as consultas D1. O disparo manual do Master confere todos (até 100 por Empresa).
  4. Grade vazia num dia: a Rota da Repetição desse dia fica sem paradas (revisão nova), não é apagada; dia sem PDV na grade não cria Rota vazia.
  5. A grade pode ser salva com PDV suspenso que já estava nela; PDV novo precisa estar ativo e na Região do Promotor.
  6. Cópia: leva só PDVs ativos da Região do destino; destino com Repetição pede confirmação.
- **Fica de fora, por decisão ou limite:** planilha para preencher a grade; esvaziar as Rotas futuras ao desativar o Promotor (o fluxo de desativação de hoje não faz isso); conferência imediata depois de importação de planilha que reativa PDV ou troca Região (a rotina ou o próximo salvamento conferem); tela do Supervisor (lê pela API); Cron em produção (depende de ligar a rotina agendada).
