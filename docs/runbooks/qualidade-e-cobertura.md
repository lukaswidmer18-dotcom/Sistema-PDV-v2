# Qualidade e cobertura das regras de negócio

Ticket 12 da infra-e-entrega. O PR é barrado quando a cobertura de testes das **regras de negócio** fica abaixo de 80%. A medida vale só onde mede algo: a lista explícita de módulos de regra. A interface não tem meta de porcentagem.

```
npm run test:coverage   # roda todos os testes, mede a cobertura e aplica a meta (execução única)
npm run coverage:lista  # confere a lista de módulos contra os arquivos de src/ (segundos, sem testes)
npm test                # só os testes, sem medir (dia a dia)
```

Nenhum dos três usa `watch`, rede ou segredo. No Windows, rode no PowerShell (o Vitest não roda no Git Bash).

## Como funciona

- **Medida:** Istanbul (`@vitest/coverage-istanbul`), por **linhas**. Ramos, funções e instruções aparecem no relatório de texto, mas a meta é de linhas.
- **Meta:** 80% na lista inteira **e** 80% em cada módulo. Um módulo abaixo da meta derruba o PR mesmo com a média da lista alta, porque média alta esconde módulo esquecido.
- **Onde fica:** `coverage-rules.json` (a lista), `vitest.coverage.config.ts` (liga o Istanbul só nos módulos da lista), `scripts/coverage-gate.mjs` (aplica a meta e escreve o resumo). A lógica do portão é testada em `tests/coverage-gate.test.ts`.
- **No CI** (`.github/workflows/quality.yml`): o passo `coverage:lista` roda primeiro e falha em segundos se a lista estiver incompleta; depois `test:coverage` roda os testes uma vez só (já com a medida) e escreve, no resumo do check, a porcentagem, as áreas e os módulos abaixo da meta.

## A lista de módulos (`coverage-rules.json`)

Todo arquivo `.ts` de `src/` precisa estar em um dos dois lugares:

| Chave | Quando usar | O que exige |
| --- | --- | --- |
| `modules` | O arquivo tem regra de negócio (nota, Ranking, Frequência, Visita, sessão e senha, Aparelho, importação, retenção, rotinas, rotas da API) | `file` e `area` (a área só agrupa o resumo) |
| `excluded` | O arquivo não tem regra: tipos, hooks de tela, código que só roda no navegador | `pattern` (arquivo ou `src/use-*.ts`) e `reason` por extenso |

Arquivo novo sem entrada nas duas listas faz `coverage:lista` falhar e diz qual arquivo e o que fazer. É assim que módulo de regra novo entra na medida **no mesmo PR que o cria**.

### Quando criar um módulo novo

1. Crie o arquivo e os testes dele (comportamento externo: resposta da API, estado visto pela API, resultado de função pura; nunca detalhe de implementação).
2. Acrescente o arquivo em `modules` com a área certa (ou, se não tem regra, em `excluded` com o motivo).
3. Rode `npm run coverage:lista` e `npm run test:coverage`. O módulo novo já nasce com 80% ou o PR não passa.
4. Antifraude e fila offline entram na lista quando existirem, no PR que os cria.

### Exceção temporária

Se um módulo de regra está abaixo de 80% e não dá para cobrir agora, registre em `exceptions`, nunca em silêncio:

```json
{ "file": "src/exemplo.ts", "reason": "Motivo por extenso (mínimo de 15 caracteres)", "until": "2027-01-31" }
```

A exceção precisa de motivo e de prazo `AAAA-MM-DD`. Ela aparece em todo resumo de PR enquanto valer e **vence sozinha**: depois do prazo o portão falha (escreva os testes ou renove com novo motivo). Hoje não há nenhuma exceção.

## Número atual (13/12/2026)

**94,7% das linhas** em 67 módulos de regra (3880 de 4097). Todos os módulos estão acima de 80%; os menores são `photo-r2-storage` (84,5%), `index.ts` (88,4%) e `geo-position` (88,6%).

| Área | Módulos | Linhas |
| --- | ---: | ---: |
| Nota de Execução Perfeita | 4 | 99,1% |
| Ranking e Mês do Promotor | 3 | 100% |
| Frequência, Rota e Revisão | 4 | 100% |
| Visita e validadores | 6 | 94,6% |
| Fotos da Visita | 6 | 94,0% |
| Sessão, senha e acesso | 5 | 100% |
| Rotas de sessão, cadastros e Master (`index.ts`) | 1 | 88,4% |
| Liberação do Aparelho | 4 | 95,3% |
| Importação de planilhas | 15 | 98,6% |
| Rotinas agendadas e retenção | 4 | 99,4% |
| Degustação | 2 | 100% |
| Desempenho | 3 | 97,5% |
| GPS e acesso à localização | 5 | 97,3% |
| Rascunho e sincronização do Promotor | 4 | 94,2% |
| Provisionamento do banco da Empresa | 1 | 100% |

O `index.ts` (rotas de login, sessão, cadastros e Master) estava em **75,3%** antes deste ticket, com o Master Center (bootstrap, login, MFA, equipe, suporte), os 401 de rota sem sessão e as validações de Região, Usuário, PDV e Produto sem teste. Os testes novos estão em `tests/master-api.test.ts`, `tests/api-sem-sessao.test.ts` e `tests/cadastros-api.test.ts`; subiram o arquivo para 88,4% sem exceção registrada.

## O que a medida não diz

- Cobertura de linha mostra que o código **rodou** num teste, não que o teste confere o resultado certo. Os testes novos foram conferidos estragando a regra de propósito (nome de Região vazio aceito, Master inicial criado duas vezes, rota sem exigir sessão): cada estrago derrubou o teste esperado. Faça o mesmo ao escrever teste de regra nova.
- O `index.ts` mistura roteamento HTTP e regra. Está na lista porque é onde moram login, sessão e cadastros; dividi-lo por área é um trabalho próprio, não feito aqui.
- Ramos cobertos: 82,3% na lista. A meta é de linhas; ramo fica como informação.

## Interface: fluxos críticos e o que depende do E2E

A interface (telas, hooks, componentes) fica **fora** da medida e não tem meta de porcentagem. O que protege os fluxos críticos hoje:

| Fluxo | Coberto por teste hoje | Ainda sem teste (depende do E2E do ticket 10) |
| --- | --- | --- |
| Login | Contrato (c) em `tests/contracts/c-login-e-sessao...`, `tests/auth-enforcement.test.ts`, `tests/offline-session.test.ts` | Tela de login, primeiro acesso e troca de senha no navegador |
| Jornada | Início, fim e posição pela API (`tests/device-binding.test.ts`, `tests/gps-api.test.ts`, `tests/scheduled-*`), lógica do dia do Promotor (`tests/promoter-logic.test.ts`) | Tela da Jornada, aceite de GPS e envio de posição com o app em segundo plano |
| Visita | Abrir, registrar e encerrar pela API (`tests/visit-finish-strict.test.ts`, `tests/form-record-*`, `tests/photo-*`) | Fluxo completo na tela, com câmera |
| Sincronizar | Fila e envio (`tests/queue-sender.test.ts`, `tests/queue-send-rules.test.ts`, `tests/contracts/e-fila-offline.contract.test.ts`, `tests/promoter-drafts.test.ts`, `tests/api-client*.test.ts`, `tests/photo-upload.test.ts`) | Reconexão real, IndexedDB e service worker em Chromium e WebKit; a fila offline nova depende de `fila-offline/01` |

O ticket 10 (Playwright em Chromium e WebKit) depende do pipeline do ticket 09 e da fila local da spec de fila offline; enquanto não existirem, a coluna da direita é um risco conhecido, não uma cobertura.
