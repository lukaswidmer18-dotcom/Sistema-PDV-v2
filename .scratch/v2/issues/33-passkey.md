# Passkey (entrar com digital, rosto ou PIN do aparelho)

Type: grilling
Status: needs-triage
Map: ../map.md

## Pedido do dono do produto

Em 26/12/2026: ter acesso mais rápido, com passkey (digital ou reconhecimento facial).

Revê o item 6 do ticket [Autenticação e sessão](24-autenticacao-e-sessao.md), que deixou a passkey fora da fase 1 e previu um ticket novo se a senha incomodasse na prática.

## Question

A passkey entra? Para quais perfis, no lugar do quê e com qual reserva?

## O que já se sabe

- Hoje não há passkey no código. O painel sai após 1 h sem uso e no máximo 12 h depois do login, e Admin e Diretoria digitam senha mais o código do autenticador (ticket 24, itens 2 e 5). É onde o ganho é maior. No app do Promotor a sessão dura 30 dias, então o ganho é pequeno.
- A digital e o rosto são conferidos pelo próprio aparelho. O sistema guarda só a chave pública; não recebe nem guarda dado biométrico.
- A passkey identifica o usuário, não o Aparelho, e sincroniza entre aparelhos da mesma pessoa. O Vínculo e a Liberação do Aparelho continuam como estão (tickets 15 e 24).
- A credencial fica presa ao domínio. A produção está em `workers.dev`; cadastro feito ali se perde quando o domínio mudar.
- Pesquisa: `docs/research/2026-12-autenticacao-em-workers.md`, seção 4. `@simplewebauthn/server` rodou no workerd local. No iPhone com o app na tela de início só há relatos de falha e nenhuma fonte oficial: testar em aparelho real.

## A decidir

1. Qual é o domínio definitivo, antes de qualquer cadastro.
2. Perfis: só o painel (Admin e Diretoria) ou também o app do Promotor e do Supervisor.
3. Se a passkey substitui senha mais código, ou só o código. Com verificação do usuário ela pode valer como login inteiro.
4. Reserva quando o aparelho some ou não tem biometria: senha mais autenticador, como hoje.
5. Quem remove a passkey de um usuário e o que acontece quando o Admin redefine a senha ou desativa a conta.

## Recomendação para começar

Só o painel, com senha mais código como reserva, depois de definido o domínio.
