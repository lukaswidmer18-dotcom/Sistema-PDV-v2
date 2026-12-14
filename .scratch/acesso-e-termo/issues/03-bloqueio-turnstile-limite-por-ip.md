# 03: Bloqueio por tentativas, Turnstile a partir da 3ª tentativa e limite por IP no login

**What to build:** o login do app e do painel (e do Master) resiste a tentativa em massa: 5 senhas erradas em 15 minutos bloqueiam a conta por 15 minutos e ela destrava sozinha; a partir da 3ª tentativa errada o login pede o desafio Turnstile; há limite de tentativas por IP. A mensagem é a mesma para usuário inexistente, senha errada e conta bloqueada. Redefinir a senha pelo Admin destrava a conta na hora. Demonstrável errando a senha de um usuário de teste.

**Blocked by:** None (can start immediately). A regra de limite por IP da zona Cloudflare só pode ser ligada com a conta e o domínio do Grupo (ticket 18, decisões em .scratch/v2/issues); o contador por usuário e o Turnstile não esperam por isso.

**Status:** implementado em 14/12/2026; falta o aceite do dono do produto, a conferência na homologação (widget com a chave real e o binding Rate Limiting no deploy), a criação do widget e do segredo de produção e o primeiro run no CI

- [x] Um contador por usuário digitado, existente ou não, no banco de controle conta erros numa janela de 15 minutos; o 5º erro bloqueia por 15 minutos e o bloqueio expira sozinho.
- [x] A resposta de usuário inexistente, senha errada e conta bloqueada é a mesma mensagem genérica, sem diferença de formato.
- [x] A partir da 3ª tentativa errada na janela, o login só prossegue com Turnstile válido; sem ele, recusa com a indicação de que o desafio é necessário. O app e o painel exibem o widget quando solicitado.
- [x] Login correto zera o contador; Turnstile indisponível não derruba o login de quem ainda não errou 3 vezes.
- [x] Redefinir a senha pelo Admin e desativar o usuário derrubam as sessões; redefinir também destrava a conta bloqueada.
- [x] Existe limite por IP no login por binding de Rate Limiting do Worker, e o roteiro registra como ligar a regra equivalente na zona depois do ticket 18.
- [x] O mesmo mecanismo vale para o login do Master.
- [x] Uma limpeza diária remove contadores antigos, reaproveitando as rotinas agendadas existentes.
- [x] Testes de API cobrem: 5 erros bloqueiam, desbloqueio pelo tempo, desbloqueio por redefinição, Turnstile exigido na 3ª, resposta idêntica para usuário inexistente, login correto zera.

## Andamento

- Migration `0036_login_attempts.sql` (banco de controle; só o hash de "escopo:nome"). Contador atômico em `src/login-throttle.ts`, decisão do login em `src/login-guard.ts`, helpers da tela em `src/login-challenge-flow.ts`, widget em `src/login-challenge.tsx`. Ligado ao login das pessoas, ao segundo passo (`/login/mfa`) e ao login do Master em `src/index.ts`. Roteiro e configuração em `docs/runbooks/bloqueio-de-login.md`.
- Testes: `tests/login-throttle-api.test.ts` (Worker real: 5 erros bloqueiam, expira pelo tempo, janela de 15 min, Turnstile na 4ª tentativa e conferência de ação, host e IP, Turnstile fora do ar, sequência idêntica para nome inexistente, redefinição destrava, desativar derruba sessão, código do autenticador errado conta, limite por IP, Master, limpeza diária), `tests/login-throttle.test.ts` (regras, guarda, helpers) e o contrato de login (`c-login-e-sessao`), que deixou de ser pendente.
- Conferido no navegador local (`cf dev`, dados fictícios, chave de teste da Cloudflare): o widget aparece só depois do pedido do servidor, o botão espera o widget e o pedido seguinte leva o token; conta bloqueada recusa com a mesma mensagem; o bloqueio vencido deixa entrar e zera o contador; nome inexistente recebe a mesma recusa; o Master pede a verificação na própria tela. A chave de teste da Cloudflare não devolve a ação e o host do Primor, então a aceitação do token em si ficou nos testes de API, com a resposta do Turnstile simulada. O `cf dev` aceitou a migration e o binding `LOGIN_RATE_LIMIT`.
- **Decisões tomadas, a confirmar:**
  - Código do autenticador errado conta no mesmo bloqueio. Sem isso, trocar de desafio renovava as 5 tentativas e o TOTP ficava sem limite.
  - Turnstile indisponível, ou sem configuração no ambiente, **recusa quem já errou 3 vezes** (`503 turnstile_unavailable`); quem não errou 3 vezes nunca é atingido. Na produção, que ainda não tem widget, isso vira uma pausa de até 15 minutos depois de 3 erros.
  - O pedido de Turnstile na 4ª tentativa não conta como erro (a senha nem é conferida) e responde `403`; as outras recusas continuam `401` iguais.
  - Limite por IP: 30 tentativas por minuto por IP, separado para pessoas e Master. Operadoras e Wi-Fi de loja dividem IP; se aparecer `429` em uso legítimo, subir o limite.
  - Não há tela para destravar: redefinir a senha é o caminho (Admin para pessoas, outro Master para o Master).
- **Antes de publicar:** o binding `LOGIN_RATE_LIMIT` entra no deploy (primeira vez que o Worker usa Rate Limiting); conferir no deploy da homologação que ele é aceito. Aplicar a migration `0036` no banco de controle e nos bancos das Empresas, como as anteriores. Em produção: criar o widget Turnstile, colocar a chave pública no `cloudflare.config.ts` e gravar `TURNSTILE_SECRET` no Worker.
- **Ficou de fora:** a regra equivalente na zona Cloudflare (espera o ticket 18); registro de segurança e alerta de bloqueio (ticket 06); o Master pedir o código do autenticador (ticket 06).
