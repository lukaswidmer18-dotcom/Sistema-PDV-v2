# 04: Primeiro acesso em etapas no app, com "aguardando liberação" e "só envio"

**What to build:** o app do Promotor (e do Supervisor) passa a ter um primeiro acesso em sequência linear de tela cheia, sem barra inferior e com "Passo n de 5": Entrar com a senha provisória, Criar senha, Termo de ciência, Aparelho e Ativar avisos, seguido de "Baixando sua Rota". Entrando num Aparelho que não é o vinculado, o Promotor vê a tela "aguardando liberação" com o código de conferência de 6 caracteres; no Aparelho antigo, dentro do prazo de 7 dias, vê a tela "só envio". Demonstrável com um Promotor novo e um segundo navegador.

**Blocked by:** 01 (Termo de ciência versionado por Empresa e aceite antes de qualquer leitura de localização)

**Status:** implementado em 14/12/2026; falta o aceite do dono do produto, a conferência na homologação e em aparelho real, e o primeiro run no CI

- [x] Entrando com a senha provisória, a sessão é restrita e só a tela "Criar senha" abre; a nova senha segue a regra de senha do projeto e não pode ser igual à provisória.
- [x] Depois da senha, a sequência mostra o Termo de ciência (ticket 01), depois o vínculo do Aparelho e depois "Ativar avisos", com "Passo n de 5" e sem barra inferior. Fechar e reabrir o app retoma no passo em que parou.
- [x] "Ativar avisos" tem botão e "Agora não"; recusar ou pular não bloqueia nada. O botão chama a assinatura de avisos quando ela existir; sem ela, o passo ainda aparece e é pulável.
- [x] O passo de Aparelho é pulado para quem não é vinculado (Supervisor); o resto da sequência é igual (sem o Termo, que o servidor só pede ao Promotor; ver Andamento).
- [x] Ao final aparece "Baixando sua Rota" e o app abre na aba Rota quando o pacote do dia chega.
- [x] Entrar num Aparelho novo mostra a tela cheia "aguardando liberação": o código de conferência do pedido, a explicação de que reinstalar, limpar dados ou trocar de navegador é Aparelho novo, a informação de que a fila pausa e nada se apaga, "Ativar avisos" e "Tentar de novo".
- [x] "Tentar de novo" detecta a Liberação já decidida e segue a sequência sem pedir a senha de novo, e senha errada nunca cria pedido nem revela o vínculo.
- [x] O Aparelho antigo dentro do prazo mostra a tela "só envio" com a data limite e deixa enviar pendências; depois do prazo mostra o bloqueio.
- [x] Primeiro login e Liberação sem conexão mostram mensagem clara de que exigem rede.
- [x] Testes de API cobrem os estados devolvidos no login e a retomada; testes de lógica pura cobrem a escolha da tela a partir do estado (senha provisória, termo pendente, aguardando liberação, só envio, pronto).

## Andamento

- Servidor: o login recusado por Aparelho não liberado devolve `deviceCode` (6 caracteres, o mesmo do pedido do Admin); o login e o `GET /api/me` devolvem `deviceState` (`not_applicable`, `bound`, `pending_bind`, `sync_only`) e `syncOnlyUntil`. Nada de migration.
- App: `src/first-access-flow.ts` (lógica pura: qual tela abrir, "Passo n de N", progresso no aparelho), `src/first-access-screens.tsx` (etapas e "Baixando sua Rota"), `src/entry-screens.tsx` ("aguardando liberação" e "só envio"), `src/notices.ts` (ponto de entrada de "Ativar avisos"). Runbook: `docs/runbooks/primeiro-acesso-do-app.md`.
- Testes: `tests/first-access-api.test.ts` (estados do login e do `/me`, sessão restrita, nova senha igual à provisória, código do pedido, senha errada sem pedido, "tentar de novo" até a Liberação, só envio e fim do prazo) e `tests/first-access-flow.test.ts` (escolha da tela, progresso, retomada).
- Conferido no navegador local (`cf dev`, D1 simulado, dados fictícios, celular de 390 px), 19 passos, sem erro de console: Promotor novo do primeiro login até o app na aba Rota, retomada ao recarregar em dois pontos, segundo navegador em "aguardando liberação" com código igual ao do pedido, "tentar de novo" sem pedir a senha, entrada depois da Liberação, Aparelho antigo em "só envio" e depois do prazo bloqueado, Supervisor em 3 passos e login sem rede. **A Liberação do Admin foi simulada por SQL** no banco local (o caminho real está nos testes de API). Não conferido em aparelho real nem na homologação.
- **Decisões tomadas, a confirmar:**
  - O Supervisor não vê o Termo: o servidor só pede o aceite ao Promotor (pergunta C18 da spec). Ele faz Criar senha e Ativar avisos ("Passo n de 3").
  - "Tentar de novo" repete o login com a senha guardada só na memória da tela, em vez de criar um token de espera no servidor. Isso não enfraquece o vínculo e não pede a senha de novo.
  - O passo "Aparelho" só aparece quando o vínculo nasce na troca da senha do primeiro acesso; quem tem a senha redefinida e já tem Aparelho não o vê.
  - A sequência só começa quando a tela "Criar senha" abre; quem já tinha entrado antes do deploy abre o app como sempre.
  - "Só envio" reenvia a fila de registros e as fotos das Visitas conhecidas neste aparelho (fila e pacote de Rota salvo).
  - Sem Termo publicado pela Empresa, o passo do Termo avisa e deixa continuar; a Jornada segue fechada no servidor.
- **Ficou de fora:** assinatura real de avisos (spec de notificações; hoje "Ativar avisos" responde "indisponível"); a barra inferior e a aba Rota do Supervisor (ele usa o painel).
