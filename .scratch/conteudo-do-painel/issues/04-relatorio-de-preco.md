# 04: Relatório de Preço contra o preço sugerido e o concorrente

**What to build:** Na área Conteúdo, uma nova aba **Preço** mostra ao Admin e ao Supervisor (nas Regiões dele) o preço que o Promotor pesquisou em cada PDV ao lado do preço sugerido cadastrado pela Empresa, com a diferença percentual e a situação (dentro da faixa de ±5%, acima, abaixo ou "sem preço sugerido"), e, quando o Promotor registrou o concorrente, o nome, o preço e a diferença contra o preço pesquisado. A visão agregada resume por Produto e por PDV quantos registros estão dentro e fora da faixa. É a única tela da área que mostra o preço sugerido, e ele continua invisível ao Promotor e à Diretoria.

**Blocked by:** conteudo-do-painel/01 (estrutura comum, filtros, paginação e escopo).

**Status:** implementado em 26/12/2026; falta o aceite do dono do produto e a conferência da tela no navegador

- [ ] A aba Preço aparece na área Conteúdo para Admin e Supervisor, e não para Diretoria nem Promotor.
- [ ] A lista de registros traz Produto, PDV, preço pesquisado, preço sugerido, diferença percentual, situação, data da Visita e, quando houver, concorrente, preço do concorrente e diferença contra o preço pesquisado.
- [ ] A faixa de ±5% usa a mesma regra da Nota de Execução Perfeita, comparando em centavos, sem segunda definição da conta; no limite de 5% exato o registro está dentro da faixa.
- [ ] Produto sem preço sugerido aparece como "sem preço sugerido" e fica fora da contagem dentro/fora da faixa.
- [ ] Concorrente registrado sem preço aparece só com o nome, sem diferença.
- [ ] Visão por Produto e por PDV: registros dentro e fora da faixa, com clique abrindo a lista de registros do recorte.
- [ ] Filtro por situação do preço (dentro, acima, abaixo, sem preço sugerido) e por Produto, além dos filtros comuns.
- [ ] O preço sugerido não aparece em nenhuma outra resposta da área nem no pacote do Promotor; a tela deixa claro que o preço sugerido é o cadastrado hoje e que o relatório não altera a Nota gravada.
- [ ] Visita anulada e em andamento nunca entram; Visitas incompletas entram por padrão e podem ser filtradas fora.
- [ ] Supervisor só recebe as Regiões dele; Admin da Empresa A nunca vê dado da Empresa B; nenhuma resposta traz coordenada; Diretoria e Promotor recebem 403.
- [ ] Testes cobrem o limite de 5%, Produto sem preço sugerido, concorrente com e sem preço, arredondamento em centavos, escopo do Supervisor, recorte vazio e a prova de que o preço sugerido não vaza para Promotor nem Diretoria.
- [ ] Os dados saem com as mesmas colunas e filtros da tela, prontos para exportação só para Admin e Supervisor (pendencias-e-paineis/08, dependência opcional e sem bloqueio).

## Notas da implementação

- A faixa continua definida só em `src/execution-score.ts`: a Nota e o relatório usam os mesmos limites em centavos (`priceToleranceBounds`).
- "Fora da faixa" soma acima e abaixo. "Sem preço sugerido" (vazio ou zero) não entra em nenhum dos dois.
- A diferença do concorrente é o preço dele contra o pesquisado: negativa quando o concorrente está mais barato.
- A visão por Produto conta registros, como diz este ticket. A spec fala em quantidade de PDVs dentro e fora; essa contagem não foi feita.
- Campos extras do formulário de Preço não entram no relatório.
