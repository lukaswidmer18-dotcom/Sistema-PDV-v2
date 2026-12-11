# Acesso Master e Central de Clientes

Type: grilling
Status: open
Map: ../map.md

## Pedido do dono do produto

O sistema precisa ser comercializado para outras organizações. O dono do produto sente falta de um acesso Master, com capacidade de administrar a plataforma, e de uma Central de Clientes.

## Modelo recomendado para discutir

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

## Decisões necessárias antes de implementar

1. Um Cliente pode conter várias Empresas? Recomendação: sim.
2. A Central é somente uma ferramenta interna do Master, ou o Cliente também terá um portal próprio para administrar assinatura, usuários e cobrança?
3. O que significa “fazer tudo” no acesso Master: administrar contas e provisionamento, ou também entrar na operação de uma Empresa e alterar Visitas, Rotas e cadastros?
4. Se houver acesso à operação, quais dados exigem acesso temporário e justificativa? Recomendação: toda entrada em uma Empresa fica auditada; GPS, fotos e exportações têm autorização explícita e motivo.
5. O primeiro lançamento registra cobrança manualmente, ou precisa contratar e pagar pelo sistema desde o início? Se houver pagamento automático, escolher provedor e regras de plano, vencimento, inadimplência e cancelamento.
6. Quantos usuários Master haverá e quem pode criá-los, redefinir acesso e suspender outro Master? Recomendação: contas individuais, MFA obrigatório e trilha de auditoria; sem senha compartilhada.

## Impacto arquitetural

Esse recurso exige separar Cliente, Empresa, usuário da plataforma e usuário da Empresa. O banco de controle precisa registrar Clientes, Empresas, plano/assinatura, estado comercial, usuários Master, vínculo de cada Empresa ao seu D1 e trilha de suporte. O Worker deve resolver o D1 da Empresa usando a sessão; o Master não deve obter acesso a um D1 apenas enviando um identificador pelo navegador.

Como isso altera a fronteira de segurança e o cadastro multiempresa, definir o modelo e a regra de acesso antes de criar telas ou adicionar `master` ao enum de papéis atual. Depois da decisão, revisar ADR 0004 e os tickets de separação por Empresa, autenticação e provisionamento.
