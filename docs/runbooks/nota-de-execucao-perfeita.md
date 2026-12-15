# Nota de Execução Perfeita: regras de cálculo e operação

Fonte das decisões: ticket 12 do mapa da v2 e `docs/adr/0005-nota-por-visita-com-configuracao-versionada.md`.
Código: `src/execution-score.ts` (cálculo puro), `src/execution-score-storage.ts` (gravação), `src/execution-score-queries.ts`
(médias), `src/score-routes.ts` (rotas) e a migration `db/migrations/0028_execution_score.sql`.
Os exemplos numéricos abaixo são conferidos por `tests/execution-score.test.ts` e `tests/execution-score-api.test.ts`.

## O que é a nota

- É calculada **por Visita completa**, de 0 a 100, no servidor, e gravada em `visit_scores` na hora em que a Visita é concluída.
- **Visita incompleta, anulada** ou **sem Pilar aplicável** fica **sem nota** (`null`), o que é diferente de zero.
- A nota de PDV, Promotor, Região ou Empresa em um período é a **média simples** das notas das Visitas completas e não anuladas.
  Nada disso é guardado: sempre se deriva de `visit_scores`. Sem nenhuma Visita com nota no período o resultado é "Sem nota", nunca 0.
- A sinalização de suspeita não muda a nota; só a anulação pelo Admin tira a Visita das médias. Visita fora da rota conta normalmente.

## Pilares

| Pilar | Fórmula | Observações |
|---|---|---|
| Disponibilidade | (vinculados − em ruptura) ÷ vinculados × 100 | A etapa de Ruptura se conclui listando Produtos em ruptura ou com **"Todos disponíveis"** (`visits.all_available`, migration 0032). Etapa nunca concluída vale 0. Ruptura de Produto fora da lista da época é ignorada. |
| Validade | Produtos que passam ÷ vinculados × 100 | Passa o Produto com ao menos um registro de Validade, nenhuma unidade vencida ou vencendo em até 30 dias e que não esteja em ruptura. |
| Preço | Produtos com preço sugerido e preço pesquisado entre −5% e +5% ÷ Produtos vinculados com preço sugerido × 100 | Produto com sugerido e sem registro reprova. Produto sem sugerido não pontua. |
| Pilares do Checklist | itens que pontuam e foram acertados ÷ itens que pontuam no Pilar × 100 | Item sem resposta vale 0. Sim/Não: resposta igual à certa. Múltipla escolha: opção entre as certas. Foto: existe. Texto não pontua. |

Detalhes fixos no sistema (iguais em todas as Empresas): limite de Validade de **30 dias, inclusivo** (vence em 30 dias ou menos reprova; 31 passa);
tolerância de Preço de **±5% inclusiva**, comparada em centavos inteiros (sem erro de ponto flutuante: 1,05 contra 1,00 passa).
A data de referência da Validade é o dia local da Visita.

## Pesos, falta de registro e Pilar que não se aplica

- Pesos em %, inteiros, somando 100. Padrão de toda Empresa: **Disponibilidade 50, Validade 30, Preço 20**. Peso 0 desliga o Pilar.
- **Falta de registro do Promotor vale 0 e os pesos nunca se redistribuem.**
- Só a falta que vem do **cadastro** tira o Pilar *daquela Visita* e redistribui os pesos dos Pilares aplicáveis, proporcionalmente:
  PDV sem Produtos vinculados (tira Disponibilidade e Validade), PDV sem Produto com preço sugerido (tira Preço),
  Pilar do Checklist sem item que pontua, Pilar com peso 0.
- "Não encontrei produtos" zera Disponibilidade, Validade e Preço; a nota sai só dos Pilares do Checklist, se houver.
- Nenhum Pilar aplicável: Visita sem nota.
- Arredondamento: a nota e o valor de cada Pilar têm **uma casa decimal** (meio para cima); a conta usa os valores sem arredondar.
  A média por período é a média das notas já gravadas (com uma casa), também arredondada a uma casa.

## Exemplos conferidos pelos testes

1. **Os três Pilares, pesos padrão.** 10 Produtos vinculados com preço sugerido 10. Ruptura em 3 (Disponibilidade 70).
   Validade registrada e em ordem em 5 Produtos (os outros 5 reprovam: em ruptura, vencido ou sem registro) = 50.
   Preço: 5 dentro de ±5% e 1 fora, 4 sem pesquisa = 50. Nota = 0,5×70 + 0,3×50 + 0,2×50 = **60**.
2. **Preço fora do cadastro.** PDV sem Produto com preço sugerido, Disponibilidade 100 e Validade 50: o Preço sai e os pesos viram 62,5 e 37,5.
   Nota = (50×100 + 30×50) ÷ 80 = 81,25 = **81,3**.
3. **Não encontrei produtos com Pilar do Checklist.** Pesos 30/20/10 e Pilar do Checklist 40 com todos os itens certos:
   (0×60 + 100×40) ÷ 100 = **40**.
4. **Pilar do Checklist.** Dois Pilares com pesos 60 e 40. O primeiro tem 4 itens que pontuam, 2 certos (um errado, um sem resposta) = 50; o segundo tem 1 item certo = 100.
   Nota = (60×50 + 40×100) ÷ 100 = **70**.
5. **Média por período.** Visitas de 80, 60 e 90, mais uma anulada (10), uma sem nota e uma fora do período: média = **76,7**.
6. **Preço por Produto.** Sugeridos 10, 20 e 5 (e um Produto sem sugerido); pesquisados 10,40 (dentro), 25 (fora) e nenhum registro para o terceiro: 1 de 3 = **33,3**.

## Persistência e versões

- `score_configs`: uma linha por versão de pesos (`is_current` marca a vigente). Sem linha, vale o padrão (versão 0).
  Mudar pesos cria versão nova e vale só para Visitas que terminam depois.
- `visit_scores`: nota, motivo de "sem nota", versão da fórmula (`rules_version`), versão da configuração, **a configuração e a lista de Produtos
  (com preço sugerido) da época** e a decomposição por Pilar. Um trigger do banco recusa reescrever configuração, lista e versão.
- A nota é gravada nos dois caminhos de conclusão de `PATCH /api/visits/:id/finish`, depois do `UPDATE` que completa a Visita.
  Se a gravação falhar, a conclusão **não** falha: a Visita fica sem linha ("nota pendente") e o Admin recalcula.
- **Correção do Admin:** `POST /api/visits/:id/score/recalculate` (Admin) relê os registros atuais da Visita e recalcula com a configuração e a lista
  de Produtos gravadas; o histórico nunca é recalculado com a configuração atual. Sem nota gravada, pontua agora com a configuração vigente.

## Endpoints

| Rota | Quem | Efeito |
|---|---|---|
| `GET /api/visits/:id/score` | Admin, Supervisor da Região da Visita, Promotor dono | Estado (`scored`, `no_score`, `pending`, `annulled`, `not_scored`), nota e Pilares com peso, peso efetivo, valor e fato contável. Nunca devolve preço sugerido. |
| `POST /api/visits/:id/score/recalculate` | Admin | Recalcula (veja acima). |
| `GET /api/score/config` | Admin | Pesos vigentes (padrão se nunca configurado), os Pilares do Checklist e `scoringItems` (itens ativos que pontuam por Pilar na versão do Checklist em uso). |
| `PUT /api/score/config` | Admin | Nova versão `{ "weights": { "availability", "validity", "price" }, "checklistPillars": [{ "id"?, "name", "weight" }] }`. Pilar novo vai sem `id` (o servidor o cria). Recusa soma diferente de 100, pesos fracionados ou fora de 0 a 100, nome repetido ou de Pilar do sistema, Pilar removido e Pilar com peso sem item que pontua. Sem `checklistPillars`, mantém os existentes. |
| `GET /api/me/month` | Promotor | Seu mês: `score`, `coverage`, `position`, `total`, `noPositionReason` e `uncovered`. Nunca devolve colega. |
| `GET /api/performance` | Admin, Supervisor, Diretoria (como antes) | Acrescenta `totals.score`/`scoredVisits`, `promoters[].score`, `scoreByPdv`, `scoreByRegion`. Diretoria: só `totals.score` e `regions[].score`/`otherRegions.score` (mesma regra de Região pequena). |

A tela de Desempenho mostra a "Nota média" e a coluna por Promotor (ou por Região, para a Diretoria), mais a tabela por PDV e por Região para Admin e Supervisor.
O detalhe da Visita do Admin mostra a nota e a decomposição por Pilar (`src/visit-score-panel.tsx`).

## Pilares do Checklist e tela "Pesos da Nota"

Spec `rotas-nota-e-importacao` (Pilares do Checklist e pesos) e `checklist-tipos-de-item/06`. Código: `src/checklist-scoring.ts` (marca "pontua", pura), `src/execution-score-storage.ts`, `src/score-routes.ts`, `src/score-weights-model.ts` e `src/score-weights-screen.tsx`; migration `0040_checklist_item_scoring.sql`.

- **Pilar do Checklist** tem nome livre (até 60 caracteres, único na Empresa, diferente de Disponibilidade, Validade e Preço) e vive **dentro da configuração versionada** (`score_configs.config_json`). Criar, renomear ou mudar o peso cria uma versão nova. Um Pilar nunca é removido (itens publicados e notas gravadas o citam): para desligar, peso 0. No máximo 10 Pilares.
- **Pilar novo nasce com peso 0.** Só ganha peso depois que ao menos um item **ativo** que pontua, na versão **publicada e em uso** do Checklist, aponta para ele. Fluxo do Admin: criar o Pilar em Pesos da Nota, marcar os itens em Checklist, publicar a versão e então dar o peso.
- **Marca "pontua" no item** (`checklist_items.scoring_pillar_id` e `scoring_correct_json`): Foto pontua pela presença de ao menos uma foto; Sim/Não escolhe qual resposta vale ponto (Sim ou Não); múltipla escolha marca uma ou mais opções que valem ponto (nunca nenhuma e nunca todas); Texto nunca pontua (422). O servidor recusa Pilar que não existe. A marca é imutável com a versão publicada.
- **A resposta certa nunca sai do painel do Admin:** nem o pacote do dia, nem o app, nem `GET /api/visits/:id/score` a devolvem. O fato contável diz "N itens errados ou sem resposta de M" e cita pelo nome (o rótulo da pergunta) até 5 itens que não pontuaram, com "e mais K" para o resto, por exemplo `1 item errado ou sem resposta de 2: "Gôndola limpa?"`. O detalhe é gravado com a nota: não muda em Visita antiga.
- **Conta:** item que pontua e não foi respondido vale 0, mesmo opcional, e o peso não se redistribui. O Pilar vale acertos ÷ itens que pontuam × 100. Os itens e a definição vêm da **versão do Checklist fixada na Visita** (imutável), então uma versão posterior do Checklist ou nova configuração de pesos não muda a nota gravada; a correção do Admin recalcula com a definição e os pesos da época.
- **Publicação:** o servidor recusa publicar uma versão do Checklist que deixaria um Pilar com peso sem nenhum item ativo que pontua (422, "Pilar com peso precisa de ao menos um item ativo que pontua"). Zere o peso em Pesos da Nota antes, ou mantenha um item.
- **Tela "Pesos da Nota"** (menu Indicadores, só Admin): lista os três Pilares do sistema e os do Checklist, peso inteiro de 0 a 100, soma em tempo real e botão Salvar só com soma 100 e sem recusa da API. Mostra a versão vigente e quando ela vale.
- **A partir de quando vale (divergência com o ticket 12 anotada):** o ticket diz que a configuração vale para Visitas que "começam depois"; o código congela a configuração quando a Visita **termina**. A tela diz o que o código faz: vale para as Visitas que terminarem depois de salvar; Visita já completa nunca é recalculada; Visita em andamento usa os pesos vigentes quando terminar.
- **Quem lê:** Admin edita. Supervisor lê o valor de cada Pilar no detalhe da Visita da Região dele; Diretoria só lê as médias agregadas (que já incluem os Pilares do Checklist, porque a nota inclui); Promotor vê a nota em "Ver nota" sem a resposta certa; Admin de outra Empresa e Supervisor de outra Região recebem "não encontrado".

## Ranking dos Promotores e "Seu mês"

Itens 14, 15 e 17 do ticket 12. Código: `src/ranking.ts` (conta), `src/promoter-month.ts` e `src/month-routes.ts` (Promotor), `src/promoter-month-card.tsx` (tela).

- **Conta:** 50% Nota média + 50% Cobertura, de 0 a 100, uma casa decimal. Pesos fixos, iguais em todas as Empresas.
- **Nota média** é a média das notas das Visitas completas do mês. Promotor com Rota fechada e nenhuma Visita com nota entra com Nota média 0 na conta (sem redistribuir peso); a tela continua dizendo "Sem nota".
- **Cobertura** é a que o Desempenho já usa: paradas de Rota encerradas com Visita completa ÷ paradas encerradas. O dia da Rota fecha às 03:00 locais do dia seguinte.
- **Posição:** só quem tem ao menos uma parada encerrada. Quem não tem fica "Sem posição: sem Rota fechada no período", nunca 0 nem 100. Empate no mesmo valor divide a posição (1, 1, 3). Sem mínimo de Visitas e sem ajuste por território.
- **Quem vê o quê:** o Admin vê todos os Promotores da Empresa e o Supervisor os da Região dele, com nome, posição, Ranking, Nota média e Cobertura (tela Desempenho, aba por Promotor). O Promotor vê só a própria posição ("12º de 40") e o total, sem nome nem nota de colega. A Diretoria não recebe Ranking por nome.
- **Período:** o Promotor vê o mês corrente (do dia 1 até hoje, no fuso da Região dele). Admin e Supervisor escolhem o período (até 31 dias) na tela.
- **"Seu mês" no app do Promotor:** cartão no topo da aba Rota com Nota média, Cobertura, posição e a lista dos PDVs de Rota fechada sem Visita completa (que contam como não visitados). `GET /api/me/month`, só Promotor. Sem conexão o cartão fica de fora e a Rota segue normal. No Histórico, a Visita completa tem "Ver nota" com os Pilares e o que não pontuou.
- **Ainda sem Justificativa:** o sistema não tem a tabela nem o fluxo de Justificativa (ticket 09). Enquanto isso, todo PDV de Rota fechada sem Visita completa conta como não visitado. Quando a Justificativa aprovada existir, ela sai do denominador da Cobertura e o Ranking não muda, porque recebe os números prontos.

## Dúvidas decididas pelo critério mais conservador (o dono confirma)

1. **Etapa de Ruptura concluída (resolvido em 12/12/2026).** O app tem o botão "Todos disponíveis" na tela de encerramento da Visita; ele chega ao servidor em `PATCH /api/visits/:id/finish` (`allAvailable`) e fica em `visits.all_available`. É exclusivo com "Não encontrei produtos" e com Ruptura registrada (422 nos dois casos). Sem Ruptura listada e sem a marca, a Disponibilidade continua 0, e o app avisa o Promotor. Visitas anteriores à 0032 ficam com a marca em 0, como antes; o Admin pode recalcular se o fato estiver nos registros.
2. **Lista de Produtos da época.** O ticket pede a lista gravada quando a Visita **começa**; hoje ela é gravada quando a Visita é **concluída**
   (o início de Visita não foi alterado para não colidir com outros trabalhos). Mudança de vínculo no meio da Visita entra na nota.
3. **"Não encontrei produtos" contra "PDV sem Produtos vinculados".** O cadastro vence: sem Produtos vinculados, os três Pilares saem da Visita em vez de valerem 0.
4. **Arredondamento** (uma casa, meio para cima) e média das notas já arredondadas: o ticket não fixa a regra.
5. **Validade:** limite inclusivo e data ilegível reprova. **Preço:** preço sugerido menor ou igual a zero conta como ausente. Produto inativo não entra na lista.
6. **Diretoria** lê a média agregada e por Região (com a regra de Região pequena já existente). O ticket deixa "o que a Diretoria lê da nota" para Relatórios e painéis.

## Lacunas conhecidas (não feitas)

- **Fluxo de correção e anulação pelo Admin.** Não existe no código (só a coluna `annulled_at`). As médias já excluem Visita anulada e o recálculo está exposto,
  mas ele precisa ser chamado depois de cada correção quando o fluxo existir.
- **Visitas concluídas antes da migration 0028** aparecem como "nota pendente" até o Admin recalcular uma a uma (usa a configuração vigente e a lista atual); não há carga em lote.
- **Cobertura com Justificativa** (item 9) e **Ranking de Regiões** (item 17 do ticket 20): fora desta entrega; a Justificativa não existe no sistema.
- **Telas do Promotor** (itens 16 a 18): o cartão "Seu mês" e "Ver nota" no Histórico existem; faltam a nota na tela de resultado logo após encerrar a Visita, "nota ao sincronizar" para Visita ainda na fila, a marca "Anulada" com o motivo e "corrigida pelo Admin em dd/mm" no app (hoje a "Anulada" aparece só dentro da nota). O desenho tela a tela é o do ticket 29.
- **Configuração padrão na criação da Empresa:** hoje ela é implícita (sem linha em `score_configs`, versão 0), não criada pelo comando técnico de criar Empresa.
- **Histórico de versões de pesos na tela:** a tela mostra só a versão vigente; as versões anteriores existem em `score_configs`, sem tela.
- **Período padrão** da tela de Desempenho continua sendo os últimos 7 dias (o ticket fala no mês corrente).

## Ambiente de desenvolvimento

Com Node 24.12 o Vitest 5.1.2 só inicia com `--pool=vmThreads` (a configuração padrão falha com `Cannot read properties of undefined (reading 'config')`).
Exemplo: `npx vitest run --config vitest.config.ts --pool=vmThreads`.
