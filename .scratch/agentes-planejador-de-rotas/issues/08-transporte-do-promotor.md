# 08: Transporte, consumo e preço do litro por Promotor

**What to build:** Ao cadastrar um Promotor, o Admin informa como ele se desloca: carro, moto, a pé ou transporte público. Para carro e moto, informa também o consumo (km por litro), o tipo de combustível e o preço do litro da região dele. Para transporte público, o valor da passagem. A análise de Rota (ficha 02), o resumo do período (03) e a ordem mais curta (04) passam a usar o transporte de **cada Promotor** em vez do consumo único da Empresa, e a Empresa vê o custo de combustível e de passagem por Rota e por período. Spec: `agentes-planejador-de-rotas`, seção "Transporte do Promotor"; ticket 32, decisão 15.

**Blocked by:** 01 (entregue).

**Status:** ready-for-agent (entregue em 24/12/2026, aguardando PR)

**Decidido em 24/12/2026 (dono do produto)**

- Moto gasta combustível, como carro. A pé não calcula custo. Transporte público tem custo em dinheiro.
- Consumo, tipo de combustível e preço do litro são **por Promotor**, porque o preço varia por região.
- Transporte público: o Admin informa o valor da passagem do Promotor e a Rota conta **uma passagem por perna** entre PDVs. A Empresa vê esse custo, por Rota e por período, junto com o combustível. A ida de casa ao primeiro PDV continua fora da estimativa, e a tela diz isso.
- O custo por pessoa é visível só ao Admin, sem comparar nem ranquear Promotores (ADR 0007).

**Suposição a conferir (o dono do produto ainda não respondeu)**

- Promotor sem transporte cadastrado (todos os atuais, no começo) usa o padrão da Empresa (`route_cost_settings`, ficha 01) se existir; sem ele, mostra o km e "transporte do Promotor não cadastrado". Serve para o que já foi entregue não deixar de calcular de uma hora para outra. Se ele preferir outra regra, só esse critério muda.

**Critérios**

- [x] Migration nova (próximo número livre depois de `0053`), compatível com o código antigo: tabela nova ligada ao Promotor no banco operacional, uma linha por Promotor, com `company_id`, `user_id`, `mode` (`carro`, `moto`, `a_pe`, `transporte_publico`; `CHECK` fechado), `fuel_type`, `km_per_liter_tenths` (10 a 400), `fuel_price_cents` (1 a 5.000), `fare_cents` (valor da passagem, faixa a fixar), `updated_by`, `updated_at`. Roda nos dois bancos.
- [x] Validação por modo: carro e moto exigem consumo, combustível e preço; transporte público exige o valor da passagem; a pé não aceita nenhum dos dois.
- [x] O formulário de cadastro do Promotor pergunta o transporte; o Admin pode pular e completar depois; editar depois gera a trilha "Alterado por X em Y".
- [x] API só para `admin`, só da própria Empresa, filtrando por `company_id` da sessão; Promotor e os outros perfis não leem nem escrevem; o Promotor não vê o custo estimado dele.
- [x] Módulo puro de custo: `fuelCost` (ficha 02) segue igual; novo `fareCost(legs, fareCents)` (passagem × pernas, em centavos) e `routeCost(km, legs, transport)` que devolve `null` com motivo ("a pé: sem custo de deslocamento", "transporte do Promotor não cadastrado"), nunca zero.
- [x] A análise de Rota, o resumo do período e a sugestão de ordem usam o transporte do Promotor da Rota. Ordem mais curta com transporte público: o número de pernas não muda, então a passagem também não; a economia continua só em km.
- [x] No resumo por Região, soma os custos de cada Promotor com o transporte dele (combustível e passagem separados) e diz quantos Promotores ficaram sem custo e por quê.
- [x] Nenhuma tela, API nem resposta ordena ou compara Promotores por km ou custo (ADR 0007); teste que garante a ausência dessa ordenação.
- [x] A completude (ficha 03) passa a contar a fração de Promotores ativos com transporte cadastrado no lugar dos parâmetros de combustível da Empresa, e a lista "o que falta" diz quantos Promotores faltam.
- [x] A tela **Planejador > Configurações** deixa claro o que é padrão da Empresa e o que é do Promotor.
- [x] Atualizar `docs/runbooks/planejador-de-rotas-combustivel.md`.
- [x] Testes: cada modo (incluindo moto e a pé); Promotor sem cadastro; Promotor de outra Empresa responde "não encontrado"; faixa de valores; migration aplicada sobre dados existentes sem perder o padrão da Empresa; passagem por perna (3 PDVs = 2 passagens).

**Andamento (24/12/2026)**

- Entregue na branch `feat/planejador-transporte-do-promotor`, migration `0054_promoter_transport.sql` (tabela nova, compatível com o código antigo). Guia: `docs/runbooks/planejador-de-rotas-combustivel.md`, seção "Transporte do Promotor".
- Rotas novas: `GET /api/route-planner/promoters/transport`, `GET` e `PUT /api/route-planner/promoters/:id/transport` (só `admin`). A análise de Rota passou a devolver `transport`, `fuel`, `fare` e `costNotice` (no lugar de `fuelNotice`); o resumo, `fare`, `withoutCost` e `costNotice`.
- Cadastro do Promotor (Usuários) pergunta o transporte, opcional e só para o Admin; lista e edição em Planejador > Transporte dos Promotores.
- A tela Planejador > Configurações passou a se chamar "Padrão da Empresa (combustível)": é a reserva de quem não tem transporte cadastrado. **Suposição ainda sem resposta do dono do produto:** essa reserva.
- **Decisões de borda:** a passagem conta um trecho entre cada par de paradas consecutivas, com ou sem coordenada (ônibus não depende dela), então fica certa mesmo quando o km é parcial ou nem existe (revisão de código de 24/12/2026); Rota sem paradas não tem passagem; Rota de uma parada só tem custo 0 de verdade (0 pernas), diferente de "sem custo"; o combustível do resumo soma por grupo de (preço, consumo) e arredonda uma vez por grupo; a lista de Promotores traz no máximo 1.000; consumo e preço usam a mesma faixa da Empresa e a passagem vai de R$ 0,01 a R$ 100,00; combustíveis aceitos: gasolina, etanol e diesel; a chave estrangeira para `users` tem `ON DELETE CASCADE`, para o transporte sumir junto com o Promotor excluído.
