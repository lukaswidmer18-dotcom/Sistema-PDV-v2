# 03: Dia sem Rota por Promotor ou Região

**What to build:** O Admin marca Dia sem Rota para um Promotor, por período, ou para uma Região inteira (feriado local), de hoje em diante. Nessas datas a Repetição não cria Rota, a Rota já criada fica sem entradas e a Cobertura não tem denominador. Spec: `rotas-nota-e-importacao`, seção "Dia sem Rota".

**Blocked by:** 01 (Edição de Rota com Revisão e Cobertura pela revisão entregue)

**Status:** ready-for-agent

- [ ] O Admin marca e remove Dia sem Rota para um Promotor (período de datas) ou para uma Região inteira, com motivo opcional; a marca registra quem e quando.
- [ ] Só se marca de hoje em diante, no dia local da Região; dia fechado é recusado com explicação.
- [ ] Antes de gravar, o Admin vê a lista das Rotas já criadas naquelas datas que ficariam sem entradas e confirma; sem confirmação, nada grava. Cada Rota afetada ganha uma revisão (origem: Dia sem Rota).
- [ ] A Repetição não cria Rota em Dia sem Rota; se o Admin remover a marca, as Rotas de amanhã em diante voltam a ser geradas pela Repetição.
- [ ] O Admin pode montar uma Rota à mão num Dia sem Rota; ela vira exceção da Repetição e não é esvaziada de novo sozinha.
- [ ] Dia sem Rota não entra na Cobertura (sem denominador), nem a favor nem contra; Promotor sem Rota fechada no período segue "Sem posição" no Ranking, como já decidido.
- [ ] O Promotor abre a Jornada normalmente no dia; uma Visita feita nesse dia é "fora da rota" e nasce "a revisar".
- [ ] O Admin vê no calendário de Rotas os Dias sem Rota (do Promotor e da Região) distintos de dia com Rota vazia por outro motivo.
- [ ] Só o Admin marca; Supervisor lê as marcas da Região dele; Promotor e Diretoria não veem; Admin de outra Empresa recebe "não encontrado".
- [ ] Testes pela API cobrem marca por Promotor e por Região, dia fechado, lista de confirmação, Rota já criada, Rota manual, Cobertura sem denominador e a Repetição pulando a data.
