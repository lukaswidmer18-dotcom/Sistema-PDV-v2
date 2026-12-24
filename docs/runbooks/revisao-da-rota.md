# Revisão da Rota

Edição da Rota, histórico de revisões, entrega da revisão no pacote e Cobertura pela revisão entregue. Ticket `rotas-nota-e-importacao/01`. Migrations `0041_route_revisions.sql` (1ª parte) e `0042_route_revision_delivery.sql` (2ª parte).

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
| `route_deleted` | Rota apagada pelo Admin (ticket 10), com o motivo em `note` |
| `day_off` | Rota esvaziada por Dia sem Rota (ticket 03), com o motivo em `note`. Ver `docs/runbooks/dia-sem-rota.md` |
| `copy` | Rota criada por Copiar Rota (ticket 04), com a origem em `note`. É intenção do Admin: a Rota é exceção da Repetição. Ver `docs/runbooks/copiar-rota.md` |
| `planner` | Ordem sugerida pelo Planejador de Rotas e aplicada pelo Admin (`PUT /api/routes/:id/stops` com `origin: "planner"`), com o Admin como autor. É intenção do Admin: a Rota é exceção da Repetição. Ver `docs/runbooks/planejador-de-rotas-combustivel.md` |
| `repetition` | Rota criada ou refeita pela Repetição (ticket 02); sem autor quando é a rotina agendada. Ver `docs/runbooks/repeticao-de-rotas.md` |
| `backfill` | revisão 1 das Rotas que já existiam quando a migration rodou (autoria = quem criou a Rota) |

A revisão guarda a lista ordenada de PDVs (só ids) como o app a recebe: paradas não retiradas de PDV ativo. Nasce na mesma `batch()` da mudança, então não falta nem sobra. O texto "o que mudou" é calculado na leitura, comparando duas revisões seguidas. Revisão é só de acréscimo: um gatilho do banco recusa `UPDATE`.

## Quem lê o histórico

- `GET /api/routes/:id/revisions`: Admin (Empresa toda) e Supervisor (Rotas da Região dele). Promotor e Diretoria: 403. Rota de outra Empresa (ou de outra Região, para o Supervisor): "não encontrada".
- A tela de Rotas é só do Admin hoje; o Supervisor lê pela API até ter uma tela própria.

## Banco

- `route_revisions(route_id, revision_number, source, stops_json, created_by, created_at)`, único por Rota e número.
- O gatilho `route_stop_removal_metadata_update` foi recriado: continua recusando qualquer mudança nos campos de retirada, **exceto** a reativação completa (os quatro campos voltam a nulo de uma vez).

## Entrega da revisão no pacote do dia

- `GET /api/field/package` registra, para cada Rota do Promotor de hoje em diante (hoje e o dia seguinte, a janela do pacote), a **revisão mais nova** em `route_revision_deliveries` (Rota, revisão, Promotor, hash do Aparelho, hora). Entregar de novo a mesma revisão ao mesmo Aparelho não duplica (índice único).
- Rota de dia passado **não** ganha entrega: depois do dia não nasce revisão nova e uma entrega tardia não pode mexer na Cobertura de um dia fechado.
- O registro acontece **antes** de ler as Rotas do pacote. Se o Admin editar no meio, a revisão registrada fica igual ou mais antiga que a lista enviada, nunca mais nova.
- O pacote não mudou de formato.

## A Visita começa pela Rota que o app recebeu

- Ao iniciar a Visita, o servidor lê a **última revisão entregue** da Rota de hoje e usa a lista dela (na ordem dela) para decidir "na ordem", "fora de ordem" ou "fora da rota". PDV que o Admin retirou depois da entrega continua "na rota", ligado à mesma parada. PDV incluído depois da entrega só entra na Rota do app no próximo pacote.
- A Visita guarda essa revisão em `visits.route_revision_id`. Sem nenhuma entrega registrada (o app nunca baixou o pacote com essa Rota), vale a lista atual e a coluna fica nula.

## Cobertura pela revisão entregue

Desempenho, Ranking e "Seu mês" (`src/performance-queries.ts`) contam as paradas de uma Rota **fechada** pela revisão escolhida assim, nesta ordem:

1. a última revisão **entregue** ao Promotor;
2. sem entrega: a revisão vigente às 00:00 locais do dia (a mais nova criada até a meia-noite, no fuso da Região);
3. a Rota nasceu depois da meia-noite e nada foi entregue: a revisão 1.

Rota de hoje e futura continua fora do denominador. A parada vem da revisão (lista de PDVs) e a linha de `route_stops` é achada pela Rota e pelo PDV, retirada ou não; assim uma Visita completa num PDV retirado depois da entrega continua cobrindo. Os contratos de Ranking, Desempenho e "Seu mês" não mudaram.

Para achar "00:00 locais", o JSON de cortes (`routeDayParams`) leva em `@offsets` o deslocamento do fuso de cada Região, calculado no instante da consulta. Vale para fusos sem horário de verão (o caso do Brasil hoje); com horário de verão, uma revisão feita na hora da virada pode cair do lado errado.

## Apagar Rota

Ticket `rotas-nota-e-importacao/10`. Migration `0043_route_deletion.sql` (`routes.deleted_at/deleted_by/deletion_reason` e `route_revisions.note`).

- Na tela **Rotas**, o botão **Apagar** abre a janela com o que muda (PDVs da Rota, Visitas já ligadas a ela, efeito na Cobertura) e pede o **motivo** (10 a 500 caracteres). Só o botão "Apagar Rota" da janela confirma.
- API: `GET /api/routes/:id/deletion-impact` (o que muda) e `DELETE /api/routes/:id` com `{ confirm: true, reason }`. Sem `confirm` ou sem motivo válido: 422 e nada muda. Só o Admin: Supervisor e Promotor recebem 403 e Admin de outra Empresa "não encontrada". Só Rota de hoje em diante, no dia local da Região; dia fechado responde 409 `route_day_closed`. Rota já apagada: 404.
- **Esconde com trilha, nunca remove linha.** As paradas ficam retiradas (`removal_reason='route_deleted'`), a Rota ganha `deleted_*` e uma revisão final `route_deleted` com o motivo em `note`. A lista que ela tinha está na revisão anterior; o histórico mostra o que saiu. Visitas e Notas ficam.
- **Visita que já começou** continua ligada à mesma parada ("na rota"). **Visita iniciada depois** da exclusão num PDV dela é "fora da rota": pede justificativa e nasce "a revisar" (mesmo que o app ainda tenha o pacote antigo; a entrega de Rota apagada não conta).
- **Cobertura:** a Rota apagada sai do denominador (`deleted_at IS NULL` na consulta). As Visitas continuam nas somas de Visitas e caixas.
- **App do Promotor:** o pacote traz `deletedRoutes` (só as datas, hoje em diante) e o app mostra um aviso neutro: "A Rota de hoje foi retirada pela coordenação…". O motivo nunca vai ao Promotor. A Rota some do app na próxima sincronização.
- **Criar de novo:** `POST /api/routes` ou uma planilha de Rotas para o mesmo Promotor e data reaproveitam a mesma linha (limpam a marca), reativam as paradas e seguem a numeração das revisões. Editar PDVs de Rota apagada (`PUT /stops`) responde 409 `route_deleted`.
- **Repetição (ticket 02):** a Rota apagada de um dia gerado por ela conta como exceção e não é recriada sozinha; "voltar à repetição" a traz de volta (`docs/runbooks/repeticao-de-rotas.md`).

## Limites conhecidos

- A entrega é por Promotor e hash de Aparelho, não por instalação do app: o vínculo de Aparelho permite um ativo por usuário, então na prática é um registro por Rota e revisão.
- Rota sem nenhuma revisão não entra na Cobertura. Não acontece em produção (a migration 0041 criou a revisão 1 de toda Rota e toda criação grava uma); só fixtures de teste que inserem Rota direto no SQL precisam gravar a revisão (`tests/route-seed.ts`).
- `GET /api/summary` (progresso de hoje do Admin) continua lendo a lista atual: é andamento do dia, não Cobertura fechada.
