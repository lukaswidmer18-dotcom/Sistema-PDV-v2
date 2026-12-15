# 04: Item de múltipla escolha ponta a ponta

**What to build:** O Admin cria um item de múltipla escolha com a pergunta e uma lista de opções (por exemplo, "Situação da gôndola: Cheia, Parcial, Vazia"), e o Promotor escolhe exatamente uma opção. A resposta segue o caminho do Sim/Não (gravação, refazer, encerramento, leitura). A opção escolhida é guardada junto com a lista de opções da versão da época, para o histórico ser lido sem depender da versão atual. Spec: `checklist-tipos-de-item`, seção "Modelo do item e do rascunho".

**Blocked by:** 02 (Item Sim/Não ponta a ponta), que entrega o caminho de resposta de Checklist.

**Status:** implementado em 15/12/2026; falta o aceite do dono do produto, a conferência no navegador e no aparelho (editor com a lista de opções, lista de seleção no app, leitura) e o primeiro run no CI. Limites de 2 a 10 opções e 1 a 80 caracteres seguem como suposição a confirmar.

- [x] Múltipla escolha vira um tipo liberado; o editor pede de 2 a 10 opções, cada uma de 1 a 80 caracteres (suposição a confirmar, ver a spec), recusa opção vazia ou repetida (ignorando caixa e acento) e mostra ao Admin a lista na ordem em que o Promotor a verá; é possível reordenar, adicionar e remover opções no rascunho.
- [x] A lista de opções faz parte do item publicado e é imutável com a versão; mudar uma opção exige rascunho novo e versão nova.
- [x] A resposta é validada no servidor: precisa ser exatamente uma das opções da versão fixada na Visita; opção que não existe (inclusive de uma versão mais nova ou mais antiga) é recusada com "escolha uma opção válida"; obrigatório sem escolha trava o encerramento, opcional não.
- [x] O pacote do dia entrega a pergunta e as opções, e o app as mostra como lista de seleção única, na ordem do Admin, com a opção escolhida em destaque e o texto "respondido".
- [x] O detalhe da Visita do Admin e do Supervisor da Região mostra a pergunta e a opção escolhida, mesmo se a opção deixou de existir em versões novas; o Histórico do Promotor mostra a resposta depois de encerrada.
- [x] Refazer a resposta, idempotência por identificador do cliente e o envio sem rede se comportam como nos tipos anteriores.
- [x] Testes pela API cobrem: criar com 2, 10 e 11 opções, opção repetida, publicar, escolha válida e inválida, uma opção de outra versão, encerramento 422 e 200, leitura por perfil e Empresa; testes de lógica pura cobrem a validação do editor e o modelo de progresso do app.

## Andamento

- **Tipo liberado:** `multiple_choice` entrou em `RELEASED_ITEM_TYPES`; os quatro tipos estão liberados. O guarda que bloqueia rascunho e edição com tipo não liberado continua no código para tipos futuros e passou a ser testado por mock em `tests/checklist-unreleased-guard.test.ts`.
- **Editor:** `src/checklist-choices-editor.tsx` mostra a lista de opções na ordem do Promotor, com subir, descer, remover e adicionar, contador "N de 10 opções (mínimo 2)" e o motivo da recusa em tempo real (`choicesProblem`). Ao trocar o tipo para Múltipla escolha o item nasce com duas opções vazias. `finalizeItem` apara rótulo e opções ao fechar o item. A lista da tela mostra "Múltipla escolha · N opções".
- **Imutabilidade:** a lista (`choices_json`) é imutável com a versão publicada (gatilho do banco); mudar opção exige rascunho e versão nova.
- **Resposta:** a validação já existente (`validateChecklistAnswer`) exige que a resposta seja exatamente uma opção da versão fixada na Visita; a comparação é exata (caixa, acento e espaços contam). Escolha fora da lista, de outro item ou de versão diferente: 422 "Escolha uma opção válida".
- **App:** a etapa mostra a lista de seleção única (`ChoiceCard`, `role="radiogroup"`) na ordem do Admin, com a escolhida em destaque, " · escolhida" e o chip "Respondido". Tocar uma opção envia na hora (sem botão de confirmar); sem rede, a resposta entra na caixa de saída como as demais. Item com menos de 2 opções vindo do servidor vira etapa não suportada, com aviso em texto.
- **Leitura:** o painel de fotos e checklist mostra a opção escolhida (também de versão antiga, com opção que sumiu depois); o Histórico do Promotor idem.
- **Testes:** `tests/checklist-choice-answers.test.ts` (API e lógica pura), `tests/checklist-choice-app.test.ts` (editor e progresso), `tests/checklist-unreleased-guard.test.ts`. Testes dos tickets 01 a 03 que usavam Múltipla escolha como "tipo não liberado" foram removidos ou reescritos. Suíte: 1539 passaram, 1 ignorado, 6 todo; build e `tsc` limpos.
- **Não verificado:** as telas no navegador/aparelho, o envio sem rede em aparelho real e o primeiro run no CI.
- **Fora deste ticket:** foto exigida pela resposta (ticket 05), pontuação (ticket 06) e correção da resposta pelo Admin.
