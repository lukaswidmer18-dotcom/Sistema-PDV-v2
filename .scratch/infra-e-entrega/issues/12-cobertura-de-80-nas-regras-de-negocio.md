# 12: Cobertura de 80% medida nas regras de negócio e barrando o PR

**What to build:** o PR passa a ser barrado quando a cobertura de testes das regras de negócio fica abaixo de 80%. A medida vale só onde mede algo: a lista explícita de módulos de regra (nota de Execução Perfeita, Ranking, Frequência e Rota, Visita e seus validadores, sessão e senha, Liberação do Aparelho, importação, retenção e rotinas agendadas; antifraude e fila entram quando existirem). A interface não tem meta de porcentagem; tem testes de fluxo crítico (login, Jornada, Visita, sincronizar).

O dono do produto ganha um número honesto, no PR, que diz quanto da regra de negócio está protegida, e a lista de módulos que o compõem fica junto da configuração, para que módulo de regra novo entre na medida no mesmo PR que o cria.

**Blocked by:** 05 (Suíte de testes de contrato que bloqueia o PR).

**Status:** ready-for-agent

- [ ] A cobertura é medida na integração contínua por Istanbul, com a lista explícita de módulos de regra; módulo fora da lista não entra na conta, e módulo de regra novo sem estar na lista faz o PR falhar numa verificação simples (por exemplo, nome de arquivo de regra sem entrada)
- [ ] O PR falha quando a cobertura dessa lista fica abaixo de 80% e mostra, no resumo do check, a porcentagem e os módulos abaixo da meta
- [ ] O número atual está medido e registrado no ticket; se algum módulo de regra está abaixo de 80% hoje, há testes escritos para chegar lá ou a exceção temporária está registrada com motivo e prazo, e nenhuma exceção é silenciosa
- [ ] Os testes novos exercitam comportamento externo (resposta da API, estado visto pela API, resultado de função pura de regra) e nenhum detalhe de implementação
- [ ] Interface e arquivos de tela ficam fora da medida; o ticket lista os fluxos críticos de interface que têm teste (login, Jornada, Visita, sincronizar) e quais ainda dependem do E2E do ticket 10
- [ ] A medição roda em execução única, sem `watch`, por causa do Windows, e não usa segredo
- [ ] O runbook de qualidade diz como a lista de módulos é mantida e o que fazer quando um módulo novo de regra é criado
