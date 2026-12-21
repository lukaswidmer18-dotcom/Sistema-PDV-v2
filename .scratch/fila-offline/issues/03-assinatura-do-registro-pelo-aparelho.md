# 03: Assinatura do registro pelo Aparelho validada no servidor

**What to build:** Cada registro da fila passa a ser assinado pela chave do Aparelho, e o servidor só o aceita se a assinatura confere com a chave registrada no vínculo. Hoje o Aparelho é um UUID guardado em `localStorage`, sem prova criptográfica; aqui o app gera, na instalação, um par de chaves não exportável, o servidor guarda a chave pública no vínculo, e o envio de um Aparelho substituído ou de um usuário desativado, por até 7 dias, passa a valer pela assinatura, sem sessão, aceitando só o que aconteceu antes da Liberação ou da desativação. Quem vê o efeito: um registro adulterado, sem assinatura ou de outro Aparelho é recusado com motivo registrado; um Promotor com sessão vencida ainda consegue enviar a fila.

**Blocked by:** 02 (Envio FIFO idempotente, com recusa que não trava a fila)

**Status:** implementado e mergeado em `main` pelo PR #62 (21/12/2026); a migration 0048 precisa ser aplicada no banco de controle e em todos os bancos de Empresa antes de publicar o Worker. Servidor: migration 0048, `PUT /api/device/key`, julgamento por assinatura e por instante (`src/queue-signature.ts`), `POST /api/queue/signed-batch` sem sessão com limite por chave. App: chave não exportável no IndexedDB (`src/device-key-store.ts`), assinatura no envio (`src/device-signer.ts`) e envio pela assinatura quando a sessão vence (`src/queue-sender.ts`). Runbook, riscos aceitos e implantação em `docs/runbooks/vinculo-do-aparelho.md`. Falta: prova em navegador e iPhone reais (ticket 17); o critério da chave não exportável no iPhone segue aberto.

- [x] Na instalação o app gera um par de chaves não exportável e o guarda no armazenamento persistente do PWA; a chave pública vai ao servidor junto do vínculo do Aparelho, sem quebrar o vínculo por UUID que já existe.
- [x] Todo registro novo da fila leva assinatura sobre uma forma canônica de seus campos (identificador, Visita, sequência, tipo, instantes, versão do formato e conteúdo).
- [x] O servidor recusa registro sem assinatura ou com assinatura inválida, com motivo registrado e cópia guardada, sem apagar o que já foi aceito.
- [x] O servidor também recusa registro assinado por um Aparelho que não é o vinculado ao usuário e Empresa daquele registro, e a Empresa nunca é lida do corpo do pedido.
- [x] Com a sessão vencida, o app envia a fila pelo caminho de assinatura, sem token na fila; o servidor aplica limite de pedidos por Aparelho nesse caminho.
- [x] Aparelho substituído ou usuário desativado: o servidor aceita o que o instante do fato mostra ser anterior à Liberação ou à desativação e recusa o resto, com o motivo "usuário desativado" no segundo caso; a janela de 7 dias do ticket 15 continua valendo.
- [x] A sessão restrita de envio que existe hoje para o Aparelho substituído continua funcionando enquanto o Aparelho não tem chave; depois que a chave existir, a assinatura é a regra.
- [x] Limpar dados, reinstalar ou trocar de navegador perde a chave e leva a "Aparelho não reconhecido", exigindo Liberação do Admin.
- [x] Registros que já estavam na fila antes de existir a chave são assinados na primeira oportunidade ou migrados sem perda, e o servidor os aceita por um período de transição declarado.
- [x] Testes pela API: assinatura válida aceita, adulterada e ausente recusadas com cópia, Aparelho errado recusado, envio sem sessão pela assinatura, Aparelho substituído só aceito antes da Liberação, isolamento entre Empresas; teste de lógica pura da forma canônica e da assinatura.
- [ ] O resultado de uma chave não exportável no iPhone fica registrado como pendência do ticket 17 (decisões em .scratch/v2/issues); se falhar, a decisão do ticket 06 reabre.
