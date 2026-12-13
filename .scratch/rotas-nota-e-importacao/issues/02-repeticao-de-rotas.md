# 02: Repetição de Rotas de 1 a 4 semanas

**What to build:** O Admin monta, para um Promotor, uma Repetição: ciclo de 1 a 4 semanas, de segunda a domingo, cada dia uma lista ordenada de PDVs, com data de início do ciclo. O sistema cria Rotas reais (Promotor e data) até 14 dias à frente, ao salvar e todo dia, respeitando as exceções por edição manual. Spec: `rotas-nota-e-importacao`, seção "Repetição".

**Blocked by:** 01 (Edição de Rota com Revisão e Cobertura pela revisão entregue)

**Status:** ready-for-agent

- [ ] O Admin cria e edita a Repetição de um Promotor (uma por Promotor), com ciclo de 1 a 4 semanas e data de início; a grade usa a sugestão de PDVs pela Frequência da montagem de Rota. Cada salvamento guarda quem e quando.
- [ ] Ao salvar, o sistema cria as Rotas de amanhã até 14 dias à frente; o mesmo código roda na rotina agendada diária. Rodar duas vezes seguidas não duplica Rotas.
- [ ] A Rota criada é Rota comum, com revisão 1; a Rota de hoje nunca é criada nem refeita pela Repetição.
- [ ] Ao editar a Repetição, as Rotas de amanhã em diante que o Admin não editou à mão são refeitas, cada uma com nova revisão; a que o Admin editou à mão (ou por planilha) é exceção e não é sobrescrita.
- [ ] Uma exceção tem o botão "voltar à repetição", que a refaz conforme a grade.
- [ ] Retirada feita pelo sistema (troca de Região, desativação de PDV) não conta como edição à mão.
- [ ] Troca de Região ou PDV desativado nunca apaga nem edita a Repetição: a geração pula a entrada e o editor a mostra como "suspensa" com o motivo; ao voltar à Região ou reativar o PDV, as Rotas de amanhã em diante não editadas voltam a incluí-lo.
- [ ] Promotor inativo e Promotor sem Repetição não recebem Rota automática.
- [ ] Só o Admin cria e edita; Supervisor lê a Repetição dos Promotores da Região dele; Promotor e Diretoria não veem; Admin de outra Empresa recebe "não encontrado".
- [ ] Copiar a Repetição de um Promotor para outro funciona; a grade copiada respeita a Região do destino.
- [ ] A geração diária depende da rotina agendada, hoje só na homologação; a limitação está registrada no runbook de rotinas agendadas e na tela.
- [ ] Testes pela API cobrem geração em 14 dias, hoje intocado, exceção e "voltar à repetição", entradas suspensas e a rotina diária idempotente.
