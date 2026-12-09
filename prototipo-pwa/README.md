# Protótipo descartável do PWA (ticket 17)

**Não é o produto.** Vive só na branch `prototype/pwa-aparelhos-reais` e nunca entra em `main`.
Serve para medir, em aparelho real, o que a decisão PWA do ticket "Stack do app mobile" assume.
Todos os dados são fictícios. Apague tudo ao terminar (seção "Apagar").

## O que tem

Um Worker (`src/worker.js`) que serve a página e uma API de teste, com um D1 e um bucket R2.
A página (`public/`) tem uma seção por teste do ticket, com instruções na própria tela.

| Teste | Onde na página | O que mede |
|---|---|---|
| 1 | "1 · Posição" | posição ao reabrir o app, precisão e tempo até a melhor leitura (sem gravar coordenadas) |
| 2 e 5 | "2 + 5 · Câmera" | prompts de câmera e posição; central de etapas x tela única; rajada com marca d'água |
| 3 | "3 · Fila parada" | fila no IndexedDB depois de 7+ dias, com o app instalado |
| 4 | "4 · Envio com o app fechado" | Background Sync (Android) e a ausência dele (iPhone) |
| 6 | "6 · Chave do Aparelho" | id e par de chaves não exportável no IndexedDB, depois de restaurar backup |
| 7 | "7 · Latência" | Brasil até Worker, D1 (leitura de sessão e escrita) e R2 (foto de ~500 KB) |
| 8 | "8 · Web Push" | aviso com tela bloqueada, atraso, cifra, 404/410 |
| 9 | workflow em `.github/workflows/prototipo-deploy.yml` | deploy por GitHub Actions, migração em 2 bancos, rollback, versão no iPhone |
| 10 | "10 · Importação" | importação em pedaços, limite do `batch()`, `rows_written`, leitura de arquivo |
| (24) | botão "Custo do scrypt" | tempo de relógio do scrypt N=2^15 r=8 p=3; a CPU real sai da observabilidade do Worker |

## Rodar na máquina (só confere que sobe)

```
npm install
npm run vapid          # copie as linhas para .dev.vars (arquivo ignorado pelo git)
npm run migra:local
npm run dev            # http://localhost:8787
```

A câmera só funciona em HTTPS ou em `localhost`; um celular na rede local por HTTP não abre a câmera. Para aparelho real, publique.

## Publicar para os aparelhos

Precisa de uma conta Cloudflare com **Workers Paid** (o scrypt passa do limite de CPU do plano Free). Domínio próprio não é necessário: usa `workers.dev`.

```
npx wrangler login
npx wrangler d1 create pdv-proto-a      # copie o database_id para wrangler.jsonc
npx wrangler d1 create pdv-proto-b      # copie o database_id para wrangler.b.jsonc
npx wrangler r2 bucket create pdv-proto-fotos
npm run migra:remoto-a
npm run migra:remoto-b
npx wrangler secret put TOKEN_TESTE     # uma frase longa qualquer
npx wrangler secret put VAPID_PUBLIC    # valores de "npm run vapid"
npx wrangler secret put VAPID_PRIVATE
npx wrangler secret put VAPID_SUBJECT   # mailto:... (pode ser fictício)
npm run deploy                          # imprime o endereço workers.dev
```

Abra o endereço no aparelho. No iPhone: Safari, Compartilhar, Adicionar à Tela de Início, e abra **pelo ícone** (os testes 2, 3 e 8 só valem com o app instalado). No Android: Chrome, menu, Instalar app.

Para o teste 9: no GitHub, crie os segredos `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` e dê push na branch. O token vem com o menor escopo que você achar que funciona; o passo que falhar diz o que faltou.
Para a falha de migração do teste 9(c), tire o `.desligada` de `migrations_b/0002_FALHA_DE_PROPOSITO.sql.desligada` e rode as migrações de novo.

## Resultados

Em cada seção os resultados aparecem no log da tela. No fim da página, "Copiar logs" copia tudo em JSON.
O servidor guarda as medições do teste 7 na tabela `medicoes` (`GET /api/medicoes`).

**Antes de colar números no ticket (repositório público):** a medição do teste 7 inclui a cidade e o provedor de internet que a Cloudflare enxergou (`servidor.cf`) e o campo "cidade" que você digitou. Cole só o que o ticket precisa (por exemplo "cidade A, 4G") e tire o resto. As coordenadas nunca são gravadas nos logs.

## Observações do ambiente local (simulador, não é o D1 de produção)

- `rows_written` por linha inserida em `pdv_teste`: **4** (1 da linha, 1 do `PRIMARY KEY` de texto, 2 dos índices). O teste 10(c) do ticket supõe 3 numa tabela com 2 índices; a diferença é o índice da chave de texto. Upsert de linha já existente: 3. Exclusão: 1 por linha. Confirmar no D1 real.
- `batch()` aceitou 5.000 instruções no simulador. O limite do D1 real é o que o teste 10(b) procura.
- scrypt N=2^15 r=8 p=3: ~180 a 210 ms de relógio na máquina de desenvolvimento.

## Apagar

```
npx wrangler delete
npx wrangler d1 delete pdv-proto-a
npx wrangler d1 delete pdv-proto-b
npx wrangler r2 bucket delete pdv-proto-fotos   # esvazie antes
```
