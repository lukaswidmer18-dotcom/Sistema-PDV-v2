# 02: Assinatura Web Push e botão "Ativar avisos"

**What to build:** o usuário (Admin ou Supervisor no painel; Promotor e Supervisor no app) abre uma tela que explica quais avisos vai receber e tem o botão "Ativar avisos". Tocar o botão pede a permissão do navegador, registra a assinatura de push no servidor e confirma "avisos ligados". Nunca se pede permissão ao abrir o sistema. Recusar não bloqueia nada, o pedido não se repete e o estado vira "avisos desligados" com a instrução de reativar pelo navegador (no app, também no Perfil). O servidor sabe enviar uma mensagem de push cifrada (`aes128gcm`, RFC 8291, com `@block65/webcrypto-web-push` como primeira escolha) com urgência, validade e tópico genéricos, remove assinatura que o serviço recusa e tenta de novo, no máximo 3 vezes, quando o serviço falha por um tempo. Um envio de teste, disparável só pelo próprio usuário, mostra que o caminho de ponta a ponta funciona.

No app, a tela vem depois do vínculo do Aparelho e também aparece em "aguardando liberação"; no painel, no primeiro acesso, depois do termo de ciência. Chaves VAPID ficam como segredo do Worker. Endereço e chaves da assinatura nunca vão a log.

**Blocked by:** 01 (Página Pendências: o aviso abre a Pendências, e o botão "Ativar avisos" mora ao lado do que ela mostra).

**Status:** ready-for-agent

- [ ] A tela "Ativar avisos" lista os avisos do perfil e só pede permissão ao toque no botão, inclusive no iPhone.
- [ ] Ao aceitar, a assinatura fica guardada para aquele usuário e Aparelho (no banco do cadastro do usuário) e a tela mostra "avisos ligados".
- [ ] Ao recusar, o sistema não pergunta de novo, mostra "avisos desligados" e como reativar pelo navegador, e nada mais é bloqueado.
- [ ] O servidor envia uma mensagem de push com a cifra `aes128gcm`, urgência e validade configuráveis e tópico genérico sem identificador de pessoa.
- [ ] Resposta 404 ou 410 do serviço de push remove a assinatura; 429 e 5xx tentam de novo com espera, no máximo 3 vezes (testado com um dublê do serviço de push).
- [ ] Nenhum log, mensagem de erro nem resposta da API contém endereço ou chaves da assinatura (teste que varre os registros de log).
- [ ] Um usuário não consegue registrar nem apagar assinatura de outro usuário nem de outra Empresa.
- [ ] A Diretoria não vê a tela nem consegue registrar assinatura.
- [ ] O envio de teste chega num navegador de computador e é registrado como "pendente de medir em aparelho real (ticket 17)" na documentação; a decisão do canal reabre se o push chegar mal no Android com economia de bateria.
