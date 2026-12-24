# 08: Transporte, consumo e preço do litro por Promotor

**What to build:** Ao cadastrar um Promotor, o Admin informa como ele se desloca: carro, moto, a pé ou transporte público. Para carro e moto, informa também o consumo (km por litro), o tipo de combustível e o preço do litro da região dele. Para transporte público, o valor da passagem. A análise de Rota (ficha 02), o resumo do período (03) e a ordem mais curta (04) passam a usar o transporte de **cada Promotor** em vez do consumo único da Empresa. Spec: `agentes-planejador-de-rotas`, seção "Transporte do Promotor"; ticket 32, decisão 15.

**Blocked by:** 01 (entregue).

**Status:** needs-info (duas perguntas abertas, abaixo; o resto pode começar)

**Perguntas abertas para o dono do produto**

1. **Transporte público: o que o Admin informa e como a Rota o consome?** Opção A: valor da passagem, e a Rota conta uma passagem por perna entre PDVs. Opção B: gasto médio por dia de Rota, somado uma vez por Rota. A estimativa não tem a ida de casa ao primeiro PDV; isso precisa ficar dito na tela.
2. **Promotor sem transporte cadastrado (todos os atuais, no começo):** usa o padrão da Empresa (`route_cost_settings`, ficha 01) se existir, ou mostra só o km e "transporte do Promotor não cadastrado"? A proposta é usar o padrão, para o que já foi entregue não deixar de calcular de uma hora para outra.

**Critérios**

- [ ] Migration nova (próximo número livre depois de `0053`), compatível com o código antigo: tabela nova ligada ao Promotor no banco operacional, uma linha por Promotor, com `company_id`, `user_id`, `mode` (`carro`, `moto`, `a_pe`, `transporte_publico`; `CHECK` fechado), `fuel_type`, `km_per_liter_tenths` (10 a 400), `fuel_price_cents` (1 a 5.000), `fare_cents` (valor da passagem, faixa a fixar), `updated_by`, `updated_at`. Roda nos dois bancos.
- [ ] Validação por modo: carro e moto exigem consumo e preço; transporte público exige o valor da pergunta 1; a pé não aceita nenhum dos dois.
- [ ] O formulário de cadastro do Promotor pergunta o transporte; o Admin pode pular e completar depois; editar depois gera a trilha "Alterado por X em Y".
- [ ] API só para `admin`, só da própria Empresa, filtrando por `company_id` da sessão; Promotor e os outros perfis não leem nem escrevem; o Promotor não vê o custo estimado dele.
- [ ] Módulo puro de custo: `fuelCost` (ficha 02) segue igual; novo cálculo da passagem e `routeCost(km, legs, transport)` que devolve `null` com motivo ("a pé: sem custo de deslocamento", "transporte do Promotor não cadastrado"), nunca zero.
- [ ] A análise de Rota, o resumo do período e a sugestão de ordem usam o transporte do Promotor da Rota; no resumo por Região, soma os custos de cada Promotor com o transporte dele e diz quantos Promotores ficaram sem custo e por quê.
- [ ] Nenhuma tela, API nem resposta ordena ou compara Promotores por km ou custo (ADR 0007); teste que garante a ausência de ordenação por custo ou km entre Promotores.
- [ ] A completude (ficha 03) passa a contar a fração de Promotores ativos com transporte cadastrado no lugar dos parâmetros de combustível da Empresa, e a lista "o que falta" diz quantos Promotores faltam.
- [ ] A tela **Planejador > Configurações** deixa claro o que é padrão da Empresa e o que é do Promotor (conforme a pergunta 2).
- [ ] Atualizar `docs/runbooks/planejador-de-rotas-combustivel.md` e o item do ticket 16 (jurídico) sobre custo por pessoa.
- [ ] Testes: cada modo (incluindo moto e a pé); Promotor sem cadastro; Promotor de outra Empresa responde "não encontrado"; faixa de valores; migration aplicada sobre dados existentes sem perder o padrão da Empresa.
