# Acesso Master e Central de Clientes

Type: grilling
Status: resolved
Map: ../map.md

## Pedido do dono do produto

O sistema precisa ser comercializado para outras organizações. O dono do produto sente falta de um acesso Master, com capacidade de administrar a plataforma, e de uma Central de Clientes.

## Modelo decidido

- **Cliente:** organização que contrata o Primor. Um Cliente pode administrar uma ou mais Empresas, por exemplo, um grupo com Bello, Levo e Pluma.
- **Empresa:** unidade de negócio que já existe no domínio atual e mantém seus próprios PDVs, Produtos, Promotores, Rotas, Visitas e relatórios.
- **Master da plataforma:** usuário interno do Primor, sem Empresa. Administra Clientes, Empresas, planos, estado da conta e provisionamento do primeiro Admin. É uma função separada da Diretoria.
- **Diretoria:** continua sendo o perfil de leitura agregada do grupo, sem poder de administração da plataforma ou das Empresas.
- **Central de Clientes:** tela interna do Master para localizar e administrar Clientes, ver Empresas vinculadas, estado do serviço, plano, contatos, uso e histórico de suporte.

## Escopo inicial sugerido

1. Criar Cliente e vincular uma ou mais Empresas.
2. Criar a conta do primeiro Admin de cada Empresa e entregar a senha provisória uma única vez.
3. Ativar, suspender e reativar Cliente/Empresa, com motivo e trilha de auditoria.
4. Consultar plano, limites, datas comerciais e dados de contato, sem exibir localização ou fotos por padrão.
5. Permitir suporte operacional por acesso temporário, com motivo, prazo e registro de todas as ações realizadas na Empresa.
6. Começar com plano e estado comercial administrados manualmente. Integração de pagamento fica para uma fase posterior, após a escolha do provedor.

## O que o repositório tem hoje

- Os perfis são Admin, Admin terceiro, Supervisor, Promotor, Promotor terceiro e Diretoria. Não existe Master.
- Diretoria é somente leitura; não deve ser ampliada para substituir o Master.
- `companies` representa Empresas de negócio e não possui Cliente, plano, assinatura, estado comercial ou contato de cobrança.
- O primeiro acesso cria a Empresa e o Admin pela tela pública de configuração quando o banco está vazio; não há Central nem fluxo de provisionamento para clientes.
- O plano multiempresa prevê um banco de controle e um D1 por Empresa, mas o código atual usa um único D1 com todas as tabelas de operação. A homologação tem outro D1 apenas por ser outro ambiente.

## Decisões confirmadas

- Um **Cliente do Primor** pode reunir várias Empresas. Exemplo: Grupo Pluma contendo Bello, Levo e Pluma.
- A Central é interna: só a equipe do Primor entra nela usando uma conta Master.
- A cobrança será registrada manualmente no primeiro lançamento; não haverá gateway de pagamento nesta fase.

### O que falta definir sobre o Master

A administração de contas e a administração da operação são alcances diferentes:

- **Administrar contas:** criar e editar Clientes e Empresas, registrar plano e cobrança manual, ativar/suspender o serviço, provisionar o primeiro Admin e recuperar o acesso.
- **Operar uma Empresa:** entrar na Empresa escolhida e usar as funções do Admin dela para consultar ou corrigir Usuários, PDVs, Produtos, Rotas e Visitas.

**Decisão aprovada:** o Master tem o alcance operacional completo quando necessário, por uma sessão de suporte temporária de 30 minutos. Escolhe a Empresa, registra o motivo e as requisições operacionais ficam auditadas. Cada Master tem credenciais individuais; não se compartilha conta de equipe.
## Impacto arquitetural

Esse recurso exige separar Cliente, Empresa, usuário da plataforma e usuário da Empresa. O banco de controle precisa registrar Clientes, Empresas, plano/assinatura, estado comercial, usuários Master, vínculo de cada Empresa ao seu D1 e trilha de suporte. O Worker deve resolver o D1 da Empresa usando a sessão; o Master não deve obter acesso a um D1 apenas enviando um identificador pelo navegador.

O início da implementação está em `src/master-center.tsx`, nas rotas `/api/master/*` e na migration `0010_master_customer_center.sql`. O runtime ainda usa o D1 de operação único configurado no Worker; antes de comercializar ou carregar dados independentes de outros clientes, implementar o banco de controle separado do D1 por Empresa descritos na ADR 0004. Também exigir MFA antes de liberar o acesso Master em produção comercial. O runbook `docs/runbooks/acesso-master-central.md` registra os passos e limites atuais.

## Answer

Um Cliente do Primor pode conter várias Empresas; a Central é interna; a cobrança começa manual. O Master administra Clientes, Empresas, estado comercial, contas Master e provisionamento do Admin. O acesso à operação exige sessão temporária de suporte, justificativa e trilha de auditoria. Implementada a base inicial da Central; MFA e isolamento físico por D1 ainda bloqueiam uso comercial com dados reais.
