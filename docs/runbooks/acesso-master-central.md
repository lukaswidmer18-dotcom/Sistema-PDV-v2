# Ativar a Central Master

## Configuração e segurança

1. Configure `MASTER_MFA_ENCRYPTION_KEY` como segredo de 32 bytes em Base64. Gere com `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. Mantenha esse valor estável: perdê-lo impede decifrar as sementes TOTP cadastradas.
2. Use `MASTER_BOOTSTRAP_SECRET` só para o primeiro cadastro do Master. Guarde fora do Git e remova do Worker após criar a conta inicial. Com esse segredo presente, o cadastro público inicial de Empresa fica desativado.
3. Aplique as migrações `0010_master_customer_center.sql` até `0013_sessions_reference_auth_users.sql` no D1 de controle. Aplique o conjunto completo `0001_initial.sql` até `0013_sessions_reference_auth_users.sql` em cada D1 operacional novo.
4. No primeiro login Master, configure TOTP e guarde os códigos de recuperação exibidos uma única vez. Cada código é de uso único.
5. Mantenha `MASTER_MFA_ENCRYPTION_KEY` configurada após remover o segredo de bootstrap. Todo Master precisa validar MFA para acessar a Central.

## Central e suporte

O D1 de controle guarda Clientes, Empresas, autenticação, sessões e auditoria Master. Cada D1 operacional guarda os cadastros e a execução de uma Empresa. A sessão autenticada determina a Empresa; a API deriva o nome do binding pelo ID interno e não aceita ID de banco enviado pelo navegador.

Na Central, cadastre um Cliente e uma Empresa. Para cada Empresa:

1. Crie um D1 no mesmo ambiente Cloudflare e aplique as migrações `0001_initial.sql` até `0013_sessions_reference_auth_users.sql`, em ordem.
2. Insira o espelho local da Empresa no D1 operacional: `INSERT INTO customers (id,name) VALUES ('legacy-' || '<COMPANY_ID>','<CUSTOMER_NAME>');` e `INSERT INTO companies (id,name,customer_id) VALUES ('<COMPANY_ID>','<COMPANY_NAME>','legacy-' || '<CUSTOMER_ID>');`. Use os IDs e nomes exatos da Central.
3. Registre o binding no repositório: `node scripts/register-company-d1.mjs <production|staging> <COMPANY_ID> <D1_NAME> <D1_ID>`. Revise `db/company-databases.json`, faça commit e publique o Worker do ambiente.
4. Na Central Master, selecione **Validar banco**. A API confere binding, tabelas e Empresa local antes de marcar o banco como pronto.
5. Crie o primeiro Admin e, depois, habilite o suporte para a Empresa.

Para mover dados de um D1 compartilhado, exporte e importe mantendo IDs e ordem das dependências. Ensaie em staging e confira login, usuários, Rotas, Visitas, fotos e GPS antes do corte.

## Estado do corte atual

Em 11/12/2026, o corte de `EMPRESA TESTE` foi aplicado em staging e produção. O D1 de controle foi separado do D1 operacional; Clientes, Empresas e usuários foram copiados preservando seus IDs; o binding da Empresa foi registrado e validado. A migração `0013_sessions_reference_auth_users.sql` corrige a referência das sessões para a tabela global `auth_users`.

A validação remota confirmou as migrações até `0013` nos quatro bancos (controle e Empresa em staging e produção), sem violações de chave estrangeira. O Worker de produção respondeu com o banco conectado. Em staging, também foram exercitados login Master com recuperação de uso único, provisionamento do D1, suporte roteado ao banco da Empresa, leitura de regiões/PDVs/produtos/rotas, login operacional, escopo da Empresa e logout.

Ao adicionar Empresas, repita o provisionamento e a validação por Empresa. Não registre um banco vazio para substituir um banco que já atende operações: importe os dados antes do corte. Os D1 antigos podem ser mantidos como cópia de segurança até confirmar a operação no ambiente novo.

## Limites comerciais atuais

- A cobrança é manual: plano, estado, observações e data prevista. Não há gateway de pagamento nem livro razão de faturas e pagamentos.
- A configuração de produção atende a Empresa de demonstração atual. Novos Clientes/Empresas ainda precisam de provisionamento D1 e binding no deploy.
- A chave de cifra MFA é crítica. Rotacioná-la exige migrar as sementes ou reconfigurar o autenticador de cada Master.
