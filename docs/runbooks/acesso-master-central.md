# Ativar a Central Master

## Configuração e segurança

1. Use `MASTER_BOOTSTRAP_SECRET` apenas para criar a primeira conta Master e remova esse segredo do Worker depois do cadastro.
2. Aplique as migracoes `0010_master_customer_center.sql` ate `0015_require_bootstrap_master_password_change.sql` no D1 de controle. Em cada D1 operacional novo, aplique o conjunto `0001_initial.sql` ate `0015_require_bootstrap_master_password_change.sql`.
3. A senha definida no bootstrap e temporaria. Contas Master adicionais e redefinicoes tambem recebem um codigo temporario, valido por 7 dias e exibido uma unica vez. O primeiro login obriga a criar uma senha pessoal antes de abrir a Central.
4. A recuperacao e assistida: outro Master ativo gera o codigo na Central e o entrega ao titular por um canal externo. O titular entra com o proprio nome e o codigo no campo de senha. Nao ha envio automatico de e-mail neste fluxo.
5. Depois da troca, o login normal usa nome e senha pessoal, sem codigo adicional.

## Central e suporte

O D1 de controle guarda Clientes, Empresas, autenticação, sessões e auditoria Master. Cada D1 operacional guarda os cadastros e a execução de uma Empresa. A sessão autenticada determina a Empresa; a API deriva o nome do binding pelo ID interno e não aceita ID de banco enviado pelo navegador.

Na Central, cadastre um Cliente e uma Empresa. Para cada Empresa:

1. Crie um D1 no mesmo ambiente Cloudflare e aplique as migrações `0001_initial.sql` até `0014_master_temporary_password.sql`, em ordem.
2. Insira o espelho local da Empresa no D1 operacional: `INSERT INTO customers (id,name) VALUES ('legacy-' || '<COMPANY_ID>','<CUSTOMER_NAME>');` e `INSERT INTO companies (id,name,customer_id) VALUES ('<COMPANY_ID>','<COMPANY_NAME>','legacy-' || '<CUSTOMER_ID>');`. Use os IDs e nomes exatos da Central.
3. Registre o binding no repositório: `node scripts/register-company-d1.mjs <production|staging> <COMPANY_ID> <D1_NAME> <D1_ID>`. Revise `db/company-databases.json`, faça commit e publique o Worker do ambiente.
4. Na Central Master, selecione **Validar banco**. A API confere binding, tabelas e Empresa local antes de marcar o banco como pronto.
5. Crie o primeiro Admin e, depois, habilite o suporte para a Empresa.

Para mover dados de um D1 compartilhado, exporte e importe mantendo IDs e ordem das dependências. Ensaie em staging e confira login, usuários, Rotas, Visitas, fotos e GPS antes do corte.

## Estado do corte atual

Em 11/12/2026, o corte de `EMPRESA TESTE` foi aplicado em staging e produção. O D1 de controle foi separado do D1 operacional; Clientes, Empresas e usuários foram copiados preservando seus IDs; o binding da Empresa foi registrado e validado. A migração `0013_sessions_reference_auth_users.sql` corrige a referência das sessões para a tabela global `auth_users`.

A validacao remota confirmou as migracoes ate `0013` nos quatro bancos (controle e Empresa em staging e producao), sem violacoes de chave estrangeira. Depois, as migracoes `0014` e `0015` foram aplicadas nos mesmos quatro bancos; a `0015` exige que a primeira conta Master troque a senha temporaria e encerra sessoes antigas.

Ao adicionar Empresas, repita o provisionamento e a validação por Empresa. Não registre um banco vazio para substituir um banco que já atende operações: importe os dados antes do corte. Os D1 antigos podem ser mantidos como cópia de segurança até confirmar a operação no ambiente novo.

## Limites comerciais atuais

- A cobrança é manual: plano, estado, observações e data prevista. Não há gateway de pagamento nem livro razão de faturas e pagamentos.
- A configuração de produção atende a Empresa de demonstração atual. Novos Clientes/Empresas ainda precisam de provisionamento D1 e binding no deploy.
- O login Master exige a senha e o codigo do autenticador (ou um codigo de recuperacao); sem autenticador a sessao fica restrita a configuracao dele. Detalhes e o que fazer se o Master perder o celular: `docs/runbooks/registro-de-seguranca.md`. A recuperacao de senha e manual, feita por outro Master; envio de codigo por e-mail ainda nao esta configurado.


A migracao `0014_master_temporary_password.sql` adiciona o estado de troca obrigatoria e a validade dos codigos temporarios de contas Master. A `0015_require_bootstrap_master_password_change.sql` marca a conta Master inicial para troca e revoga as sessoes anteriores. Ambas devem estar aplicadas no D1 de controle e nos D1 operacionais.
