# 01: Termo de ciência versionado por Empresa e aceite antes de qualquer leitura de localização

**What to build:** o dono do produto cadastra versões do Termo de ciência de cada Empresa; o Promotor lê e aceita a versão vigente; sem esse aceite o servidor recusa abrir Jornada e registrar qualquer Leitura de localização, e o app mostra o termo em tela cheia no lugar da caixa "Li e entendi" da Jornada. O Admin vê "termo pendente" por Promotor e o Promotor relê o termo aceito no Perfil. Cada aceite guarda usuário, versão, instante corrigido pelo servidor e Aparelho. Demonstrável com texto de teste.

**Blocked by:** None (can start immediately)

**Status:** implementado em 13/12/2026; falta o aceite do dono do produto e o primeiro run no CI

- [x] O Master cadastra uma versão do termo de uma Empresa; a versão publicada não pode ser alterada, só substituída por outra mais nova. O Admin não consegue cadastrar nem editar (resposta de permissão negada).
- [x] O Promotor lê a versão vigente da própria Empresa e aceita; o aceite grava usuário, versão, instante do servidor e Aparelho; aceitar duas vezes a mesma versão não duplica.
- [x] Sem aceite da versão vigente, abrir Jornada e gravar qualquer Leitura de localização são recusados com motivo legível; login, Rota e histórico próprios continuam funcionando.
- [x] Uma versão nova do termo faz todo Promotor da Empresa voltar a "pendente" até aceitar de novo.
- [x] A caixa de aceite atual da Jornada some do app; abrir a Jornada depende do aceite da versão vigente. Jornadas antigas continuam legíveis.
- [x] O app mostra o termo em tela cheia antes do pedido de permissão do navegador, e o Perfil permite reler a versão aceita.
- [x] A lista de usuários do Admin mostra "termo pendente" por Promotor; Supervisor e Diretoria não alteram nada. Um Admin de outra Empresa não vê termo nem aceite alheio.
- [x] Testes de API cobrem: aceite por versão, nova versão derruba o aceite, Jornada recusada sem aceite, isolamento entre Empresas, Admin sem permissão de edição. Teste de lógica pura cobre a decisão de qual tela abrir.

## Andamento

- Migration `0034_consent_terms.sql` (versões imutáveis por trigger, aceite único por usuário e versão), `src/consent-term-domain.ts` (regra pura), `src/consent-term.ts` (banco), `src/consent-routes.ts` (rotas). Runbook: `docs/runbooks/termo-de-ciencia.md`.
- Testes: `tests/consent-term-api.test.ts` (API pelo Worker real) e `tests/consent-flow.test.ts` (decisão de tela e validação). O harness agora semeia a versão 1 e o aceite dos Promotores de teste (`acceptedTerm: false` testa a recusa).
- Conferido no navegador local (`cf dev`, D1 miniflare, dados fictícios): sem termo a Jornada explica e não abre; termo pendente abre em tela cheia; aceite grava versão, instante e Aparelho; Iniciar Jornada só depois; Perfil relê o termo; versão nova volta a pendente; o Admin vê o selo "Termo pendente". Não conferido em aparelho real.
- **Decisão tomada, a confirmar:** encerrar a Jornada, concluir a Visita e encerrá-la como incompleta **seguem funcionando** sem aceite, mas a posição do corpo é descartada (nada é gravado). Recusar o encerramento prenderia o Promotor com uma Visita aberta quando uma versão nova do termo sai no meio do dia. Só abrir Jornada e enviar posição são recusados.
- **Efeito na prévia:** uma Empresa sem termo publicado não abre Jornada. Antes de usar a prévia, o Master publica um texto de teste (`POST /api/master/companies/:id/consent-terms`).
- **Ficou de fora:** formulário do Master na Central (entregue depois: seção "Termo de ciência" da Central, `src/master-consent-terms.tsx`); aceite pela fila offline; texto-modelo do sistema (é do jurídico, tickets 16 e 19).
- O teste de isolamento entre Empresas usa um banco com uma Empresa só mais uma linha de outra Empresa; o isolamento por banco já é provado pelo ticket 04.
