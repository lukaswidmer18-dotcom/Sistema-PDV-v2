# Publicação automática (main → produção)

Decisão de 21/12/2026 (revisão do ticket 26), revisada em 23/12/2026: a homologação saiu do caminho. Todo merge na `main` roda `.github/workflows/deploy.yml`:

1. `verify`: os mesmos checks do PR (lista de cobertura, trava de migration destrutiva, cobertura, contratos, typecheck, build).
2. `production`: build, migrations nos bancos de produção (controle primeiro) e deploy do Worker. Só começa se os checks passaram.

Mudança só em `docs/`, `.scratch/` ou `*.md` não publica. Duas publicações não rodam ao mesmo tempo. Cada ambiente tem 20 minutos de limite.

> **Quem faz merge na `main` executa código com o token de produção.** Isso inclui o SQL das migrations, `scripts/`, `.github/` e as dependências do `package-lock.json`. Por isso a configuração abaixo (proteção da `main` e segredos presos ao ramo `main`) não é opcional, e a **ordem importa**: proteja a `main` antes de criar qualquer segredo.

## Configuração única (dono do produto)

Faça na ordem. Enquanto o passo 5 não existir, o deploy simplesmente falha por falta de segredo (os checks seguem normais).

1. **Proteger a `main`** (*Settings > Rules > Rulesets* ou *Branches*):
   - exigir pull request antes do merge e o check de status `checks` (nome do job em `quality.yml`; escolha na lista que o GitHub mostra, com outro nome o portão não funciona);
   - bloquear force-push e a exclusão da `main`;
   - **sem bypass**, nem para administrador (*Do not allow bypassing*), senão um push direto publica em produção.
2. **Restringir PR de fora** (*Settings > Actions > General*): *Require approval for all outside collaborators*. Conta do dono com 2FA ou passkey; tokens pessoais (PAT) fine-grained e sem o escopo `workflow`.
3. **Criar o Environment** `production` (*Settings > Environments*; o `staging` não é mais usado pelo `deploy.yml`), com *Deployment branches and tags > Selected branches > `main`*. Em `production`, recomendado: *Required reviewers* com o dono do produto. Isso volta ao modelo de "promoção" (cada produção espera um clique de aprovação) sem mudar nenhum código.
4. **Token da Cloudflare**: crie um **Account API Token** (não um token de usuário), com expiração (renove a cada 90 dias) e as permissões *Workers Scripts: Edit* e *D1: Edit*. Se o deploy reclamar de permissão, o erro diz qual falta; o escopo mínimo exato ainda não foi medido (ticket 26, pendências).
   - **Alcance do token:** essas permissões valem para a **conta inteira**, não para um Worker ou um banco. Quem tiver o token lê e apaga todos os bancos D1 de Empresas e edita qualquer Worker da conta. Mantenha na conta só recursos deste projeto; staging e produção hoje dividem a mesma conta, então o token de staging é igual ao de produção. O ideal é uma conta separada para produção, com token próprio.
   - Não reutilize esse token no `cf auth login` da sua máquina.
5. **Gravar os segredos no Environment, não no repositório**: `gh secret set CLOUDFLARE_API_TOKEN --env production` (cola o valor no prompt; nada fica no histórico), e `CLOUDFLARE_ACCOUNT_ID` nele (`dd38be20f03b79799b8dbbe3d18aacb4`, o `accountId` de `cloudflare.config.ts`). **Não crie segredo de repositório** com esses nomes: um segredo de repositório é lido por workflow de qualquer branch, e o Environment preso à `main` não vale mais nada. Se já existir um, apague.
6. **Primeiro run**: confirme em *Actions > deploy* que `production` leu os segredos do Environment e terminou verde.

Nunca coloque o token no repositório (ele é público). O `deploy.yml` só roda em push na `main`; PR de fork roda só `quality.yml`, sem segredos.

## Homologação (sem publicação automática)

Desde 23/12/2026 a homologação **não recebe a `main` sozinha**: o Worker `sistema-pdv-v2-staging` e os bancos dele ficam na última versão publicada à mão. Para atualizá-la, com acesso à Cloudflare: `node scripts/migrate-d1.mjs --mode staging` e depois `npm exec cf -- deploy --mode staging`. O carimbo de versão só é gravado pelo deploy do GitHub, então uma publicação manual aparece como "SEM CARIMBO" em `npm run versoes -- --homologacao`.

Como a produção agora recebe as migrations sem ensaio na homologação, migration que muda ou remove dado (e qualquer coisa que a trava `check:migrations` marque) deve ser ensaiada à mão na homologação **antes** do merge. Vale também a regra de expandir e contrair.

## Como saber se publicou

*Actions > deploy*: dois jobs verdes (`verify`, `production`). A versão do Worker aparece no log do passo "Deploy Worker" (`Current Version ID`). Falha de migration ou deploy chega por e-mail do GitHub (alerta 4 do ticket 26).

**Carimbo de versão.** O deploy grava o commit publicado no Worker (`APP_VERSION`, vindo do `GITHUB_SHA` em `cloudflare.config.ts`). Ele aparece em três lugares:

- `/api/health` de cada ambiente: `"version": "93a647f"` (7 primeiros caracteres do commit; `null` se o Worker foi publicado sem o carimbo).
- Na tela: "Produção · versão 93a647f" (ou "Homologação · …") embaixo do login e nas barras laterais da Central e do Admin.
- `npm run versoes`: compara a `main` com a produção (com `--homologacao`, também com a homologação) e diz, para cada ambiente, "em dia" ou quantas publicações da `main` ainda não chegaram (commits só de docs não contam, porque não publicam). Com `--strict` sai com código 1 se algum ambiente não estiver em dia.

O último passo da publicação ("Check published version", `scripts/verifica-versao.mjs`) espera até ~2 minutos pelo `/api/health` informar o commit que acabou de subir. Se não informar, o run fica vermelho com o que foi visto. Instabilidade de rede: *Re-run failed jobs*. Os endereços dos ambientes ficam em `scripts/versoes-lib.mjs` (`WORKER_URLS`); se um domínio próprio entrar, atualize lá.

**Job `production` em "Waiting".** Com *Required reviewers* no Environment `production`, a produção espera o clique do dono (*Review deployments > Approve and deploy*). Enquanto espera, a produção fica na versão antiga e as publicações seguintes ficam na fila (uma por vez) e se juntam: é a causa mais comum de "a produção está atrás da `main`". `npm run versoes` mostra isso na hora.

**Repetir (*Re-run jobs*) só a execução mais recente.** Repetir uma antiga publica um Worker velho sobre um banco já migrado. Para republicar a `main` atual, repita a última execução.

## Migrations: expandir e contrair

A publicação é automática, então a migration chega a todos os bancos de produção minutos depois do merge, junto com o código.

- Migration deve ser **compatível com o código antigo**: só adicionar (coluna, tabela, índice). Contrair (remover ou renomear) só **30 dias depois**, em PR à parte.
- `npm run check:migrations` (roda no CI) barra, a partir da migration 0049, `DROP TABLE/COLUMN`, `DELETE FROM`, `RENAME` e `TRUNCATE` sem uma linha `-- destructive-ok: <motivo>` no arquivo. O marcador é a assinatura de quem decidiu apagar; revise esse PR com atenção redobrada.
- `scripts/migrate-d1.mjs` migra o banco de controle e depois cada Empresa, em sequência, e **para no primeiro erro**: o Worker daquele ambiente não é publicado e `production` nem começa. Bancos anteriores ficam com a migration aplicada (não há transação entre bancos). Corrija com um novo PR; migration já aplicada não roda de novo.
- Antes de migrar, o script anota o marcador do Time Travel de todos os bancos no log e no *Summary* da execução; sem todos, nada é migrado. Para recuperar dados: `backup-e-restauracao.md`.

## Desfazer uma versão ruim

No painel da Cloudflare (*Workers & Pages > sistema-pdv-v2 > Deployments*, três pontos na versão boa > *Rollback*) o Worker volta 100% para aquela versão; a doc da Cloudflare descreve o mesmo com `wrangler rollback`. O CLI `cf` do projeto não tem atalho de rollback. O banco não volta: migration aplicada fica. Se a `main` continuar quebrada, o próximo merge publica de novo por cima; reverta o PR ruim em vez de só voltar a versão.

## Publicar à mão (emergência)

Confira em *Actions > deploy* que não há publicação rodando e faça login com `cf auth login`. Depois: `node scripts/migrate-d1.mjs --mode production` e `npm exec cf -- deploy --mode production`. Para o carimbo de versão sair certo, rode antes `export GITHUB_SHA=$(git rev-parse HEAD)` (sem ele a versão fica "dev" e o `/api/health` informa `version: null`). Dois migradores ao mesmo tempo falham (tabela já existe), mas não tente. Registre o motivo no PR seguinte.

## Limites conhecidos

- O `npm ci` do deploy roda scripts de instalação das dependências no mesmo runner que depois usa o token; é inerente ao modelo. Mitigação: revisar o `package-lock.json` em todo PR (o `npm audit` do ticket 26, item 14, ainda não roda no CI).
- As actions de `deploy.yml` e da ação `deploy-env` estão fixadas por SHA; o Dependabot (`.github/dependabot.yml`) abre PR semanal para atualizá-las.
- O `cf d1 migrations apply` (cf 1.2.0) pode, em teoria, sair com código 0 mesmo com uma migration falha; por isso o script confere a lista de pendentes depois de cada banco e falha se sobrar alguma.
