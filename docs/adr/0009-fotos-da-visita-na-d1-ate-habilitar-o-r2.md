# Fotos da Visita ficam na D1 da Empresa até o R2 ser habilitado (só piloto)

Revisa a parte de fotos da ADR 0004 ("R2 para as fotos privadas"). O R2 não está habilitado na conta Cloudflare, e sem foto não existe Checklist de fotos nem prova de fachada. Por isso, em 12/12/2026, as fotos da Visita passaram a ser guardadas em base64, uma linha por foto, na tabela `visit_photo_blobs` da D1 da própria Empresa (migration 0022). Os metadados continuam em `visit_photos`; só os bytes ficam em outro lugar.

- Cada foto é JPEG reduzido no aparelho (até 1600 px) com no máximo 1,4 MB brutos (~1,87 MB em base64), abaixo dos 2 MB por linha do D1. Isso ainda não foi exercitado contra uma D1 real: se falhar, o plano é gravar em partes, como em `src/degustation-storage.ts`.
- Teto de 1,5 GB de fotos por Empresa (`PHOTO_COMPANY_CAP_BYTES`). Ao atingir, o servidor recusa com HTTP 507 e mensagem em português; nunca trunca. A D1 paga aceita 10 GB por banco, e as fotos dividem esse espaço com os dados operacionais.
- Os bytes são imutáveis (trigger) e só saem quando a foto é rejeitada ou expira. Leitura só pelo Worker (`private, no-store`): Admin, Supervisor da mesma Região e o Promotor dono.
- A interface `PhotoStorage` em `src/photo-storage.ts` é o único ponto que conhece o armazenamento; trocar por R2 é trocar a implementação.
- Não vale para volume de produção. Antes da liberação real: habilitar o R2, migrar as fotos e retirar `visit_photo_blobs`. Também pendentes: marca d'água com coordenadas na fachada (ticket 11) e antifraude de foto repetida entre Visitas (ticket 10).
## Atualização (12/12/2026)

A expiração aos 12 meses passou a existir como etapa do Cron da homologação: a foto `RECEIVED` vira `EXPIRED` e os bytes de `visit_photo_blobs` são apagados, o que também libera o teto de 1,5 GB da Empresa. Com o R2, isso vira regra de ciclo de vida do bucket. Ver `docs/runbooks/rotinas-agendadas.md`.
