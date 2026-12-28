# Recuperação de senha por e-mail

Type: task
Status: needs-info
Map: ../map.md
Blocked by: 18 (domínio), só para ligar o envio

## Pedido do dono do produto

Em 27/12/2026: o Primor será vendido, e quem esquece a senha espera receber um e-mail de recuperação.

## Decidido em 27/12/2026

Revê os itens 1, 8 e 9 do ticket [Autenticação e sessão](24-autenticacao-e-sessao.md) e o item 11 do ticket [Notificações](25-notificacoes.md). Os avisos continuam sem e-mail; o e-mail serve só para recuperar o acesso.

1. O e-mail é **obrigatório** para Admin, Diretoria e Supervisor e **opcional** para o Promotor.
2. Quem tem e-mail recupera a senha sozinho, por um link. Quem não tem continua pedindo ao Admin ("Redefinir senha").
3. O dono do produto ainda não tem domínio.

## Situação do código

- `users.email` e `auth_users.email` existem e aceitam vazio. `POST /users` confere o formato quando vem preenchido.
- `PATCH /users/:id` não altera o e-mail, então hoje não há como corrigir ou preencher o e-mail de um usuário já criado.
- A importação por planilha cria só Promotores, sem e-mail.
- O primeiro Admin de um Cliente é criado pelo Master, que já exige o e-mail de contato. Conferir se ele é gravado no usuário.
- A tela de login mostra, em "Esqueci a senha", o texto "peça a outro Administrador".
- Não há serviço de envio de e-mail.

## O que construir

### Parte 1: e-mail no cadastro (não depende do domínio)

- Exigir o e-mail ao criar Admin, Diretoria e Supervisor, e ao mudar um usuário para um desses perfis.
- Permitir ao Admin editar o e-mail de um usuário, com a mesma regra de quem pode redefinir a senha dele (`src/access-policy.ts`).
- Usuário antigo sem e-mail continua entrando. O painel avisa que falta o e-mail; nada é bloqueado.
- A coluna continua aceitando vazio no banco (compatível com o código antigo). A regra vale na aplicação.

### Parte 2: link de recuperação (código e testes sem domínio; envio desligado)

- "Esqueci a senha" pede o nome de login. A resposta é a mesma quando o usuário não existe, não tem e-mail ou está desativado.
- Link com token aleatório, de uso único, válido por 30 minutos. O banco de controle guarda só o hash. Um pedido novo invalida o anterior.
- O endereço do link vem de configuração do ambiente, nunca do cabeçalho `Host` do pedido.
- Limite por IP e por usuário, com Turnstile.
- A senha nova segue a regra do item 3 do ticket 24. Redefinir derruba as sessões, destrava a conta e grava o evento no registro de segurança.
- Redefinir pelo link apaga os aparelhos cadastrados com rosto ou digital, como o "Redefinir senha" do Admin. Revisão de 28/12/2026: a verificação em duas etapas saiu (ticket [Passkey](33-passkey.md)), então quem controla o e-mail passa a controlar a conta.
- O envio fica atrás de uma interface própria, para trocar de provedor sem mexer na regra. Sem provedor configurado, a tela continua mostrando "peça ao seu Admin".
- Nem o token nem o endereço de e-mail vão para log.

### Parte 3: ligar o envio (depende do domínio)

- Registrar o domínio e configurar SPF, DKIM e DMARC.
- Escolher o provedor. Recomendado: Cloudflare Email Sending, por já estarmos na Cloudflare. Na pesquisa `docs/research/2026-12-infra-backend-e-hospedagem.md` ele estava em beta, com 3.000 e-mails por mês no Workers Paid; conferir situação, preço e exigência de domínio antes. Alternativa: Resend.
- Testar a entrega real em caixas de Gmail e Outlook.

## A decidir

1. Qual domínio registrar (ticket 18). O mesmo domínio destrava a [Passkey](33-passkey.md).
2. O provedor de envio.

## Andamento

- **Parte 1 feita em 28/12/2026** (regra em `src/user-email.ts`). O primeiro Admin criado pelo Master já gravava o e-mail no usuário; agora ele é obrigatório. A edição é `PUT /api/users/:id/email`, na tela Usuários; a própria pessoa edita o seu. Como na senha, **o e-mail de uma Diretoria já criada só o dono do produto altera** (pelo painel não dá; a revisão de código pegou isso), e o suporte do Master não altera o da conta que está usando. A troca de e-mail ainda não entra no registro de segurança: decidir isso, e se ela pede a senha, antes de ligar a parte 2.
- Partes 2 e 3 não começaram.

## Assumido neste registro (o dono do produto muda se discordar)

- Admin Terceiro segue a regra do Admin, e Promotor Terceiro a do Promotor.
- As contas Master ficam fora: a redefinição delas continua como está.
- O e-mail pode se repetir entre usuários, porque o pedido é feito pelo nome de login.
