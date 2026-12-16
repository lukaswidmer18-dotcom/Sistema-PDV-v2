# Dia sem Rota

O Admin marca um **Promotor**, ou todos os Promotores de uma **Região**, como sem Rota por um período (folga, férias, feriado local, treinamento). O sistema não conhece feriado nacional: quem marca é o Admin. Spec `rotas-nota-e-importacao`, seção "Dia sem Rota"; ticket `rotas-nota-e-importacao/03`.

Código: `src/route-day-off-domain.ts` (corpo, dia fechado, período efetivo), `src/route-day-off.ts` (marcar, esvaziar Rotas, listar, remover), `src/route-day-off-routes.ts` (API), `src/day-off-panel.tsx` (tela). Migration `0045_route_day_off.sql`.

## O que acontece ao marcar

1. O Admin escolhe o alvo (Promotor ou Região), o período (`De` e `Até`, no máximo 92 dias) e, se quiser, um motivo de até 200 caracteres.
2. **"Ver o que muda"** (`POST /api/day-offs/preview`) mostra as Rotas **já criadas** no período que ficariam sem entradas (Promotor, data, quantos PDVs, Visitas já feitas). Nada grava.
3. **"Confirmar"** (`POST /api/day-offs` com `confirm: true`; sem isso a API recusa com `confirmation_required` e nada grava) grava a marca e esvazia cada Rota da lista:
   - as paradas ficam retiradas (`removal_reason='day_off'`), nada é apagado, e a Rota continua existindo, sem entradas;
   - cada Rota ganha uma **revisão de origem `day_off`** ("Dia sem Rota"), com o motivo em `note`; a lista anterior continua na revisão anterior, no histórico;
   - Visitas e Notas já feitas continuam valendo.
4. A marca guarda quem e quando (`created_by`, `created_at`).

**Dia fechado não se marca.** Só de hoje em diante, no dia local da Região (do Promotor, ou da própria Região). Data anterior a hoje devolve 409 `route_day_closed`. O limite à frente é de um ano (`too_far_ahead`). Uma única marca não esvazia mais de 200 Rotas (`too_many_routes`): o Admin divide o período (Região com mais de 200 Promotores com Rota no mesmo dia não cabe numa marca só: marque Promotor a Promotor ou por lotes, ou peça ajuste do limite). Promotor sem Região é recusado (`promoter_without_region`), porque não há dia local.

## Repetição

- A Repetição **não cria Rota** nas datas de Dia sem Rota (o desejado vira vazio; a mesma regra vale ao salvar a grade, na rotina agendada e depois de mudança de cadastro). A marca de Região vale para quem está na Região **na hora de gerar**.
- Rota da Repetição que cai na marca fica vazia e **não é refeita sozinha** enquanto a marca valer, mesmo ao salvar a grade de novo ou na rotina diária. Se a Repetição precisar esvaziar uma Rota cheia numa data marcada (Promotor que entrou na Região marcada depois), a revisão também é de origem `day_off`.
- **Remover a marca** (`DELETE /api/day-offs/:id`) vale **de hoje em diante**: o passado continua marcado (a linha guarda `removed_from`, `removed_at`, `removed_by`). Em seguida a Repetição cria e refaz as Rotas de amanhã em diante. Para marca de Região, refaz na hora até 20 Promotores com Repetição; o resto fica para a rotina diária (`regeneration.deferred` na resposta, com a contagem exata). **Atenção:** a rotina diária passa por cada Promotor numa hora fixa do dia (fatias de 24); se a vez dele vier depois da virada do dia local da Região, a Rota de "amanhã" já virou "hoje" e a Repetição não toca em hoje. Em marca de Região grande, remova de manhã e confira a Rota de amanhã dos que ficaram para depois. Marca que já terminou não se remove (`day_off_closed`).
- A Rota de **hoje** que a marca esvaziou **não** volta ao remover: a Repetição nunca toca em hoje.
- Rota que era **exceção** (editada à mão) também é esvaziada na confirmação, e **continua exceção** ao remover a marca. O Admin a devolve à grade com "Voltar à repetição". Nessa data, com a marca valendo, "Voltar à repetição" é recusado (409 `day_off`).
- **Rota à mão num Dia sem Rota:** o Admin pode montar a Rota (tela de Rotas, "Nova rota" ou editar a Rota esvaziada). Ela vira exceção, conta na Cobertura como qualquer Rota e nunca é esvaziada de novo sozinha. Só uma nova marca por cima, com confirmação, a esvazia.

## Cobertura, Ranking, Jornada e Visita

- **Cobertura:** Rota cuja **última revisão** é `day_off` não tem denominador (`src/performance-queries.ts`), mesmo que o Promotor já tivesse recebido a lista antes da marca. Não pesa a favor nem contra. Isso vale também para as **Visitas já concluídas** numa Rota de hoje que a marca esvaziou: elas deixam de contar na Cobertura (a tela de confirmação avisa). Se o Admin monta a Rota depois, a última revisão deixa de ser `day_off` e ela conta normalmente.
- **Ranking:** quem não tem Rota fechada no período segue "Sem posição", como já decidido.
- **Jornada e Visita:** nada é bloqueado. O Promotor abre a Jornada e, se visitar, a Visita é "fora da rota": pede justificativa e nasce "a revisar" (`route_deviation`), como em qualquer PDV fora da Rota.

## Quem vê o quê

| Perfil | Marcar, pré-visualizar, remover | Ler as marcas (`GET /api/day-offs?from&to`) |
|---|---|---|
| Admin | sim | Empresa toda |
| Supervisor | não (403) | só as da Região dele (marca da Região e de Promotor dela) |
| Promotor e Diretoria | não (403) | não (403) |
| Admin de outra Empresa | 404 em Promotor, Região e marca desta | lista vazia |

## Tela

Em **Rotas de Visita**: botão **Dia sem Rota** (formulário, "O que muda", marcas em vigor com "Remover"). No calendário de Rotas, cada dia marcado ganha uma etiqueta tracejada "Dia sem Rota" (com o motivo; na visão geral, com o nome do Promotor ou da Região), distinta de um dia que só ficou sem PDV. Na tela da Repetição, a lista de próximos dias mostra "Dia sem Rota" nas datas marcadas (e esconde "Voltar à repetição" nelas).

## API

| Chamada | Quem | O que faz |
|---|---|---|
| `GET /api/day-offs?from&to` | Admin, Supervisor | marcas que valem no período (máx. 120 dias; padrão: hoje a 60 dias) |
| `POST /api/day-offs/preview` | Admin | lista de Rotas que ficariam sem entradas; não grava |
| `POST /api/day-offs` | Admin | marca (`confirm: true` obrigatório) e esvazia as Rotas da lista; 201 com `emptied` e `failed` |
| `DELETE /api/day-offs/:id` | Admin | remove de hoje em diante e refaz a Repetição |

## Decisões e limites

- A lista de Rotas é lida de novo depois de gravar a marca, e as paradas de cada Rota são lidas logo antes de esvaziá-la: a Rota que a rotina diária criou entre a confirmação e a gravação também é esvaziada.
- Se uma Rota falhar ao esvaziar (disputa rara entre duas gravações), a marca já vale: a resposta traz `failed` e a tela avisa. A Repetição não refaz essa Rota (o desejado no dia é vazio). Esvazie-a à mão pela edição da Rota.
- O passado não muda: remover uma marca só vale de hoje em diante, e Rota de dia fechado nunca é esvaziada.
- Esta entrega não muda o pacote offline do app: o Promotor vê "Sem Rota hoje" (Rota ausente) ou uma Rota sem PDVs. Um estado "Dia sem Rota" próprio no app fica para o ticket do app do Promotor.
- A lista "Promotores sem Rota amanhã" e o aviso correspondente são da spec `pendencias-e-paineis`.

## Verificar na homologação

1. Aplicar a migration `0045` no banco de cada Empresa e fazer o deploy.
2. Com uma Repetição ativa, marcar um Promotor por 3 dias a partir de amanhã: conferir a lista "O que muda", confirmar e abrir o Histórico de uma Rota afetada (revisão "Dia sem Rota").
3. Salvar a Repetição de novo: as Rotas dos dias marcados continuam vazias.
4. Remover a marca: as Rotas de amanhã em diante voltam.
5. Marcar uma Região, montar uma Rota à mão num dos dias e conferir que ela fica como exceção.
