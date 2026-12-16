# 10: Apagar Rota

**What to build:** O Admin apaga uma Rota de hoje ou de dia futuro, com motivo, depois de ver o que muda. Hoje ele só consegue retirar os PDVs um a um. Pedido do dono do produto em 15/12/2026; decidido que vale também para a Rota de hoje que já tem Visita. Spec: `rotas-nota-e-importacao`, seção "Revisão da Rota".

**Blocked by:** 01 (Edição de Rota com Revisão e Cobertura pela revisão entregue)

**Status:** ready-for-agent

- [x] Só o Admin apaga; Supervisor e Promotor recebem 403 e Admin de outra Empresa recebe "não encontrado".
- [x] Só Rota de hoje ou futura, no dia local da Região; Rota de dia fechado é recusada com explicação e continua travada.
- [x] Antes de apagar, o Admin vê o que muda (PDVs da Rota, Visitas já feitas ou em andamento nela, Cobertura afetada) e confirma com um motivo; sem confirmação nada muda.
- [x] Apagar não destrói histórico: a Rota some do dia e das listas, mas fica uma revisão final (origem: Rota apagada) com quem apagou, quando, o motivo e a lista de PDVs que ela tinha. Visitas e Notas nunca são apagadas.
- [x] Visita que já começou num PDV da Rota apagada continua "na rota", julgada pela revisão do início (regra do ticket 13, item 6). Visita iniciada depois da exclusão nesse PDV é "fora da rota" e nasce "a revisar".
- [x] Rota apagada deixa de contar na Cobertura (sem entradas, sem denominador), nem a favor nem contra. O aparelho que ainda tem o pacote antigo é julgado pela versão que recebeu, como já vale para qualquer edição.
- [ ] A Rota apagada de um dia gerado pela Repetição não é recriada sozinha; vira exceção, como a Rota editada à mão. O Admin pode criar outra Rota para a mesma data ou usar "voltar à repetição".
- [x] O Promotor não vê a Rota apagada no app depois da próxima sincronização e, se a Rota de hoje some com ele no meio do dia, o app avisa em texto neutro sem sinalizar suspeita.
- [x] A trilha aparece no histórico de revisões da Rota; o Supervisor lê, sem poder apagar.
- [x] Testes pela API cobrem (menos a Repetição, que não existe) Admin, Supervisor, Promotor e outra Empresa, dia fechado, Rota de hoje com e sem Visita, Cobertura, Visita já iniciada, Repetição não recriando a Rota e a trilha da exclusão.

## Andamento (16/12/2026)

- **Entregue** (branch `feat/apagar-rota`, migration 0043): `GET /api/routes/:id/deletion-impact`, `DELETE /api/routes/:id`, botão e janela "Apagar" na tela de Rotas, revisão final "Rota apagada" com o motivo, Cobertura sem a Rota apagada, aviso neutro no app do Promotor. Guia: `docs/runbooks/revisao-da-rota.md`.
- **Fica aberto:** o critério da Repetição ("a Rota apagada de um dia gerado pela Repetição não é recriada sozinha"). A Repetição (ticket 02) ainda não foi construída; quando for, deve tratar `routes.deleted_at` como exceção. O resto do critério (criar outra Rota para a mesma data) está feito: a mesma linha volta, com a trilha. "Voltar à repetição" também depende do ticket 02.
- Decisões que tomei e o dono do produto deve confirmar: (a) a Visita iniciada depois da exclusão é "fora da rota" mesmo que o app ainda tenha o pacote antigo (segue o critério 5, e vale mais que "julgado pela versão que recebeu", que só vale para a Cobertura de edição); (b) o aviso do app usa só a data e some com a próxima sincronização sem a Rota apagada; (c) a Rota apagada some também de `/api/routes` porque todas as paradas ficam retiradas; (d) não há botão "restaurar": para trazer a Rota de volta o Admin cria outra para a mesma data.
- Não verificado: a janela Apagar e o aviso no app em navegador real; a migration 0043 na homologação.

## Decisões para o dono do produto confirmar

- Apagar a Rota de hoje com Visita é permitido (decisão de 15/12/2026), mas a Visita já feita continua valendo; só o que vem depois muda.
- Apagar é "esconder com trilha", nunca remover linha do banco.
