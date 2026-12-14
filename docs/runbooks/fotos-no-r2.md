# Fotos da Visita no R2

Revisa a ADR 0009 (fotos na D1, só piloto). O código já está pronto; o que falta é ligar o bucket. Enquanto o Worker não tem o binding `PHOTOS`, tudo continua gravando na D1 como antes.

## Como funciona

- Os **metadados** (tipo, hash, tamanho, instante, Visita) ficam na D1 de cada Empresa, em `visit_photos`. Os **bytes** vão para o bucket privado.
- `visit_photos.object_key` diz onde a foto está: `d1:visit-photo:<id>` é foto antiga (bytes em `visit_photo_blobs`); `c/<empresa>/<aaaa-mm>/<id da foto>` é objeto do R2. A chave não leva nome de pessoa nem de PDV.
- Gravar: o Worker confere tamanho, JPEG (primeiros bytes) e SHA-256, grava no R2 (que confere o SHA-256 de novo) e só então grava evento e registro num `batch` da D1. Se a D1 recusa (limite do item, Visita encerrada, conteúdo repetido), o objeto é apagado. Reenviar com o mesmo identificador do cliente devolve o resultado original e não grava outro objeto.
- Ler: só pelo Worker (`private, no-store`), Admin da Empresa, Supervisor da mesma Região e Promotor dono; outros recebem "não encontrado". Não há URL pública nem pré-assinada.
- Remover a foto de uma Visita em andamento apaga o objeto e deixa o registro como `REJECTED`. Visita encerrada: a foto é imutável.
- Sem teto de 1,5 GB por Empresa (era da D1). O limite por foto continua (`PHOTO_MAX_BYTES`).

## Ligar o bucket (depende do ticket 18: R2 habilitado na conta)

1. Habilitar o R2 na conta Cloudflare pelo painel (hoje `cf r2 buckets list` responde `[10042] Please enable R2 through the Cloudflare Dashboard`).
2. Criar **um bucket por ambiente**, privados (sem domínio público nem `r2.dev`): `cf r2 buckets create --name <bucket>`.
3. Regra de ciclo de vida de 12 meses em cada bucket (`cf r2 buckets lifecycle replace <bucket>`, ou o painel do R2): expirar objetos do prefixo `c/` aos 365 dias. Conferir a sintaxe com `--help` na hora.
4. Em `cloudflare.config.ts`, acrescentar o binding `PHOTOS` (`bindings.r2`) com o bucket do ambiente. Nenhuma chave de acesso vai para o repositório: o Worker usa o binding.
5. Publicar na homologação e tirar uma foto de fachada pelo app: o registro nasce com `object_key` começando com `c/` e nenhuma linha nova em `visit_photo_blobs`.

## Migrar as fotos que já estão na D1

Aplicar antes a migração 0033 (troca de `object_key` de `d1:` para o R2 passa a ser permitida) nos bancos de cada Empresa. Depois, como Master, por Empresa:

```
POST /api/master/companies/<id>/photos/migrate   corpo opcional: { "limit": 25, "after": "<next da resposta anterior>" }
```

A resposta traz `migrated`, `divergent` (id e motivo), `next` e `remaining`. Repita com `after: next` até `next` ser `null`. É seguro repetir: a chave do objeto é a mesma por foto e as já migradas não entram de novo. Cada foto é conferida (tamanho e SHA-256 na D1, depois tamanho do objeto no R2) antes de trocar a chave. **Foto divergente nunca é descartada**: continua na D1 e aparece na lista, e o motivo vai para o log (`photo_migration_divergent`, só ids).

Os bytes da D1 **não** são apagados pela migração. Eles saem com a tabela, na migração de "contrair" (`db/deferred/0034_contrair_visit_photo_blobs.sql`), que só entra 30 dias depois da migração conferida, com as condições escritas no próprio arquivo.

## Expiração aos 12 meses

A regra de ciclo de vida do bucket apaga o objeto. O Cron da homologação continua marcando a foto como `EXPIRED` (só o estado; os bytes da D1, enquanto existirem, também saem). Se o objeto sumir um pouco antes do Cron, a leitura trata como expirada. O detalhe da Visita mostra "foto expirada" e a leitura direta devolve 410. Um objeto que sobrar sem registro (Worker caiu entre os dois passos da gravação) é apagado pela mesma regra do bucket.

## Voltar atrás

Retirar o binding `PHOTOS` do Worker faz as fotos novas voltarem a ir para a D1. Fotos já migradas continuam legíveis só enquanto os bytes ainda estão na D1, isto é, até a migração de "contrair". As fotos gravadas direto no R2 depois do binding deixam de ser lidas sem ele. Depois do "contrair", não retire o binding.
