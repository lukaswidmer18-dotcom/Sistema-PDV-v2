# Qualidade e entrega em Workers: testes, pipeline, migração em N bancos D1, alertas, repositório público e orçamentos (fatos, medições e consequências)

Pesquisa feita em 08/12/2026 para o ticket de decisão "Qualidade e entrega". Só levanta fatos, medições e consequências: **não escolhe nem recomenda** ferramenta, política, canal de alerta nem meta de cobertura; isso é decisão do dono do produto no ticket. Também **não repete** o que já está em `docs/research/2026-12-infra-backend-e-hospedagem.md` (limites, preço e desenho da Cloudflare), em `docs/research/2026-12-canais-de-notificacao.md` (Web Push, Email Sending) nem em `docs/research/2026-12-capacidades-do-pwa.md` (iPhone, instalação, lacunas de aparelho real); onde um fato deles é reaproveitado, o texto diz. Nesses documentos: **[infra Sn]**, **[canais Sn]** e **[pwa Sn]** apontam para as listas de fontes deles; **[Sn]** sem prefixo aponta para a lista "Fontes" deste arquivo.

Legenda:

- **Fato** [Sn]: li a fonte; Sn aponta para a lista "Fontes" no fim.
- **Medição minha** [Mn]: rodei eu mesmo, no computador de desenvolvimento, em pasta temporária fora do repositório (seção "Como medi"); **não é produção**.
- **Inferência**: dedução minha a partir de fatos; não está escrita em nenhuma fonte.
- **Não verificado**: não achei fonte, a página não abriu, a fonte não diz, ou só vi em resultado de busca sem ler a página.

Observação de método: a maioria das páginas foi lida por uma ferramenta que as resume; as citações entre aspas vieram dela a partir do texto da página. Para os pontos que sustentam conclusões (comportamento do `wrangler d1 migrations apply`, textos do GitHub sobre repositório público, páginas da Cloudflare sobre build) li também o código-fonte ou o arquivo-fonte da documentação; a lista "Fontes" marca quais. As buscas e as páginas abertas usaram só termos genéricos (nomes de produtos, bibliotecas e documentação). Preços em dólar ficam em dólar (o câmbio do Grupo não está confirmado). Versões e datas de pacotes vêm do registro do npm em 08/12/2026 [S14].

## Resumo

1. **Pool de testes de Workers:** o `@cloudflare/vitest-pool-workers` está **renomeado e sem atualizações futuras** (aviso do npm); a última versão, 0.23.0 (07/10/2026), pede Vitest `^4.1.0` e o npm recusa instalá-la com o Vitest atual 5.1.2 [S14][M1]. O substituto é `@cloudflare/vitest-plugin` 1.11.0 (08/12/2026), um plugin de Vite (`cloudflareTest`) com peer Vitest `^4.1.0 || ^5.0.0` [S2][S14][S16]. As páginas lidas não usam os rótulos "beta" nem "estável".
2. **Windows:** o plugin com Vitest 5.1.2, Wrangler 4.172.0 e Hono 5.0.0 rodou no Windows 11, sem WSL, 11 testes em 1,8 a 3,0 s depois do primeiro uso [M1]. O CI do próprio workers-sdk roda em `windows-latest`, mas **exclui os testes do pacote do plugin no Windows** (comentário: "flaky Vitest plugin watch tests"); os exemplos do plugin rodam lá [S15].
3. **Isolamento:** o armazenamento local é isolado **por arquivo de teste, não por teste** (documentado e medido); a opção `isolatedStorage` foi removida [S4][M1]. Para banco limpo a cada teste dá para chamar `reset()` e reaplicar as migrações: 33 a 58 ms por teste com 3 D1 [M1]. Vários D1 (um por Empresa), `scheduled`, `app.onError` com handler assíncrono e `scrypt` do `node:crypto` rodam dentro do pool [M1]; 200 bindings de D1 declarados funcionaram [M5].
3b. **Hono 5.0.0 saiu em 08/12/2026** (hoje): remove CommonJS e APIs obsoletas, e "valor que não é `Error` lançado de handler ou middleware agora vai para `onError`"; Node 22.12 ou mais; a v4 recebe só correção de segurança até o fim de abril de 2027 [S17]. O ticket de hospedagem trabalhava com a linha 4.x.
4. **Playwright no Windows:** roda Chromium, WebKit e Firefox [M3]. Service worker, modo offline, IndexedDB e geolocalização simulada funcionaram em Chromium e WebKit; câmera falsa só no Chromium (com flags) e no Firefox (com preferência); o WebKit do Windows não tem `navigator.mediaDevices`; **nenhum navegador assinou Web Push**; a instalação do PWA não é exercitada (`display-mode: standalone` ficou `false`) [M3]. O que só aparelho mostra continua sendo o da lista do documento [pwa].
5. **iOS real em nuvem:** BrowserStack Live "Desktop & Mobile" US$ 39 por mês (cobrança anual); Sauce Labs Live US$ 39 (anual) ou US$ 49 (mensal); TestMu AI (ex-LambdaTest) "Real Device Plus Live" US$ 39 (anual); automação com aparelho real: BrowserStack US$ 175 (anual), TestMu AI US$ 199 (anual) [S24][S25][S26]. A BrowserStack documenta "Adicionar à Tela de Início" no Safari de aparelho real [S27]; não achei fonte sobre push, tela bloqueada nem estado do app instalado nesses serviços.
6. **Workers Builds:** um Worker por ambiente (`wrangler deploy --env ...`), repositório ligado a cada um, **ramo de produção configurado por Worker**; o build roda **depois do push**, então não impede o merge; a página não diz em texto que falha do comando de build impede o deploy, mas a execução é "build, depois deploy" e o comando de deploy é editável [S32][S33][S34]. Token padrão do build não inclui D1 e só aceita token de usuário [S33]. 6.000 minutos por mês no Paid, build de até 20 min [S31].
7. **Volta atrás:** `wrangler rollback` cria um deployment novo de uma versão antiga (últimas 100), **não mexe nos recursos ligados** e falha se a versão aponta para R2, KV ou fila que não existe mais; D1 se volta por Time Travel (30 dias, **destrutivo, sem clone**, 10 restaurações por 10 minutos por banco) [S41][S63][S64].
8. **Migração em N bancos:** o Wrangler aplica um arquivo por vez, grava em `d1_migrations`, **não usa BEGIN no cliente** e exige o banco no arquivo de configuração; um arquivo que falha localmente voltou inteiro e o comando saiu com erro; **não há transação entre bancos** (os já migrados continuam migrados) [S60][S62][M2]. Há no código um caminho em que um resultado `success: false` não interrompe o laço (não consegui provocá-lo) [S62].
9. **A premissa "a Cloudflare não traz alertas prontos" mudou parcialmente:** existem alerta de orçamento por e-mail (só conta pay-as-you-go), limite de gasto que **bloqueia** Workers e Durable Objects (não D1 nem R2), "Issues" (erros de Workers agrupados, beta aberto e grátis no beta) com automação para webhook ou chat, "Monitors" e alertas personalizados por SQL (beta) e eventos do Workers Builds por fila [S76][S79][S80][S83][S84][S86][S39]. Nenhum deles é documentado como alerta de "cron que não rodou".
10. **Cron que não rodou:** a página de Cron Triggers guarda as 100 invocações mais recentes e os logs, e cita a API GraphQL; não descreve alerta de execução perdida e avisa que mudanças levam até 15 minutos e "invocações agendadas podem ser perdidas até a propagação" [S75]. O Sentry Crons detecta execução perdida por check-in (integração `cronTriggersIntegration` desde o SDK 11.7.0) [S91].
11. **Sentry (`@sentry/cloudflare` 11.24.0):** por padrão coleta IP, cookies, cabeçalhos (valores sensíveis filtrados), query string e corpo de requisição de entrada; cada categoria se desliga por `dataCollection`; regiões só EUA (Iowa) e UE (Frankfurt), sem Brasil, e algumas contas e check-ins ficam sempre nos EUA; o DPA não cita LGPD [S87][S89][S90][S93]. Grátis: 5.000 erros por mês, 1 usuário [S92].
12. **Canais do alerta:** conectores do Office 365 no Teams foram **aposentados em maio de 2026**; o webhook do Teams hoje é o app Workflows (Power Automate), preso a um dono, 28 KB por mensagem, 4 requisições por segundo [S96]. E-mail e webhook do Cloudflare Alerts valem em todos os planos; PagerDuty pede zona Business ou acima [S77].
13. **Repositório público:** secret scanning, Dependabot (alertas, segurança e versão), proteção de ramo e regras de ramo são gratuitos em repositório público; o status "skipped" conta como aprovado em check obrigatório [S47][S50][S51]. Workflows de fork não recebem segredos e o primeiro colaborador precisa de aprovação [S58].
14. **Limites:** D1 aceita cerca de **5.000 bancos por Worker** (150 bytes por binding); CPU de 30 s por padrão no Paid (até 5 min); 1.000 consultas D1 por invocação; Worker sem limite de tamanho compactado (64 MiB descomprimido); corpo da requisição de 100 MB para zona Free ou Pro [S63][S100].
15. **Carga:** k6 2.4.0 (AGPL-3.0), oha 1.17.0, autocannon 9.0.0 e Artillery 2.0.34 rodaram no Windows contra um Worker local [M4]. Os termos da Cloudflare que li não pedem aviso prévio e proíbem "ataques volumétricos"; a política de uso aceitável e o contrato de assinatura não foram lidos [S104][S105].
16. **Não verificado:** comportamento remoto do `migrations apply` (transação no servidor); CPU de produção; nome do check do Workers Builds para check obrigatório; se uma conta Workers Paid de cartão conta como "pay-as-you-go" nos alertas de orçamento; datasets de D1, R2 e cron nos Monitors; entrega de push e tela bloqueada em nuvem de iOS; política de uso aceitável da Cloudflare para teste de carga. Lista completa na seção "Lacunas".

## 1. Testes de Worker com D1 e Hono

**Pergunta:** qual é o estado do pool de testes de Workers (versão, Vitest, estável ou beta, limites), ele roda no Windows, como isolar o armazenamento, aplicar as migrações do Drizzle, testar vários D1, `scheduled`, `app.onError` assíncrono e `scrypt` do `node:crypto`, e o que a documentação oficial recomenda hoje (pool, Miniflare, `unstable_dev`, `wrangler dev`).

### 1.1 Estado do pacote e versões

**Fato [S14][S16]:**

| Pacote | `latest` (data) | Observação |
|---|---|---|
| `@cloudflare/vitest-plugin` | 1.11.0 (08/12/2026); criado em 20/08/2026 | peer `vitest ^4.1.0 \|\| ^5.0.0`; dependências `miniflare` 5.20261207.0, `esbuild` 0.28.2, `zod` 4.6.6 |
| `@cloudflare/vitest-pool-workers` | 0.23.0 (07/10/2026) | peer `vitest ^4.1.0`; o npm mostra: "has been renamed to @cloudflare/vitest-plugin. This package will not receive future updates." |
| `vitest` | 5.1.2 (25/11/2026); 5.0.0 saiu em 03/09/2026; linha 4 em 4.1.12 (15/10/2026); tag `beta` 5.2.0-beta.1 | exige Node `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0` |
| `wrangler` | 4.172.0 (08/12/2026) | |
| `miniflare` | 5.20261207.0 (08/12/2026) | |

**Fato [S2][S3]:** "`@cloudflare/vitest-plugin` replaces `@cloudflare/vitest-pool-workers`"; as mudanças são o nome do pacote e mover os ajudantes de configuração do subcaminho `/config` para a raiz (`readD1Migrations` passa a vir de `@cloudflare/vitest-plugin`); há um codemod (`npx @cloudflare/codemods vitest:pool-workers-to-vitest-plugin`) que não move os imports de `/config`. A página de instalação diz que o plugin "supports Vitest 4.1+ and Vitest 5" e que "Vitest 5 requires `@cloudflare/vitest-plugin` `1.4.0` or later". Exige `compatibility_date` de `2022-10-31` ou mais e formato ES modules (não o formato antigo de service worker). Não diz versão de Node nem nada sobre Windows [S3].

**Fato [S1][S5]:** a página de visão geral diz que a Cloudflare recomenda a integração Vitest para teste unitário de Workers e de Pages Functions e que ela "runs in a local runtime via Miniflare". Nenhuma das páginas que li (visão geral, primeiro teste, configuração, isolamento, problemas conhecidos, migração) usa os rótulos "beta" ou "estável"; a página de problemas conhecidos chama o pool do Vitest 3 de "legacy". **Não verificado:** se há um rótulo de maturidade em outro lugar.

**Medição minha [M1]:** com Vitest 5.1.2 e `@cloudflare/vitest-pool-workers` 0.23.0, `npm install` falha com `ERESOLVE` ("peer vitest@^4.1.0 from @cloudflare/vitest-pool-workers@0.23.0"); com Vitest 4.1.12 a instalação passa. **Consequência (Inferência):** quem partir do nome antigo trava no Vitest atual; o nome novo funciona com a linha 4 e com a 5.

### 1.2 Limites conhecidos (da documentação)

**Fato [S5]:**

- Cobertura nativa do V8 **não é suportada**; usar Istanbul.
- `vi.useFakeTimers` não afeta os simuladores de KV, R2 e cache, não muda funções SQLite como `CURRENT_TIMESTAMP` e não dispara alarmes de Durable Objects.
- `import()` dinâmico falha dentro de handlers `export default { ... }` usados com `exports.default.fetch()`.
- O arquivo de configuração global (`globalSetup`) roda em Node, não em `workerd`, o que pode quebrar pacotes como Postgres.js.
- Falha de resolução de módulos ("Cannot use require() to import an ES Module", "No such module") tem contorno por `deps.optimizer`.
- Propriedades podem faltar em `ctx.exports` com builds complexos (opção `additionalExports`).

**Fato [S1]:** Workers AI, Media Transformations, Vectorize e mTLS só funcionam remotos; Images tem suporte local limitado.

**Fato [S7]:** Workers auxiliares (`miniflare.workers`) não podem ter entrada em TypeScript (compilar antes), não importam `cloudflare:test` e não sofrem os mocks globais do teste. A chave `wrangler.alias` não é lida.

**Medição minha [M1]:** a cobertura por Istanbul (`@vitest/coverage-istanbul`) funcionou dentro do pool (relatório de texto com porcentagem por arquivo) em um Worker de teste pequeno. Não testei cobertura V8.

### 1.3 Funciona no Windows?

- **Medição minha [M1]:** sim. Windows 11 (10.0.26300), Node v24.12.0, `@cloudflare/vitest-plugin` 1.11.0, Vitest 5.1.2, Wrangler 4.172.0, sem WSL: 11 testes em 3 arquivos passaram, `Duration` de 1,8 a 3,0 s (relógio total do comando: 4,2 a 5,2 s; a primeira execução em pasta nova levou 14,3 s no relógio, com cache frio). O `workerd` usado vem do pacote `@cloudflare/workerd-windows-64` que o próprio `npm install` trouxe.
- **Fato [S15]:** o workflow de CI do workers-sdk (arquivo com último commit em 07/12/2026) roda a bateria em `macos-latest`, `ubuntu-latest` e `windows-latest`; na suíte `integrations` o filtro do pacote `@cloudflare/vitest-plugin` só entra quando o sistema **não** é Windows, com o comentário "Preserve the existing Windows exclusion for flaky Vitest plugin watch tests; the comprehensive vitest-plugin-examples fixture still runs".
- **Fato [S23]:** o Playwright lista como requisito "Windows 11+, Windows Server 2019+ or Windows Subsystem for Linux (WSL)" (isso é do Playwright, não do pool).
- **Medição minha [M2]:** `wrangler d1 migrations apply ... --local` e `wrangler dev` rodaram no Windows. Quando o comando falhou por o banco não estar no arquivo de configuração, o Node imprimiu `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING), file src\win\async.c, line 76` depois da mensagem de erro e o código de saída foi 127 no Git Bash; com falha de migração (SQL inválido) o código foi 1 sem essa mensagem.
- **Não verificado:** modo de observação (`vitest` em watch) no Windows; a exclusão acima aponta para ele.

### 1.4 Isolamento do armazenamento entre testes

- **Fato [S4]:** "By default, the Workers Vitest integration isolates local storage **per test file**, not per individual test." Dentro do mesmo arquivo o armazenamento "is **not** automatically reset between individual `test()` or `it()` blocks". A opção `isolatedStorage` (que desfazia o armazenamento após cada teste no pool do Vitest 3, v0.12.x) foi removida; o plugin "ignores the removed `isolatedStorage` and `singleWorker` options at runtime" e um objeto literal com essas chaves dá erro de tipo. Arquivos rodam em paralelo; para compartilhar armazenamento entre arquivos a página manda `--max-workers=1 --no-isolate`. "Do not use `reset()` or whole-table deletes between concurrent tests in the same file."
- **Fato [S6]:** `reset()` de `cloudflare:test` "clears simulated KV, R2, D1, Cache, and evictable Durable Object storage" (a página de isolamento diz que apaga também as tabelas de D1 e o histórico de migração; exige plugin ou pool 0.15.0 ou mais).
- **Fato [S16]:** o README do pacote ainda traz a linha "Implements isolated per-test storage", que **contradiz** as duas páginas acima.
- **Medição minha [M1]:** (a) o arquivo 1 gravou uma linha na Empresa B; o arquivo 2 viu 0 linhas: isolamento por arquivo confirmado. (b) No mesmo arquivo, o segundo teste viu a linha gravada pelo primeiro: **sem isolamento por teste**, confirmado. (c) Com `beforeEach(async () => { await reset(); await applyD1Migrations(...) x3 })`, três testes em sequência começaram vazios; cada teste levou 33 a 58 ms com 3 bancos (a medição inclui `reset()` e reaplicar as migrações nos 3).

### 1.5 Migrações do Drizzle antes dos testes

- **Fato [S7][S6][S8]:** `readD1Migrations(pasta)` (importado do pacote, em Node, na configuração) devolve as migrações ordenadas por número, cada uma dividida em instruções; passa-se o resultado como binding só de teste em `miniflare.bindings` e um `setupFiles` chama `applyD1Migrations(db, migrations, tabela?)` (tabela padrão `d1_migrations`). A receita oficial é o exemplo `d1` do repositório workers-sdk.
- **Medição minha [M1][M2]:** `drizzle-kit generate` (0.31.11) escreveu `0000_nome.sql` com `--> statement-breakpoint` entre as instruções; o `readD1Migrations` e o `wrangler d1 migrations apply` aceitaram o arquivo sem ajuste (o marcador é comentário SQL). `applyD1Migrations` num `setupFiles` rodou para os 3 bancos antes de cada arquivo de teste.
- **Consequência (Inferência):** como o isolamento é por arquivo, as migrações rodam uma vez por arquivo de teste (no `setupFiles`), não uma vez por suíte.

### 1.6 Vários bancos D1 (um por Empresa)

- **Medição minha [M1][M5]:** um Worker com `DB_CONTROLE`, `DB_EMPRESA_A` e `DB_EMPRESA_B` (três `[[d1_databases]]` no `wrangler.jsonc`, com `migrations_dir` próprio) funcionou; uma gravação na A não apareceu na B. Com 3, 50 e 200 bindings declarados: 200 bindings com apenas um tocado levaram `Duration` de 1,4 s; tocar os 200 (criar tabela e inserir) levou 6,7 s, perto de 33 ms por banco no primeiro uso, e **estourou o limite padrão de 5 s por teste do Vitest** (precisou de `--testTimeout=60000`); 50 bancos tocados levaram 2,7 s.
- **Consequência (Inferência):** o custo do teste cresce com os bancos que o teste toca, não com os declarados. Um teste que percorra todas as Empresas (por exemplo a soma da Diretoria) paga o primeiro uso de cada banco.

### 1.7 `scheduled` (cron)

- **Fato [S6]:** `createScheduledController(options?)` cria o primeiro argumento do `scheduled()` e `createExecutionContext()` mais `waitOnExecutionContext(ctx)` esperam o `ctx.waitUntil()`. **Fato [S3]:** a página de primeiro teste não traz exemplo de `scheduled` nem de D1 (os exemplos de D1 estão no repositório [S8]).
- **Medição minha [M1]:** `worker.scheduled(createScheduledController({ cron, scheduledTime }), env, ctx)` seguido de `waitOnExecutionContext` gravou a linha esperada no banco de controle. `exports.default.scheduled({ cron, scheduledTime })` não deu erro e devolveu `undefined` (**não conferi** se gravou a linha).
- **Medição minha [M2]:** no `wrangler dev --test-scheduled` local, `GET /cdn-cgi/handler/scheduled?cron=*/5+*+*+*+*` devolveu 200 e a linha apareceu no D1 local. **Fato [S75]:** a página de Cron Triggers descreve hoje o caminho `/cdn-cgi/local/scheduled` (com o Local Explorer, Wrangler 4.139.0 ou mais) e diz que o desenvolvimento local não roda Cron Triggers sozinho.

### 1.8 `app.onError` do Hono com handler assíncrono

- **Fato [S18]:** a página da API diz que `app.onError` "allows you to handle uncaught errors and return a custom Response"; **não diz** nada sobre rejeição de promessa em handler assíncrono, sobre middleware versus handler nem sobre `HTTPException`. **Fato [S17]:** no Hono 5.0.0, "a value that is not an `Error`, thrown from a handler or middleware, now goes to `onError`".
- **Medição minha [M1]:** com Hono 5.0.0, um handler `async` que espera 1 ms e lança `Error("segredo: nao pode vazar")` caiu no `onError`: resposta 500 com corpo `{"erro":"erro interno","id":"<uuid>"}`, sem a mensagem do erro, tanto por `exports.default.fetch` (no pool) quanto por `app.request` (sem rede). Um `HTTPException(404)` virou 404 com texto fixo. Também funcionou em `wrangler dev` (500 com o mesmo corpo). Não testei Hono 4.x.
- **Medição minha [M1]:** `vi.spyOn(console, "error")` dentro do teste capturou a chamada de `console.error` feita pelo Worker (1 chamada) e permitiu afirmar que ela não continha query string, cabeçalho `authorization`, cabeçalho de nome de pessoa nem a mensagem do erro. Isso cobre o que o **código** registra, não o que a plataforma acrescenta ao log de invocação (seção 5).

### 1.9 `scrypt` do `node:crypto` dentro do pool

- **Medição minha [M1]:** com `nodejs_compat` e `compatibility_date` 2026-12-01, `promisify(scrypt)` com N=16384, r=8, p=1 e chave de 64 bytes funcionou no pool: um teste com 1 hash e 2 verificações levou 88 ms; um teste pelo HTTP (1 hash e 1 verificação) levou 65 ms. No `wrangler dev` local, 10 requisições `POST /hash` levaram de 35 a 57 ms de relógio (curl). **Não é CPU de produção**; o relógio inclui a ida e a volta locais. **Fato [canais S23]:** a página de `node:crypto` diz que as APIs "são totalmente suportadas" com exceções (Argon2, DSA, DH). A CPU real num Worker Paid continua sem medida (pendência do ticket de autenticação).
- **Medição minha [M1]:** o pacote do Worker de teste (Hono 5.0.0, `node:crypto`, três bindings de D1, sem Drizzle nem Zod) ficou em `Total Upload: 47.88 KiB / gzip: 12.68 KiB` no `wrangler deploy --dry-run`.

### 1.10 O que a documentação oficial recomenda hoje para teste

- **Fato [S9]:** "Use the Workers Vitest integration for fast feedback while testing individual functions and modules"; para teste de integração entre Workers a página aponta o **servidor de teste** (`createTestHarness()`). Para a maioria dos projetos a Cloudflare sugere juntar os dois.
- **Fato [S12]:** "`createTestHarness()` is a Wrangler API for integration testing from any Node.js test runner"; a versão do CLI novo (`@cloudflare/test-server`) é descrita como experimental ("its API may change in minor versions"); suporta vários Workers, dá acesso a bindings e a armazenamento local; a página não diz nada sobre Windows nem sobre D1 em particular.
- **Fato [S13][S10]:** `unstable_dev()` e `unstable_startWorker()` estão marcados "deprecated" e a recomendação é `createTestHarness()` para integração e a API do Vite com o plugin da Cloudflare para servidor de desenvolvimento; `getPlatformProxy` não tem rótulo de obsoleto e vem com o aviso "best effort emulation of the real production bindings".
- **Fato [S11]:** a página do Miniflare diz que a API dele "is only relevant for advanced use cases" e que "most users should use Wrangler"; não cita o Vitest.
- **Fato [S9][S11]:** aviso nas duas: "Do not use Miniflare to run untrusted or potentially malicious Worker code directly on your machine".
- **Não verificado:** o `createTestHarness()` não foi rodado por mim.

**Lacunas desta seção:** modo watch no Windows; Hono 4.x versus 5.x no mesmo teste; `createTestHarness()`; CPU de `scrypt` em produção; comportamento do pool com `wrangler.jsonc` de dezenas de Empresas no CI do Workers Builds (2 vCPU no Free, 4 no Paid [S31]).

## 2. Teste E2E do PWA e o que só o aparelho real mostra

**Pergunta:** o Playwright consegue testar um PWA com service worker, IndexedDB, modo offline, câmera falsa, geolocalização, instalação e push; o WebKit roda no Windows; o que só aparece em aparelho real; e quais nuvens de aparelho iOS real existem, com o menor preço público em dólar.

### 2.1 O que o Playwright diz (documentação)

- **Fato [S23]:** o Playwright pede Node.js 22, 24 ou 26 e, no Windows, "Windows 11+, Windows Server 2019+ or Windows Subsystem for Linux (WSL)". Pelo npm, a versão `latest` na data da pesquisa era 1.65.2 [S21][S14]; ela baixou Chromium 159, WebKit 27.2 e Firefox 159.
- **Fato [S21]:** o WebKit do Playwright é uma compilação própria do projeto WebKit, não o Safari do aparelho. **Inferência:** um teste verde no WebKit do Playwright não prova o comportamento do Safari no iOS.
- **Fato [S19]:** a página de service workers do Playwright trata de interceptação de rede com `context.route` e diz que, com service worker registrado, o `route` do contexto não vê as requisições atendidas por ele (a página indica o uso de `serviceWorkers: 'block'` ou de rotas no próprio worker). **Fato [S20]:** `browserContext.serviceWorkers()` existe, mas é marcada como suportada apenas no Chromium; `browserContext.setOffline(offline)` está documentada sem nenhuma observação sobre service workers.
- **Fato [S22]:** geolocalização e permissões são por contexto (`geolocation`, `permissions: ['geolocation']`, `context.setGeolocation`); a lista de permissões aceitas inclui `camera`, `microphone`, `notifications` e `geolocation`, mas a página não diz quais valem em cada navegador.

### 2.2 O que eu medi (Windows, Playwright 1.65.2, PWA mínimo)

**Medição minha [M3]:** um PWA de teste com manifesto, service worker (cache do esqueleto e resposta de reserva offline), IndexedDB, `getUserMedia`, `geolocation` e `PushManager`, servido por um servidor estático local em `http://localhost`, nos quatro motores que o Playwright instala no Windows (Chromium "headless shell", Chromium com `channel: "chromium"` em novo headless, WebKit 27.2 e Firefox 159). Resultados:

| Capacidade | Chromium (shell) | Chromium (novo headless) | WebKit 27.2 | Firefox 159 |
|---|---|---|---|---|
| Service worker registra e controla a página | sim | sim | sim | sim |
| Recarregar offline serve do cache | sim | sim | sim | sim |
| `context.serviceWorkers()` | 1 | 1 | 0 | 0 |
| Fetch dentro do service worker sob `setOffline(true)` cai na reserva offline | sim | sim | sim | **não** (a requisição foi à rede) |
| IndexedDB persiste offline e entre páginas do contexto | sim | sim | sim | sim |
| Geolocalização, incluindo `setGeolocation` | sim | sim | sim | sim |
| Câmera falsa (`getUserMedia`) | só com as flags abaixo | só com as flags abaixo | **sem `navigator.mediaDevices`** | sim, com preferências de mídia falsa |
| Permissão `notifications` | `denied` | `granted` | n/d | n/d |
| `registration.showNotification` | falha | funciona | método ausente | n/d |
| `pushManager.subscribe` | falhou (`AbortError`, permissão negada) | falhou | falhou (`InvalidAccessError`) | falhou (`AbortError`) |
| `display-mode: standalone` | falso | falso | falso | falso |
| Evento `beforeinstallprompt` | existe no motor | existe no motor | não existe | não existe |

Notas da medição:

- Câmera falsa no Chromium: `--use-fake-device-for-media-stream` e `--use-fake-ui-for-media-stream` entregaram o dispositivo `fake_device_0` em 640x480; no "headless shell" sem as flags o resultado foi `NotSupportedError`. No Firefox, a permissão `camera` em `grantPermissions` deu "Unknown permission: camera"; sem ela, mais as preferências de mídia falsa, funcionou.
- Push: não consegui obter uma inscrição em nenhum motor. No Chromium a causa foi permissão e o próprio navegador de teste não tem serviço de push real; no WebKit uma chave P-256 de 65 bytes válida também foi recusada e **não investiguei o motivo**. O teste cobre só o que o navegador local consegue; a entrega real do push passa por um serviço externo ([pwa S36], [S29]).
- Instalação: a verificação de instalabilidade pelo CDP devolveu lista vazia de erros no "headless shell" e `["in-incognito"]` no novo headless. O Playwright **não instala** o PWA nem abre o PWA instalado; `display-mode: standalone` ficou falso nos quatro motores.
- É um PWA mínimo de teste, não o do projeto. **Medição minha, não é produção.**

**Inferência:** a parte do PWA que dá para automatizar no Windows sem aparelho é: registro do service worker, recarregamento offline, escrita e leitura no IndexedDB (inclusive depois de recarregar), permissão e posição de geolocalização, e câmera falsa só em Chromium e Firefox. O WebKit do Playwright no Windows não tem `mediaDevices` nem `showNotification`.

### 2.3 O que o Playwright não cobre e só o aparelho real mostra

- **Fato [pwa]:** a pesquisa de capacidades do PWA já lista 13 lacunas que só se fecham em aparelho real. **Reuso por referência: não repito a tabela; ver "Lacunas de aparelho real, #1 a #13" em `docs/research/2026-12-capacidades-do-pwa.md`.**
- **Fato [S21][S23]:** o WebKit do Playwright no Windows não é o motor do Safari do iOS; **Inferência:** nada em iOS (armazenamento, push, instalação pela tela de compartilhar) é demonstrado por ele.
- **Não verificado:** se o Playwright consegue emular a perda de rede "intermitente" (conexão que cai no meio de uma gravação) além do `setOffline` binário; só testei o binário.

### 2.4 Nuvens de aparelho iOS real: preço público

Todas as três páginas foram lidas por uma ferramenta que resume páginas; os valores abaixo são o que ela devolveu, sem conferência do HTML bruto. **Não verificado** no texto bruto.

| Fornecedor | Plano e preço público em USD | O que a página diz | Fonte |
|---|---|---|---|
| BrowserStack | Live "Desktop & Mobile": US$ 39 por mês no plano anual; Automate "Desktop & Mobile": US$ 175 por mês no plano anual | Há um plano "Freelancer" de US$ 12,50 por mês (anual) ou US$ 19 por mês (mensal) que a página não diz se inclui iOS real | [S24] |
| Sauce Labs | Live: US$ 39 por mês no plano anual ou US$ 49 por mês no mensal (1 a 5 paralelos) | Automação e dispositivos reais aparecem sem preço separado ("fale com vendas" ou lista por plano) | [S25] |
| TestMu AI (ex-LambdaTest; a URL antiga redireciona) | Real Device Plus Live: US$ 39 por mês no anual; Automation: US$ 199 por mês no anual | Plano gratuito: 5 sessões de 2 minutos por mês em teste manual e 100 minutos vitalícios de automação | [S26] |

**Inferência:** o menor preço público de **teste manual em iOS real** que li é US$ 39 por mês em plano anual, igual nos três (BrowserStack Live, Sauce Labs Live, TestMu Real Device Plus Live); o Freelancer do BrowserStack (US$ 12,50) é menor, mas sem confirmação de iOS real. Para **automação** em aparelho real, os valores lidos foram US$ 175 (BrowserStack) e US$ 199 (TestMu AI), ambos anuais. **Não verificado:** número de usuários e de minutos incluídos em cada plano, se o preço mensal puro exige outro valor e se o iOS real entra em cada um.

### 2.5 O que as nuvens dizem sobre PWA e Playwright em iOS real

- **Fato [S27]:** a FAQ do BrowserStack Live sobre PWA diz que o "Adicionar à Tela de Início" no iOS real é feito pelo Safari e que depois se usa a opção "Show Home Screen" para abrir o PWA instalado. A página não fala de service worker, offline, permissões, câmera nem push.
- **Fato [S28]:** o Playwright em iOS real no BrowserStack exige Playwright 1.50.1 ou mais e é só Node.js SDK; a página lista como **não suportados**: `geoLocation`, `playwrightLogs`, `consoleLogs`, `resolution` e multi-contexto.
- **Inferência:** com essas limitações (sem `geoLocation` na capacidade de sessão, sem multi-contexto), o que se automatiza em iOS real pelo Playwright é menor do que no Chromium local; o restante fica em teste manual guiado.
- **Não verificado:** Sauce Labs e TestMu AI para Playwright ou Appium em iOS real (só li o preço); IndexedDB, service worker offline e câmera em iOS real por essas nuvens; se o modo avião pode ser alternado numa sessão remota.

**Lacunas desta seção:** push entregue de verdade (nenhum motor local inscreveu); instalação e PWA instalado; câmera real em iOS; qualquer coisa em Safari; preço exato por usuário nas nuvens; Sauce Labs e TestMu AI com Playwright; perda de rede intermitente.

## 3. Pipeline: Workers Builds, GitHub Actions, versões e rollback

**Pergunta:** como o Workers Builds atende dois ambientes (homologação e produção), se os testes podem bloquear o deploy, quais são os limites e o custo, como o GitHub exige checagens num repositório público, como seria o caminho alternativo com GitHub Actions e `wrangler deploy` (token mínimo, minutos grátis), e o que `wrangler versions` e `rollback` desfazem e o que não desfazem.

### 3.1 Workers Builds para dois ambientes

- **Fato [S30][S32]:** a visão geral do Workers Builds e a página de configurações avançadas descrevem ambientes com **um Worker por ambiente**, cada um conectado ao mesmo repositório, com `--env` no comando de deploy (e no de preview): "a new build/deploy will trigger for each associated Worker". **Fato [S34]:** cada Worker tem a configuração de ramo de produção ("Git branch"; padrão `main`); *builds* de ramos que não são o de produção são *previews* (comando padrão `npx wrangler preview`).
- **Fato [S34]:** para Workers novos, os previews não usam as configurações de produção. **Não verificado:** o que isso significa exatamente para bindings de D1 e R2 nos previews (a página que li não detalha).
- **Fato [S35]:** *build watch paths*: lista de exclusões avaliada antes das inclusões; inclusão padrão `*`; o Workers Builds ignora o filtro quando 0 arquivos mudam ou quando passam de 3.000 arquivos ou 20 commits; só os projetos acionados recebem *check runs*.
- **Fato [S33]:** as variáveis de build ficam só no ambiente de CI e **não** chegam ao Worker em execução (64 variáveis de até 5 KB); segredos de execução são outra configuração. **Inferência:** o mesmo repositório precisa de configuração de variáveis por Worker (homologação e produção), sem compartilhar nada por acaso.
- **Fato [S33][S36]:** o comando de build roda e depois o de deploy ("two-step process"), e o comando de deploy é personalizável. **A página não afirma de forma explícita que uma falha no comando de build impede o deploy.** **Inferência:** o comando de build poderia incluir `npm test`, mas a documentação não garante o bloqueio nem diz o que acontece com o *check run* nesse caso. O build dispara por push ao ramo configurado de cada Worker, então ele **não impede o merge** por si só; impedir o merge dependeria de uma checagem obrigatória do GitHub (3.3), e a de GitHub Actions é a que sei que pode ser marcada assim. **Não verificado:** não testei o Workers Builds na prática (não usei conta da Cloudflare).
- **Fato [S36]:** imagem de build com Node padrão 24.22.1 (22.23.4 e 24.22.1 pré-instalados), npm 10.9.2 a menos que o `packageManager` do `package.json` fixe a versão exata.
- **Fato [S37]:** a integração com o GitHub cria *check runs* por Worker e comentários em PR; **não verificado:** se o nome do *check run* do Workers Builds pode ser marcado como "required status check" na proteção de ramo, e como o Workers Builds age em PR vindo de fork.

### 3.2 Limites e preço do Workers Builds

**Fato [S31]** (página modificada em 28/10/2026):

| Item | Free | Paid |
|---|---|---|
| Minutos de build por mês | 3.000 | 6.000; extra a US$ 0,005 por minuto |
| Tempo máximo de um build | 20 minutos | 20 minutos |
| Builds simultâneos | 1 | 6 |
| CPU e memória do build | 2 vCPU, 8 GB de RAM | 4 vCPU, 8 GB de RAM |
| Disco | 20 GB | 20 GB |
| Retenção dos logs | 90 dias | 90 dias |

- **Fato [S33]:** o token de build padrão tem escopos: leitura de Account Settings; edição de Workers Scripts, KV Storage e R2; edição de Workers Routes em todas as zonas; leitura de User Details e Memberships. Só tokens de usuário são suportados; token apagado ou revogado derruba os builds [S38]. **A lista padrão não inclui D1.** **Inferência:** rodar `wrangler d1 migrations apply` dentro do comando de deploy do Workers Builds exigiria um token com D1 Edit, o que sai da lista padrão.
- **Fato [S39][S40]:** eventos de build (`build.started`, `build.succeeded`, `build.failed`, `build.canceled`) podem ser assinados por **assinaturas de eventos das Queues**, com um modelo para Slack, Discord ou webhook; o conteúdo traz repositório, ramo, mensagem e autor do commit. **Não verificado:** plano e preço das assinaturas de eventos, e se há custo adicional de Queues.

### 3.3 GitHub: checagens obrigatórias e proteção de ramo em repositório público

- **Fato [S50][S51]:** proteção de ramo e *rulesets* estão disponíveis em repositórios públicos no plano Free. **Fato [S50]:** uma checagem exigida precisa terminar como bem-sucedida, ignorada ("skipped") ou neutra; o estado "skipped" **passa** a exigência. Os nomes dos jobs precisam ser únicos entre os workflows (nomes repetidos deixam o estado ambíguo). Há modo estrito ("up to date") e modo frouxo. Administradores ficam isentos por padrão; listas de bypass só existem em repositórios de organização.
- **Fato [S58]:** nos workflows acionados por fork em repositório público, segredos não são passados ao `pull_request`, e por padrão colaboradores de primeira viagem precisam de aprovação para rodar o workflow; `pull_request_target` roda no contexto do ramo-base.
- **Inferência:** o repositório é público, então qualquer pessoa pode abrir PR de fork; os testes que dependem de segredos (por exemplo, E2E contra homologação) não rodam em PR de fork e o job pode ficar "skipped", o que **satisfaz** a checagem exigida. A configuração precisa evitar isso por desenho.

### 3.4 GitHub Actions + `wrangler deploy` como alternativa

- **Fato [S43][S44]:** a ação `cloudflare/wrangler-action@v4` usa os segredos `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`; o modelo de token recomendado é "Edit Cloudflare Workers"; entradas relevantes: `command`, `environment`, `wranglerVersion`, `packageManager`. O ambiente do Wrangler (`--env`) pode ser passado pela entrada `environment`.
- **Fato [S46]:** GitHub Actions é gratuito com *runners* padrão em repositórios públicos. Referência de preço fora disso (repositório privado, plano Free): US$ 12 de computação incluídos; Linux a US$ 0,006 por minuto e Windows a US$ 0,010 por minuto. **Inferência:** com repositório público, o custo de minutos do pipeline é zero para runners padrão; o limite está em tempo e em concorrência, que não li.
- **Fato [S45]:** os nomes de permissão de token que importam aqui existem (Workers Scripts Edit, D1 Edit, Workers R2 Storage Edit, Account Settings Read, Queues Edit); a página **não** dá uma lista mínima de escopos para "só fazer deploy" nem para Time Travel. Ver seção 7.

### 3.5 Versões, deploy gradual e rollback

- **Fato [S41]:** o rollback cria um **novo deploy** com 100% de uma versão escolhida, entre as últimas 100 versões (versões com mais de 30 dias podem ser apagadas); recursos conectados (bindings) **não** mudam; o rollback é bloqueado quando a versão destino depende de um R2, KV ou fila removido, ou de uma mudança de ciclo de vida de classe de Durable Object; e há um aviso sobre mudança de estrutura de dados entre versões.
- **Fato [S42]:** deploys graduais usam `wrangler versions upload` e `versions deploy`, guardam as últimas 100 versões, oferecem afinidade de versão e avisam que *assets* podem ser servidos de versões diferentes. A página **não menciona** Cron Triggers nem Queues em deploys graduais.
- **O que não volta:** **Fato [S60][S64]:** migrações de D1 não são desfeitas pelo rollback do Worker (a documentação de rollback fala em recursos conectados "não mudam"); o que existe para dados é o Time Travel (seção 4). **Inferência:** depois de aplicar uma migração destrutiva, reverter só o Worker deixa o código antigo falando com o esquema novo, por isso a seção 4 trata de "expandir e contrair".
- **Não verificado:** a ordem de operações do Workers Builds quando o comando de deploy roda migração e deploy no mesmo passo e o segundo falha; o que `wrangler rollback` mostra quando a versão destino usa uma coluna que não existe mais.

**Lacunas desta seção:** nome do *check run* do Workers Builds como checagem exigida; bloqueio real do deploy por falha de teste; PR de fork no Workers Builds; preço das assinaturas de eventos de build; concorrência e limite de tempo de job no GitHub Actions público.

## 4. Migração em N bancos D1

**Pergunta:** como funciona `wrangler d1 migrations apply`, o que acontece em falha, se há transação e limite de tamanho, como seria um script seguro que para na primeira falha, o que Time Travel e `d1 export` oferecem, e como fica o padrão "expandir e contrair" (servidor aceitando o formato antigo por 30 dias).

### 4.1 Mecânica do `wrangler d1 migrations apply`

- **Fato [S60][S61]:** os arquivos ficam numa pasta (`migrations` por padrão, `migrations_dir` no binding); o Wrangler registra o que já foi aplicado na tabela `d1_migrations` do próprio banco; `migrations list` mostra as pendentes. Em modo não interativo o *prompt* de confirmação é pulado. A documentação diz que, se uma migração falha, **aquela migração é desfeita e as anteriores permanecem**; e que um *backup* é capturado depois da aplicação.
- **Fato [S62]** (Wrangler 4.172.0 instalado e código-fonte atual do workers-sdk): para cada arquivo pendente, o Wrangler lê o SQL, **acrescenta** `INSERT INTO d1_migrations (name) values (...)` ao final e manda tudo como **uma única string SQL** (`executeSql`); no modo remoto, isso vira `POST /accounts/:id/d1/database/:uuid/query`. O CLI **não escreve** `BEGIN` nem `COMMIT`. **Inferência:** a atomicidade de um arquivo vem do lado do D1 (a pesquisa de limites diz que `BEGIN TRANSACTION` do cliente é recusado, ver 4.3), não de uma transação montada pelo Wrangler.
- **Fato [S62]:** no laço de aplicação, uma exceção capturada interrompe o laço, mas, se a execução devolver `success: false` sem lançar, o código marca ❌ e **segue para o próximo arquivo**. Não consegui provocar esse caso.
- **Medição minha [M2]:** local (`--local`), no Windows:
  - uma migração que faz `CREATE TABLE ok_antes` e depois `INSERT` numa tabela inexistente terminou com **código de saída 1**; a tabela `ok_antes` **não** foi criada e nenhuma linha entrou em `d1_migrations` (o arquivo foi desfeito por inteiro);
  - repetindo o comando depois de corrigir: aplicou só o pendente; repetindo de novo: "No migrations to apply!" (idempotente);
  - cada chamada ao Wrangler levou de 2,6 a 5,2 s de relógio;
  - o banco precisa estar declarado no arquivo de configuração: sem isso, "Couldn't find a D1 DB with the name or binding" e, no Windows, código de saída 127 com a asserção do libuv (ver seção 1.3);
  - o Wrangler de linha de comando aceita o nome do banco e o `--local`/`--remote`; o `cf` CLI usa o UUID (não detalhei).
- **Inferência:** para N bancos (um por Empresa), cada banco precisa de uma entrada de binding no arquivo de configuração do Wrangler, ou de um arquivo de configuração gerado por script. Quanto custa e como se escala isso para centenas de Empresas não foi medido além dos 200 bindings da seção 1.6.

### 4.2 Script que para na primeira falha

**Medição minha [M2]:** escrevi `migrar-todos.mjs` (temporário, fora do repositório): um laço sequencial que chama `node node_modules/wrangler/bin/wrangler.js d1 migrations apply <banco> --local` por banco, lê o código de saída e **sai com 1 na primeira falha**, imprimindo o banco que parou. Rodei o laço com sucesso contra os bancos locais do Worker de teste (`controle`, `empresa-a`, `empresa-b`, inclusive para as migrações "expandir" e "contrair" da seção 4.4). Os códigos de saída 1 (migração inválida) e 127 (banco fora do arquivo de configuração) vieram de chamadas diretas ao Wrangler (4.1); **não montei** um teste com vários bancos em que o do meio falha, então a parada do laço em falha é a lógica do script, não um resultado medido. **Inferência:** como cada banco é migrado por uma chamada separada, não existe transação entre bancos; uma parada no meio deixa os bancos anteriores já migrados e os seguintes na versão antiga, então o código precisa aceitar as duas versões de esquema enquanto o script não termina (motivo do padrão "expandir e contrair" em 4.6). Não medi a versão `--remote` (não usei conta da Cloudflare).

### 4.3 Limites e transações do D1

- **Fato [S63]:** instrução SQL de até 100 KB; consulta com até 30 s; importação de arquivo até 5 GB; banco de até 10 GB (não aumentável); 100 parâmetros por consulta. **Fato [S67]:** `BEGIN TRANSACTION`/`COMMIT` enviados pelo cliente são recusados (usar `batch`); tabelas virtuais não são suportadas. **Fato [S66]:** o D1 **impõe** chaves estrangeiras; para adiar a checagem até o fim de uma transação a página manda usar `PRAGMA defer_foreign_keys` (em reconstrução de tabela).
- **Fato [S65]:** uma exportação em andamento **bloqueia** outras requisições ao banco.
- **Inferência:** como cada arquivo de migração vai numa única string e o limite de instrução é 100 KB, **um arquivo grande pode precisar ser dividido** (o texto de limite fala em "instrução", não em "arquivo", então isso não é garantido). **Não verificado:** se o limite de 100 KB vale para a string inteira enviada pelo Wrangler (que contém várias instruções) ou por instrução.

### 4.4 Drizzle-kit: o que ele gera para "expandir" e para "contrair"

**Medição minha [M2]** (drizzle-kit 0.31.11, esquema SQLite, `drizzle-kit generate`):

- adicionar coluna e criar tabela: `ALTER TABLE ... ADD ...` e `CREATE TABLE`, aceitos pelo D1 local (**expandir**, compatível com código antigo);
- remover coluna e mudar tipo: o drizzle-kit gera **reconstrução de tabela**: `PRAGMA foreign_keys=OFF;`, `CREATE TABLE __new_...`, `INSERT INTO __new_... SELECT ...`, `DROP TABLE`, `ALTER TABLE __new_... RENAME TO ...`, `PRAGMA foreign_keys=ON;` (**contrair**, destrutivo). O D1 **local** aceitou o arquivo; **não verificado** no D1 remoto.
- **Inferência:** o arquivo de "contrair" deve ser uma migração à parte, aplicada só depois que nenhum cliente (PWA em campo, offline) enviar o formato antigo; a janela de 30 dias que o ticket menciona ([ticket 26]) é uma escolha do projeto, não algo que o Cloudflare ou o Drizzle imponham.

### 4.5 Time Travel e `d1 export`

- **Fato [S64]** (página modificada em 08/12/2026): retenção de 30 dias no plano Paid (7 no Free); restaurar é **destrutivo no lugar**: o banco volta ao estado do *bookmark* escolhido e o comando devolve o *bookmark* anterior (permite "desfazer a restauração"); cancela consultas em andamento; **não há clone nem bifurcação ainda**; sem custo adicional; 10 restaurações por 10 minutos por banco; só em bancos `version: production`; para guardar além de 30 dias a página sugere exportar para o R2 com Workflows.
- **Fato [S65]:** `wrangler d1 export` gera o SQL; a exportação bloqueia outras requisições durante a execução.
- **Inferência:** com N bancos, a restauração é **por banco**, uma Empresa de cada vez, e o D1 não oferece um ponto único no tempo para o conjunto (o tempo de cada *bookmark* é do banco). Se um erro de migração chegou a várias Empresas, cada uma exige sua restauração; o limite de 10 em 10 minutos é por banco.
- **Não verificado:** latência da restauração; tamanho de banco em que a exportação deixa de ser prática; se o `wrangler d1 time-travel` dispensa o prompt em ambiente não interativo.

### 4.6 "Expandir e contrair" com janela de 30 dias

- **Não verificado:** não busquei fonte oficial do Cloudflare ou do Drizzle que descreva esse padrão como prática recomendada do produto; ele é um padrão geral de evolução de esquema, e o que segue é raciocínio meu sobre os fatos acima.
- **Inferência:** (1) migração "expandir" aplicada a todos os bancos (colunas novas anuláveis ou com valor padrão); (2) Worker novo aceita os dois formatos; (3) após a janela, migração "contrair" por banco; (4) a parada do script na primeira falha (4.2) mantém a invariante "todo banco aceita o código atual" porque o Worker novo só é implantado depois que a expansão passou em todos os bancos. O PWA offline pode enviar dados gravados antes da atualização, que é o que justifica a janela.

**Lacunas desta seção:** `migrations apply --remote` contra D1 real (código de saída, mensagens, `success:false`); limite de 100 KB aplicado à string do Wrangler; reconstrução de tabela do Drizzle no D1 remoto; tempo da migração com N bancos em sequência no CI do Workers Builds (limite de 20 minutos por build [S31]).

## 5. Observabilidade sem dado pessoal e alertas técnicos

**Pergunta:** o que o Workers Logs, `wrangler tail`, Logpush, Tail Workers e Analytics Engine registram e custam; se dá para evitar dado pessoal nos logs; que alertas técnicos a Cloudflare oferece de fábrica; como detectar que o cron não rodou; e o que o Sentry (configuração de dados, região, preço, DPA) e monitores externos de disponibilidade oferecem.

### 5.1 Workers Logs

- **Fato [S68]:** ligado por `observability.enabled` no arquivo de configuração; `head_sampling_rate` padrão 1 (100%); o log de invocação pode ser desligado com `invocation_logs = false`. O **log de invocação** contém a URL **com a query string**, método, cabeçalhos, algumas propriedades `cf`, status e **não** inclui corpos de requisição ou resposta; pode reter cabeçalhos de IP do cliente. A página descreve uma redação **heurística** de valores sensíveis na URL, e diz que ela **não** se aplica a saídas de `console.log` do código. Limites: 256 KB por log; retenção de 7 dias; até 5 bilhões de logs por dia por Worker.
- **Inferência:** a regra do projeto ("log sem dado pessoal") não é garantida pela plataforma: a URL com query string e os cabeçalhos entram no log de invocação por padrão, e `console.log` do código vai inteiro. O controle é do código (não pôr dado pessoal na URL; registrar só identificadores internos) e da opção `invocation_logs = false`. **Medição minha [M1]:** o teste com `vi.spyOn(console, "error")` (seção 1.8) mostra como afirmar, em teste automático, que o log **do código** não contém query string nem cabeçalhos; não cobre o log de invocação.
- **Fato [S69]** (preço vigente desde 01/12/2026): Free: 0,5 GB por dia; Paid: 50 GB de ingestão e 10 GB-mês de armazenamento incluídos, depois US$ 0,25 por GB e US$ 0,10 por GB-mês; o uso é **compartilhado** com *traces*, logs de R2 e AI Gateway e Issues.
- **Não verificado:** o volume real de log de um PDV com centenas de promotores (não existe código).

### 5.2 `wrangler tail`, Logpush, Tail Workers, Analytics Engine, OTel

| Mecanismo | O que a página diz | Fonte |
|---|---|---|
| `wrangler tail` | Não guarda nada; até 10 clientes simultâneos; com carga alta há amostragem | [S70] |
| Logpush de eventos de Workers | Exige Workers Paid; uma postagem de 02/10/2026 diz que todos os tipos estão em autoatendimento; 25 GB por mês por tipo de exportação; US$ 0,03 por GB para destino Cloudflare e US$ 0,10 por GB para destino externo | [S71][S86] |
| Tail Workers | Workers Paid ou Enterprise; cobrados por tempo de CPU; **a página não menciona eventos `scheduled`** | [S72] |
| Analytics Engine | Série de pontos de dados gravada pelo Worker; consulta por SQL API | [S73] |
| Exportação OpenTelemetry | Destinos: Honeycomb, Grafana, Sentry, Axiom e OTLP HTTP em JSON genérico | [S74] |

- **Não verificado:** limites e preço do Analytics Engine; preço da exportação OTel; se o Tail Worker recebe eventos de cron.

### 5.3 Alertas técnicos que a Cloudflare oferece de fábrica

- **Fato [S76]:** a lista de notificações de plataforma **não tem um tipo específico para Workers, D1, R2 ou Queues** (taxa de erros, CPU, falha de cron). Os tipos que li e que têm relação com custo ou entrega: Usage Based Billing (Pro ou mais e Pay-as-you-go), Pages "Project updates", Health Checks (Pro ou mais) e Failing Logpush (Enterprise).
- **Fato [S79][S82]:** *budget alerts* mandam e-mail, valem para a conta toda, são só para Pay-as-you-go e são **informativos**; há um limite padrão de US$ 10 ativado em lançamento gradual. Há **divergência** entre a data da URL do aviso (15/06/2026) e a do texto (20/07/2026). **Não verificado:** se uma conta Workers Paid paga com cartão conta como "Pay-as-you-go" para esse alerta; [S81] não lista o D1 entre os produtos cobrados por uso nessa página.
- **Fato [S80]:** *Spend management* tem limite de gasto só para **Workers e Durable Objects**; ao atingir, **bloqueia operações**; avisa por e-mail em 80% e 100%; **não cobre R2 nem D1**. **Inferência:** o limite de R$ 500 por mês do projeto não pode ser imposto por esse recurso nos bancos e no armazenamento; só por alerta.
- **Fato [S83]:** *Monitors* (consultas pela SQL API, limiar, anomalia ou SLO, intervalo de 1 minuto ou mais; entrega por e-mail, webhook ou PagerDuty (Business ou mais), até 20 e-mails; *custom alerts* em beta; os conjuntos de dados dependem do plano). **Fato [S86]:** o blog lista "Workers events" e "Workers Analytics Engine datasets" como fontes.
- **Fato [S84][S85]:** *Cloudflare Issues* (beta aberto, grátis durante o beta): ligado por `observability.issues.enabled` (Wrangler 4.134.0 ou mais); agrupa exceções não tratadas, respostas 5xx e `console.error`; automações disparam por número de ocorrências ou recorrência e entregam a um agente de código, webhook (segredo ou mTLS), chat ou incidente; **os dados de um issue podem incluir mensagens de erro, rastros de pilha, metadados da requisição e logs**; 50 automações por conta; 30 dias de histórico de execução. **Inferência:** Issues é um canal onde dado pessoal pode chegar se o erro o carregar; a regra de não pôr dado pessoal em mensagem de erro vale também aqui.
- **Fato [S77][S78]:** entrega de Notifications: e-mail e webhook em todos os planos (100 destinos de webhook se a conta não tem zona paga), PagerDuty no Business ou mais, análise nativa para Slack, Discord, Google Chat e Teams; o webhook genérico manda o cabeçalho `cf-webhook-auth`; só IPs públicos nas portas 80 e 443.

### 5.4 Detectar que o cron não rodou

- **Fato [S75]:** *Cron Events* guarda as últimas 100 invocações; o Workers Logs registra invocações de cron; há consulta por GraphQL; a página **não documenta alerta de execução perdida**; a propagação de uma mudança de cron pode levar até 15 minutos e a página admite que execuções podem ser perdidas; **não descreve política de nova tentativa**.
- **Fato [S91]:** Sentry Crons em Workers: `cronTriggersIntegration` (desde a 11.7.0, desligada por padrão); cada monitor é cobrado; opções `checkinMargin` e `maxRuntime`; limite de 6 *check-ins* por minuto; 1 monitor de cron incluído e extras a partir de US$ 0,78 [S92].
- **Inferência:** a ausência de execução é detectável de três formas que li: (a) um *heartbeat* de monitor externo que o próprio cron aciona (seção 5.6); (b) Sentry Crons; (c) uma consulta periódica à linha de "última execução" gravada no D1, vigiada por Monitors ou por um segundo verificador. **Nenhuma** é um alerta nativo da Cloudflare para cron perdido.

### 5.5 Sentry

- **Fato [S87][S88]:** pacote `@sentry/cloudflare` 11.24.0 (registro do npm em 08/12/2026); a opção `sendDefaultPii` está **marcada como obsoleta** em favor de `dataCollection`; `beforeSend` devolve o evento (editado) ou `null` para descartar.
- **Fato [S89]:** por padrão o SDK coleta todas as categorias de `dataCollection`: IP, cookies, cabeçalhos (com valores sensíveis filtrados), query string e corpos de requisições de entrada; esquema, host e caminho da URL são sempre incluídos. **Inferência:** para "sem dado pessoal", é preciso desligar categorias e revisar o `beforeSend`; o padrão vai no sentido contrário.
- **Fato [S90]:** regiões: US (Iowa) ou UE (Frankfurt); **sem Brasil**; a região **não pode ser mudada** depois; contas, *check-ins* de cron e metadados de projeto ficam sempre nos EUA.
- **Fato [S93]:** o DPA do Sentry cita o Data Privacy Framework, as Cláusulas-Padrão 2021/914, o adendo do Reino Unido e a lei suíça; **não cita a LGPD nem o Brasil**; a página não mostra versão nem data. **Não verificado:** como isso se compara aos requisitos da LGPD para transferência internacional (não é parecer jurídico).
- **Fato [S92]:** Developer: grátis (1 usuário, 5.000 erros por mês, 30 dias de retenção); Team: US$ 29 por mês (US$ 26 no anual); Business: US$ 89 por mês (US$ 80 no anual); erros extras a partir de US$ 0,000363 cada.

### 5.6 Monitores externos de disponibilidade

| Serviço | O que a página diz | Fonte |
|---|---|---|
| UptimeRobot | Free: 50 monitores, intervalo de 5 minutos, texto "personal and commercial projects"; Solo US$ 9 no anual; Team US$ 35 no anual (webhook e PagerDuty a partir do Team) | [S94] |
| Better Stack | Grátis "for personal projects": 10 monitores e *heartbeats*; extras: US$ 21 (ou 25) por +50 monitores e US$ 17 (ou 20) por +10 *heartbeats*; Responder US$ 29 no anual | [S95] |
| Cloudflare Health Checks | Pro ou mais (detalhes não lidos) | [S76] |

- **Inferência:** o *heartbeat* (o próprio Worker chama uma URL a cada execução do cron e o serviço alerta se a chamada não vier) cobre o cron perdido; ele exige um destino de alerta (seção 6) e entra no limite do plano do serviço. **Não verificado:** condições de uso comercial do plano grátis do Better Stack ("para projetos pessoais" no texto lido).

**Lacunas desta seção:** volume real de log; Tail Worker com cron; preço do Analytics Engine; "Pay-as-you-go" na conta Workers Paid; preço e estabilidade do Issues após o beta; LGPD e o DPA do Sentry; texto bruto das páginas de preço (li por ferramenta que resume).

## 6. Canal do alerta técnico até o dono do produto

**Pergunta:** por onde um alerta técnico (erro, cron perdido, orçamento) pode chegar à pessoa dona do produto: e-mail de Notifications da Cloudflare, webhook de Teams ou Slack, Email Sending (beta), Web Push próprio, push de terceiro. **Só preço e limite; sem recomendação.**

| Canal | Fatos sobre preço, limite e estado | Fonte |
|---|---|---|
| E-mail do Cloudflare Notifications | E-mail como destino em todos os planos; os tipos de alerta existentes **não** incluem falha de Worker, D1 ou cron (seção 5.3); Monitors e Issues podem usar e-mail (até 20 endereços nos Monitors) | [S77][S76][S83] |
| Webhook genérico do Notifications | Todos os planos; 100 destinos de webhook se a conta não tem zona paga; cabeçalho `cf-webhook-auth`; só IP público em 80 e 443; análise nativa de Slack, Discord, Google Chat e Teams | [S77][S78] |
| Teams (webhook de entrada) | Os conectores do Office 365 foram **aposentados em maio de 2026**; a substituição é um fluxo de trabalho (Workflows, Power Automate) preso ao dono; mensagem até 28 KB; 4 requisições por segundo; **licenciamento do Power Automate não declarado na página** | [S96] |
| Slack (webhook de entrada) | URL de webhook é segredo; a página que li não traz plano exigido nem limite de taxa | [S97] |
| Cloudflare Email Sending | **Beta**; Workers Paid: 3.000 e-mails por mês incluídos, depois US$ 0,35 por mil; Free só para destinatário verificado; cota diária de conta nova sem número publicado; DPA da Cloudflare sem LGPD ou Brasil. **Reuso por referência: `docs/research/2026-12-canais-de-notificacao.md`, seção 2.1** | [canais S13 a S20] |
| Web Push próprio (do Worker) | Custo de CPU por envio, armazenamento de assinatura e confiabilidade por plataforma estão em `docs/research/2026-12-canais-de-notificacao.md`, seções 1.3 a 1.5; **depende do alerta chegar a um PWA instalado, o que o teste local não prova (seção 2.2)** | [canais], [pwa S36] |
| ntfy.sh | Publicar por HTTP em um tópico; "o tópico age como senha" (quem sabe o nome lê e publica); mensagem até 4.096 bytes; app Android documentado; **iOS não confirmado nas páginas que li** (li só os primeiros 100.000 caracteres da página) | [S98] |
| Pushover | US$ 4,99 **uma vez** por plataforma (iOS, Android, desktop); teste de 30 dias; 10.000 mensagens por mês grátis; plano Teams US$ 5 por usuário por mês | [S99] |
| Monitor externo (UptimeRobot, Better Stack) | UptimeRobot: webhook e PagerDuty só a partir do plano Team; Better Stack: preços e limites na seção 5.6 (canais de alerta de cada plano **não lidos**) | [S94][S95] |

- **Fato [S79][S80]:** os alertas de orçamento e de limite de gasto da Cloudflare entregam por e-mail (seção 5.3).
- **Inferência:** o canal precisa chegar a quem não está olhando o painel da Cloudflare; os candidatos ficam com requisitos diferentes: e-mail e webhook de Notifications não exigem conta de terceiro; Teams exige um fluxo de trabalho preso ao dono; ntfy e Pushover exigem aplicativo no celular; Web Push próprio exige o PWA instalado.
- **Não verificado:** a entrega real de e-mail do Notifications ao domínio do dono (spam, atraso); plano exigido pelo Slack para webhook de entrada; licença do Power Automate para o fluxo do Teams; se o ntfy tem aplicativo para iOS; limites de uso comercial do ntfy.sh público.

**Lacunas desta seção:** nenhuma entrega foi testada de ponta a ponta (não criei conta em nenhum serviço e não mandei mensagem a ninguém).

## 7. Higiene de repositório público

**Pergunta:** o que o GitHub oferece de graça para repositório público (varredura de segredos, *push protection*, Dependabot, Renovate, `npm audit`, checagens obrigatórias e proteção de ramo, *lockfile* e `npm ci`, CODEOWNERS) e quais são as permissões mínimas dos tokens da Cloudflare para deploy e para migração.

### 7.1 Varredura de segredos e *push protection*

- **Fato [S47][S48]:** *secret scanning* é gratuito em repositórios públicos. Segredos de **parceiros** vão ao provedor do padrão, **não** viram alerta no repositório; a página não diz se o formato do token da Cloudflare está na lista de padrões de parceiros. **Não verificado:** cobertura do token de API da Cloudflare.
- **Fato [S47][S49]:** a página de recursos diz que *push protection* está disponível para repositórios públicos; a página específica diz que a proteção **no repositório** vem **desligada por padrão** e precisa ser ligada, enquanto a proteção **do usuário** vem ligada por padrão. As duas páginas se complementam, mas é preciso ligar a opção de repositório. **Inferência:** o desenvolvedor pode estar protegido como usuário e o repositório continuar desprotegido para outras pessoas que contribuam.

### 7.2 Dependabot, Renovate e auditoria

- **Fato [S47][S53][S54]:** alertas, atualizações de segurança e atualizações de versão do Dependabot são gratuitos em repositório público; a configuração fica em `.github/dependabot.yml`; os ecossistemas relevantes são `npm` e `github-actions`; a frequência vai de diária a anual (ou expressão cron); as atualizações de **versão** têm "cooldown" padrão de 3 dias (as de segurança não); o limite de PRs de atualização de **segurança** abertos é fixo em 10.
- **Fato [S55]:** Renovate é instalado como aplicativo da Mend, com PR de *onboarding*; a página não traz preço nem termos para repositório público. **Não verificado:** preço e termos do Renovate.
- **Fato [S56]:** `npm ci` exige *lockfile*; falha se o *lockfile* não bate com o `package.json`; apaga `node_modules` antes de instalar; nunca escreve o *lockfile*.
- **Fato [S57]:** `npm audit` sai com código diferente de zero por padrão quando acha vulnerabilidade; `--audit-level` e `--omit=dev` controlam o limiar e o escopo; a consulta em lote envia **nomes e versões** dos pacotes (o caminho alternativo envia a árvore completa do *lockfile* e informações de Node, npm e plataforma); `npm audit signatures` verifica assinaturas e proveniência do registro. **Inferência:** `npm audit` roda contra um serviço externo do npm; para repositório público isso não vaza nada que já não seja público.

### 7.3 Checagens obrigatórias, proteção de ramo e CODEOWNERS

- **Fato [S50][S51]:** proteção de ramo e *rulesets* em repositório público no plano Free (ver 3.3); a checagem "skipped" passa; nomes de job únicos; administradores isentos por padrão; listas de bypass só em repositórios de organização. **Fato [S59]:** a página de planos do GitHub lista os recursos por plano (não repeti a tabela).
- **Fato [S52]:** CODEOWNERS pode estar em `.github/`, na raiz ou em `docs/`; vale a **última** regra que casa; os donos precisam de permissão de escrita; o arquivo tem menos de 3 MB; "Require review from Code Owners" é uma opção da proteção de ramo.
- **Fato [S58]:** em repositório público, workflows de fork **não** recebem segredos; colaboradores de primeira viagem precisam de aprovação para rodar workflows (padrão); `pull_request_target` roda no contexto do ramo-base. **Inferência:** nenhum teste do projeto pode depender de segredo para rodar em PR de fork, e nenhum workflow deve fazer *checkout* do código do fork dentro de `pull_request_target`.
- **Inferência:** para uma equipe de uma pessoa, "Require review from Code Owners" mais "administradores isentos por padrão" significa que a regra de revisão não trava o próprio dono.

### 7.4 Tokens da Cloudflare: deploy e migração

- **Fato [S45]:** os nomes de permissão relevantes: Workers Scripts Edit, D1 Edit, Workers R2 Storage Edit, Account Settings Read, Queues Edit, Notifications Edit, Workers Tail Read; no nível de zona, Workers Routes e DNS. **A página não dá uma lista mínima de escopos para "só fazer deploy" nem para Time Travel.**
- **Fato [S33]:** o token padrão do Workers Builds: leitura de Account Settings, edição de Workers Scripts, KV Storage e R2, edição de Workers Routes em todas as zonas, leitura de User Details e Memberships; **sem D1**.
- **Fato [S43][S44]:** a `wrangler-action` usa um token de API em `CLOUDFLARE_API_TOKEN` e o modelo de token "Edit Cloudflare Workers".
- **Inferência:** o deploy do Worker precisa de Workers Scripts Edit; a migração de D1 pelo Wrangler remoto precisa de D1 Edit; o token de migração poderia ser separado do de deploy (um por ambiente e por função), mas **não verifiquei** que a combinação mínima funciona (não usei conta). Time Travel (`restore`) e `d1 export` não têm escopo mínimo documentado nas páginas que li.

**Lacunas desta seção:** cobertura do token da Cloudflare no *secret scanning*; preço e termos do Renovate; escopo mínimo exato de deploy, migração e Time Travel; comportamento do *push protection* do repositório depois de ligado (não testei: não criei repositório).

## 8. Limites de desempenho como orçamentos

**Pergunta:** quais limites da Cloudflare (Workers Paid e D1) servem de teto de orçamento, quantos bindings de D1 cabem num Worker, e o que Lighthouse CI e Workbox oferecem para orçamento de front-end.

### 8.1 Workers (plano Paid)

**Fato [S100]:**

| Limite | Valor |
|---|---|
| CPU por requisição | 30 s por padrão; configurável até 5 minutos (`cpu_ms` até 300000) |
| CPU de cron | 30 s (intervalo menor que 1 hora) ou 15 minutos |
| Memória | 128 MB |
| Subrequisições | 10.000 por requisição |
| Conexões simultâneas abertas | 6 |
| Tamanho do Worker | sem limite de tamanho comprimido; 64 MiB descomprimido |
| Tempo de inicialização | 1 s (erro 10021; `wrangler check startup`) |
| Workers por conta | 500 |
| Variáveis de ambiente | 128 por Worker, 5 KB cada |
| Tamanho de uma linha de log | 256 KB |
| Corpo da requisição | pelo plano da zona: 100 MB (Free e Pro), 200 MB (Business) |

A página dos limites de Workers **não lista um limite de bindings**.

### 8.2 D1

**Fato [S63]:**

| Limite | Valor |
|---|---|
| Bindings de D1 por script de Worker | cerca de 5.000 (150 bytes por binding nos metadados, que podem ter até 1 MB) |
| Consultas por invocação | 1.000; um `batch` conta como uma |
| Tamanho de um banco | 10 GB (não aumentável) |
| Total por conta | 1 TB |
| Linha, string ou blob | 2 MB |
| Instrução SQL | 100 KB |
| Parâmetros vinculados | 100 por consulta |
| Colunas por tabela | 100 |
| Duração de uma consulta | 30 s |
| Tamanho do resultado | 50 MB (a partir de 04/11/2026) |
| Restaurações (Time Travel) | 10 por 10 minutos por banco |

- **Fato [S63]:** o limite de 5.000 bindings de D1 por Worker é o que a página de D1 diz; a página de limites de Workers não o repete. **Medição minha [M5]:** declarei 200 bindings de D1 num Worker de teste e o pool os carregou; tempos na seção 1.6. **Não medi** acima de 200 nem em produção.
- **Inferência:** com um banco por Empresa mais um de controle, o teto de bindings (5.000) e o teto por conta (1 TB, 10 GB por banco) ficam longe de dezenas ou poucas centenas de Empresas, mas o arquivo de configuração e o *deploy* precisam listar cada banco (seção 4.1). O limite de 1.000 consultas é "por invocação" (a página não diz se vale por banco ou para o total; **Não verificado**). Uma requisição que some todas as Empresas (painel da Diretoria) pode chegar a esse teto.
- **Medição minha [M1]:** o pacote do Worker de teste ficou em 47,88 KiB (gzip 12,68 KiB) com Hono 5.0.0; o limite de tamanho (64 MiB descomprimido) está bem longe. O tempo de inicialização local não foi medido contra o limite de 1 s.

### 8.3 Front-end: Lighthouse CI e Workbox

- **Fato [S101]:** `@lhci/cli` 0.16.1; as asserções têm nível `off`, `warn` ou `error`, e **só `error` faz o comando sair com código diferente de zero**; `budgetsFile` não combina com outras opções de asserção; a asserção `resource-summary` usa **bytes**, enquanto o `budget.json` usa **KB**; categorias do `budget.json`: `timings`, `resourceSizes`, `resourceCounts`; `numberOfRuns` padrão 3; `temporary-public-storage` guarda relatórios **públicos** por alguns dias. **Inferência:** o relatório do `temporary-public-storage` fica público; ele não deve ser gerado a partir de páginas com dado real.
- **Fato [S103]:** o artigo do web.dev mostra um exemplo de orçamento (125 KB de scripts); a própria página trata como **exemplo**, não como valor recomendado.
- **Fato [S102]:** `workbox-build`: `maximumFileSizeToCacheInBytes` padrão 2.097.152 (2 MiB; arquivo maior fica fora do pré-cache); `globPatterns` padrão `**/*.{js,wasm,css,html}`; o build devolve a contagem e o tamanho do que entrou no pré-cache, o que permite um teste de orçamento do pré-cache.
- **Não verificado:** limites do armazenamento do navegador no iOS e no Android de entrada para o pré-cache do PWA (ver lacunas do [pwa]); tempo de carregamento em 3G/4G fraco do campo (não medi).

**Lacunas desta seção:** limite de consultas por invocação (por banco ou total); orçamento de tamanho do PWA para o aparelho de entrada; tempo de inicialização real do Worker com Hono, Drizzle e Zod (medi sem Drizzle e Zod).

## 9. Teste de carga no Windows e a política da Cloudflare

**Pergunta:** que ferramentas de carga rodam no Windows (k6, autocannon, oha, Artillery), com que licença e instalação, e o que a Cloudflare diz sobre testes de carga contra Workers.

### 9.1 Ferramentas

| Ferramenta | Versão e data | Licença | Instalação no Windows | Fonte |
|---|---|---|---|---|
| k6 | 2.4.0 (12/11/2026) | AGPL-3.0 | MSI, zip, winget ou chocolatey | [S106][S107] |
| oha | 1.17.0 (14/11/2026) | MIT | um `.exe` único (cerca de 8 MB) | [S107] |
| autocannon | 9.0.0 | MIT | pacote npm | [S14] |
| Artillery | 2.0.34 | MPL-2.0 | pacote npm; Node 22.18 ou mais; 491 pacotes, cerca de 2 minutos de instalação | [S14][M4] |

**Medição minha [M4]:** as quatro rodaram no Windows 11 contra um `wrangler dev` local (rota `/saude`), 20 conexões por 8 s:

| Ferramenta | Resultado |
|---|---|
| autocannon | cerca de 673 req/s, latência média 29 ms |
| oha | 612 req/s, latência média 32,7 ms, p99 77 ms |
| k6 | 4.682 iterações, p95 53,6 ms, *thresholds* cumpridos |
| Artillery | executou sem erro (números não anotados) |

**Medição minha, contra `localhost`, não é produção:** o gargalo é a máquina local e o `workerd` do `wrangler dev`; esses números **não** dizem nada sobre o limite de um Worker em produção.

- **Inferência:** as quatro rodam no Windows sem WSL. As diferenças que contam para a escolha são licença (k6 é AGPL-3.0, as outras MIT ou MPL-2.0), formato de cenário (k6 e Artillery têm roteiro; oha e autocannon são de linha de comando) e instalação (k6 e oha como binário; autocannon e Artillery pelo npm). Não comparei geração de relatório.
- **Não verificado:** o limite de conexões simultâneas do cliente no Windows; comportamento com 1.000 ou mais conexões; k6 com roteiro que dá login em centenas de usuários.

### 9.2 Política da Cloudflare sobre teste de carga

- **Fato [S104]:** os termos específicos da plataforma de desenvolvedores **não mencionam** teste de carga nem exigem aviso prévio; proíbem "volumetric attacks" (ataques volumétricos). **Fato [S105]:** os termos de serviços de aplicação **não tratam** do tema. **Não verificado:** o texto do Acordo de Assinatura e da Política de Uso Aceitável (não li).
- **Fato [S100]:** a página de limites dos Workers não dá limite geral de requisições por segundo para Workers.
- **Não verificado:** a discussão da comunidade "Website Stress Testing" [S108] devolveu 403 (só vi o resultado de busca); relatos soltos de bloqueio por WAF ou *bot management* em testes de carga vêm só de resultados de busca (fonte secundária, **não lidos**).
- **Inferência:** o que li não proíbe carga controlada contra o próprio Worker, mas também não autoriza expressamente; se o teste passar por uma zona com WAF, o tráfego de um único IP pode ser tratado como ataque (não verificado). O ambiente de homologação separado (um Worker e bancos próprios) é onde o teste ocorreria.

**Lacunas desta seção:** política de uso aceitável e acordo de assinatura; carga contra Worker real em homologação (custo de requisições e de leituras de D1 durante o teste não estimado); resultados de Artillery.

## Lacunas que só teste ou leitura adicional resolve

1. **Workers Builds na prática:** se uma falha de `npm test` dentro do comando de build impede o deploy; o nome do *check run* e se o GitHub aceita como checagem obrigatória; comportamento em PR de fork; o que os previews fazem com bindings de D1 e R2; preço e limites das assinaturas de eventos de build (seção 3).
2. **`wrangler d1 migrations apply --remote` contra D1 real:** código de saída e mensagem quando o servidor recusa um arquivo; o caso `success: false` sem exceção (S62); se o limite de 100 KB vale para a string inteira do arquivo; se a reconstrução de tabela do Drizzle (com `PRAGMA foreign_keys`) é aceita no D1 remoto; tempo de N bancos em sequência dentro dos 20 minutos de build (seção 4).
3. **Escopo mínimo do token da Cloudflare** para deploy, migração, Time Travel e exportação (a página de permissões não dá lista mínima) (seção 7).
4. **`@cloudflare/vitest-plugin` no modo `watch` no Windows** (o CI do workers-sdk o exclui) e a promoção de rótulo: nenhuma página lida usa "beta" nem "estável" (seção 1).
5. **`createTestHarness()`** (servidor de teste) nunca foi rodado por mim; é descrito como experimental (seção 1.10).
6. **CPU real de `scrypt` e de um Worker com Hono, Drizzle e Zod em produção**; tempo de inicialização contra o limite de 1 s (seções 1.9 e 8). Só medi relógio local.
7. **Push entregue de verdade e PWA instalado:** nenhum motor local do Playwright conseguiu uma inscrição de push; a instalação não é exercitada; câmera em iOS real, WebKit do Playwright não é Safari (seção 2). As 13 lacunas de aparelho real do [pwa] continuam valendo.
8. **Nuvem de iOS real:** quantos usuários e minutos cada plano inclui; se o preço de entrada inclui iOS real; Sauce Labs e TestMu AI com Playwright; se dá para alternar o modo avião numa sessão remota (seção 2.4 e 2.5). Os preços foram lidos por ferramenta que resume páginas.
9. **Alertas da Cloudflare:** se uma conta Workers Paid paga com cartão conta como "Pay-as-you-go" nos alertas de orçamento; a divergência de data entre a URL e o texto do aviso de orçamento; datasets de D1, R2 e cron disponíveis nos Monitors; preço e estabilidade do Issues depois do beta; se o Tail Worker recebe eventos `scheduled` (seção 5).
10. **Cron perdido:** não existe alerta nativo documentado; falta testar o *heartbeat* externo e o Sentry Crons contra uma execução que não ocorre (seção 5.4).
11. **Sentry e LGPD:** o DPA não cita LGPD ou Brasil; parecer jurídico sobre transferência internacional não foi feito; a configuração de `dataCollection` que realmente zera dado pessoal não foi testada.
12. **Canais de alerta:** entrega real de e-mail do Notifications ao dono; plano e limites do Slack para webhook de entrada; licença do Power Automate para o fluxo do Teams; se o ntfy tem aplicativo para iOS (seção 6).
13. **GitHub público:** cobertura do token da Cloudflare no *secret scanning*; preço e termos do Renovate; comportamento do *push protection* do repositório depois de ligado (seção 7).
14. **Limite de consultas por invocação do D1 (1.000):** vale por banco ou no total de uma requisição que toca vários bancos (seção 8.2).
15. **Política de uso aceitável e acordo de assinatura da Cloudflare** para teste de carga; carga contra um Worker de homologação real e o custo dessa carga (seção 9).
16. **Texto bruto das páginas de preço e de documentação lidas por ferramenta que resume:** conferir as citações antes de usá-las em contrato ou orçamento.

## Como medi

Todas as medições ocorreram no computador de desenvolvimento (Windows 11 Pro 10.0.26300, Node v24.12.0), em pastas temporárias **fora do repositório**, sem instalação global, sem conta da Cloudflare, sem contato com serviço remoto de teste e sem criar repositório. **Nada aqui é produção.**

**M1: pool de testes, Hono 5, vários D1, `scheduled`, `onError`, `scrypt`.** Um Worker de teste com Hono 5.0.0, três bindings de D1 (`controle`, `empresa-a`, `empresa-b`), `nodejs_compat` e `compatibility_date` 2026-12-01, com Vitest 5.1.2 e `@cloudflare/vitest-plugin` 1.11.0 (configuração: `cloudflareTest({ wrangler: { configPath }, miniflare: { bindings: { MIGRACOES_EMPRESA, MIGRACOES_CONTROLE } } })` e um `setupFiles` que chama `applyD1Migrations`). Medi: instalação com o pacote antigo e o Vitest 5 (`ERESOLVE`) e com o Vitest 4.1.12; 11 testes em 3 arquivos (tempo do Vitest e relógio do comando); isolamento entre arquivos e entre testes do mesmo arquivo; `reset()` mais reaplicar migrações em `beforeEach`; cobertura por Istanbul; `scheduled` por `createScheduledController` e por `exports.default.scheduled`; `app.onError` com handler assíncrono por `exports.default.fetch` e `app.request`; `scrypt` (N=16384, r=8, p=1) no pool e no `wrangler dev`; `vi.spyOn(console, "error")` capturando o log do Worker; tamanho do pacote por `wrangler deploy --dry-run`. As afirmações de log são sobre o que o **código** escreve em `console.error`, não sobre o log de invocação da plataforma.

**M2: migrações e `wrangler dev` local.** `wrangler d1 migrations apply <banco> --local` com migração válida, com migração inválida (`CREATE TABLE ok_antes` seguido de `INSERT` em tabela inexistente) e com banco ausente do arquivo de configuração; `migrations list`; `drizzle-kit` 0.31.11 gerando uma migração "expandir" (colunas novas) e uma "contrair" (remover coluna e mudar tipo); o script `migrar-todos.mjs` (laço sequencial por banco que sai com 1 no primeiro código de saída diferente de zero); `wrangler dev --test-scheduled` com `GET /cdn-cgi/handler/scheduled?cron=...`. Tempos por chamada ao Wrangler: 2,6 a 5,2 s. O código-fonte do `migrations apply` foi lido no Wrangler 4.172.0 instalado e no `main` do workers-sdk [S62].

**M3: Playwright 1.65.2.** Um PWA mínimo (manifesto, service worker, IndexedDB, `getUserMedia`, geolocalização, `PushManager`) servido por servidor estático Node em `http://localhost:8765`, testado em Chromium (headless shell e novo headless), WebKit 27.2 e Firefox 159 com `setOffline`, `setGeolocation`, `grantPermissions` e flags de mídia falsa. Erros no caminho: Firefox recusou a permissão `camera` em `grantPermissions` (removida para ele); a primeira chave VAPID usada no teste de push tinha codificação inválida (refeita em base64url com chave P-256 gerada pelo Node); o WebKit recusou também uma chave válida de 65 bytes e **não investiguei** o porquê.

**M4: ferramentas de carga.** k6 2.4.0, oha 1.17.0, autocannon 9.0.0 e Artillery 2.0.34, baixados em pasta própria (k6 e oha como binário, as demais pelo npm), contra `wrangler dev` local (rota `/saude`), 20 conexões por 8 s. A máquina local é o gargalo; os números servem só para provar que cada ferramenta roda no Windows.

**M5: muitos bindings de D1.** Worker de teste com 3, 50 e 200 `[[d1_databases]]` no arquivo de configuração, rodando no pool. Primeiro teste com 200 bindings tocando todos estourou o limite padrão de 5 s do Vitest; refeito com `--testTimeout=60000` (6,7 s) e com variante que toca só um banco (1,4 s); 50 tocados: 2,7 s.

**Leituras minhas que não passaram pela ferramenta que resume páginas.** Arquivos-fonte da documentação da Cloudflare (Workers Builds: ramos, *watch paths*, imagem de build, configuração, integração com o GitHub, solução de problemas, assinaturas de eventos, Notifications) e da documentação do GitHub (recursos de segurança, proteção de ramo, rulesets, Dependabot, workflows de fork), baixados do repositório público de cada documentação com `curl` sem autenticação; código do Wrangler 4.172.0 instalado e do workers-sdk; arquivo de workflow de CI do workers-sdk; versões e datas de pacotes pelo registro do npm.

**Limites desta pesquisa.**

- As páginas de testes da Cloudflare (S1 a S13), do Playwright, de preços (BrowserStack, Sauce Labs, TestMu AI, Sentry, UptimeRobot, Better Stack, Pushover), do Sentry, de limites e de observabilidade foram lidas por uma ferramenta que resume páginas. As citações entre aspas vieram dela a partir do texto da página; não conferi cada uma no HTML bruto. Preços e limites devem ser conferidos nas páginas antes de uso em orçamento.
- A página de discussão da comunidade da Cloudflare (S108) devolveu 403; só vi o resultado de busca e não a uso como fato.
- Não usei conta da Cloudflare, do GitHub nem de nuvem de aparelhos: nenhum deploy, nenhuma migração remota, nenhuma regra de proteção e nenhuma sessão em iOS real foram exercitados.
- Os temas jurídicos (LGPD e transferência internacional) ficam com o encarregado do Grupo; aqui há só o que os documentos dizem ou não dizem.
- Os servidores locais que iniciei (`wrangler dev`, servidor estático) foram encerrados pelo identificador de processo que registrei; os arquivos temporários ficaram na pasta temporária da sessão.

## Fontes

Todas lidas em 08/12/2026, salvo onde dito. P = primária; S = secundária. "fonte" = li o arquivo-fonte (Markdown) da documentação ou o código no GitHub, além da página.

| Sn | Fonte | URL | Tipo |
|---|---|---|---|
| S1 | Cloudflare, Workers Vitest integration (visão geral) | https://developers.cloudflare.com/workers/testing/vitest-integration/ | P |
| S2 | Cloudflare, migrar para `@cloudflare/vitest-plugin` | https://developers.cloudflare.com/workers/testing/vitest-integration/migration-guides/migrate-to-vitest-plugin/ | P |
| S3 | Cloudflare, escrever o primeiro teste | https://developers.cloudflare.com/workers/testing/vitest-integration/write-your-first-test/ | P |
| S4 | Cloudflare, isolamento e concorrência | https://developers.cloudflare.com/workers/testing/vitest-integration/isolation-and-concurrency/ | P |
| S5 | Cloudflare, problemas conhecidos | https://developers.cloudflare.com/workers/testing/vitest-integration/known-issues/ | P |
| S6 | Cloudflare, APIs de teste (`cloudflare:test`) | https://developers.cloudflare.com/workers/testing/vitest-integration/test-apis/ | P |
| S7 | Cloudflare, configuração do plugin | https://developers.cloudflare.com/workers/testing/vitest-integration/configuration/ | P |
| S8 | Cloudflare, receitas (18 exemplos no repositório workers-sdk, incluindo D1 com migrações) | https://developers.cloudflare.com/workers/testing/vitest-integration/recipes/ | P |
| S9 | Cloudflare, visão geral de testes de Workers | https://developers.cloudflare.com/workers/testing/ | P |
| S10 | Cloudflare, migrar de `unstable_dev` | https://developers.cloudflare.com/workers/testing/vitest-integration/migration-guides/migrate-from-unstable-dev/ | P |
| S11 | Cloudflare, Miniflare | https://developers.cloudflare.com/workers/testing/miniflare/ | P |
| S12 | Cloudflare, servidor de teste (`createTestHarness`) | https://developers.cloudflare.com/workers/testing/test-server/ | P |
| S13 | Cloudflare, API programática do Wrangler | https://developers.cloudflare.com/workers/wrangler/api/ | P |
| S14 | Registro do npm (versões e datas, `npm view`, 08/12/2026): vitest, `@cloudflare/vitest-plugin`, `@cloudflare/vitest-pool-workers`, wrangler, miniflare, hono, drizzle-orm, drizzle-kit, `@playwright/test`, `@sentry/cloudflare`, `@lhci/cli`, workbox-build, autocannon, artillery | https://registry.npmjs.org/ | P |
| S15 | workers-sdk, fluxo de CI `test-and-check.yml` (último commit do arquivo: da14a8d0, 07/12/2026) | https://github.com/cloudflare/workers-sdk/blob/main/.github/workflows/test-and-check.yml | P (fonte) |
| S16 | Pacote `@cloudflare/vitest-plugin` 1.11.0 (`package.json` e README instalados) | https://www.npmjs.com/package/@cloudflare/vitest-plugin | P |
| S17 | Hono, notas da versão 5.0.0 (postada em "08 Dec"; a página não mostra o ano) | https://github.com/honojs/hono/releases/tag/v5.0.0 | P |
| S18 | Hono, API (`app.onError`) | https://hono.dev/docs/api/hono | P |
| S19 | Playwright, service workers | https://playwright.dev/docs/service-workers | P |
| S20 | Playwright, `BrowserContext` | https://playwright.dev/docs/api/class-browsercontext | P |
| S21 | Playwright, navegadores | https://playwright.dev/docs/browsers | P |
| S22 | Playwright, emulação | https://playwright.dev/docs/emulation | P |
| S23 | Playwright, requisitos do sistema | https://playwright.dev/docs/intro | P |
| S24 | BrowserStack, preços | https://www.browserstack.com/pricing | P (fornecedor) |
| S25 | Sauce Labs, preços | https://saucelabs.com/pricing | P (fornecedor) |
| S26 | TestMu AI (ex-LambdaTest), preços (a URL antiga redireciona com 301) | https://www.testmuai.com/pricing/ | P (fornecedor) |
| S27 | BrowserStack, cenários de PWA em aparelhos reais (Live) | https://www.browserstack.com/support/faq/live/features-live/how-can-i-progressive-web-app-pwa-specific-scenarios-on-devices-in-live | P (fornecedor) |
| S28 | BrowserStack, Playwright em iOS real | https://www.browserstack.com/docs/automate/playwright/playwright-ios/nodejs | P (fornecedor) |
| S29 | WebKit, Web Push para web apps no iOS (igual a [pwa S36]) | https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ | P |
| S30 | Cloudflare, Workers Builds (visão geral) | https://developers.cloudflare.com/workers/ci-cd/builds/ | P |
| S31 | Cloudflare, limites e preço do Workers Builds (página modificada em 28/10/2026) | https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/ | P |
| S32 | Cloudflare, configurações avançadas (ambientes e monorepo) | https://developers.cloudflare.com/workers/ci-cd/builds/advanced-setups/ | P |
| S33 | Cloudflare, configuração do build (também o arquivo-fonte no repositório cloudflare-docs, ramo `production`) | https://developers.cloudflare.com/workers/ci-cd/builds/configuration/ | P (fonte) |
| S34 | Cloudflare, ramos de build (página e fonte) | https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/ | P (fonte) |
| S35 | Cloudflare, build watch paths (fonte) | https://developers.cloudflare.com/workers/ci-cd/builds/build-watch-paths/ | P (fonte) |
| S36 | Cloudflare, imagem de build (fonte) | https://developers.cloudflare.com/workers/ci-cd/builds/build-image/ | P (fonte) |
| S37 | Cloudflare, integração com o GitHub (fonte) | https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/ | P (fonte) |
| S38 | Cloudflare, solução de problemas do Workers Builds (fonte; só li a linha do token apagado) | https://developers.cloudflare.com/workers/ci-cd/builds/troubleshoot/ | P (fonte) |
| S39 | Cloudflare, assinaturas de eventos do Workers Builds (fonte) e esquemas de eventos | https://developers.cloudflare.com/workers/ci-cd/builds/event-subscriptions/ e https://developers.cloudflare.com/queues/event-subscriptions/events-schemas/ | P (fonte) |
| S40 | Cloudflare, assinaturas de eventos das Queues | https://developers.cloudflare.com/queues/event-subscriptions/ | P |
| S41 | Cloudflare, rollbacks | https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/ | P |
| S42 | Cloudflare, deploys graduais | https://developers.cloudflare.com/workers/configuration/versions-and-deployments/gradual-deployments/ | P |
| S43 | Cloudflare, GitHub Actions | https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/ | P |
| S44 | `cloudflare/wrangler-action`, README | https://github.com/cloudflare/wrangler-action | P |
| S45 | Cloudflare, permissões de token de API | https://developers.cloudflare.com/fundamentals/api/reference/permissions/ | P |
| S46 | GitHub Docs, cobrança do GitHub Actions | https://docs.github.com/en/billing/concepts/product-billing/github-actions | P |
| S47 | GitHub Docs, recursos de segurança (fonte e texto reutilizável "available-for-public-repos") | https://docs.github.com/en/code-security/getting-started/github-security-features | P (fonte) |
| S48 | GitHub Docs, secret scanning | https://docs.github.com/en/code-security/secret-scanning/introduction/about-secret-scanning | P |
| S49 | GitHub Docs, push protection | https://docs.github.com/en/code-security/secret-scanning/introduction/about-push-protection | P |
| S50 | GitHub Docs, branches protegidos (fonte e texto reutilizável de disponibilidade) | https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches | P (fonte) |
| S51 | GitHub Docs, rulesets (fonte e texto reutilizável de disponibilidade) | https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets | P (fonte) |
| S52 | GitHub Docs, CODEOWNERS | https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners | P |
| S53 | GitHub Docs, referência de opções do Dependabot (fonte) | https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference | P (fonte) |
| S54 | GitHub Docs, configurar atualizações de versão do Dependabot | https://docs.github.com/en/code-security/dependabot/dependabot-version-updates/configuring-dependabot-version-updates | P |
| S55 | Renovate, instalação e onboarding | https://docs.renovatebot.com/getting-started/installing-onboarding/ | P |
| S56 | npm, `npm ci` | https://docs.npmjs.com/cli/v11/commands/npm-ci | P |
| S57 | npm, `npm audit` | https://docs.npmjs.com/cli/v11/commands/npm-audit | P |
| S58 | GitHub Docs, workflows de forks em repositório público (fonte do texto reutilizável e do uso de segredos) | https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository | P (fonte) |
| S59 | GitHub Docs, planos do GitHub | https://docs.github.com/en/get-started/learning-about-github/githubs-plans | P |
| S60 | Cloudflare, migrações do D1 | https://developers.cloudflare.com/d1/reference/migrations/ | P |
| S61 | Cloudflare, comandos do Wrangler para D1 | https://developers.cloudflare.com/d1/wrangler-commands/ | P |
| S62 | Código do `wrangler d1 migrations apply`: Wrangler 4.172.0 instalado (`wrangler-dist/cli.js`) e workers-sdk `packages/wrangler/src/d1/migrations/apply.ts` e `helpers.ts` | https://github.com/cloudflare/workers-sdk/tree/main/packages/wrangler/src/d1/migrations | P (código) |
| S63 | Cloudflare, limites do D1 | https://developers.cloudflare.com/d1/platform/limits/ | P |
| S64 | Cloudflare, Time Travel (página modificada em 08/12/2026) | https://developers.cloudflare.com/d1/reference/time-travel/ | P |
| S65 | Cloudflare, importar e exportar dados do D1 | https://developers.cloudflare.com/d1/best-practices/import-export-data/ | P |
| S66 | Cloudflare, chaves estrangeiras no D1 | https://developers.cloudflare.com/d1/sql-api/foreign-keys/ | P |
| S67 | Cloudflare, instruções SQL e PRAGMAs do D1 | https://developers.cloudflare.com/d1/sql-api/sql-statements/ | P |
| S68 | Cloudflare, Workers Logs | https://developers.cloudflare.com/workers/observability/logs/workers-logs/ | P |
| S69 | Cloudflare, preço de Observability (vigente desde 01/12/2026) | https://developers.cloudflare.com/observability/pricing/ | P |
| S70 | Cloudflare, logs em tempo real (`wrangler tail`) | https://developers.cloudflare.com/workers/observability/logs/real-time-logs/ | P |
| S71 | Cloudflare, Logpush de eventos de Workers | https://developers.cloudflare.com/workers/observability/logs/logpush/ | P |
| S72 | Cloudflare, Tail Workers | https://developers.cloudflare.com/workers/observability/logs/tail-workers/ | P |
| S73 | Cloudflare, Analytics Engine (primeiros passos) | https://developers.cloudflare.com/analytics/analytics-engine/get-started/ | P |
| S74 | Cloudflare, exportação OpenTelemetry | https://developers.cloudflare.com/workers/observability/exporting-opentelemetry-data/ | P |
| S75 | Cloudflare, Cron Triggers | https://developers.cloudflare.com/workers/configuration/cron-triggers/ | P |
| S76 | Cloudflare, notificações de plataforma disponíveis (lista) e fonte da página | https://developers.cloudflare.com/notifications/notification-available/ | P (fonte) |
| S77 | Cloudflare, Notifications (destinos e planos) | https://developers.cloudflare.com/notifications/ | P |
| S78 | Cloudflare, configurar webhooks de Notifications | https://developers.cloudflare.com/notifications/get-started/configure-webhooks/ | P |
| S79 | Cloudflare, alertas de orçamento | https://developers.cloudflare.com/billing/manage/budget-alerts/ | P |
| S80 | Cloudflare, gestão de gasto (limites de gasto) | https://developers.cloudflare.com/billing/manage/spend-management/ | P |
| S81 | Cloudflare, cobrança por uso | https://developers.cloudflare.com/billing/understand/usage-based-billing/ | P |
| S82 | Cloudflare, changelog "budget alerts default on" (o caminho da URL diz 15/06/2026; o texto lido diz 20/07/2026) | https://developers.cloudflare.com/changelog/post/2026-06-15-budget-alerts-default-on/ | P |
| S83 | Cloudflare, Monitors | https://developers.cloudflare.com/notifications/monitors/ | P |
| S84 | Cloudflare, Issues (Workers) | https://developers.cloudflare.com/workers/observability/issues/ | P |
| S85 | Cloudflare, automações de Issues | https://developers.cloudflare.com/workers/observability/issues/automations/ | P |
| S86 | Cloudflare, blog "8 major updates to Cloudflare Observability" (02/10/2026) | https://blog.cloudflare.com/one-observability-platform/ | P |
| S87 | Sentry, SDK para Cloudflare (instalação) | https://docs.sentry.io/platforms/javascript/guides/cloudflare/ | P |
| S88 | Sentry, opções de configuração | https://docs.sentry.io/platforms/javascript/guides/cloudflare/configuration/options/ | P |
| S89 | Sentry, dados coletados | https://docs.sentry.io/platforms/javascript/guides/cloudflare/data-management/data-collected/ | P |
| S90 | Sentry, local de armazenamento dos dados | https://docs.sentry.io/organization/data-storage-location/ | P |
| S91 | Sentry, Crons no Cloudflare Workers | https://docs.sentry.io/platforms/javascript/guides/cloudflare/crons/ | P |
| S92 | Sentry, preços | https://sentry.io/pricing/ | P (fornecedor) |
| S93 | Sentry, DPA | https://sentry.io/legal/dpa/ | P |
| S94 | UptimeRobot, preços | https://uptimerobot.com/pricing/ | P (fornecedor) |
| S95 | Better Stack, preços | https://betterstack.com/pricing | P (fornecedor) |
| S96 | Microsoft Learn, webhook de entrada do Teams (atualizada em 28/10/2026) | https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/add-incoming-webhook | P |
| S97 | Slack, webhooks de entrada | https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/ | P |
| S98 | ntfy, publicar mensagens (li só os primeiros 100.000 caracteres da página) | https://docs.ntfy.sh/publish/ | P |
| S99 | Pushover, preços | https://pushover.net/pricing | P (fornecedor) |
| S100 | Cloudflare, limites dos Workers | https://developers.cloudflare.com/workers/platform/limits/ | P |
| S101 | Lighthouse CI, configuração | https://googlechrome.github.io/lighthouse-ci/docs/configuration.html | P |
| S102 | Workbox, `workbox-build` | https://developer.chrome.com/docs/workbox/modules/workbox-build | P |
| S103 | web.dev, orçamentos de desempenho com Lighthouse | https://web.dev/articles/use-lighthouse-for-performance-budgets | P |
| S104 | Cloudflare, termos específicos da plataforma de desenvolvedores | https://www.cloudflare.com/service-specific-terms-developer-platform/ | P |
| S105 | Cloudflare, termos específicos de serviços de aplicação | https://www.cloudflare.com/service-specific-terms-application-services/ | P |
| S106 | Grafana, instalação do k6 | https://grafana.com/docs/k6/latest/set-up/install-k6/ | P |
| S107 | GitHub (API), lançamentos e licença do k6 e do oha | https://github.com/grafana/k6/releases e https://github.com/hatoo/oha/releases | P |
| S108 | Comunidade Cloudflare, "Website Stress Testing" (a página devolveu 403; só vi o resultado de busca) | https://community.cloudflare.com/t/website-stress-testing/340426 | S (não lida) |
