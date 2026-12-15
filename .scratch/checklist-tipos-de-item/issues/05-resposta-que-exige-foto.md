# 05: Resposta que exige foto

**What to build:** O Admin marca num item Sim/Não, Texto ou Múltipla escolha que a resposta exige foto (por exemplo, "Ponto extra montado? Sim, com foto do ponto extra"). O Promotor tira a foto no mesmo cartão do item, pela câmera ao vivo como em qualquer foto, e a Visita só encerra com a resposta e a foto. O banco, as fotos de Checklist e o validador de resposta já preveem esse vínculo (o ticket 09 diz "a resposta pode exigir foto"); falta o editor, o cartão do app e a leitura. Spec: `checklist-tipos-de-item`, seção "Modelo do item e do rascunho" ("Resposta que exige foto").

**Blocked by:** 02 (Item Sim/Não ponta a ponta). Vale para todos os tipos que já estiverem liberados quando esta tarefa for implementada (03 e 04 não são pré-requisito).

**Status:** implementado em 15/12/2026; falta o aceite do dono do produto, a conferência no navegador e no aparelho (editor com a opção, cartão com a câmera, leitura) e o primeiro run no CI.

- [x] O editor mostra a opção "A resposta exige foto" nos tipos não foto liberados; a opção não existe para Foto (a foto já é a resposta).
- [x] O pacote do dia entrega a marca "exige foto" de cada item, e o app mostra a captura de foto dentro do cartão do item, travada até a Foto de fachada e só pela câmera ao vivo, com o limite de 1 foto por padrão.
- [x] O servidor recusa o envio de foto ligada a um item que não pede foto e a segunda foto de um item de limite 1, com a mensagem de limite existente; a foto de um item inativo ou de outra versão continua recusada.
- [x] O encerramento conta como coberto o item obrigatório que tem resposta válida e ao menos uma foto confirmada; resposta sem foto devolve 422 com "foto obrigatória para esta resposta" e o nome do item; o app lista o que falta em texto.
- [x] Item opcional que exige foto: se o Promotor responder, a foto passa a ser exigida para aquela resposta (não dá para responder sem foto); se ele não responder, nada trava.
- [x] Remover ou refazer a resposta de um item com foto mantém a regra do ticket 09 (em andamento, o Promotor apaga e refaz) e não deixa foto solta sem resposta de referência; o detalhe da Visita mostra a resposta e a foto juntas.
- [x] As fotos desse tipo contam no armazenamento de fotos da Empresa e seguem os mesmos avisos de piloto (ADR 0009) que as fotos de item de foto.
- [x] Testes pela API cobrem: marcar e publicar, recusa de foto em item que não pede, limite de 1, encerramento 422 sem foto e 200 com foto, item opcional, leitura por perfil e Empresa; testes de lógica pura cobrem o modelo de progresso do app para itens com foto.

## Andamento

- **Editor:** o item Sim/Não, Texto curto e Múltipla escolha ganhou a opção "A resposta exige foto", com a explicação (uma foto, tirada no cartão, e o que acontece no item opcional). O item de Foto não a tem e a apaga ao trocar de tipo; o servidor a ignora para Foto. A lista do editor mostra "· exige foto" (`itemListSummary`).
- **Servidor:** `POST /visits/:id/photos` só aceita foto de item de Foto ou de item cuja resposta exige foto; outro item recebe 422 `item_no_photo` ("Este item não pede foto."). O limite é 1 foto (item sem máximo), com a mensagem de limite já existente; item inativo, de outra versão e a trava da fachada seguem como antes.
- **Encerramento:** a resposta e a foto andam juntas (`validateChecklistAnswer`): respondeu sem foto dá "Foto obrigatória para esta resposta: <item>"; foto sem resposta dá "Foto sem resposta: responda o item ou remova a foto: <item>". Os dois travam também no item opcional; opcional sem resposta e sem foto não trava. A gravação da resposta continua sem cobrar a foto (ela é conferida no encerramento), para a resposta e a foto poderem chegar em qualquer ordem pela fila.
- **App:** o cartão do item mostra, abaixo da resposta, o estado da foto em texto, as miniaturas (enviada e na fila) e o botão "Tirar foto da resposta", pela mesma câmera, fila local e avisos das outras fotos; travado até a fachada. As peças de foto foram para `src/visit-photo-attachment.tsx` e o cartão de Foto passou a usá-las. O "falta" lista o item em texto.
- **Leitura:** o painel de fotos e checklist mostra a resposta e a foto no mesmo cartão (antes a foto de item de resposta cairia em "itens desativados").
- **Armazenamento:** a foto da resposta usa o mesmo caminho e conta no total de fotos da Empresa (teste confere o contador), com os mesmos avisos de piloto (ADR 0009).
- **Testes:** `tests/checklist-photo-answers.test.ts` (API e lógica pura) e `tests/checklist-photo-app.test.ts` (editor e progresso do app). Suíte: 1574 passaram; `tsc`, build e `coverage:lista` limpos.
- **Não verificado:** as telas no navegador/aparelho (a câmera em aparelho real), o envio da foto sem rede com a resposta, e o primeiro run no CI.
- **Fora deste ticket:** a marca "pontua" (ticket 06) e a correção da resposta pelo Admin. Não há remoção de resposta: o Promotor refaz a resposta, e a foto fica ligada ao item.
