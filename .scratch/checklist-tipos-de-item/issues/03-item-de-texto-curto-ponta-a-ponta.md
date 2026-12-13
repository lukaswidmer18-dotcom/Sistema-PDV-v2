# 03: Item de texto curto ponta a ponta

**What to build:** O Admin cria um item de texto curto (por exemplo, "Observação sobre a gôndola"), obrigatório ou opcional, e o Promotor o responde digitando, com contador de caracteres. A resposta segue o mesmo caminho do Sim/Não (gravação, refazer, encerramento, leitura) e nunca pontua na Nota. Spec: `checklist-tipos-de-item`, seção "Modelo do item e do rascunho" (limites) e "Out of Scope".

**Blocked by:** 02 (Item Sim/Não ponta a ponta), que entrega o caminho de resposta de Checklist.

**Status:** ready-for-agent

- [ ] Texto curto vira um tipo liberado no editor, com a pergunta e a marca de obrigatório; o editor explica o limite ao Admin.
- [ ] A resposta é validada no servidor: texto, sem espaços nas pontas, de 1 a 500 caracteres (suposição a confirmar, ver a spec); vazio ou acima do limite é recusado com motivo em português; item obrigatório sem texto trava o encerramento, item opcional sem texto não.
- [ ] O app mostra um campo com contador (por exemplo, "120 de 500"), preserva o que foi digitado se a tela fechar antes de responder (rascunho local) e envia a resposta de forma idempotente, como os demais tipos.
- [ ] A resposta é gravada e lida como texto simples: caracteres de marcação ou HTML não são interpretados no painel nem no app (aparecem como texto).
- [ ] O detalhe da Visita do Admin e do Supervisor da Região mostra a pergunta e o texto respondido; o Histórico do Promotor também; a Diretoria não recebe linha individual.
- [ ] O editor desabilita a marca "pontua" para esse tipo e o servidor a recusa (texto nunca pontua; ticket 12, item 2).
- [ ] Testes pela API cobrem: texto válido, vazio, só espaços, no limite e acima do limite, obrigatório sem resposta no encerramento, refazer, idempotência, leitura por perfil e que o texto malicioso não é executado ao ser lido; testes de lógica pura cobrem o contador e a validação do editor.
