# Revisão da Rota

Edição da Rota e histórico de revisões. Ticket `rotas-nota-e-importacao/01` (1ª parte). Migration `0041_route_revisions.sql`.

## O que o Admin faz

- Na tela **Rotas**, cada Rota do dia tem os botões **Editar** (hoje e dias futuros) e **Histórico**.
- **Editar**: inclui, retira e reordena PDVs. Cada salvamento vira uma revisão numerada, a partir da 1. Lista igual à atual não gera revisão. A Rota precisa de pelo menos um PDV (apagar a Rota inteira é o ticket 10).
- O PDV retirado pode voltar à mesma Rota: a linha retirada é reativada (mesmas Visitas), nunca duplicada.
- O mesmo PDV pode estar na Rota de outro Promotor no mesmo dia: o servidor avisa e grava mesmo assim.
- **Dia fechado é travado** para todos os perfis. A edição vale de hoje em diante, no dia local da Região do Promotor (a mesma conta da importação de Rotas).

## O que gera revisão

| Origem | Quando |
|---|---|
| `created` | Rota criada pela tela (`POST /api/routes`) |
| `manual_edit` | `PUT /api/routes/:id/stops` |
| `import` | importação de Rotas por planilha (que agora também devolve o PDV que já saiu da Rota) |
| `region_transfer` | troca de Região do Promotor ou do PDV, depois da confirmação, nas Rotas de hoje em diante |
| `pdv_deactivated` / `pdv_reactivated` | PDV desativado ou reativado (tela, API ou planilha), nas Rotas de hoje em diante que o têm |
| `backfill` | revisão 1 das Rotas que já existiam quando a migration rodou (autoria = quem criou a Rota) |

A revisão guarda a lista ordenada de PDVs (só ids) como o app a recebe: paradas não retiradas de PDV ativo. Nasce na mesma `batch()` da mudança, então não falta nem sobra. O texto "o que mudou" é calculado na leitura, comparando duas revisões seguidas. Revisão é só de acréscimo: um gatilho do banco recusa `UPDATE`.

## Quem lê o histórico

- `GET /api/routes/:id/revisions`: Admin (Empresa toda) e Supervisor (Rotas da Região dele). Promotor e Diretoria: 403. Rota de outra Empresa (ou de outra Região, para o Supervisor): "não encontrada".
- A tela de Rotas é só do Admin hoje; o Supervisor lê pela API até ter uma tela própria.

## Banco

- `route_revisions(route_id, revision_number, source, stops_json, created_by, created_at)`, único por Rota e número.
- O gatilho `route_stop_removal_metadata_update` foi recriado: continua recusando qualquer mudança nos campos de retirada, **exceto** a reativação completa (os quatro campos voltam a nulo de uma vez).

## Ainda não entregue neste ticket

Entrega da revisão no pacote do dia, a Visita guardar a revisão do início e a Cobertura pela revisão entregue (2ª parte do ticket 01).
