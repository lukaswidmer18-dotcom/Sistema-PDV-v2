# Primeiro acesso do app em etapas

Ticket 04 de `acesso-e-termo`. Vale para o Promotor (`promotor` e `promotor_terceiro`) e para o Supervisor. Admin, Admin Terceiro e Diretoria usam as telas de sempre (com o autenticador, ticket 02).

## A sequência

Tela cheia, sem barra inferior, com "Passo n de N". "Entrar" é o passo 1.

| Passo | Tela | Quem vê |
|---|---|---|
| 2 | Criar senha (a provisória abre uma sessão restrita; a nova senha não pode ser igual à provisória) | Promotor e Supervisor |
| 3 | Termo de ciência (ticket 01); sem termo publicado, a tela avisa e deixa continuar | só Promotor |
| 4 | Aparelho: confirma que o Aparelho ficou vinculado e explica a Liberação | só Promotor, e só quando o vínculo nasceu nesta troca de senha |
| 5 | Ativar avisos (botão e "Agora não") | Promotor e Supervisor |
| — | "Baixando sua Rota": busca o pacote do dia e abre o app na aba Rota | só Promotor |

O total muda conforme o perfil: o Supervisor vê "Passo 2 de 3" e "Passo 3 de 3". Quem teve a senha redefinida pelo Admin refaz só o que falta (o Termo, se houver versão nova) e não responde de novo sobre avisos.

## Como o app retoma depois de fechar

- O servidor devolve o estado: `GET /api/me` traz `mustChangePassword` e `deviceState`; `GET /api/consent-term` traz o Termo pendente ou aceito.
- O que o servidor não sabe (se a pessoa já viu o passo do Aparelho, se já respondeu sobre avisos, se a Rota já baixou) fica no aparelho, em `localStorage`, na chave `primor:first-access:v1:<id do usuário>`. Limpar os dados do navegador apaga o progresso, mas também é Aparelho novo.
- A escolha de qual tela abrir é uma função pura (`decideEntry` em `src/first-access-flow.ts`), coberta por `tests/first-access-flow.test.ts`.
- Quem nunca começou a sequência (usuário que já tinha entrado antes) abre o app como sempre. A sequência só começa quando a tela "Criar senha" abre.

## Aguardando liberação

Acontece quando o login traz a senha certa de um Promotor num Aparelho que não é o vinculado.

- O servidor responde `403` com `code: "device_not_authorized"` e `deviceCode` (6 caracteres do SHA-256 do identificador do Aparelho; não revela o identificador). O mesmo código aparece no pedido do Admin (Cadastros > Aparelhos).
- A tela mostra o código, diz que reinstalar, limpar dados ou trocar de navegador é Aparelho novo, que a fila pausa e nada se apaga, e oferece "Ativar avisos" e "Tentar de novo".
- "Tentar de novo" repete o mesmo login com a senha que a pessoa acabou de digitar. A senha fica só na memória da tela, nunca no armazenamento, e some ao voltar. Enquanto o Admin não libera, a tela continua; depois da Liberação, entra.
- Senha errada continua respondendo "Usuário ou senha inválidos", sem código e sem criar pedido.

## Só envio

Acontece quando o Aparelho foi substituído e ainda está dentro dos 7 dias. O login traz `deviceState: "sync_only"` e `syncOnlyUntil`; a tela mostra a data limite e o botão "Enviar pendências", que reenvia a fila de registros e as fotos das Visitas conhecidas neste aparelho. Nada novo nasce aqui. Depois do prazo, o login mostra a tela "aguardando liberação".

## Sem conexão

Primeiro login, troca de senha, aceite do Termo, "Tentar de novo" e "Baixando sua Rota" exigem rede. Sem ela o app diz: "Sem conexão. Entrar pela primeira vez e conferir a Liberação do Aparelho precisam de internet."

## Ativar avisos

A assinatura de avisos (push) pertence à spec de notificações e ainda não existe. O passo aparece, é pulável e responde que os avisos ainda não estão disponíveis. Quando a assinatura existir, só `src/notices.ts` muda.

## Limites conhecidos

- Conferido no navegador local (Chrome, simulador de D1, dados fictícios) e por testes de API e de lógica pura. Não conferido em aparelho real nem na homologação.
- O Supervisor não vê o Termo: o servidor só pede o aceite ao Promotor (pergunta C18 da spec, decidida em 22/12/2026: por enquanto só o Promotor aceita). Ampliar é decisão do dono do produto, e ele já disse que Supervisor e Admin poderão aceitar depois.
- A Liberação do Admin foi simulada por SQL na conferência do navegador; o caminho real tem testes em `tests/device-api.test.ts` e `tests/first-access-api.test.ts`.
- O Supervisor usa o painel (`AdminApp`) depois da sequência; só as etapas de senha e avisos aparecem para ele.
