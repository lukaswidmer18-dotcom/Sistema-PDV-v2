# Fotos da Visita ficam na D1 da Empresa até o R2 ser habilitado (só piloto)

Revisa a parte de fotos da ADR 0004 ("R2 para as fotos privadas"). O R2 não está habilitado na conta Cloudflare, e sem foto não existe Checklist de fotos nem prova de fachada. Por isso, em 12/12/2026, as fotos da Visita passaram a ser guardadas em base64, uma linha por foto, na tabela `visit_photo_blobs` da D1 da própria Empresa (migration 0022). Os metadados continuam em `visit_photos`; só os bytes ficam em outro lugar.

- Cada foto é JPEG reduzido no aparelho (até 1600 px) com no máximo 1,4 MB brutos (~1,87 MB em base64), abaixo dos 2 MB por linha do D1. Isso ainda não foi exercitado contra uma D1 real: se falhar, o plano é gravar em partes, como em `src/degustation-storage.ts`.
- Teto de 1,5 GB de fotos por Empresa (`PHOTO_COMPANY_CAP_BYTES`). Ao atingir, o servidor recusa com HTTP 507 e mensagem em português; nunca trunca. A D1 paga aceita 10 GB por banco, e as fotos dividem esse espaço com os dados operacionais.
- Os bytes são imutáveis (trigger) e só saem quando a foto é rejeitada ou expira. Leitura só pelo Worker (`private, no-store`): Admin, Supervisor da mesma Região e o Promotor dono.
- A interface `PhotoStorage` em `src/photo-storage.ts` é o único ponto que conhece o armazenamento; trocar por R2 é trocar a implementação.
- Não vale para volume de produção. Antes da liberação real: habilitar o R2, migrar as fotos e retirar `visit_photo_blobs`. Também pendentes: marca d'água com coordenadas na fachada (ticket 11) e antifraude de foto repetida entre Visitas (ticket 10).
## Atualização (12/12/2026)

A expiração aos 12 meses passou a existir como etapa do Cron da homologação: a foto `RECEIVED` vira `EXPIRED` e os bytes de `visit_photo_blobs` são apagados, o que também libera o teto de 1,5 GB da Empresa. Com o R2, isso vira regra de ciclo de vida do bucket. Ver `docs/runbooks/rotinas-agendadas.md`.

## Revisão (13/12/2026): o código para o R2 está pronto; falta o bucket

O R2 ainda **não está habilitado** na conta (`cf r2 buckets list` responde `[10042] Please enable R2 through the Cloudflare Dashboard`; ticket 18). O que já existe, atrás do binding opcional `PHOTOS` (sem ele, nada muda e tudo grava na D1):

- `R2PhotoStorage` (`src/photo-r2-storage.ts`) implementa a mesma interface `PhotoStorage`. Metadados na D1, bytes no R2, chave opaca `c/<empresa>/<aaaa-mm>/<id>`. A mesma suíte de contrato da interface roda contra as duas implementações, com um R2 simulado.
- Escrita: bytes no R2 (que confere o SHA-256), depois evento e registro num `batch` da D1; recusa da D1 apaga o objeto. Reenvio com o mesmo identificador do cliente não duplica.
- Sem o teto de 1,5 GB por Empresa; o limite por foto continua.
- Expiração: a regra de ciclo de vida do bucket apaga o objeto aos 12 meses; o Cron só marca `EXPIRED`. O detalhe da Visita mostra "foto expirada" e a leitura direta devolve 410 `photo_expired`.
- Supervisor de outra Região passa a receber 404 (antes 403) ao pedir foto de Visita que não é da Região dele, como as demais negações de escopo.
- Migração das fotos antigas: `POST /api/master/companies/:id/photos/migrate` (migração 0033 permite a troca única de `object_key` de `d1:` para o R2). Confere tamanho e SHA-256, é repetível e nunca descarta foto divergente.
- Os bytes da D1 só saem na migração de "contrair" (`db/deferred/0034_contrair_visit_photo_blobs.sql`), 30 dias depois da migração conferida. A D1 só sai do código nesse mesmo PR.
- Passo a passo: `docs/runbooks/fotos-no-r2.md`.

Ainda não provado contra um R2 real: o comportamento do bucket de verdade (opção `sha256` do `put`, regra de ciclo de vida, latência). Isso entra no primeiro teste na homologação, depois que o bucket existir.
