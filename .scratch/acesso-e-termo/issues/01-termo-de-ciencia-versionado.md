# 01: Termo de ciência versionado por Empresa e aceite antes de qualquer leitura de localização

**What to build:** o dono do produto cadastra versões do Termo de ciência de cada Empresa; o Promotor lê e aceita a versão vigente; sem esse aceite o servidor recusa abrir Jornada e registrar qualquer Leitura de localização, e o app mostra o termo em tela cheia no lugar da caixa "Li e entendi" da Jornada. O Admin vê "termo pendente" por Promotor e o Promotor relê o termo aceito no Perfil. Cada aceite guarda usuário, versão, instante corrigido pelo servidor e Aparelho. Demonstrável com texto de teste.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] O Master cadastra uma versão do termo de uma Empresa; a versão publicada não pode ser alterada, só substituída por outra mais nova. O Admin não consegue cadastrar nem editar (resposta de permissão negada).
- [ ] O Promotor lê a versão vigente da própria Empresa e aceita; o aceite grava usuário, versão, instante do servidor e Aparelho; aceitar duas vezes a mesma versão não duplica.
- [ ] Sem aceite da versão vigente, abrir Jornada e gravar qualquer Leitura de localização são recusados com motivo legível; login, Rota e histórico próprios continuam funcionando.
- [ ] Uma versão nova do termo faz todo Promotor da Empresa voltar a "pendente" até aceitar de novo.
- [ ] A caixa de aceite atual da Jornada some do app; abrir a Jornada depende do aceite da versão vigente. Jornadas antigas continuam legíveis.
- [ ] O app mostra o termo em tela cheia antes do pedido de permissão do navegador, e o Perfil permite reler a versão aceita.
- [ ] A lista de usuários do Admin mostra "termo pendente" por Promotor; Supervisor e Diretoria não alteram nada. Um Admin de outra Empresa não vê termo nem aceite alheio.
- [ ] Testes de API cobrem: aceite por versão, nova versão derruba o aceite, Jornada recusada sem aceite, isolamento entre Empresas, Admin sem permissão de edição. Teste de lógica pura cobre a decisão de qual tela abrir.
