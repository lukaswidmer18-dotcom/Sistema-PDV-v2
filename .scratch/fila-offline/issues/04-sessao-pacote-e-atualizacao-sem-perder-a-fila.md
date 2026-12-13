# 04: Sessão vencida, pacote vencido e atualização do PWA sem perder a fila

**What to build:** Os três jeitos de a fila se perder sem aviso passam a ser tratados. (1) Sessão vencida: o app continua registrando, pausa o envio, pede a senha só para enviar e nunca guarda token na fila; "Sair" mostra quantos registros estão pendentes e não os descarta. (2) Pacote vencido: a Jornada e a Visita em andamento seguem; só iniciar outra Jornada exige conexão, e o app mostra a idade do pacote ("Rota de dd/mm às hh:mm"). (3) Atualização do app: os registros têm versão do formato, o servidor aceita o formato antigo por 30 dias, o app novo migra a fila antes de usar e só recarrega com a fila vazia ou com confirmação do Promotor; o servidor devolve a versão mínima em toda resposta, e o app abaixo dela não inicia Visita nova mas continua enviando. Quem vê o efeito: o Promotor atualiza o app com itens pendentes e depois de entrar de novo encontra a fila intacta.

**Blocked by:** 02 (Envio FIFO idempotente, com recusa que não trava a fila)

**Status:** ready-for-agent

- [ ] Com a sessão vencida ou o servidor devolvendo 401, o envio pausa, o app pede a senha de novo e mostra "seus dados foram guardados"; nada é apagado e nenhum token entra na fila.
- [ ] "Sair" mostra a quantidade de registros pendentes e a confirmação; sair nunca apaga a fila e a mesma pessoa que entrar depois a encontra.
- [ ] Um usuário diferente que entra no mesmo aparelho não vê nem envia a fila do anterior; a fila fica presa ao usuário e ao Aparelho.
- [ ] O pacote mostra a data e a hora em que foi baixado; pacote vencido bloqueia só iniciar uma nova Jornada sem conexão, e Jornada e Visita em andamento continuam funcionando.
- [ ] Iniciar nova Jornada com pendência do dia anterior avisa quantos itens há e tenta enviá-los primeiro, sem bloquear.
- [ ] O app carrega a versão do formato nos registros; o servidor aceita o formato anterior por 30 dias e recusa o mais antigo com motivo claro, e o app novo converte a fila local antes de usá-la.
- [ ] O app novo só recarrega com a fila vazia ou com confirmação explícita do Promotor, e uma atualização de service worker nunca descarta fila.
- [ ] O servidor devolve a versão mínima do app em toda resposta; abaixo dela o app não inicia Visita nova, mostra o que fazer e continua enviando a fila.
- [ ] No iPhone o app informa, uma vez, que o envio só acontece com o app aberto.
- [ ] Teste de contrato que bloqueia PR e promoção: a fila não perde item em atualização do app, sessão vencida ou recusa do servidor (ticket 26).
- [ ] Testes de lógica pura da migração do formato antigo para o novo e da decisão "pode iniciar Jornada com este pacote"; testes pela API da versão mínima e da aceitação do formato anterior por 30 dias.
