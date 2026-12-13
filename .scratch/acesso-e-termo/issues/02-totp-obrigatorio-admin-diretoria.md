# 02: Verificação em duas etapas obrigatória para Admin e Diretoria, com 10 códigos de recuperação

**What to build:** Admin, Admin Terceiro e Diretoria só entram no painel com senha mais código de aplicativo autenticador. No primeiro acesso, depois de criar a senha, a pessoa configura o autenticador e vê uma única vez os 10 códigos de recuperação. Nos logins seguintes o painel pede o código (ou um código de recuperação). Supervisor e Promotor seguem só com senha. O dono do produto reinicia o autenticador de quem perdeu celular e códigos por um comando técnico registrado, e isso derruba as sessões da pessoa. A lógica do autenticador do Master vira um serviço comum, não uma cópia.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Login de papel coberto com senha correta devolve um desafio de segundo fator em vez de sessão; a sessão completa só nasce depois do código válido.
- [ ] Sem autenticador configurado, a sessão nasce restrita à tela de configuração e nenhuma outra rota do painel responde até concluir; a configuração mostra o segredo para o aplicativo e confirma com um código antes de ativar.
- [ ] Ao ativar, o sistema devolve 10 códigos de recuperação uma única vez; no banco ficam só com hash. Usar um código de recuperação funciona uma vez e informa quantos restam.
- [ ] Um código do autenticador já usado é recusado; códigos do passo anterior e atual são aceitos.
- [ ] A semente fica cifrada com AES-256-GCM e identificador de chave, a chave vem de segredo do Worker por ambiente, e nenhuma resposta devolve a semente depois da configuração.
- [ ] Reiniciar o autenticador por comando técnico limpa a configuração e os códigos, derruba todas as sessões da pessoa e deixa um registro de quem fez e quando; trocar a senha não invalida o autenticador.
- [ ] Supervisor e Promotor entram sem segundo passo; a sessão de suporte do Master não exige o autenticador do Admin.
- [ ] Admin Terceiro é tratado como Admin. Diretoria e Admin de uma Empresa não enxergam o autenticador de outra pessoa.
- [ ] A tela de login do painel mostra o campo de código e o uso de código de recuperação, com mensagens em português e sem revelar qual etapa falhou além do necessário.
- [ ] Testes de API cobrem: fluxo completo de primeiro acesso, código repetido, recuperação de uso único, reinício derruba sessões, Supervisor e Promotor sem o passo, isolamento entre Empresas.
