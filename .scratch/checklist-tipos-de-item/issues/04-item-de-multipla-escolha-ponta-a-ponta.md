# 04: Item de múltipla escolha ponta a ponta

**What to build:** O Admin cria um item de múltipla escolha com a pergunta e uma lista de opções (por exemplo, "Situação da gôndola: Cheia, Parcial, Vazia"), e o Promotor escolhe exatamente uma opção. A resposta segue o caminho do Sim/Não (gravação, refazer, encerramento, leitura). A opção escolhida é guardada junto com a lista de opções da versão da época, para o histórico ser lido sem depender da versão atual. Spec: `checklist-tipos-de-item`, seção "Modelo do item e do rascunho".

**Blocked by:** 02 (Item Sim/Não ponta a ponta), que entrega o caminho de resposta de Checklist.

**Status:** ready-for-agent

- [ ] Múltipla escolha vira um tipo liberado; o editor pede de 2 a 10 opções, cada uma de 1 a 80 caracteres (suposição a confirmar, ver a spec), recusa opção vazia ou repetida (ignorando caixa e acento) e mostra ao Admin a lista na ordem em que o Promotor a verá; é possível reordenar, adicionar e remover opções no rascunho.
- [ ] A lista de opções faz parte do item publicado e é imutável com a versão; mudar uma opção exige rascunho novo e versão nova.
- [ ] A resposta é validada no servidor: precisa ser exatamente uma das opções da versão fixada na Visita; opção que não existe (inclusive de uma versão mais nova ou mais antiga) é recusada com "escolha uma opção válida"; obrigatório sem escolha trava o encerramento, opcional não.
- [ ] O pacote do dia entrega a pergunta e as opções, e o app as mostra como lista de seleção única, na ordem do Admin, com a opção escolhida em destaque e o texto "respondido".
- [ ] O detalhe da Visita do Admin e do Supervisor da Região mostra a pergunta e a opção escolhida, mesmo se a opção deixou de existir em versões novas; o Histórico do Promotor mostra a resposta depois de encerrada.
- [ ] Refazer a resposta, idempotência por identificador do cliente e o envio sem rede se comportam como nos tipos anteriores.
- [ ] Testes pela API cobrem: criar com 2, 10 e 11 opções, opção repetida, publicar, escolha válida e inválida, uma opção de outra versão, encerramento 422 e 200, leitura por perfil e Empresa; testes de lógica pura cobrem a validação do editor e o modelo de progresso do app.
