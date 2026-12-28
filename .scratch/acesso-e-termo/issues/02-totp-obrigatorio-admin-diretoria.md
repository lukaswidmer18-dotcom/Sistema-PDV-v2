# 02: Verificação em duas etapas obrigatória para Admin e Diretoria, com 10 códigos de recuperação

**What to build:** Admin, Admin Terceiro e Diretoria só entram no painel com senha mais código de aplicativo autenticador. No primeiro acesso, depois de criar a senha, a pessoa configura o autenticador e vê uma única vez os 10 códigos de recuperação. Nos logins seguintes o painel pede o código (ou um código de recuperação). Supervisor e Promotor seguem só com senha. O dono do produto reinicia o autenticador de quem perdeu celular e códigos por um comando técnico registrado, e isso derruba as sessões da pessoa. A lógica do autenticador do Master vira um serviço comum, não uma cópia.

**Blocked by:** None (can start immediately)

**Status:** implementado em 14/12/2026; falta o aceite do dono do produto, a conferência com aplicativo autenticador real e o primeiro run no CI

- [x] Login de papel coberto com senha correta devolve um desafio de segundo fator em vez de sessão; a sessão completa só nasce depois do código válido.
- [x] Sem autenticador configurado, a sessão nasce restrita à tela de configuração e nenhuma outra rota do painel responde até concluir; a configuração mostra o segredo para o aplicativo e confirma com um código antes de ativar.
- [x] Ao ativar, o sistema devolve 10 códigos de recuperação uma única vez; no banco ficam só com hash. Usar um código de recuperação funciona uma vez e informa quantos restam.
- [x] Um código do autenticador já usado é recusado; códigos do passo anterior e atual são aceitos.
- [x] A semente fica cifrada com AES-256-GCM e identificador de chave, a chave vem de segredo do Worker por ambiente, e nenhuma resposta devolve a semente depois da configuração.
- [x] Reiniciar o autenticador por comando técnico limpa a configuração e os códigos, derruba todas as sessões da pessoa e deixa um registro de quem fez e quando; trocar a senha não invalida o autenticador.
- [x] Supervisor e Promotor entram sem segundo passo; a sessão de suporte do Master não exige o autenticador do Admin.
- [x] Admin Terceiro é tratado como Admin. Diretoria e Admin de uma Empresa não enxergam o autenticador de outra pessoa.
- [x] A tela de login do painel mostra o campo de código e o uso de código de recuperação, com mensagens em português e sem revelar qual etapa falhou além do necessário.
- [x] Testes de API cobrem: fluxo completo de primeiro acesso, código repetido, recuperação de uso único, reinício derruba sessões, Supervisor e Promotor sem o passo, isolamento entre Empresas.

## Andamento

- Migration `0035_user_second_factor.sql` (semente cifrada, códigos só com hash, desafio de login, sessão restrita à configuração). Serviço comum `src/second-factor.ts` (TOTP, códigos, cifra; o Master passa a usá-lo), `src/user-second-factor.ts` (banco), `src/second-factor-routes.ts` (rotas). Runbook: `docs/runbooks/verificacao-em-duas-etapas.md`.
- Testes: `tests/second-factor-api.test.ts` (Worker real: primeiro acesso, código repetido, passo anterior e atual, recuperação de uso único, desafio de 5 tentativas, reinício que derruba sessões, Supervisor e Promotor sem o passo, suporte do Master, isolamento, ambiente sem chave), `tests/second-factor.test.ts` (vetor do RFC 6238, cifra) e `tests/second-factor-flow.test.ts` (decisão de tela). O harness ganhou a chave de teste e `completeSecondFactorSetup`; dois testes de login de Admin passaram a concluir a configuração antes de usar o painel.
- **Antes de publicar:** gravar o segredo `USER_MFA_ENCRYPTION_KEY` no Worker. Sem ele Admin e Diretoria não entram (falha fechada, `503`).
- **Decisões tomadas, a confirmar:** o reinício do autenticador é uma rota do Master (não uma tela); só o Master faz. O `/api/master/...` entra em `master_audit_log` como `user.mfa.reset`. A tolerância de um passo vale para os dois lados (anterior, atual e seguinte).
- **Ficou de fora:** QR code na tela de configuração (a pessoa digita a chave ou abre o link `otpauth://`); login do Master com o código (ticket 06); bloqueio por tentativas de senha e Turnstile (ticket 03); rotação da chave de cifra.
- **Conferência no navegador (14/12/2026, app local com `cf dev`, dados fictícios):** 8 passos ok (primeiro acesso restrito, chave e código, 10 códigos mostrados uma vez, painel só depois de guardar, código no login, código repetido recusado, recuperação de uso único com aviso "Restam 9 códigos", Supervisor só com senha). Achou e corrigiu um defeito: código errado na confirmação voltava `401` e o app tratava como sessão vencida; passou a `422`. Falta conferir com aplicativo autenticador real e em celular.

> 28/12/2026: a parte do código do autenticador deste ticket foi retirada por decisão do dono do produto (`.scratch/v2/issues/33-passkey.md`).
