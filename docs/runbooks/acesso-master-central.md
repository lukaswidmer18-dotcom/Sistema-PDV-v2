# Ativar a Central Master

## Configuração e segurança

1. Use `MASTER_BOOTSTRAP_SECRET` apenas para criar a primeira conta Master e remova esse segredo do Worker depois do cadastro.
2. As migrações são aplicadas por `scripts/migrate-d1.mjs` (o deploy automático roda o script; ver `publicacao-automatica.md`): ele aplica o que falta no banco de controle e em cada D1 de Empresa registrado em `db/company-databases.json`. Não aplique migration à mão.
3. A senha definida no bootstrap e temporaria. Contas Master adicionais e redefinicoes tambem recebem um codigo temporario, valido por 7 dias e exibido uma unica vez. O primeiro login obriga a criar uma senha pessoal antes de abrir a Central.
4. A recuperacao e assistida: o dono da plataforma (item 6) gera o codigo na Central e o entrega ao titular por um canal externo. O titular entra com o proprio nome e o codigo no campo de senha. Nao ha envio automatico de e-mail neste fluxo.
5. Depois da troca, o login normal usa nome e senha pessoal, sem codigo adicional.
6. **Dono da plataforma.** A conta do primeiro Master (a do bootstrap, registrada em `master_bootstrap_claim`) é a do dono. Só o dono ativa e desativa contas Master (o "botão de pânico"): na hora a conta cai e as sessões e o suporte dela se encerram. Outro Master que tente ativar ou desativar qualquer conta recebe 403, e a API registra `master.user.protected_attempt` na auditoria. Só o dono redefine a senha de outra conta Master (a recuperação assistida do item 4); outro Master que tente recebe 403 e o mesmo registro na auditoria. Ninguém redefine a senha do dono. Sem dono registrado (plataforma sem bootstrap), a regra não se aplica e qualquer Master ativa, desativa ou redefine a senha. Por isso a recuperação assistida do item 4 não vale para o dono: se ele perder a senha, quem tem acesso à Cloudflare do projeto redefine pelo banco de controle. Redefinição feita à mão no banco apaga junto os rostos cadastrados e as sessões da conta, senão quem tinha a senha antiga e cadastrou o próprio rosto continua entrando: `DELETE FROM passkeys WHERE scope='master' AND owner_id='<id>'` e `DELETE FROM master_sessions WHERE master_user_id='<id>'`. Para a Diretoria, também redefinida pelo dono do produto: `DELETE FROM passkeys WHERE scope='user' AND owner_id='<id>'` e `DELETE FROM sessions WHERE user_id='<id>'`. A Central não transfere o título de dono.

## Central e suporte

O D1 de controle guarda Clientes, Empresas, autenticação, sessões e auditoria Master. Cada D1 operacional guarda os cadastros e a execução de uma Empresa. A sessão autenticada determina a Empresa; a API deriva o nome do binding pelo ID interno e não aceita ID de banco enviado pelo navegador.

### Homologação e produção são ambientes separados

Cada ambiente tem o próprio banco de controle, os próprios Masters e as próprias Empresas, **com IDs diferentes** (o Sabor da Terra - Campinas é `a3f0fc16-…` na homologação e `f3c09926-…` em produção). Nada se copia sozinho: Cliente, Empresa, banco, usuários e dados de teste feitos na homologação **não existem em produção**. Se a Empresa vai operar nos dois, repita o ciclo abaixo em cada um, usando os IDs e nomes da Central **daquele** ambiente. Foi assim que o Sabor da Terra apareceu em produção pedindo "Validar banco" e sem os dados de teste que já estavam na homologação.

### Ciclo por Empresa

Na Central do ambiente, cadastre um Cliente e uma Empresa. Para cada Empresa:

1. Crie o D1 no mesmo ambiente Cloudflare (`cf d1 create`, nome `sistema-pdv-v2-<prod|stg>-<empresa>`). Não aplique migration à mão: o passo 3 faz isso.
2. Registre o binding no repositório: `node scripts/register-company-d1.mjs <production|staging> <COMPANY_ID> <D1_NAME> <D1_ID>`. O `COMPANY_ID` é o da Central do **mesmo** ambiente. Revise `db/company-databases.json`.
3. Crie o esquema: `node scripts/migrate-d1.mjs --mode <production|staging>`. Só aplica o que falta, banco de controle primeiro; os bancos que já estão em dia aparecem como "em dia".
4. Insira o espelho local da Empresa no D1 operacional, com os IDs e nomes exatos da Central: `INSERT INTO customers (id,name) VALUES ('legacy-' || '<CUSTOMER_ID>','<CUSTOMER_NAME>');` e `INSERT INTO companies (id,name,customer_id) VALUES ('<COMPANY_ID>','<COMPANY_NAME>','legacy-' || '<CUSTOMER_ID>');`. Os dois usam o **ID do Cliente** (a Empresa referencia o Cliente espelho; usar o ID da Empresa no primeiro comando quebra a chave estrangeira).
5. Faça commit e PR do `db/company-databases.json`. O merge publica em produção (a homologação só recebe por publicação manual, ver `publicacao-automatica.md`); o binding só passa a existir no Worker depois desse deploy.
6. Na Central Master do ambiente, selecione **Validar banco**. A API confere binding, tabelas e Empresa local antes de marcar o banco como pronto. Sem o passo 5 publicado ela recusa com "Binding da Empresa não está incluído nesta versão do Worker".
7. Crie o primeiro Admin e, depois, habilite o suporte para a Empresa.

**Corrigir cadastro.** A Central edita nome do Cliente, contato, e-mail, telefone e nome da Empresa. O nome da Empresa vai também para o banco dela quando ele já está publicado. Não mude o nome entre o passo 4 e o passo 6: o banco ainda guarda o nome antigo e a validação recusa. Se acontecer, volte o nome, valide e renomeie depois.

### Copiar dados de teste de um ambiente para outro

Só quando a pessoa pediu. Ensaie com leitura primeiro (dry-run) e confira as contagens por tabela no fim. Armadilhas já encontradas:

- **IDs trocam.** Substitua o ID da Empresa e o `legacy-<CUSTOMER_ID>` do Cliente espelho em todas as colunas de texto. Ordem de inserção respeita as chaves estrangeiras: Cliente, Empresa, regiões, usuários, produtos, PDVs, checklist, Rotas, Jornadas, Visitas, eventos, fotos, localização, termo e aceites. `visits.package_id` aponta para `field_packages`; sem copiar o pacote, grave `NULL`.
- **Login lê do controle.** Cada usuário copiado também precisa de uma linha em `auth_users` do banco de controle de destino, com o `company_id` novo. As senhas copiadas valem as mesmas da origem; em produção prefira senhas provisórias novas.
- **Bytes de foto são imutáveis.** Os triggers `visit_photo_blobs_no_update` e `visit_photo_blobs_delete_only_when_photo_not_kept` proíbem `UPDATE` e apagar a foto de uma visita mantida. Grave a linha de `visit_photo_blobs` completa num único `INSERT`; foto truncada não se conserta sem desfazer a cópia.
- **Limites do D1 via CLI.** O argumento da linha de comando do Windows aceita cerca de 32 mil caracteres e um `SELECT` composto aceita 5 termos. Para um texto grande, grave pedaços de ~12 mil caracteres numa tabela temporária e faça `INSERT … SELECT group_concat(part, '') FROM (SELECT part FROM <tabela> ORDER BY i)`; depois apague a tabela temporária e confira o SHA-256 dos bytes contra `visit_photos.sha256`.
- **Desfazer uma cópia que falhou no meio.** Anote antes `cf d1 time-travel get-bookmark <D1_ID>`. Para voltar o banco a um instante anterior à escrita: `cf d1 time-travel restore <D1_ID> --timestamp <ISO-8601 UTC>`; o resultado traz o `previous_bookmark`, que desfaz o próprio restore. Só use num banco que ainda não opera.

Para mover dados de um D1 compartilhado, exporte e importe mantendo IDs e ordem das dependências. Ensaie em staging e confira login, usuários, Rotas, Visitas, fotos e GPS antes do corte.

## Estado do corte atual

Em 11/12/2026, o corte de `EMPRESA TESTE` foi aplicado em staging e produção. O D1 de controle foi separado do D1 operacional; Clientes, Empresas e usuários foram copiados preservando seus IDs; o binding da Empresa foi registrado e validado. A migração `0013_sessions_reference_auth_users.sql` corrige a referência das sessões para a tabela global `auth_users`.

A validacao remota confirmou as migracoes ate `0013` nos quatro bancos (controle e Empresa em staging e producao), sem violacoes de chave estrangeira. Depois, as migracoes `0014` e `0015` foram aplicadas nos mesmos quatro bancos; a `0015` exige que a primeira conta Master troque a senha temporaria e encerra sessoes antigas.

Ao adicionar Empresas, repita o provisionamento e a validação por Empresa. Não registre um banco vazio para substituir um banco que já atende operações: importe os dados antes do corte. Os D1 antigos podem ser mantidos como cópia de segurança até confirmar a operação no ambiente novo.

## Limites comerciais atuais

- A cobrança é manual: plano, estado, observações e data prevista. Não há gateway de pagamento nem livro razão de faturas e pagamentos.
- A configuração de produção atende a Empresa de demonstração atual. Novos Clientes/Empresas ainda precisam de provisionamento D1 e binding no deploy.
- O login Master aceita nome e senha ou rosto e digital (`docs/runbooks/entrar-com-rosto-ou-digital.md`). A recuperacao de senha e manual, feita pelo dono da plataforma (item 6 de "Configuração e segurança"); envio de codigo por e-mail ainda nao esta configurado.


A migracao `0014_master_temporary_password.sql` adiciona o estado de troca obrigatoria e a validade dos codigos temporarios de contas Master. A `0015_require_bootstrap_master_password_change.sql` marca a conta Master inicial para troca e revoga as sessoes anteriores. Ambas devem estar aplicadas no D1 de controle e nos D1 operacionais.
