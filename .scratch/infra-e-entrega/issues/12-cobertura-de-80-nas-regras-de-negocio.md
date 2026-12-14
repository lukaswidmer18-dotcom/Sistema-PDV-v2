# 12: Cobertura de 80% medida nas regras de negócio e barrando o PR

**What to build:** o PR passa a ser barrado quando a cobertura de testes das regras de negócio fica abaixo de 80%. A medida vale só onde mede algo: a lista explícita de módulos de regra (nota de Execução Perfeita, Ranking, Frequência e Rota, Visita e seus validadores, sessão e senha, Liberação do Aparelho, importação, retenção e rotinas agendadas; antifraude e fila entram quando existirem). A interface não tem meta de porcentagem; tem testes de fluxo crítico (login, Jornada, Visita, sincronizar).

O dono do produto ganha um número honesto, no PR, que diz quanto da regra de negócio está protegida, e a lista de módulos que o compõem fica junto da configuração, para que módulo de regra novo entre na medida no mesmo PR que o cria.

**Blocked by:** 05 (Suíte de testes de contrato que bloqueia o PR).

**Status:** ready-for-agent (implementado em 13/12/2026; falta o primeiro run no CI, onde o resumo do check aparece, e o aceite do dono do produto)

- [x] A cobertura é medida na integração contínua por Istanbul, com a lista explícita de módulos de regra; módulo fora da lista não entra na conta, e módulo de regra novo sem estar na lista faz o PR falhar numa verificação simples (por exemplo, nome de arquivo de regra sem entrada)
- [ ] O PR falha quando a cobertura dessa lista fica abaixo de 80% e mostra, no resumo do check, a porcentagem e os módulos abaixo da meta
- [x] O número atual está medido e registrado no ticket; se algum módulo de regra está abaixo de 80% hoje, há testes escritos para chegar lá ou a exceção temporária está registrada com motivo e prazo, e nenhuma exceção é silenciosa
- [x] Os testes novos exercitam comportamento externo (resposta da API, estado visto pela API, resultado de função pura de regra) e nenhum detalhe de implementação
- [x] Interface e arquivos de tela ficam fora da medida; o ticket lista os fluxos críticos de interface que têm teste (login, Jornada, Visita, sincronizar) e quais ainda dependem do E2E do ticket 10
- [x] A medição roda em execução única, sem `watch`, por causa do Windows, e não usa segredo
- [x] O runbook de qualidade diz como a lista de módulos é mantida e o que fazer quando um módulo novo de regra é criado

## Andamento

Em 13/12/2026, no branch `feat/cobertura-80-regras-de-negocio`. Runbook: `docs/runbooks/qualidade-e-cobertura.md`.

- Istanbul (`@vitest/coverage-istanbul`, mesma versão do Vitest), por linhas, só nos 67 módulos de `coverage-rules.json`. Os outros 25 arquivos de `src/*.ts` estão em `excluded`, cada um com motivo. `npm run coverage:lista` falha se um arquivo novo de `src/` não está em nenhuma das duas listas.
- `npm run test:coverage` roda a suíte uma vez, com a medida, e aplica a meta: 80% na lista e em cada módulo, com exceções temporárias só por escrito (motivo e prazo, que vence sozinho). O CI troca o passo "Run domain tests" por "coverage:lista" e "test:coverage", então os testes continuam rodando uma única vez.
- **Número medido: 94,7% das linhas** (3880 de 4097); ramos 82,3%. Todos os módulos acima de 80%; menores: `photo-r2-storage` 84,5%, `index.ts` 88,4%, `geo-position` 88,6%.
- Um módulo estava abaixo da meta: `index.ts` com 75,3% (Master Center sem teste, 401 de rota sem sessão e validações de cadastro). Em vez de exceção, 101 testes novos pela API (`tests/master-api.test.ts`, `tests/api-sem-sessao.test.ts`, `tests/cadastros-api.test.ts`) levaram o arquivo a 88,4%. Nenhuma exceção está registrada.
- O portão tem testes próprios (`tests/coverage-gate.test.ts`, 14 testes) e foi conferido de verdade: arquivo novo sem entrada falha, meta acima do medido falha e nomeia os módulos, restaurado volta a passar. Os testes novos foram conferidos estragando a regra de propósito em `index.ts` (Região sem nome aceita, Master inicial criado duas vezes, rota sem exigir sessão): os três estragos derrubaram o teste esperado e o arquivo foi restaurado.
- Suíte completa: 71 arquivos passam (2 pulados), 1124 testes passam, 0 falham; tipos e build conferidos (ver o PR). Com a medida a suíte leva cerca de 150 s no Windows local.

Fluxos críticos de interface (login, Jornada, Visita, sincronizar): o runbook lista o que cada um tem de teste hoje e o que depende do E2E do ticket 10. A interface continua sem meta de porcentagem.

Aberto: o resumo no check do GitHub Actions só aparece no primeiro run do CI; e o `index.ts` segue misturando roteamento e regra (dividir por área é trabalho próprio).
