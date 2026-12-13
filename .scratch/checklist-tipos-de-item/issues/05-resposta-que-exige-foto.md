# 05: Resposta que exige foto

**What to build:** O Admin marca num item Sim/Não, Texto ou Múltipla escolha que a resposta exige foto (por exemplo, "Ponto extra montado? Sim, com foto do ponto extra"). O Promotor tira a foto no mesmo cartão do item, pela câmera ao vivo como em qualquer foto, e a Visita só encerra com a resposta e a foto. O banco, as fotos de Checklist e o validador de resposta já preveem esse vínculo (o ticket 09 diz "a resposta pode exigir foto"); falta o editor, o cartão do app e a leitura. Spec: `checklist-tipos-de-item`, seção "Modelo do item e do rascunho" ("Resposta que exige foto").

**Blocked by:** 02 (Item Sim/Não ponta a ponta). Vale para todos os tipos que já estiverem liberados quando esta tarefa for implementada (03 e 04 não são pré-requisito).

**Status:** ready-for-agent

- [ ] O editor mostra a opção "A resposta exige foto" nos tipos não foto liberados; a opção não existe para Foto (a foto já é a resposta).
- [ ] O pacote do dia entrega a marca "exige foto" de cada item, e o app mostra a captura de foto dentro do cartão do item, travada até a Foto de fachada e só pela câmera ao vivo, com o limite de 1 foto por padrão.
- [ ] O servidor recusa o envio de foto ligada a um item que não pede foto e a segunda foto de um item de limite 1, com a mensagem de limite existente; a foto de um item inativo ou de outra versão continua recusada.
- [ ] O encerramento conta como coberto o item obrigatório que tem resposta válida e ao menos uma foto confirmada; resposta sem foto devolve 422 com "foto obrigatória para esta resposta" e o nome do item; o app lista o que falta em texto.
- [ ] Item opcional que exige foto: se o Promotor responder, a foto passa a ser exigida para aquela resposta (não dá para responder sem foto); se ele não responder, nada trava.
- [ ] Remover ou refazer a resposta de um item com foto mantém a regra do ticket 09 (em andamento, o Promotor apaga e refaz) e não deixa foto solta sem resposta de referência; o detalhe da Visita mostra a resposta e a foto juntas.
- [ ] As fotos desse tipo contam no armazenamento de fotos da Empresa e seguem os mesmos avisos de piloto (ADR 0009) que as fotos de item de foto.
- [ ] Testes pela API cobrem: marcar e publicar, recusa de foto em item que não pede, limite de 1, encerramento 422 sem foto e 200 com foto, item opcional, leitura por perfil e Empresa; testes de lógica pura cobrem o modelo de progresso do app para itens com foto.
