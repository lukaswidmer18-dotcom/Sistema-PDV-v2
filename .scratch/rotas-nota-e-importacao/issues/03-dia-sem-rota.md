# 03: Dia sem Rota por Promotor ou Região

**What to build:** O Admin marca Dia sem Rota para um Promotor, por período, ou para uma Região inteira (feriado local), de hoje em diante. Nessas datas a Repetição não cria Rota, a Rota já criada fica sem entradas e a Cobertura não tem denominador. Spec: `rotas-nota-e-importacao`, seção "Dia sem Rota".

**Blocked by:** 01 (Edição de Rota com Revisão e Cobertura pela revisão entregue)

**Status:** implementado e mergeado em `main` pelos PRs #48 e #49 (16/12/2026); falta a conferência em navegador logado e em aparelho (ticket 17)

- [x] O Admin marca e remove Dia sem Rota para um Promotor (período de datas) ou para uma Região inteira, com motivo opcional; a marca registra quem e quando.
- [x] Só se marca de hoje em diante, no dia local da Região; dia fechado é recusado com explicação.
- [x] Antes de gravar, o Admin vê a lista das Rotas já criadas naquelas datas que ficariam sem entradas e confirma; sem confirmação, nada grava. Cada Rota afetada ganha uma revisão (origem: Dia sem Rota).
- [x] A Repetição não cria Rota em Dia sem Rota; se o Admin remover a marca, as Rotas de amanhã em diante voltam a ser geradas pela Repetição.
- [x] O Admin pode montar uma Rota à mão num Dia sem Rota; ela vira exceção da Repetição e não é esvaziada de novo sozinha.
- [x] Dia sem Rota não entra na Cobertura (sem denominador), nem a favor nem contra; Promotor sem Rota fechada no período segue "Sem posição" no Ranking, como já decidido.
- [x] O Promotor abre a Jornada normalmente no dia; uma Visita feita nesse dia é "fora da rota" e nasce "a revisar".
- [x] O Admin vê no calendário de Rotas os Dias sem Rota (do Promotor e da Região) distintos de dia com Rota vazia por outro motivo.
- [x] Só o Admin marca; Supervisor lê as marcas da Região dele; Promotor e Diretoria não veem; Admin de outra Empresa recebe "não encontrado".
- [x] Testes pela API cobrem marca por Promotor e por Região, dia fechado, lista de confirmação, Rota já criada, Rota manual, Cobertura sem denominador e a Repetição pulando a data.

## Andamento (16/12/2026)

- **Entregue** (branch `feat/dia-sem-rota`, migration 0045): marca por Promotor ou por Região, por período (até 92 dias), de hoje em diante no dia local da Região, com motivo opcional e quem e quando; pré-visualização das Rotas que ficam sem entradas e confirmação obrigatória (`confirm: true`); revisão de origem `day_off`; a Repetição não cria nem refaz Rota nas datas marcadas; remover a marca vale de hoje em diante e a Repetição refaz as Rotas de amanhã em diante; Cobertura sem denominador para a Rota cuja última revisão é `day_off`; Visita no dia continua "fora da rota" e "a revisar"; tela com formulário, "O que muda", marcas em vigor e etiqueta no calendário de Rotas. Guia: `docs/runbooks/dia-sem-rota.md`.
- **Verificação:** testes pela API (`tests/route-day-off-api.test.ts`) e de regras puras (`tests/route-day-off-domain.test.ts`); a Cobertura e a Repetição foram quebradas de propósito para conferir que os testes falham. A tela não foi aberta em navegador real; a migration 0045 não foi aplicada na homologação.
- **Decisões que tomei e o dono do produto deve confirmar:**
  1. A marca esvazia também a Rota que o Admin tinha editado à mão (exceção), desde que o Admin confirme a lista. Ao remover a marca, essa Rota continua exceção (vazia); "Voltar à repetição" a devolve à grade.
  2. Cobertura: vale a **última revisão** da Rota. Se for `day_off`, sem denominador, mesmo com lista já entregue ao Promotor; se o Admin montar a Rota depois, ela conta normalmente.
  3. Remover a marca vale de hoje em diante; o passado continua marcado. A Rota de hoje esvaziada não volta (a Repetição nunca toca em hoje).
  4. Limites: período de até 92 dias, marca até um ano à frente, até 200 Rotas esvaziadas por marca, motivo de até 200 caracteres.
  5. Marca de Região vale para quem está na Região na hora de gerar. Ao remover, até 20 Promotores são refeitos na hora; o resto fica para a rotina diária.
- **Fica de fora:** estado "Dia sem Rota" próprio no pacote offline e no app do Promotor (hoje ele vê "Sem Rota hoje" ou uma Rota sem PDVs); tela do Supervisor para as marcas (a API já lê); a lista "Promotores sem Rota amanhã" (spec `pendencias-e-paineis`); marcar por planilha.
