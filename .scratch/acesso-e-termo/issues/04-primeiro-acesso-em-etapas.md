# 04: Primeiro acesso em etapas no app, com "aguardando liberação" e "só envio"

**What to build:** o app do Promotor (e do Supervisor) passa a ter um primeiro acesso em sequência linear de tela cheia, sem barra inferior e com "Passo n de 5": Entrar com a senha provisória, Criar senha, Termo de ciência, Aparelho e Ativar avisos, seguido de "Baixando sua Rota". Entrando num Aparelho que não é o vinculado, o Promotor vê a tela "aguardando liberação" com o código de conferência de 6 caracteres; no Aparelho antigo, dentro do prazo de 7 dias, vê a tela "só envio". Demonstrável com um Promotor novo e um segundo navegador.

**Blocked by:** 01 (Termo de ciência versionado por Empresa e aceite antes de qualquer leitura de localização)

**Status:** ready-for-agent

- [ ] Entrando com a senha provisória, a sessão é restrita e só a tela "Criar senha" abre; a nova senha segue a regra de senha do projeto e não pode ser igual à provisória.
- [ ] Depois da senha, a sequência mostra o Termo de ciência (ticket 01), depois o vínculo do Aparelho e depois "Ativar avisos", com "Passo n de 5" e sem barra inferior. Fechar e reabrir o app retoma no passo em que parou.
- [ ] "Ativar avisos" tem botão e "Agora não"; recusar ou pular não bloqueia nada. O botão chama a assinatura de avisos quando ela existir; sem ela, o passo ainda aparece e é pulável.
- [ ] O passo de Aparelho é pulado para quem não é vinculado (Supervisor); o resto da sequência é igual.
- [ ] Ao final aparece "Baixando sua Rota" e o app abre na aba Rota quando o pacote do dia chega.
- [ ] Entrar num Aparelho novo mostra a tela cheia "aguardando liberação": o código de conferência do pedido, a explicação de que reinstalar, limpar dados ou trocar de navegador é Aparelho novo, a informação de que a fila pausa e nada se apaga, "Ativar avisos" e "Tentar de novo".
- [ ] "Tentar de novo" detecta a Liberação já decidida e segue a sequência sem pedir a senha de novo, e senha errada nunca cria pedido nem revela o vínculo.
- [ ] O Aparelho antigo dentro do prazo mostra a tela "só envio" com a data limite e deixa enviar pendências; depois do prazo mostra o bloqueio.
- [ ] Primeiro login e Liberação sem conexão mostram mensagem clara de que exigem rede.
- [ ] Testes de API cobrem os estados devolvidos no login e a retomada; testes de lógica pura cobrem a escolha da tela a partir do estado (senha provisória, termo pendente, aguardando liberação, só envio, pronto).
