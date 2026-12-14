# 06: Fotos da Visita passam da D1 para o R2 privado

**What to build:** as fotos da Visita, hoje em base64 na D1 de cada Empresa como solução de piloto (ADR 0009), passam a viver num bucket R2 privado. Para o Admin, o Supervisor e o Promotor nada muda na tela: a foto da fachada e as do Checklist aparecem e são tiradas como antes. Muda o que está por baixo: o Worker grava os bytes no R2 depois de conferir tamanho, tipo e checksum; o registro (tipo, hash, tamanho, instante, Visita) continua na D1; a leitura continua só pelo Worker, conferindo Empresa, Região e perfil a cada pedido, sem URL pública nem pré-assinada. A expiração de 12 meses vira regra do próprio bucket, e a Visita passa a mostrar "foto expirada".

Inclui migrar as fotos que já existem na D1 (conferindo tamanho e checksum antes de liberar espaço) e, ao final, retirar a tabela de bytes por migração de "contrair". Revisa a ADR 0009.

**Blocked by:** 04 (D1 por Empresa provado por teste de isolamento); ticket 18 (conta Cloudflare do Grupo e R2 habilitado; decisões em .scratch/v2/issues).

**Status:** ready-for-agent (código e testes prontos em 13/12/2026 com R2 simulado; faltam o bucket real, o ciclo de vida e o aceite do dono do produto; bloqueado pelo ticket 18)

- [ ] O bucket é privado, sem acesso público; o Worker acessa por binding, e nenhuma chave de acesso vai para o repositório; produção e homologação têm buckets separados
- [ ] Tirar a foto de fachada e as do Checklist no app do Promotor grava os bytes no R2 e o registro na D1; a chave do objeto é opaca e inclui Empresa e mês, sem dado pessoal nem nome de PDV
- [x] O Worker recusa foto acima do limite, de tipo diferente de JPEG (conferido pelos primeiros bytes) ou com checksum que não confere; reenviar a mesma foto (mesmo identificador do cliente) não duplica o objeto nem o registro
- [x] A leitura continua restrita: Admin da Empresa, Supervisor da mesma Região e o Promotor dono; outro Promotor, outra Região e outra Empresa recebem "não encontrado"; a resposta traz `private, no-store`
- [x] Remover a foto de uma Visita em andamento e a rejeição por revisão apagam o objeto do R2 e mantêm o registro com o estado correto; foto imutável depois de encerrada
- [ ] A regra de ciclo de vida do bucket apaga os objetos aos 12 meses; o registro vira `EXPIRED`, e o detalhe da Visita mostra "foto expirada" em vez de erro; a etapa de fotos do Cron deixa de apagar bytes e só reconcilia o estado
- [x] Migração das fotos existentes: lê da D1, grava no R2, confere tamanho e checksum, só então marca como migrada; pode ser reexecutada sem duplicar; fotos com checksum divergente ficam listadas e nunca são descartadas
- [x] Os testes de acesso, armazenamento e rota de fotos existentes passam contra a implementação em R2 usando a mesma suíte de contrato da interface de armazenamento; a implementação em D1 só sai depois da migração conferida
- [x] A migração de "contrair" que retira a tabela de bytes da D1 fica escrita, mas só roda 30 dias depois, conforme a regra de expandir e contrair do ticket 26; a ADR 0009 e o runbook registram a revisão
- [x] O teto de 1,5 GB por Empresa da D1 deixa de ser o limite de fotos; o limite por foto continua

## Andamento

Em 13/12/2026, no branch `feat/fotos-no-r2`. **O R2 não está habilitado na conta** (`cf r2 buckets list`: `[10042] Please enable R2 through the Cloudflare Dashboard`), então nada foi provado contra um bucket real e o binding `PHOTOS` não entrou em `cloudflare.config.ts` (só um comentário). Sem o binding o Worker segue gravando na D1.

Feito, com um R2 simulado (`tests/r2-fake.ts`, que também confere o SHA-256 do `put`):
- `R2PhotoStorage` e a escolha do armazenamento pelo binding; a suíte de contrato de `PhotoStorage` roda contra D1 e R2 (`tests/photo-storage.test.ts`), mais `tests/photo-r2.test.ts` e `tests/photo-r2-routes.test.ts`.
- Leitura restrita com `private, no-store`: Supervisor de outra Região agora recebe 404 (era 403), como pede o critério.
- Foto expirada: estado, 410 na leitura e `expiredPhotos` no detalhe da Visita, com aviso no painel.
- Migração das fotos antigas (`src/photo-migration.ts`, rota do Master, migração 0033 que permite a troca única de chave) e o "contrair" escrito em `db/deferred/0034_contrair_visit_photo_blobs.sql`, fora de `db/migrations`.
- ADR 0009 revisada e runbook `docs/runbooks/fotos-no-r2.md`.

Critérios abertos, todos dependem do bucket: (1) bucket privado, um por ambiente, sem chave no repositório; (2) tirar a foto no app e ver o objeto no bucket real; (6) a regra de ciclo de vida de 12 meses no bucket. A rejeição de foto "por revisão" não existe no código hoje (só a remoção pelo Promotor); o critério 5 vale para a remoção.
