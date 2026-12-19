# Suíte de contrato: o que nunca pode quebrar

Sete contratos de segurança que bloqueiam o PR (ticket 26 do mapa, ticket 05 da infra-e-entrega). Cada um é um grupo de testes nomeado "Contrato (x) ...", executável sozinho:

```
npm run test:contracts
```

O comando roda só a suíte de contrato e imprime uma linha por contrato com o estado: **verde**, **falhando**, **pendente** (só testes pendentes de funcionalidade) ou **verde com pendência**. Sai com erro se algum contrato falhar ou sumir da lista. Pendente nunca é verde: aparece como alerta (`::warning::` e resumo do job no GitHub Actions) e não derruba o PR sozinho. Não usa segredo nem rede externa, e leva menos de um minuto.

## Os contratos

| | Contrato | Onde está |
| --- | --- | --- |
| a | Empresa A pedindo dado da Empresa B recebe "não encontrado" | `tests/contracts/a-isolamento...`, mais a prova completa do ticket 04 (`isolation-api`, `company-database-fail-closed`, `control-database-usage`, `company-creation-flow`) |
| b | Supervisor só enxerga as Regiões dele; Diretoria só agregados | `tests/contracts/b-escopo-supervisor...` (exportações pendentes) |
| c | Login: sessão que vence ou cai, senha provisória, mesma resposta para usuário inexistente e senha errada | `tests/contracts/c-login-e-sessao...` (bloqueio por tentativas pendente) |
| d | Aviso respeita preferências e nunca leva dado pessoal | `tests/contracts/d-avisos...` (tudo pendente) |
| e | Fila offline nunca descarta registro | `tests/contracts/e-fila-offline...` (atualização do app sem perder a fila pendente; tarefa 04) |
| f | Handler assíncrono que falha devolve 500 genérico e registra o erro no log | `tests/contracts/f-erro-controlado...` |
| g | Log nunca leva coordenada, nome, CPF nem foto | `tests/contracts/g-log-sem-dado-pessoal...` |

## Acrescentar um contrato novo

1. Crie `tests/contracts/<letra>-<assunto>.contract.test.ts` e use o `contract("<letra>", "<título>", () => { ... })` de `tests/contracts/contract.ts`. O título do grupo vira "Contrato (<letra>) <título>".
2. Escreva testes pelo mesmo ponto de entrada de sempre: `createAppHarness` e `h.request`, ou `app.request` com o banco de teste. Teste comportamento visível (status, corpo, linha gravada), não detalhe de implementação.
3. Para um contrato que a funcionalidade ainda não permite, escreva `pendingFeature("o que vale", { criterion, dependsOn })`. Escreva o critério por extenso e o ticket de que depende. Quando a funcionalidade entrar, troque por `it(...)` **no mesmo PR** que a entrega.
4. Acrescente a letra e o título em `CONTRACTS` no `scripts/contract-report.mjs`. Sem isso o contrato não aparece no relatório.
5. Se a prova é um arquivo de teste que já existe (como a do ticket 04), liste o arquivo em `EXTRA_FILES` no mesmo script e em `vitest.contracts.config.ts`.
6. Confira que o teste **falha** quando a regra quebra: estrague a regra de propósito no código, rode `npm run test:contracts`, veja o contrato ficar "falhando" e desfaça. Contrato que nunca falhou não prova nada.

## Regra nova de segurança

Quando uma regra de segurança nova entrar (por exemplo, outro perfil com escopo), ela entra na lista aqui no mesmo PR: ou estende um contrato existente, ou ganha a próxima letra.
