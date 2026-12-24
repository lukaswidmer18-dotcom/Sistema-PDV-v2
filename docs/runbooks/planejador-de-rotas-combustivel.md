# Planejador de Rotas: parâmetros de combustível

Primeira fatia do Planejador de Rotas (ticket 32; spec `.scratch/agentes-planejador-de-rotas/spec.md`; ficha `01-parametros-de-combustivel`). Migration `0053_route_cost_settings.sql`.

## O que o Admin faz

- No menu **Indicadores**, tela **Planejador**, o Admin cadastra o **preço do litro** (em reais, por exemplo `6,19`) e o **consumo médio** (km por litro, por exemplo `11,5`).
- Vale **um consumo só por Empresa**. Consumo por veículo ou por Promotor fica para quando existir cadastro de veículo.
- A tela mostra quem alterou e quando. Sem cadastro, avisa que o combustível não é calculado.
- **Só combustível.** Não há campo de salário, hora ou custo de pessoal (ADR 0007; tickets 02, 16 e 20).

## Quem pode

- Só o perfil `admin`. Admin terceiro, Supervisor, Diretoria e Promotor recebem 403 e não veem o item no menu.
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

`src/route-cost-settings.ts` (validação, conversão de texto, leitura e gravação), `src/route-planner-settings-routes.ts` (rotas), `src/route-planner-settings-panel.tsx` e `src/route-planner-screen.tsx` (tela). Testes: `tests/route-cost-settings.test.ts`, `tests/route-planner-settings-api.test.ts`, `tests/route-planner-settings-panel.test.ts`, `tests/admin-nav.test.ts`.

## Análise de uma Rota (ficha 02)

`GET /api/route-planner/routes/:routeId/analysis`, só `admin`. Lê e nunca grava. Devolve `totalKm`, `legs` (perna a perna na ordem da Revisão), `fuel` (`millilitres` e `costCents`, inteiros) ou `fuelNotice` quando a Empresa ainda não cadastrou preço e consumo, `missing` (PDVs sem coordenada, fora do cálculo), `partial`, `reason`, `source` (`estimativa`), `calculatedAt` e `revision` (`number`, `basis`: `entregue` ou `vigente`).

- A distância é linha reta vezes `ROUTE_CIRCUITY_FACTOR` (1,3), por trás da interface `DistanceProvider` (`src/route-planner-analysis.ts`). Todo km e custo aparece com a palavra "estimativa".
- Rota de outra Empresa, inexistente ou apagada responde o mesmo 404. Perfis que não são `admin` recebem 403.
- PDV sem coordenada não entra no cálculo. Se sobra menos de duas paradas com coordenada, a resposta vem sem número e com o motivo.
- Código: `src/route-planner-routes.ts`, `src/route-planner-analysis-view.tsx`, `src/route-planner-analysis-panel.tsx`. Testes: `tests/route-planner-analysis*.test.ts`.

