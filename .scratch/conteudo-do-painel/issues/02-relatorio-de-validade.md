# 02: Relatório de Validade

**What to build:** Na área Conteúdo, uma nova aba **Validade** mostra ao Admin e ao Supervisor (nas Regiões dele) o que o Promotor registrou como data de vencimento: o que já está vencido, o que vence em até 30 dias e o que vence depois, por Produto, por PDV e em lista de registros. A situação de cada registro é calculada contra o dia de hoje no fuso da Região do PDV, para o "vencido" mudar sozinho à meia-noite local. O recorte de período filtra a data da Visita em que o registro foi colhido, e cada registro mostra essa data e leva ao detalhe da Visita.

**Blocked by:** conteudo-do-painel/01 (estrutura comum, filtros, paginação e escopo).

**Status:** ready-for-agent

- [ ] A aba Validade aparece na área Conteúdo para Admin e Supervisor, e não para Diretoria nem Promotor.
- [ ] Visão por Produto: quantidade vencida, quantidade a vencer em até 30 dias e número de PDVs afetados.
- [ ] Visão por PDV: os mesmos números por PDV, e lista de registros com Produto, PDV, data de vencimento, quantidade, situação e data da Visita.
- [ ] Filtro de situação de vencimento (vencido, vence em até 30 dias, vence depois) além dos filtros comuns e do filtro de Produto.
- [ ] A situação usa o dia de hoje no fuso da Região do PDV: registro que vence hoje não é "vencido"; vence amanhã conta como "até 30 dias"; o dia 30 conta e o dia 31 não.
- [ ] A janela de 30 dias é a mesma constante que a Nota de Execução Perfeita usa no Pilar de Validade, sem segunda definição.
- [ ] Os campos extras de Validade configurados pela Empresa aparecem como colunas adicionais na lista de registros, quando existirem.
- [ ] Visita anulada e em andamento nunca entram; Visitas incompletas entram por padrão e podem ser filtradas fora.
- [ ] Clicar numa linha agregada abre a lista de registros do recorte; cada registro tem link para o detalhe da Visita.
- [ ] Supervisor só recebe registros das Regiões dele; Admin da Empresa A nunca vê registro da Empresa B; nenhuma resposta traz coordenada.
- [ ] Testes cobrem a fronteira de vencimento (hoje, 30 e 31 dias), o fuso da Região mudando o dia de hoje, a paginação, o recorte vazio e a recusa de Diretoria e Promotor.
- [ ] Os dados saem com as mesmas colunas e filtros da tela, prontos para exportação (pendencias-e-paineis/08, dependência opcional e sem bloqueio).
