# Especificação: Infraestrutura, isolamento, armazenamento privado e entrega

Status: ready-for-agent

Origem: tickets resolvidos 04, 07 e 26 (`.scratch/v2/issues`), ADRs 0002, 0004, 0008 e 0009, e o roteiro de homologação de 12/12/2026. Esta spec converte em tarefas o que já foi decidido; não reabre nenhuma decisão.

## Problem Statement

A prévia do Primor funciona em homologação com dados fictícios, mas ainda não pode receber dados reais de nenhuma Empresa. O dono do produto enfrenta cinco problemas ao mesmo tempo:

1. **Nada chegou a `main` por pedido de mudança.** Todo o trabalho vive em ramos longos; o `main` está 95 commits atrás. Ninguém abriu as telas novas logado nem num aparelho real, e seis decisões que o código tomou sozinho esperam resposta.
2. **O isolamento entre Empresas existe, mas não está provado.** O Worker já abre o banco da Empresa pela sessão, e a Empresa de teste de produção tem D1 próprio. Falta uma prova automática, endpoint por endpoint, de que uma sessão nunca lê nem grava dado de outra Empresa nem do banco de controle, e falta decidir o que acontece com as tabelas operacionais que o banco de controle ainda carrega por herança das primeiras migrations.
3. **Fotos e PDFs estão no banco.** As fotos da Visita (ADR 0009) e o PDF da Degustação (ADR 0008) ficam em base64 na D1 de cada Empresa. A ADR diz que isso vale só para piloto: o R2 não está habilitado, e fotos de volume real estouram o espaço do banco e o limite de linha.
4. **A entrega depende de uma pessoa e de comandos manuais.** O único workflow roda teste, typecheck e build e não publica; a homologação e a produção são publicadas à mão, a migração é aplicada à mão em cada banco, e o `main` não é protegido. O Workers Builds, que o ticket 07 previa, foi descartado pelo ticket 26.
5. **Não há rede de proteção para o que vem depois.** A fila offline, a fila de avisos e as rotinas agendadas vão mexer em muita coisa. Os testes de contrato obrigatórios do ticket 26 estão só em parte escritos, não há E2E de navegador, não há alerta quando o sistema quebra, não há ensaio de restauração e o arquivo principal do painel e do app (`main.tsx`) concentra quase 100 KB em poucas linhas, o que torna qualquer mudança de tela arriscada.

## Solution

Entregar, em fatias verticais, a espinha dorsal de entrega e proteção do Primor:

- O dono do produto leva a branch atual a `main` por PR e roda o roteiro logado e em aparelho, e responde às seis decisões pendentes.
- Cada Empresa tem seu banco, provado por um teste que tenta, com a sessão de uma Empresa, alcançar dados de outra e do banco de controle e falha em todos os endpoints.
- Fotos da Visita e PDF da Degustação passam para um bucket R2 privado, entregues só pelo Worker, com a expiração de 12 meses virando regra do próprio bucket.
- Existe backup semanal de cada banco, com ensaio de restauração e marcador do Time Travel anotado antes de cada deploy de produção.
- Um pipeline no GitHub Actions barra o PR sem testes verdes, sobe sozinho a homologação a partir do `main`, e só promove para produção o mesmo commit, por ação manual do dono do produto, migrando os bancos em sequência e parando na primeira falha.
- Os testes de contrato obrigatórios, o E2E em Chromium e WebKit e a meta de 80% de cobertura nas regras de negócio bloqueiam o PR.
- O sistema avisa o dono do produto quando quebra (`/saude`, monitor externo, e-mail), e o repositório público fica endurecido (`main` protegido, secret scanning, Dependabot).
- O arquivo principal do painel e do app é quebrado em módulos por tela, sem mudar comportamento, antes de a próxima onda de telas entrar.

## User Stories

1. Como dono do produto, quero que a branch com o trabalho recente entre em `main` por um PR, para que `main` volte a representar o que existe e o pipeline tenha de onde partir.
2. Como dono do produto, quero um roteiro de aceite logado, em navegador e em aparelho, para saber o que de fato funciona antes de seguir construindo.
3. Como dono do produto, quero responder às seis decisões que o código tomou por conta própria, para que a regra deixe de ser suposição e fique registrada no ticket e nas docs.
4. Como dono do produto, quero que cada decisão tomada fique escrita no ticket, no mapa e no runbook, para que a próxima pessoa ou agente não a redescubra no código.
5. Como Admin de uma Empresa, quero ter certeza de que nenhum dado meu aparece para outra Empresa, para confiar o cadastro dos meus PDVs e Promotores ao sistema.
6. Como Supervisor, quero que a minha sessão só alcance as Regiões que me foram atribuídas, em qualquer endpoint, para que nada vaze por um caminho esquecido.
7. Como Master, quero que o banco de controle guarde só o que é de controle (Empresas, login, sessões, Diretoria, auditoria, execuções agendadas), para que um erro de consulta nunca devolva dado operacional misturado.
8. Como Master, quero que uma Empresa sem banco provisionado falhe fechada, com erro claro, em vez de cair no banco de controle, para que um cadastro novo nunca grave no lugar errado.
9. Como dono do produto, quero um teste automático que tenta ler dados de outra Empresa com uma sessão válida e falha, para que um endpoint novo que esqueça o filtro seja barrado antes de chegar à produção.
10. Como Promotor, quero que a foto da fachada e as fotos do Checklist sejam guardadas num armazenamento privado e durável, para que não se percam quando a quantidade de Visitas crescer.
11. Como Admin, quero ver as fotos da Visita como hoje, sem diferença na tela, para que a troca de armazenamento seja invisível.
12. Como Supervisor, quero ver as fotos só das minhas Regiões, para que a troca de armazenamento não alargue meu acesso.
13. Como Promotor, quero ver só as minhas fotos, para que a troca de armazenamento não alargue meu acesso.
14. Como responsável pela LGPD do Grupo, quero que as fotos sejam apagadas aos 12 meses por regra do próprio armazenamento, e que a Visita mostre "foto expirada", para cumprir o prazo sem depender de uma rotina que pode falhar.
15. Como Vendedor, quero que o PDF dos pedidos que anexo à Degustação seja guardado de forma privada e só chegue a quem decide, para que meu pedido seja tratado com o mesmo cuidado de antes.
16. Como Admin, quero abrir o PDF de uma Degustação como hoje, só com sessão, para que a troca de armazenamento não mude meu fluxo.
17. Como Admin, quero excluir o PDF de uma Degustação já decidida, sem perder a decisão, para liberar espaço e cumprir a retenção.
18. Como dono do produto, quero que as fotos e os PDFs já existentes na D1 sejam migrados sem perda e conferidos por tamanho e checksum, para não perder prova de fachada nem de pedido.
19. Como dono do produto, quero retirar as tabelas de bytes da D1 depois da migração, para recuperar espaço e encerrar o piloto das ADRs 0008 e 0009.
20. Como dono do produto, quero um backup semanal de cada banco em um bucket privado separado das fotos, guardado 90 dias, para me recuperar de um erro que o Time Travel não cobre.
21. Como dono do produto, quero ensaiar a restauração de um banco numa Empresa fictícia, para saber que o backup funciona antes de precisar dele.
22. Como dono do produto, quero que o deploy de produção anote o marcador do Time Travel de cada banco, para conseguir voltar o dado se uma migração der errado.
23. Como dono do produto, quero que todo PR rode os testes e só entre em `main` com tudo verde, para que nada quebrado chegue à homologação.
24. Como dono do produto, quero que o `main` suba sozinho para a homologação, depois de migrar os bancos, para ver a versão nova num ambiente real sem trabalho manual.
25. Como dono do produto, quero promover para produção o mesmo commit que já está em homologação, por ação minha, para que ninguém publique em produção um código que não foi visto antes.
26. Como dono do produto, quero que a migração rode em sequência, controle primeiro e Empresas depois, e pare na primeira falha, para que um erro não deixe metade dos bancos num esquema diferente.
27. Como dono do produto, quero que o Worker novo só suba depois de a migração passar em todos os bancos, para que o código nunca encontre um esquema que não conhece.
28. Como dono do produto, quero voltar atrás só o código com um comando e restaurar dado só por Time Travel, sabendo que são caminhos distintos, para não apagar dado ao desfazer um deploy.
29. Como dono do produto, quero que ninguém além de mim consiga disparar a promoção para produção, para que a regra de três degraus não seja contornada.
30. Como desenvolvedor, quero que a remoção de coluna ou tabela espere 30 dias depois da versão que parou de usá-la, para que o aparelho com app antigo continue sincronizando.
31. Como dono do produto, quero um conjunto de testes de contrato que barra o PR quando falha, para que as regras de segurança e isolamento nunca regridam em silêncio.
32. Como dono do produto, quero que um erro assíncrono num handler devolva erro controlado e nunca uma página de falha com detalhe, para não expor internals.
33. Como Promotor, quero que a fila de envio nunca descarte um registro, mesmo com sessão vencida, atualização do app ou recusa do servidor, para não perder meu trabalho (o teste vale assim que a fila existir).
34. Como titular de dados, quero que nenhum log leve CPF, nome, coordenada ou foto, para que os logs não virem um vazamento.
35. Como Admin, quero que o texto de um aviso nunca leve nome, PDV, Região, coordenada nem nota, para que a notificação no aparelho bloqueado não exponha dado pessoal (o teste vale assim que o aviso existir).
36. Como Supervisor, quero que relatórios e exportações me mostrem só as minhas Regiões, para que o teste de permissão cubra também os arquivos baixados.
37. Como desenvolvedor, quero um E2E em Chromium e WebKit que instala o PWA em modo de teste, abre offline, sincroniza e recupera, para pegar regressão de service worker e IndexedDB antes do aparelho.
38. Como desenvolvedor, quero que os E2E contra a homologação rodem só depois do merge, para que PR de fork nunca precise de segredo.
39. Como dono do produto, quero ser avisado por e-mail, em até cerca de 5 minutos, quando a taxa de erro sobe, o banco de uma Empresa não responde ou uma rotina agendada não rodou, para agir antes de o Admin ligar reclamando.
40. Como dono do produto, quero ser avisado quando um deploy ou migração falha, para não descobrir pelo Promotor.
41. Como dono do produto, quero um resumo diário com custo do mês e consultas pesadas, para segurar o teto de R$ 500 por mês.
42. Como dono do produto, quero que o alerta nunca leve dado pessoal e identifique a Empresa pelo código, para que um e-mail não vire um vazamento.
43. Como dono do produto, quero secret scanning, push protection e Dependabot ligados no repositório público, para que um segredo commitado seja barrado e dependência vulnerável vire um PR.
44. Como dono do produto, quero o `main` protegido também para mim, com checks obrigatórios de nome único, para não pular o teste sem querer.
45. Como desenvolvedor, quero cobertura de 80% medida nas regras de negócio e barrando o PR, para que a regra de nota, Frequência, Rota, sessão e Liberação não regrida sem teste.
46. Como desenvolvedor, quero os módulos de tela em arquivos pequenos e focados, para que mudar uma tela não exija reler um arquivo de 100 KB.
47. Como desenvolvedor, quero que a quebra do arquivo principal não mude nada visível nem nenhum teste, para que seja segura e revisável.

## Implementation Decisions

**Ramo e aceite (tickets 01 e 02, humanos).**
- O PR leva a branch atual (que já inclui as anteriores) para `main`. O CLAUDE.md exige PR; a ausência de checks no pipeline não conta como aprovação.
- O roteiro de aceite é o `roteiro-teste-homologacao`, seções 6 a 10, em navegador logado e em aparelho, mais o item 5 (Promotor no celular). Cada resultado (passou, falhou, não testado) é registrado.
- As seis decisões pendentes são: prazo de envio do Aparelho antigo ao desvincular (hoje 7 dias), Supervisor sem vínculo de Aparelho, retenção (Empresa suspensa, nome do Vendedor da Degustação, contagem do PDF), Admin Terceiro com acesso a Liberação, importação e pesos, limite de linhas na importação (hoje 5.000, o ticket dizia 10.000), e Classe padrão dos PDVs já existentes (hoje C). Cada resposta vira texto no ticket de origem, no mapa e no roteiro, e, quando muda comportamento, um ticket de código.

**Isolamento por Empresa (ticket 04).**
- A regra decidida continua: a Empresa vem só da sessão; uma função única entrega o banco da Empresa; nenhuma rota operacional abre banco por outro caminho; Empresa sem banco provisionado falha fechada.
- O banco de controle guarda Empresas, Clientes, login único, sessões, Aparelhos, Master, auditoria e execuções agendadas. Dado operacional (Regiões, PDVs, Produtos, Rotas, Jornadas, Visitas, fotos, Degustação, notas) vive só no banco da Empresa.
- O banco de controle ainda carrega, por herança das migrations iniciais, tabelas operacionais vazias ou legadas. O teste de isolamento semeia dado "envenenado" nessas tabelas e em outra Empresa e prova que nenhum endpoint operacional o devolve. A remoção dessas tabelas obedece "expandir e contrair": só entra 30 dias depois de provado que nada as lê, em migração à parte.
- Cada Empresa nova exige registrar o banco e republicar o Worker, porque os bindings são estáticos (decisão já tomada, comando técnico do ticket 07). O ticket 04 não muda isso.
- A visão agregada da Diretoria soma bancos por endpoints próprios de agregado (ticket 20); o teste de isolamento inclui o caso em que a Diretoria não alcança linha individual.

**Armazenamento privado no R2 (tickets 06 e 07).**
- Os bytes saem da D1 e vão para um bucket R2 privado, sem acesso público e sem URL pré-assinada. O Worker confere Empresa, Região e perfil a cada leitura, como hoje, e entrega com `Cache-Control: private, no-store`.
- Chave opaca por Empresa e mês, no formato decidido no ticket 07 (item 10). O Worker confere tamanho, tipo pelos primeiros bytes e checksum antes de gravar.
- A interface de armazenamento de fotos já isola a implementação; trocar por R2 é trocar a implementação. O PDF da Degustação passa a usar a mesma ideia: o registro e a decisão continuam na D1; só os bytes vão para o R2, com tamanho e SHA-256 conferidos.
- Migração de dados existentes: lê da D1, grava no R2, confere tamanho e checksum, só então marca como migrado e libera a D1. Reexecutável e idempotente. As tabelas de bytes só são retiradas por migração de "contrair" depois de a migração de dados ser conferida.
- A expiração de 12 meses vira regra de ciclo de vida do bucket para fotos. A foto expirada continua com registro (tipo, hash, tamanho, instante) e a Visita mostra "foto expirada". A etapa de fotos do Cron passa a só marcar `EXPIRED` o que o bucket já apagou, ou é aposentada, sem apagar bytes de lugar nenhum.
- O teto de espaço por Empresa da D1 (1,5 GB) deixa de ser o limite; o limite por foto (1,4 MB brutos) e o de 5 MB do PDF continuam.
- Fica vedado guardar chave de acesso do R2 no repositório; o acesso é por binding do Worker.
- Fotos e PDFs em R2 só valem para uso real depois do ticket 18 (conta do Grupo) e dos pareceres dos tickets 16 e 19 sobre residência de dados.

**Backup e restauração (ticket 08).**
- Além do Time Travel (30 dias, restaura o banco inteiro), exportação semanal de cada banco (controle e Empresas) para um bucket R2 privado, separado das fotos, guardada 90 dias. O mecanismo fica a critério da implementação (Workflows ou API), com o mesmo requisito de rodar sem intervenção e de alertar se não rodou.
- O backup contém dado pessoal; o prazo de 90 dias é provisório até o ticket 19.
- Antes de cada deploy de produção o pipeline anota o marcador do Time Travel de cada banco, e o runbook diz como restaurar por ele.
- O ensaio de restauração usa só Empresas fictícias na homologação; nunca se copia dado de produção para homologação nem para a máquina de desenvolvimento.

**Pipeline (ticket 09).**
- Ferramenta: GitHub Actions. O Workers Builds está descartado (ticket 26, item 8).
- Três degraus: PR roda os testes com checks obrigatórios de nome único que nunca ficam "skipped"; push no `main` migra e sobe a homologação; produção é um workflow manual que sobe o mesmo commit que já está em homologação, com a migração antes do Worker.
- "O mesmo commit" é entregue reaproveitando o artefato de build do commit já aprovado em homologação (ou a mesma versão do Worker), nunca reconstruindo a partir de outro código; a escolha entre artefato e versão fica para a implementação, com a restrição de que produção não pode subir código que não passou pela homologação.
- Só o dono do produto promove: o workflow de produção usa um ambiente protegido do GitHub com aprovador. Se o plano gratuito não cobrir o aprovador em repositório público, a alternativa é restringir quem dispara o workflow; a escolha fica registrada no ticket.
- Migração em "expandir e contrair": expandir (só adiciona, compatível com o código antigo) sai numa versão; contrair só 30 dias depois. O script migra o banco de controle, depois as Empresas, em sequência, e para na primeira falha; a homologação, com duas Empresas fictícias, vai sempre antes. O Worker novo só sobe depois de a expansão passar em todos os bancos.
- Rollback de código é `wrangler rollback`; dado volta só por Time Travel.
- Um token da Cloudflare por ambiente fica nos segredos do GitHub, nunca no repositório. O escopo mínimo (incluindo D1) se confirma no primeiro teste real do pipeline.
- Nenhum check obrigatório usa segredo, porque PR de fork não recebe segredo. Nunca se usa `pull_request_target` com checkout do fork. Instalação com `npm ci`, e `npm audit --omit=dev` barra o PR em severidade alta.
- O workflow atual de qualidade é a base e evolui: hoje roda em todo push, sem checks de nome único, e não publica.

**Testes de contrato (ticket 05).**
- A lista obrigatória do ticket 26 (item 2): (a) Empresa A pedindo dado da Empresa B recebe "não encontrado"; (b) Supervisor só enxerga as Regiões dele nos relatórios e nas exportações; (c) login (bloqueio por tentativas, sessão que expira ou cai, sessão restrita da senha provisória, mensagem que não revela se o usuário existe); (d) aviso respeita preferências e nunca leva dado pessoal; (e) fila offline nunca descarta; (f) handler assíncrono do Hono que falha devolve erro controlado; (g) log nunca leva dado pessoal.
- Parte já existe em testes (isolamento entre Empresas na Degustação, em fotos, GPS e Desempenho; autenticação; login). Este ticket fecha o que falta e organiza o conjunto numa suíte de contrato nomeada, que o pipeline trata como bloqueante.
- Itens (d) e (e) dependem de funcionalidade que ainda não existe (avisos e fila). O ticket escreve o contrato executável e ligado hoje onde há comportamento, e deixa o contrato dos dois itens pendentes registrado e marcado como "ligar quando a funcionalidade entrar", sem skip silencioso que conte como aprovado.

**E2E (ticket 10).**
- Playwright em Chromium e WebKit. Cobre service worker, offline, IndexedDB e geolocalização; câmera falsa só no Chromium. Push e instalação na Tela de Início não são testáveis e ficam com o roteiro em aparelho.
- E2E contra a homologação roda só depois do merge. Execução única, sem modo `watch`, por causa do Windows.
- O E2E depende do que existe de fila offline (spec `fila-offline`); até lá cobre login, Rota baixada, Visita online e leitura da Rota salva offline.

**Saúde e alertas (ticket 11).**
- Rota `/saude`, sem dado pessoal e sem nome de Empresa, responde 503 quando: (a) o banco de controle não responde; (b) o banco de alguma Empresa não responde; (c) um trabalho agendado passou do prazo (cada cron grava "última execução"); (d) a taxa de erro 5xx dos últimos minutos passou do limite. Os valores numéricos saem de medição e ficam como constantes nomeadas.
- Monitor externo (UptimeRobot grátis) chama `/saude` e manda e-mail ao dono do produto. O resumo diário (custo acima de 80% do teto e consulta ou exportação acima de 3 s) sai do Worker por Email Sending; se o beta falhar, cai para o plano B já registrado no ticket 26.
- O endereço do dono do produto fica em segredo da conta, nunca no repositório. Admin, Supervisor e Promotor não recebem alerta técnico.
- Higiene do repositório: secret scanning e push protection ligados no repositório; Dependabot para `npm` e `github-actions` (segurança sempre, versão semanal), cada atualização passando na mesma suíte; `main` protegido para todos, inclusive o administrador, com PR obrigatório e checks de nome único e sem job condicional; CODEOWNERS existe mas não exige revisão. Versão `major` só entra 30 dias após o lançamento.

**Cobertura (ticket 12).**
- 80% medido por Istanbul nas regras de negócio (nota, Ranking, antifraude quando existir, Frequência e Rota, fila quando existir, sessão, Liberação), na integração contínua, barrando o PR. Sem meta de porcentagem para a interface.
- O escopo da medição é uma lista explícita de módulos de regra, mantida junto da configuração; módulo novo de regra entra na lista no mesmo PR que o criou.

**Prefactor da interface (ticket 03).**
- O arquivo principal do painel e do app é quebrado em módulos por tela, com o app do Promotor e o painel do Admin em módulos separados, sem mudar comportamento, marcação nem estilo. Critério de aceite objetivo: build, typecheck e a suíte existente passam sem alterar nenhum teste, e o bundle final não cresce além de uma margem pequena. Telas carregadas sob demanda continuam carregadas sob demanda.
- Entra primeiro para que as demais specs (painéis, Supervisor, Pendências, fila) adicionem telas sem tocar num arquivo gigante.

## Testing Decisions

- **O que é um bom teste aqui:** exercita comportamento externo (resposta HTTP, estado do banco visto pela API, conteúdo de um arquivo entregue), nunca detalhe de implementação. Teste de isolamento semeia dado em duas Empresas e no banco de controle, entra pela API com uma sessão e confere o que volta.
- **Seam único:** a API do Worker pelo `createAppHarness` com `app.request` (`tests/app-harness.ts`), com banco de controle e banco da Empresa em SQLite de teste. Lógica pura do aparelho (por exemplo o que a fila decide) testa-se em testes de lógica pura, sem navegador.
- **R2:** o seam é a interface de armazenamento já existente; os testes usam um bucket em memória que respeita o contrato (gravar, ler, listar, remover, conferir checksum), e a mesma suíte de contrato roda contra a implementação em D1 enquanto ela existir e contra a de R2.
- **Pipeline, ensaio de restauração e `/saude`:** a lógica de decisão (para na primeira falha, quais condições derrubam `/saude`) é testada como função pura e pela API; a execução no GitHub Actions e no Cloudflare real só se confirma no primeiro deploy e fica registrada no ticket.
- **Prior art:** `tests/degustation-api.test.ts` e `tests/degustation-storage.test.ts` (duas Empresas, armazenamento em partes, retenção); `tests/photo-access.test.ts`, `tests/photo-storage.test.ts` e `tests/photo-routes.test.ts` (acesso e armazenamento de fotos); `tests/auth-enforcement.test.ts`; `tests/provision-schema.test.ts` (esquema operacional exigido); `tests/scheduled-api.test.ts` e `tests/scheduled-handler.test.ts` (rotinas agendadas); `tests/gps-api.test.ts` e `tests/performance-queries.test.ts` (escopo por Região); `tests/api-client-errors.test.ts` (erros controlados).
- **O que fica fora de teste automático:** instalação na Tela de Início, push e câmera real. Ficam com o roteiro de 15 minutos em Android e iPhone, antes de promover versão que mexeu nessas áreas.

## Out of Scope

- Reabrir decisões dos tickets 04, 07 ou 26, ou das ADRs 0002 e 0004: Cloudflare, um D1 por Empresa, GitHub Actions no lugar do Workers Builds.
- Abrir a conta do Grupo, registrar o domínio e criar token (ticket 18), e os pareceres dos tickets 16 e 19. Esta spec depende deles e não os executa.
- Mover o dado para o Brasil. Só entra se o parecer do ticket 19 exigir, e reabre o ticket 07.
- Fila offline, antifraude, Pendências com Web Push, Justificativas e telas de Supervisor e Diretoria (outras specs).
- Migração de dados da v1 (decidido fora do mapa).
- Página de status pública, Sentry, Teams, Slack e ntfy como canal de alerta (ticket 26, item 12).
- Nuvem de iOS real para o roteiro em aparelho (plano B do ticket 26).
- Teste de carga com `oha` e orçamentos de tempo definitivos: dependem de medição na homologação e ficam como evolução do ticket 11 ou de ticket futuro.
- Quebrar o arquivo principal do Worker (`index.ts`, ~155 KB). Só o arquivo principal da interface entra aqui.

## Further Notes

**Divergências entre ticket e código encontradas ao escrever esta spec** (para o dono do produto decidir ou para o agente corrigir ao implementar):

- **Rota de saúde:** o ticket 26 decide `/saude` com quatro condições; o código tem apenas `/api/health`, que só confere o banco de controle e responde 200 mesmo com o banco fora.
- **Hono 5:** `package.json` já pede `hono ^5.0.0` (e outras versões `major` novas, como TypeScript 7 e Vitest 5), mas a regra do ticket 26 só admite `major` 30 dias após o lançamento (Hono 5 a partir de 07/01/2027). Vale conferir se a trava no lockfile é intencional.
- **Workflow de qualidade:** o `quality.yml` roda em todo push, sem checks de nome único e sem auditoria de dependências; o ticket 26 pede PR com checks obrigatórios que nunca ficam "skipped".
- **Cron em produção:** a produção não tem Cron Trigger (decisão registrada em `rotinas-agendadas.md`), mas o ticket 26 conta o backup semanal e as rotinas diárias como trabalho agendado sob alerta. O ticket 11 precisa tratar "cron sem trigger" como ausência esperada e não como falha, até o dono do produto ligar.
- **Cron com várias Empresas:** o roteiro registra que o Cron não cabe nas 50 subrequisições do plano gratuito. O backup semanal e a rotina de fotos herdam esse limite; confirmar o plano ao abrir a conta (ticket 18).
- **Banco de controle com esquema operacional:** o banco de controle recebe todas as migrations, inclusive as operacionais; o roteiro confirma as tabelas operacionais nos três bancos. Não foi verificado se o banco de controle de produção guarda dado operacional legado. O ticket 04 começa por essa conferência.
- **Escopo `Supervisor`:** o ticket 26 pede que relatórios e exportações respeitem as Regiões; as exportações (Excel e CSV, ticket 20) ainda não existem, então o contrato (b) cobre hoje relatórios e entra em exportações junto com a spec de painéis.
- **Senha:** o ticket 24 decidiu `scrypt`; o código usa PBKDF2 (o harness de teste replica esse formato). Fora do escopo desta spec, registrado para a spec de acesso.

**Ordem sugerida:** 01, 02 e 03 podem começar já e em paralelo. O 04 libera o 05, o 06 e o 08. O 05 libera o 09 e o 12. Os tickets 06, 08 e 09 esperam a conta do Grupo (ticket 18); enquanto ela não existe, dá para construir e testar tudo em `workers.dev` com a conta atual, só sem promover para produção real.

**Segredos e dados:** nada nesta spec autoriza dado real. Homologação segue só com dado fictício; o repositório é público, então nenhum segredo, endereço de e-mail do dono do produto, chave de bucket nem arquivo comercial entra no Git.
