# 01: Parâmetros de combustível por Empresa

**What to build:** O Admin cadastra o preço do litro e o consumo médio (km por litro) da Empresa, um consumo só por Empresa. Sem esses parâmetros o Planejador mostra km e avisa que o combustível não foi calculado. É a base do custo das fatias seguintes e a primeira entrega do Planejador de Rotas. Spec: `agentes-planejador-de-rotas`, seções "Parâmetros de combustível" e "Quem usa"; ticket 32, decisão 10.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [x] Migration nova (próximo número livre depois de `0052`), compatível com o código antigo: tabela `route_cost_settings` no banco operacional, uma linha por Empresa (`company_id`, `fuel_price_cents` de 1 a 5.000, `km_per_liter_tenths` de 10 a 400, `updated_by`, `updated_at`). Roda nos dois bancos.
- [x] `GET /api/route-planner/settings` devolve os parâmetros da Empresa (ou "não cadastrado"); `PUT` grava com validação de faixa e registra quem e quando.
- [x] Só o perfil `admin` lê e grava. Supervisor, Diretoria, Promotor, Promotor terceiro e `admin_terceiro` recebem recusa clara. Não depende de chave do Master.
- [x] Toda leitura e gravação filtra por `company_id`; Admin de uma Empresa nunca vê nem altera parâmetros de outra.
- [x] Tela de cadastro dos dois campos no painel do Admin, com tokens `--pdv-*`, mensagens em português e a trilha "alterado por X em Y".
- [x] Sem campo de salário, hora ou custo de pessoal (ADR 0007; tickets 02, 16 e 20).
- [x] Testes pela API: faixas válidas e inválidas, cada perfil, isolamento entre Empresas, segunda gravação atualiza e guarda o autor.

## Andamento (23/12/2026)

- **Entregue** (branch `feat/planejador-parametros-de-combustivel`, migration `0053_route_cost_settings.sql`): tabela `route_cost_settings`, `GET` e `PUT /api/route-planner/settings` (só `admin`, sem chave do Master), tela **Planejador** no menu Indicadores (só para o `admin`) com preço do litro e consumo médio no formato brasileiro, e a trilha "Alterado por X em Y". Guia: `docs/runbooks/planejador-de-rotas-combustivel.md`.
- Feito com TDD: testes vermelhos primeiro (validação, API, painel, menu), depois o código.
- **Não testado num navegador:** a tela foi verificada por teste de renderização e typecheck, não aberta no painel.
