# 03: Bloqueio por tentativas, Turnstile a partir da 3ª tentativa e limite por IP no login

**What to build:** o login do app e do painel (e do Master) resiste a tentativa em massa: 5 senhas erradas em 15 minutos bloqueiam a conta por 15 minutos e ela destrava sozinha; a partir da 3ª tentativa errada o login pede o desafio Turnstile; há limite de tentativas por IP. A mensagem é a mesma para usuário inexistente, senha errada e conta bloqueada. Redefinir a senha pelo Admin destrava a conta na hora. Demonstrável errando a senha de um usuário de teste.

**Blocked by:** None (can start immediately). A regra de limite por IP da zona Cloudflare só pode ser ligada com a conta e o domínio do Grupo (ticket 18, decisões em .scratch/v2/issues); o contador por usuário e o Turnstile não esperam por isso.

**Status:** ready-for-agent

- [ ] Um contador por usuário digitado, existente ou não, no banco de controle conta erros numa janela de 15 minutos; o 5º erro bloqueia por 15 minutos e o bloqueio expira sozinho.
- [ ] A resposta de usuário inexistente, senha errada e conta bloqueada é a mesma mensagem genérica, sem diferença de formato.
- [ ] A partir da 3ª tentativa errada na janela, o login só prossegue com Turnstile válido; sem ele, recusa com a indicação de que o desafio é necessário. O app e o painel exibem o widget quando solicitado.
- [ ] Login correto zera o contador; Turnstile indisponível não derruba o login de quem ainda não errou 3 vezes.
- [ ] Redefinir a senha pelo Admin e desativar o usuário derrubam as sessões; redefinir também destrava a conta bloqueada.
- [ ] Existe limite por IP no login por binding de Rate Limiting do Worker, e o roteiro registra como ligar a regra equivalente na zona depois do ticket 18.
- [ ] O mesmo mecanismo vale para o login do Master.
- [ ] Uma limpeza diária remove contadores antigos, reaproveitando as rotinas agendadas existentes.
- [ ] Testes de API cobrem: 5 erros bloqueiam, desbloqueio pelo tempo, desbloqueio por redefinição, Turnstile exigido na 3ª, resposta idêntica para usuário inexistente, login correto zera.
