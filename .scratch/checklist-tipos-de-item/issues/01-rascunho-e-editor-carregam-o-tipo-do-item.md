# 01: Rascunho e editor do Checklist passam a carregar o tipo do item

**What to build:** Prefactor sem mudança de comportamento para o Admin. Cada item do rascunho do Checklist passa a ter um tipo (Foto, Sim/Não, Texto curto, Múltipla escolha), opções (só para a múltipla escolha) e a marca "a resposta exige foto", do editor ao banco e de volta. Hoje o servidor grava todo item como foto e o editor mostra o seletor de tipo travado; qualquer item de outro tipo bloqueia a edição inteira. Depois desta tarefa existe um único lugar que diz quais tipos estão liberados; só Foto está. Os próximos tickets liberam um tipo por vez, cada um junto do que o Promotor precisa para respondê-lo. Spec: `checklist-tipos-de-item`, seções "Modelo do item e do rascunho" e "Divergências" (itens 1, 2 e 7).

**Blocked by:** None (can start immediately).

**Status:** implementado em 14/12/2026; falta o aceite do dono do produto, a conferência do editor no navegador com um Admin real e o primeiro run no CI

- [x] O corpo do rascunho aceita o tipo, as opções e a marca "exige foto" de cada item; sem tipo informado (cliente antigo), vale Foto, como hoje.
- [x] Um tipo ainda não liberado (Sim/Não, Texto, Múltipla escolha) é recusado com 422 e mensagem em português ("este tipo de item ainda não está disponível"); Foto segue igual, inclusive mínimo e máximo de fotos.
- [x] A leitura da configuração do Checklist devolve o tipo, as opções e a marca "exige foto" de cada item (e não filtra mais só os de foto). O contador de itens "não suportados" passa a contar só itens de tipo não liberado.
- [x] Se uma versão já tem um item de tipo ainda não liberado (criado fora do editor), o editor continua bloqueando a edição com a mensagem atual, e o servidor continua recusando com 409; para os tipos liberados esse bloqueio não existe.
- [x] O modelo do editor (cliente) carrega o tipo e as opções de cada item, valida por tipo (a regra de fotos só vale para Foto) e envia no rascunho; o seletor de tipo do editor passa a listar só os tipos liberados (hoje só Foto) em vez de ficar travado.
- [x] A lista de tipos liberados fica num só lugar no servidor e no cliente, e o teste falha se os dois divergirem.
- [x] A publicação, o pacote do dia entregue ao Promotor, o encerramento e as fotos se comportam exatamente como antes para um Checklist só de fotos (os testes existentes de rascunho, publicação, pacote e encerramento continuam passando sem alteração).
- [x] Testes pela API cobrem: rascunho de foto com e sem tipo explícito, recusa 422 de tipo não liberado, leitura da configuração com tipo, e que um Admin de outra Empresa não vê nem altera o rascunho.

## Andamento

- **Onde fica a lista única:** `src/checklist-item-types.ts` (`RELEASED_ITEM_TYPES`, hoje só `photo`). O servidor (`checklist-domain`, `checklist-storage`) e o editor (`checklist-editor-model`, seletor da tela) leem esse mesmo módulo. Os tickets 02 a 04 liberam um tipo cada, acrescentando o nome à lista. `tests/checklist-item-types.test.ts` falha se o servidor e o seletor do editor divergirem.
- **Tipo não liberado:** 422 com "Este tipo de item ainda não está disponível (Sim/Não)." e nada é gravado. Tipo que não existe: 400.
- **Leitura:** `GET /api/checklist/config` devolve todos os itens da versão (tipo, opções, `photo_required`), e `unsupportedItems` conta só os de tipo não liberado. O item de tipo não liberado aparece na lista do editor, sem botão de edição, e o bloqueio da edição (409) continua.
- **Validação já pronta para os próximos tipos:** opções (2 a 10, até 80 caracteres, sem repetição ignorando caixa e acento), opções só na múltipla escolha, marca "exige foto" só nos tipos que não são Foto (no item de Foto é ignorada). Os testes liberam os tipos só dentro do teste para provar essas regras.
- **O que a tela ainda não tem:** campos de opções e a caixa "a resposta exige foto" aparecem só quando cada tipo for liberado (tickets 02 a 05). Hoje o seletor lista só Foto.
- **Testes existentes alterados:** só os que fixavam o formato antigo do que o editor envia e do que a leitura devolve (`checklist-editor-model.test`: payload e itens; `checklist-publish.test`: item de texto agora aparece na leitura e o formato do item de Foto lido pelo validador). Publicação, pacote do dia, encerramento e fotos não mudaram e seus testes passaram sem alteração.
- **Verificado:** `tsc`, build e `npm run test:coverage` (1450 testes, cobertura das regras 96,03%, depois de atualizar sobre a main com as Chaves por Empresa e os campos ajustáveis).
- **Não verificado:** o editor no navegador (o login de Admin exige segundo fator; só `tsc`, build e testes do modelo cobrem a tela) e o primeiro run no CI.
