# 05: Suíte de testes de contrato que bloqueia o PR

**What to build:** o ticket 26 listou sete contratos de segurança que bloqueiam o PR e a promoção. Parte já existe espalhada pelos testes; esta fatia reúne tudo numa suíte de contrato nomeada e fecha o que falta, para que uma regressão de isolamento, permissão, login, erro ou log seja barrada antes de chegar à homologação. O dono do produto ganha uma lista curta e legível do que "nunca pode quebrar", com um teste executável para cada item.

Os sete contratos: (a) Empresa A pedindo dado da Empresa B recebe "não encontrado" (o ticket 04 entrega a prova completa; aqui o contrato referencia essa suíte); (b) o Supervisor só enxerga as Regiões dele nos relatórios e nas exportações; (c) login: bloqueio por tentativas, sessão que expira e que cai (senha redefinida, usuário desativado), sessão restrita da senha provisória, mensagem que não revela se o usuário existe; (d) o aviso respeita preferências e nunca leva nome, PDV, Região, coordenada nem nota; (e) a fila offline nunca descarta registro; (f) handler assíncrono do Hono que falha devolve erro controlado; (g) log nunca leva dado pessoal.

Os contratos (d) e (e) dependem de funcionalidade que ainda não existe (avisos e fila). Para eles, esta fatia escreve o contrato como teste marcado e visível no relatório como "pendente de funcionalidade", que o pipeline não conta como aprovado em silêncio, e que passa a valer no mesmo PR que entregar a funcionalidade.

**Blocked by:** 04 (D1 por Empresa provado por teste de isolamento).

**Status:** ready-for-agent (implementado em 13/12/2026; falta o primeiro run no CI e o aceite do dono do produto)

- [x] Os contratos (a) a (g) existem como grupo de testes nomeado, executável sozinho, e o relatório da suíte lista cada contrato com o estado: verde, falhando ou pendente de funcionalidade
- [x] (b) cobre relatórios hoje (Desempenho, Revisão, GPS, PDVs em atraso, Visitas) para Supervisor e Diretoria, com duas Regiões e dois Supervisores; as exportações entram quando existirem, e o contrato dessa parte fica registrado como pendente de funcionalidade
- [ ] (c) cobre (o bloqueio de 5 erros fica pendente até acesso-e-termo/03 existir; o resto está verde): 5 erros em 15 minutos bloqueiam a conta; sessão vencida recusa; redefinir senha e desativar derrubam a sessão; sessão restrita da senha provisória só acessa a troca de senha; usuário inexistente e senha errada devolvem a mesma mensagem e o mesmo código
- [x] (f) tem um teste que faz um handler assíncrono lançar erro e confere resposta 500 com mensagem genérica em português, sem detalhe interno, e que o erro é registrado no log do servidor
- [x] (g) captura a saída de log durante uma sequência de operações (login, Visita, foto, GPS, importação, Degustação) e prova que nada contém coordenada, nome de pessoa, foto ou CPF, usando dados semeados reconhecíveis
- [x] (d) e (e) existem como testes pendentes, com o critério escrito, e o pipeline do ticket 09 trata "pendente" como alerta visível, nunca como verde
- [ ] A suíte de contrato roda em menos de alguns minutos no CI e não usa segredo nem rede externa
- [x] `docs` ou o runbook de qualidade explica em uma página como acrescentar um contrato novo, para que regra nova de segurança entre na lista

## Andamento

Implementado em 13/12/2026, no branch `test/suite-de-contrato`:

- `npm run test:contracts` roda só a suíte de contrato (`vitest.contracts.config.ts`) e imprime uma linha por contrato com o estado. Sai com erro se um contrato falhar ou sumir da lista; "pendente" vira `::warning::` e resumo do job no GitHub Actions, nunca verde. O passo "Run contract suite" entrou em `quality.yml`.
- (a) `tests/contracts/a-isolamento...` mais a prova completa do ticket 04 (178 testes juntos). (b) Desempenho, Revisão, PDVs em atraso, resumo de frequência e Visitas, com duas Regiões e dois Supervisores; GPS é só do Admin hoje (Supervisor e Diretoria recebem 403); exportações ficam pendentes. (c) sessão vencida, redefinir senha e desativar derrubam a sessão, sessão da senha provisória só alcança a troca de senha, mesma resposta para usuário inexistente e senha errada. (f) 500 genérico `{"error":"Erro interno"}` para erro lançado e para promessa rejeitada, com o caminho no log. (g) captura `console.*` numa sequência de login, Jornada, posições, Visita, foto, importação e Degustação, com coordenada, nome, CPF e foto reconhecíveis, mais um controle negativo do detector.
- Pendentes de funcionalidade (7): (c) bloqueio de 5 erros em 15 minutos (acesso-e-termo/03, o login hoje não conta tentativas), (b) exportações, (d) preferências e texto do aviso (2), (e) fila offline (3).
- Cada contrato foi mutado de propósito (filtro de Região da Revisão, derrubada de sessão na redefinição, mensagem do erro 500 e `console.log` de coordenada) e a suíte ficou vermelha, com o relatório saindo com erro; as mutações foram desfeitas.
- Tempo local: cerca de 41 s (a prova do ticket 04 é a maior parte). Sem segredo nem rede externa. O tempo no CI ainda não foi medido: o critério 7 fica aberto até o primeiro run.
- Runbook: `docs/runbooks/suite-de-contrato.md` (como acrescentar um contrato).
