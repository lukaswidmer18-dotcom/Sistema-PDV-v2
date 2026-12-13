# 02: Item Sim/Não ponta a ponta (editor, resposta, encerramento e leitura)

**What to build:** O Admin cria um item Sim/Não no Checklist, obrigatório ou opcional, e publica a versão. O Promotor responde Sim ou Não na Visita, com dois botões grandes, e o encerramento só libera quando os itens obrigatórios estão respondidos. O Admin e o Supervisor leem a pergunta e a resposta no detalhe da Visita. Esta é a fatia que abre o caminho de resposta de Checklist para qualquer tipo, que hoje não existe: nenhum endpoint grava resposta, só o encerramento a lê. Por isso é a maior das tarefas de tipo; quem implementar pode entregar primeiro o servidor (gravação, validação e leitura) e depois o app, desde que o tipo só passe a aparecer no editor quando o app responde. Spec: `checklist-tipos-de-item`, seções "Resposta do Promotor" e "Leitura".

**Blocked by:** 01 (Rascunho e editor do Checklist passam a carregar o tipo do item).

**Status:** ready-for-agent

- [ ] Sim/Não vira um tipo liberado: o Admin o escolhe no editor, define a pergunta (até 240 caracteres) e se é obrigatório; o item entra numa versão publicada como qualquer item.
- [ ] Um endpoint grava a resposta de um item da Visita em andamento do próprio Promotor, ligada ao evento de resposta de Checklist, com identificador do cliente: reenviar o mesmo identificador devolve a mesma resposta sem duplicar.
- [ ] A resposta é validada no servidor: precisa ser Sim ou Não; item de outra versão, de outra Empresa, inativo ou Visita encerrada ou de outro Promotor é recusado (404 ou 422 com motivo em português); só o Promotor dono responde (Admin e Supervisor recebem 403).
- [ ] Responder de novo o mesmo item substitui a resposta: a anterior sai com um registro de remoção, a trilha de eventos guarda as duas, e só uma resposta fica ativa por item.
- [ ] O encerramento conta como coberto o item obrigatório ativo com resposta válida; falta de resposta devolve 422 com o nome do item na lista do que falta; item opcional sem resposta não trava. O servidor revalida tudo ao concluir, com a mesma função de validação da gravação.
- [ ] O app mostra o item na central de etapas, travado até a Foto de fachada e na ordem do Checklist, com Sim e Não como botões grandes; o estado "respondido" e o "falta: <item>" do botão Encerrar aparecem em texto, nunca só por cor.
- [ ] Sem rede, a resposta fica guardada no aparelho (mesma caixa de envio dos formulários, ou a fila única quando `fila-offline` existir), reabre intacta e é enviada depois, uma vez só.
- [ ] O pacote do dia entrega a pergunta e o tipo do item Sim/Não e nunca a marca "pontua" nem a resposta certa (que ainda nem existem).
- [ ] O detalhe da Visita do Admin e do Supervisor da Região mostra a pergunta e a resposta (Sim/Não) com o Checklist da época, e "sem resposta" para o item não respondido; o Supervisor de outra Região recebe "não encontrado"; a Diretoria não recebe linha individual. O Promotor vê a resposta no Histórico depois de encerrada.
- [ ] Mudar a pergunta em um rascunho novo e publicar não altera a pergunta lida nas Visitas anteriores.
- [ ] Testes pela API cobrem: criar e publicar, responder, idempotência, refazer, recusas por perfil e Empresa, encerramento 422 e 200, leitura por perfil; testes de lógica pura cobrem o modelo de progresso do app e o modelo do editor para o tipo.
