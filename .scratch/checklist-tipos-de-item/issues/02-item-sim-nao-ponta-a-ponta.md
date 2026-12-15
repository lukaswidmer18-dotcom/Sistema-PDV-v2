# 02: Item Sim/Não ponta a ponta (editor, resposta, encerramento e leitura)

**What to build:** O Admin cria um item Sim/Não no Checklist, obrigatório ou opcional, e publica a versão. O Promotor responde Sim ou Não na Visita, com dois botões grandes, e o encerramento só libera quando os itens obrigatórios estão respondidos. O Admin e o Supervisor leem a pergunta e a resposta no detalhe da Visita. Esta é a fatia que abre o caminho de resposta de Checklist para qualquer tipo, que hoje não existe: nenhum endpoint grava resposta, só o encerramento a lê. Por isso é a maior das tarefas de tipo; quem implementar pode entregar primeiro o servidor (gravação, validação e leitura) e depois o app, desde que o tipo só passe a aparecer no editor quando o app responde. Spec: `checklist-tipos-de-item`, seções "Resposta do Promotor" e "Leitura".

**Blocked by:** 01 (Rascunho e editor do Checklist passam a carregar o tipo do item).

**Status:** implementado em 14/12/2026; falta o aceite do dono do produto, a conferência no navegador e no aparelho (editor, central de etapas, leitura) e o primeiro run no CI

- [x] Sim/Não vira um tipo liberado: o Admin o escolhe no editor, define a pergunta (até 240 caracteres) e se é obrigatório; o item entra numa versão publicada como qualquer item.
- [x] Um endpoint grava a resposta de um item da Visita em andamento do próprio Promotor, ligada ao evento de resposta de Checklist, com identificador do cliente: reenviar o mesmo identificador devolve a mesma resposta sem duplicar.
- [x] A resposta é validada no servidor: precisa ser Sim ou Não; item de outra versão, de outra Empresa, inativo ou Visita encerrada ou de outro Promotor é recusado (404 ou 422 com motivo em português); só o Promotor dono responde (Admin e Supervisor recebem 403).
- [x] Responder de novo o mesmo item substitui a resposta: a anterior sai com um registro de remoção, a trilha de eventos guarda as duas, e só uma resposta fica ativa por item.
- [x] O encerramento conta como coberto o item obrigatório ativo com resposta válida; falta de resposta devolve 422 com o nome do item na lista do que falta; item opcional sem resposta não trava. O servidor revalida tudo ao concluir, com a mesma função de validação da gravação.
- [x] O app mostra o item na central de etapas, travado até a Foto de fachada e na ordem do Checklist, com Sim e Não como botões grandes; o estado "respondido" e o "falta: <item>" do botão Encerrar aparecem em texto, nunca só por cor.
- [x] Sem rede, a resposta fica guardada no aparelho (mesma caixa de envio dos formulários, ou a fila única quando `fila-offline` existir), reabre intacta e é enviada depois, uma vez só.
- [x] O pacote do dia entrega a pergunta e o tipo do item Sim/Não e nunca a marca "pontua" nem a resposta certa (que ainda nem existem).
- [x] O detalhe da Visita do Admin e do Supervisor da Região mostra a pergunta e a resposta (Sim/Não) com o Checklist da época, e "sem resposta" para o item não respondido; o Supervisor de outra Região recebe "não encontrado"; a Diretoria não recebe linha individual. O Promotor vê a resposta no Histórico depois de encerrada.
- [x] Mudar a pergunta em um rascunho novo e publicar não altera a pergunta lida nas Visitas anteriores.
- [x] Testes pela API cobrem: criar e publicar, responder, idempotência, refazer, recusas por perfil e Empresa, encerramento 422 e 200, leitura por perfil; testes de lógica pura cobrem o modelo de progresso do app e o modelo do editor para o tipo.

## Andamento

- **Tipo liberado:** `yes_no` entrou em `RELEASED_ITEM_TYPES` (`src/checklist-item-types.ts`). O editor lista Foto e Sim/Não e mostra uma explicação do tipo (`itemTypeHint`).
- **Gravação:** `POST /api/visits/:id/checklist-answers` com `{ itemId, answer, clientId }` (`src/checklist-answer-routes.ts`, `checklist-answer-storage.ts`). O `clientId` é o id do evento `checklist_answered`: reenviar devolve `duplicate: true`, mesmo que a resposta já tenha sido refeita depois (o reenvio atrasado não desfaz a resposta nova). Refazer apaga a resposta ativa, grava `record_removed` e grava a nova, tudo num lote só.
- **Validação única:** `src/checklist-answer-domain.ts` (`checklistItemErrors`); o encerramento passou a usar a mesma função. Ao gravar, a resposta tem de existir (item opcional também), e o item de Foto não recebe resposta. A foto que a resposta exige (ticket 05) é conferida no encerramento.
- **Recusas:** 403 para quem não é Promotor; 404 (`visit_closed`) para Visita de outro Promotor ou encerrada; 422 (`checklist_item_not_found`) para item de outra versão, de outra Empresa, inativo ou inexistente; 422 (`checklist_answer_invalid`) para resposta que não é Sim ou Não.
- **Leitura:** `GET /api/visits/:id/photos` devolve também `answers` (uma por item) e as opções de cada item; vale para Admin, Supervisor da Região e Promotor dono (a Diretoria segue sem acesso). O painel de fotos e checklist mostra a resposta ou "Sem resposta". O Histórico do Promotor ganhou a coluna "Respostas" (abre o mesmo painel, com rede).
- **Pacote do dia:** `GET /api/field/package` devolve `checklistAnswers` da Visita em andamento. Nunca há marca "pontua" nem resposta certa (elas nem existem ainda).
- **App:** o item Sim/Não é uma etapa da central, travada até a fachada e na ordem do Checklist, com dois botões grandes ("Respondido: Sim", "Sem resposta" em texto). Sem rede, a resposta vai para a caixa de saída (`kind: "checklist-answer"`, uma por item) e conta como respondida; o encerramento envia as respostas guardadas antes de encerrar.
- **Testes:** `tests/checklist-answers.test.ts` (API: gravar, idempotência, refazer, recusas por perfil/Empresa/versão/item, encerramento 422 e 200, leitura por perfil, pacote) e `tests/checklist-answers-app.test.ts` (modelo de progresso, caixa de saída, ordem de envio, recusas). Os testes do ticket 01 que usavam Sim/Não como "tipo não liberado" passaram a usar Texto.
- **Não verificado:** as telas no navegador/aparelho (editor, botões Sim/Não, painel de leitura, coluna do Histórico) e o primeiro run no CI.
