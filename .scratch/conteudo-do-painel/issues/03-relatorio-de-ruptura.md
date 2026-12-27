# 03: Relatório de Ruptura

**What to build:** Na área Conteúdo, uma nova aba **Ruptura** mostra ao Admin e ao Supervisor (nas Regiões dele) quais Produtos o Promotor listou como em ruptura, por Produto, por PDV e por Região, e a proporção de Visitas completas com Ruptura. A proporção separa três grupos que somam 100%: Visitas com ao menos uma Ruptura, Visitas marcadas "Todos disponíveis" e Visitas sem registro nenhum de disponibilidade (que a Nota trata como zero). A lista de registros traz a observação de texto que o Promotor deixou e leva ao detalhe da Visita. Não há quantidades: "em ruptura" é o Produto listado.

**Blocked by:** conteudo-do-painel/01 (estrutura comum, filtros, paginação e escopo).

**Status:** implementado em 26/12/2026; falta o aceite do dono do produto e a conferência da tela no navegador (visões, proporção, clique nas linhas, troca de aba).

**Como ficou:**

- A lista de registros tem uma linha por Visita, com os Produtos juntos. Cada texto de observação aparece uma vez; quando não vale para todos os Produtos da Visita, diz a quais pertence.
- O filtro de Produto não muda a proporção, para os três grupos somarem 100%.
- Campos extras de Ruptura configurados pela Empresa não saem no relatório.
- A linha "Sem Região" da visão por Região não abre a lista: não há filtro "sem Região".

- [ ] A aba Ruptura aparece na área Conteúdo para Admin e Supervisor, e não para Diretoria nem Promotor.
- [ ] Visão por Produto: número de Visitas e de PDVs em que o Produto foi listado em ruptura, ordenável.
- [ ] Visões por PDV e por Região, e lista de registros com Produto, PDV, Região, data da Visita e observação.
- [ ] A proporção mostra, entre as Visitas completas do recorte, a parcela com Ruptura, a parcela "Todos disponíveis" e a parcela sem registro, somando 100%.
- [ ] Nenhuma tela ou resposta traz quantidade de gôndola, depósito ou troca.
- [ ] A observação de texto aparece na lista de registros, mostrada uma vez por Visita mesmo que o banco a guarde em cada linha de Ruptura.
- [ ] Visita anulada e em andamento nunca entram; o padrão considera as Visitas completas para a proporção, e a lista de registros pode incluir as incompletas por filtro.
- [ ] Clicar numa linha agregada abre a lista de registros; cada registro tem link para o detalhe da Visita.
- [ ] Filtro por Produto além dos filtros comuns.
- [ ] Supervisor só recebe as Regiões dele; Admin da Empresa A nunca vê dado da Empresa B; nenhuma resposta traz coordenada.
- [ ] Testes cobrem a soma de 100% das três parcelas, Visita "Todos disponíveis" com e sem Ruptura registrada, Visita sem nenhum registro, escopo do Supervisor, recorte vazio e a recusa de Diretoria e Promotor.
- [ ] Os dados saem com as mesmas colunas e filtros da tela, incluindo a observação, prontos para exportação (pendencias-e-paineis/08, dependência opcional e sem bloqueio).
