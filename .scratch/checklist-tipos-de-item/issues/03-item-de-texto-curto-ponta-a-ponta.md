# 03: Item de texto curto ponta a ponta

**What to build:** O Admin cria um item de texto curto (por exemplo, "Observação sobre a gôndola"), obrigatório ou opcional, e o Promotor o responde digitando, com contador de caracteres. A resposta segue o mesmo caminho do Sim/Não (gravação, refazer, encerramento, leitura) e nunca pontua na Nota. Spec: `checklist-tipos-de-item`, seção "Modelo do item e do rascunho" (limites) e "Out of Scope".

**Blocked by:** 02 (Item Sim/Não ponta a ponta), que entrega o caminho de resposta de Checklist.

**Status:** implementado em 14/12/2026; falta o aceite do dono do produto, a conferência no navegador e no aparelho (editor, campo com contador, leitura) e o primeiro run no CI. A marca "pontua" ainda não existe no cadastro (vem com `rotas-nota-e-importacao/05` e o ticket 06 deste spec); o critério dela fica aberto até lá.

- [x] Texto curto vira um tipo liberado no editor, com a pergunta e a marca de obrigatório; o editor explica o limite ao Admin.
- [x] A resposta é validada no servidor: texto, sem espaços nas pontas, de 1 a 500 caracteres (suposição a confirmar, ver a spec); vazio ou acima do limite é recusado com motivo em português; item obrigatório sem texto trava o encerramento, item opcional sem texto não.
- [x] O app mostra um campo com contador (por exemplo, "120 de 500"), preserva o que foi digitado se a tela fechar antes de responder (rascunho local) e envia a resposta de forma idempotente, como os demais tipos.
- [x] A resposta é gravada e lida como texto simples: caracteres de marcação ou HTML não são interpretados no painel nem no app (aparecem como texto).
- [x] O detalhe da Visita do Admin e do Supervisor da Região mostra a pergunta e o texto respondido; o Histórico do Promotor também; a Diretoria não recebe linha individual.
- [ ] (aberto: a marca não existe ainda) O editor desabilita a marca "pontua" para esse tipo e o servidor a recusa (texto nunca pontua; ticket 12, item 2).
- [x] Testes pela API cobrem: texto válido, vazio, só espaços, no limite e acima do limite, obrigatório sem resposta no encerramento, refazer, idempotência, leitura por perfil e que o texto malicioso não é executado ao ser lido; testes de lógica pura cobrem o contador e a validação do editor.

## Andamento

- **Tipo liberado:** `text` entrou em `RELEASED_ITEM_TYPES`; o editor lista Texto curto e explica o limite de 500 caracteres e que texto nunca pontua (`itemTypeHint`). O rascunho já aceitava o tipo sem fotos nem opções.
- **Limite e validação (suposição a confirmar):** de 1 a 500 caracteres depois de tirar os espaços das pontas, contados como a pessoa conta (emoji vale 1). `textAnswerProblem`, `textAnswerLength` e `textCounterLabel` em `src/checklist-item-types.ts`; `validateChecklistAnswer` (`src/visit-domain.ts`) aplica a regra, então a gravação e o encerramento concordam. O servidor grava o texto já aparado (`normalizeSubmittedAnswer`); texto só de espaços vale como resposta que não veio.
- **App:** o item de texto é uma etapa da central, na ordem do Checklist e travada até a fachada, com campo, contador ("120 de 500"), botão "Salvar resposta"/"Atualizar resposta" e aviso "Texto ainda não enviado". O que foi digitado fica como rascunho no aparelho (`src/checklist-text-draft.ts`) até a resposta ser enviada ou entrar na caixa de saída. Os cartões de resposta foram para `src/visit-answer-cards.tsx`.
- **Leitura:** o painel de fotos e checklist mostra o texto respondido em parágrafo próprio (escapado pelo React, sem interpretar marcação); a API devolve o texto como veio gravado. Mesmos perfis do ticket 02.
- **Testes:** `tests/checklist-text-answers.test.ts` (API e lógica pura) e `tests/checklist-text-app.test.ts` (rascunho local, progresso). Testes dos tickets 01 e 02 que usavam Texto como "tipo não liberado" passaram a usar Múltipla escolha.
- **Não verificado:** as telas no navegador/aparelho e o primeiro run no CI.
