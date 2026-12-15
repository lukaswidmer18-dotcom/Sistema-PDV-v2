# 10: Apagar Rota

**What to build:** O Admin apaga uma Rota de hoje ou de dia futuro, com motivo, depois de ver o que muda. Hoje ele só consegue retirar os PDVs um a um. Pedido do dono do produto em 15/12/2026; decidido que vale também para a Rota de hoje que já tem Visita. Spec: `rotas-nota-e-importacao`, seção "Revisão da Rota".

**Blocked by:** 01 (Edição de Rota com Revisão e Cobertura pela revisão entregue)

**Status:** ready-for-agent

- [ ] Só o Admin apaga; Supervisor e Promotor recebem 403 e Admin de outra Empresa recebe "não encontrado".
- [ ] Só Rota de hoje ou futura, no dia local da Região; Rota de dia fechado é recusada com explicação e continua travada.
- [ ] Antes de apagar, o Admin vê o que muda (PDVs da Rota, Visitas já feitas ou em andamento nela, Cobertura afetada) e confirma com um motivo; sem confirmação nada muda.
- [ ] Apagar não destrói histórico: a Rota some do dia e das listas, mas fica uma revisão final (origem: Rota apagada) com quem apagou, quando, o motivo e a lista de PDVs que ela tinha. Visitas e Notas nunca são apagadas.
- [ ] Visita que já começou num PDV da Rota apagada continua "na rota", julgada pela revisão do início (regra do ticket 13, item 6). Visita iniciada depois da exclusão nesse PDV é "fora da rota" e nasce "a revisar".
- [ ] Rota apagada deixa de contar na Cobertura (sem entradas, sem denominador), nem a favor nem contra. O aparelho que ainda tem o pacote antigo é julgado pela versão que recebeu, como já vale para qualquer edição.
- [ ] A Rota apagada de um dia gerado pela Repetição não é recriada sozinha; vira exceção, como a Rota editada à mão. O Admin pode criar outra Rota para a mesma data ou usar "voltar à repetição".
- [ ] O Promotor não vê a Rota apagada no app depois da próxima sincronização e, se a Rota de hoje some com ele no meio do dia, o app avisa em texto neutro sem sinalizar suspeita.
- [ ] A trilha aparece no histórico de revisões da Rota; o Supervisor lê, sem poder apagar.
- [ ] Testes pela API cobrem Admin, Supervisor, Promotor e outra Empresa, dia fechado, Rota de hoje com e sem Visita, Cobertura, Visita já iniciada, Repetição não recriando a Rota e a trilha da exclusão.

## Decisões para o dono do produto confirmar

- Apagar a Rota de hoje com Visita é permitido (decisão de 15/12/2026), mas a Visita já feita continua valendo; só o que vem depois muda.
- Apagar é "esconder com trilha", nunca remover linha do banco.
