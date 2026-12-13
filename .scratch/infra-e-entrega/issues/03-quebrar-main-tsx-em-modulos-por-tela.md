# 03: Quebrar o arquivo principal da interface em módulos por tela

**What to build:** o arquivo principal do app do Promotor e do painel concentra quase 100 KB, com o painel do Admin inteiro numa única linha. Esta fatia o divide em módulos pequenos e focados, um por tela e um por aplicativo (login e primeiro acesso, painel do Admin, app do Promotor, central do Master), sem mudar nada que o usuário vê ou faz. É um prefactor: as próximas specs (painéis, app do Supervisor, Pendências, fila offline) vão adicionar telas, e hoje cada adição obriga a editar o mesmo arquivo gigante.

É uma refatoração mecânica: o comportamento, a marcação, o estilo e os textos ficam idênticos. Telas que hoje carregam sob demanda continuam assim.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Cada tela do painel e cada área do app do Promotor mora em seu próprio módulo, e o arquivo de entrada só monta a aplicação, escolhe o aplicativo pelo perfil e cuida de autenticação
- [ ] Nenhum módulo novo passa de cerca de 400 linhas, e nenhuma linha única carrega uma tela inteira; a função do painel do Admin deixa de ser uma linha só
- [ ] `npm test`, `npm run typecheck` e `npm run build` passam sem alterar nenhum arquivo de teste existente
- [ ] O bundle final não cresce além de uma margem pequena (anotar o tamanho antes e depois no PR), e o carregamento sob demanda das telas que já o usavam continua
- [ ] Os testes de lógica do app do Promotor (rascunhos, fila de envio, sessão offline, camadas do botão Voltar) passam como estão
- [ ] Abrir o painel e o app no navegador local mostra as mesmas telas e a mesma navegação por perfil (Admin, Supervisor, Diretoria, Promotor, Master) de antes
- [ ] O PR não mistura nenhuma mudança de comportamento, correção de texto ou ajuste de estilo com a quebra
