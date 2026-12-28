# Entrar com rosto ou digital

Ticket 33 (`.scratch/v2/issues/33-passkey.md`). Todo perfil, inclusive o Master, entra de um dos dois jeitos: **nome e senha** ou **rosto, digital ou PIN do aparelho** (passkey). Em 28/12/2026 o código do aplicativo autenticador saiu do sistema, por decisão do dono do produto. Migration `0057` (banco de controle).

## O que a pessoa faz

1. **Cadastrar (uma vez por aparelho):** já dentro do sistema, botão **Rosto ou digital** (ao lado de Sair), digitar a senha e tocar em **Cadastrar este aparelho**. O aparelho pede o rosto, a digital ou o PIN.
2. **Entrar:** na tela de login, **Entrar com rosto ou digital**. Não digita nome nem senha. O Master usa o mesmo botão na tela "Acesso Master"; na lista do aparelho a conta dele aparece como `Nome (Master)`.
3. **Remover:** na mesma janela, **Remover** no aparelho da lista.

**Só em celular e tablet.** No computador os botões não aparecem e a entrada é por nome e senha (decisão do dono do produto, 28/12/2026). O sistema decide pelo ponteiro principal do aparelho (dedo ou mouse); é uma regra da tela, o servidor não recusa passkey vinda de computador.

O botão também não aparece em navegador sem suporte, na sessão de suporte do Master e no app do Promotor sem rede.

## O que vale saber

- **A senha continua valendo sozinha.** O rosto deixa a entrada mais rápida, não acrescenta uma segunda barreira: quem souber a senha entra, inclusive na Central do Master. Use senha longa e que não seja usada em outro lugar.
- O sistema guarda só a chave pública. A imagem do rosto e a digital nunca saem do aparelho.
- A credencial fica presa ao endereço (`workers.dev`). Homologação, produção e máquina local têm cadastros separados. **Quando o domínio mudar (ticket 18), todos cadastram de novo**; a senha segue valendo nesse meio-tempo.
- O iCloud e a conta Google sincronizam a credencial entre os aparelhos da mesma pessoa. Num aparelho compartilhado, quem tem o PIN do aparelho consegue usar o que estiver cadastrado nele.
- O Aparelho do Promotor continua valendo: entrar com o rosto num celular não liberado cai na mesma espera de liberação.

## Quando o cadastro cai sozinho

| Situação | Efeito |
| --- | --- |
| Admin redefine a senha de alguém | Apaga os cadastros da pessoa |
| Dono da plataforma redefine a senha de um Master | Apaga os cadastros dele |
| `npm run reset:admin` | Apaga os cadastros do Admin redefinido |
| Senha do dono da plataforma ou da Diretoria redefinida à mão no banco | **Não apaga sozinho**: rodar os `DELETE` do item 6 de `acesso-master-central.md` |
| Usuário apagado da Empresa | Apaga os cadastros |
| Usuário desativado, Empresa ou Cliente suspensos, senha provisória | O cadastro fica, mas a entrada é recusada |

Trocar a própria senha não mexe no cadastro. **Perdeu o celular:** entre com a senha em outro celular ou tablet e remova o perdido na janela "Rosto ou digital", ou peça a redefinição da senha, que apaga todos (pelo computador, é o único caminho).

## Como funciona no servidor

Rotas em `src/passkey-routes.ts`, regras em `src/passkeys.ts`; as do Master ficam sob `/api/master/passkeys`.

- `POST /api/passkeys/login/options` e `POST /api/passkeys/login`: sem sessão. Desafio de uso único de 5 minutos, conferência da assinatura com verificação do usuário obrigatória, do endereço e do `rpID`. A resposta de recusa é sempre a mesma (`401 passkey_refused`). Vale o limite por IP do login.
- `GET`, `POST /options`, `POST` e `DELETE /:id`: só da própria pessoa. Cadastrar pede a senha; o 5º erro em 15 minutos bloqueia a conta, como no login. Até 10 aparelhos por pessoa.
- Entrada e cadastro do Master ficam na auditoria (`master.login`, `master.passkey.added`, `master.passkey.removed`).

Tabelas: `passkeys` (chave pública, contador, nome do aparelho, datas) e `passkey_challenges`.

## O que ficou no banco, sem uso

`user_second_factor`, `user_recovery_codes`, `login_challenges`, `master_recovery_codes`, `master_login_challenges` e as colunas `mfa_*` continuam lá, para a versão anterior do código ainda funcionar se for preciso voltar. Os segredos `USER_MFA_ENCRYPTION_KEY` e `MASTER_MFA_ENCRYPTION_KEY` seguem gravados no Worker pelo mesmo motivo. Apagar tabelas e segredos é uma migration à parte, depois que a volta estiver descartada.

## Limites conhecidos

- Em aparelho real, conferido só em um iPhone, no navegador, com conta Master (28/12/2026, produção: cadastro e entrada funcionaram). Faltam Android e o app do Promotor. Os testes assinam como um autenticador assinaria (`tests/fake-authenticator.ts`). No iPhone com o app na tela de início há relato de falha com passkey, sem fonte oficial (`docs/research/2026-12-autenticacao-em-workers.md`, seção 4): testar antes de contar com isso.
- A entrada precisa de rede.
- O registro de segurança da Empresa não tem evento de cadastro ou remoção de rosto.
- A sessão continua em 8 horas fixas.
