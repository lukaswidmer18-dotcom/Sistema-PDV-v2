# Planejador de Rotas: parâmetros de combustível

Primeira fatia do Planejador de Rotas (ticket 32; spec `.scratch/agentes-planejador-de-rotas/spec.md`; ficha `01-parametros-de-combustivel`). Migration `0053_route_cost_settings.sql`.

## O que o Admin faz

- Em **Agentes > Planejador de Rotas**, respondendo à pergunta do agente ou em **O que o agente já sabe**, o Admin cadastra o **preço do litro** (em reais, por exemplo `6,19`) e o **consumo médio** (km por litro, por exemplo `11,5`).
- Desde a ficha 08 (24/12/2026), estes dois valores são o **padrão da Empresa**: só valem para o Promotor que ainda não tem transporte cadastrado. Quem tem transporte usa o consumo e o preço dele (seção "Transporte do Promotor", abaixo). A decisão de 23/12/2026 (um consumo por Empresa) foi trocada.
- A tela mostra quem alterou e quando. Sem padrão e sem transporte do Promotor, o custo não é calculado e a tela avisa.
- **Só combustível.** Não há campo de salário, hora ou custo de pessoal (ADR 0007; tickets 02, 16 e 20).

## Quem pode

- Só o perfil `admin`. Admin terceiro, Supervisor, Diretoria e Promotor recebem 403 e não veem o item **Agentes** no menu.
- **Não depende de chave do Master**: a análise por código do Planejador é liberada a todo Admin (decisão de 23/12/2026). A chave do Master vale só para a conversa com o agente, em fatia posterior.

## API

| Rota | O que faz |
|---|---|
| `GET /api/route-planner/settings` | `{ settings: { fuelPriceCents, kmPerLiterTenths } \| null, updatedAt, updatedBy, canEdit }` |
| `PUT /api/route-planner/settings` | grava `{ fuelPriceCents, kmPerLiterTenths }` |

- `fuelPriceCents`: inteiro, centavos por litro, de 1 a 5.000. `kmPerLiterTenths`: inteiro, décimos de km por litro, de 10 a 400 (11,5 km/l = 115).
- Decimal, texto, nulo ou fora da faixa voltam 400 em português e não gravam nada. Campos a mais no corpo são ignorados.
- A Empresa vem da sessão, nunca do corpo. Cada Empresa tem a sua linha em `route_cost_settings`, no banco operacional dela.

## Banco

`route_cost_settings(company_id PK, fuel_price_cents, km_per_liter_tenths, updated_by, updated_at)`. Tabela nova: o código antigo não a conhece e continua funcionando, então a migration é compatível com o deploy automático. Roda nos dois bancos (homologação e produção são ambientes separados; nada é copiado entre eles).

## Código

`src/route-cost-settings.ts` (validação, conversão de texto, leitura e gravação), `src/route-planner-settings-routes.ts` (rotas), `src/route-planner-settings-panel.tsx`, `src/agent-workspace.tsx` (o agente aberto), `src/agent-knowledge.tsx` e `src/agent-question-card.tsx` (perguntas e o que já foi respondido). Testes: `tests/route-cost-settings.test.ts`, `tests/route-planner-settings-api.test.ts`, `tests/route-planner-settings-panel.test.ts`, `tests/admin-nav.test.ts`.

## Análise de uma Rota (ficha 02)

`GET /api/route-planner/routes/:routeId/analysis`, só `admin`. Lê e nunca grava. Devolve `totalKm`, `legs` (perna a perna na ordem da Revisão), o custo pelo transporte do Promotor da Rota (`transport`, `fuel`, `fare` e `costNotice`; ver "Transporte do Promotor"), `missing` (PDVs sem coordenada, fora do cálculo), `partial`, `reason`, `source` (`estimativa`), `calculatedAt` e `revision` (`number`, `basis`: `entregue` ou `vigente`).

- A distância é linha reta vezes `ROUTE_CIRCUITY_FACTOR` (1,3), por trás da interface `DistanceProvider` (`src/route-planner-analysis.ts`). Todo km e custo aparece com a palavra "estimativa".
- Rota de outra Empresa, inexistente ou apagada responde o mesmo 404. Perfis que não são `admin` recebem 403.
- PDV sem coordenada não entra no cálculo. Se sobra menos de duas paradas com coordenada, a resposta vem sem número e com o motivo.
- Código: `src/route-planner-routes.ts`, `src/route-planner-analysis-view.tsx`, `src/route-planner-analysis-panel.tsx`. Testes: `tests/route-planner-analysis*.test.ts`.

## Resumo do período (ficha 03)

`GET /api/route-planner/summary?from=&to=&regionId=&promoterId=`, só `admin`. Lê e nunca grava. Período de até 92 dias (datas reais, `aaaa-mm-dd`); fora disso, 400. Região ou Promotor de outra Empresa ou inexistente: 404.

- `closed`: Rotas fechadas (mesma regra de fechamento da Cobertura): Rotas, km, combustível e passagem (`fuel`, `fare`, `withoutCost`), Visitas completas, km por Visita completa e `byClass` (km do PDV de chegada e Visitas por Classe A, B e C).
- `planned`: Rotas de hoje em diante, separadas. Nunca entram em Visita nem em Cobertura.
- `classCAboveFrequency`: PDVs de Classe C com Visita completa antes do prazo da Frequência da Empresa (`frequency_settings`, padrão 30 dias).
- `completeness`: 70% pela fração de PDVs ativos com coordenada e 30% pela fração de Promotores ativos com transporte cadastrado (ficha 08; antes eram os parâmetros de combustível da Empresa), com a lista do que falta. Com filtro de Região, conta só PDVs e Promotores dela.
- `returnBasis`: "Retorno pela Classe, sem venda no sistema". Nenhum cálculo de retorno financeiro.
- Sem ranking de Promotores, hora, salário ou custo por Visita (ADR 0007). Acima de 50.000 linhas lidas, a API responde 422 pedindo período menor ou filtro.
- Código: `src/route-planner-summary.ts`, `src/route-planner-summary-service.ts`, `src/route-planner-summary-view.tsx`, `src/route-planner-summary-panel.tsx`. Testes: `tests/route-planner-summary*.test.ts`.

## Fora do caminho e ordem mais curta (ficha 04)

- A análise de uma Rota agora traz `outOfWay`: paradas cujo desvio (`d(anterior, parada) + d(parada, próxima) − d(anterior, próxima)`; primeira e última medem pela perna única) é de pelo menos `OUT_OF_WAY_MIN_KM` (5 km) e `OUT_OF_WAY_SHARE` (30%) do km da Rota. Constantes a calibrar com Rota real (`src/route-planner-order.ts`). Marcar uma parada não diz que ela está errada: só que vale olhar a Região ou a ordem.
- `POST /api/route-planner/routes/:routeId/suggest-order`, só `admin`. **Não grava nada.** Devolve `current` e `proposed` (ordem e km), `savedKm`, `suggested`, `reason`, `missing`, `canApply` e `applyBlockedReason`. Vizinho mais próximo a partir da primeira parada atual, melhorado por 2-opt; no máximo 40 paradas (acima, não sugere e diz o motivo). A sugestão nunca é pior que a atual: sem economia de pelo menos 0,1 km, devolve a ordem atual e diz que ela já é a mais curta que o Planejador achou. Parada sem coordenada fica fora da conta e mantém a posição.
- **Aplicar na Rota** é a edição de Rota que já existe: `PUT /api/routes/:id/stops` com `origin: "planner"` (qualquer outro valor é 400). A Revisão nasce com o Admin como autor e a origem `planner` ("Planejador de Rotas" no histórico). Só de hoje em diante, no dia local da Região do Promotor; dia fechado responde 409 `route_day_closed`, e a tela nem mostra o botão (`canApply: false`).
- **A origem `planner` é intenção do Admin**: a Rota vira exceção da Repetição e a geração não desfaz a ordem aplicada (`INTENT_SOURCES` em `src/route-repetition-generation.ts`). "Voltar à repetição" devolve a Rota à grade.
- Sem migration: a coluna `route_revisions.source` é texto livre.
- Código: `src/route-planner-order.ts` (puro), `src/route-planner-order-view.tsx`, `src/route-planner-analysis-panel.tsx`. Testes: `tests/route-planner-order*.test.ts` e o caso do Planejador em `tests/route-repetition-api.test.ts`.

## Telas do Planejador: atualização e km desconhecido

- Salvar o transporte de um Promotor ou o padrão da Empresa refaz o resumo do período (com o último filtro enviado) e a análise que estiver aberta.
- Na tabela por Classe, km desconhecido (`byClass.*.km: null`, falta coordenada) aparece como "sem coordenada", nunca como 0,0 km.

## Transporte do Promotor (fichas 08 e 09)

Migrations `0054_promoter_transport.sql` e `0055_promoter_transport_not_applicable.sql`. Cada Promotor tem **um** meio de transporte, cadastrado pelo Admin:

| Meio | O que o Admin informa | Custo da Rota |
|---|---|---|
| `carro`, `moto` | combustível (gasolina, etanol, diesel), consumo (km por litro) e preço do litro da região dele | litros e valor, pelos números do Promotor |
| `a_pe` | nada | **sem custo**: mostra o km e diz "a pé: sem custo de deslocamento" (nunca zero) |
| `transporte_publico` | valor da passagem (R$ 0,01 a R$ 100,00) | **uma passagem por trecho** entre paradas consecutivas (3 PDVs são 2 passagens), com ou sem coordenada |
| `nao_se_aplica` | nada | **sem custo**, sem usar o padrão da Empresa e sem contar como pendência; o km da Rota continua aparecendo |

- **Onde o Admin cadastra:** na criação do Promotor (Cadastros > Usuários; os campos são opcionais e só aparecem para o Admin) ou depois em Agentes > Planejador de Rotas > O que o agente já sabe > **Transporte dos Promotores** (lista dos Promotores ativos, com Cadastrar e Editar). Se o transporte falhar ao salvar na criação, o usuário já existe e a tela diz onde completar.
- **Promotor sem transporte** (todos os atuais, no começo): usa o padrão da Empresa (`route_cost_settings`), se houver, e a análise diz "não cadastrado, usando o padrão da Empresa". Sem padrão, mostra o km e "transporte do Promotor não cadastrado". Regra confirmada pelo dono do produto em 24/12/2026. Para tirar um Promotor dessa reserva sem lhe dar custo, use "Não se aplica".
- **Resumo do período:** o combustível soma por grupo de (preço, consumo): quando todos usam o padrão, o resultado é o mesmo de antes. A passagem vem separada (`fare`: custo, pernas, Rotas). `withoutCost` e `costNotice` dizem quantos Promotores (não Rotas) ficaram sem custo, por falta de cadastro, por andarem a pé ou por estarem como "não se aplica". A resposta só traz totais: nenhum nome, id ou posição de Promotor (ADR 0007).
- **O que fica de fora:** a ida de casa ao primeiro PDV (não existe esse dado). Combustível e "a pé" dependem da distância: Rota sem km calculável (PDVs sem coordenada) fica sem custo. A passagem não depende de coordenada, então sai mesmo assim. A sugestão de ordem mais curta continua só em km: o número de pernas não muda, então a passagem também não.
- **Quem pode:** só `admin`; Admin terceiro, Supervisor, Diretoria e o próprio Promotor recebem 403. Promotor de outra Empresa, Admin e id inexistente respondem o mesmo 404. Promotor desativado ainda pode ter o transporte ajustado.

| Rota | O que faz |
|---|---|
| `GET /api/route-planner/promoters/transport` | `{ promoters: [{ id, name, regionName, transport \| null }], totals: { promoters, registered } }`, ativos, em ordem de nome. Sem km nem custo. |
| `GET /api/route-planner/promoters/:id/transport` | `{ promoter, transport \| null, updatedAt, updatedBy }` |
| `PUT /api/route-planner/promoters/:id/transport` | grava `{ mode, ... }`. Cada meio só aceita os campos dele: a pé com passagem, carro com passagem ou transporte público com combustível voltam 400 |

- **Banco:** `promoter_transport(company_id, user_id, mode, fuel_type, km_per_liter_tenths, fuel_price_cents, fare_cents, updated_by, updated_at)`, chave `(company_id, user_id)`, `FOREIGN KEY (user_id, company_id)` para `users` `ON DELETE CASCADE` (excluir o Promotor leva o transporte junto) e um `CHECK` que amarra os campos ao meio. Tabela nova na `0054`. A `0055` recria a tabela para abrir o `CHECK` de `mode` (o SQLite não altera `CHECK`) e copia as linhas; o código antigo lê `nao_se_aplica` como "não cadastrado", então as duas são compatíveis com o deploy automático. Rodam nos dois bancos.
- **Código:** `src/promoter-transport.ts` (tipos, validação, leitura e gravação), `src/route-planner-cost.ts` (custo por Rota e totais, puro), `src/route-planner-transport-routes.ts` (rotas), `src/promoter-transport-draft.ts` e `src/promoter-transport-fields.tsx` (formulário), `src/route-planner-transport-panel.tsx` (lista). Testes: `tests/promoter-transport*.test.ts`, `tests/route-planner-cost.test.ts`, `tests/route-planner-transport-*.test.ts` e os de análise e resumo.
