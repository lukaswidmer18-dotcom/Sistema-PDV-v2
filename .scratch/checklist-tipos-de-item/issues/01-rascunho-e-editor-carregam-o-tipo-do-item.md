# 01: Rascunho e editor do Checklist passam a carregar o tipo do item

**What to build:** Prefactor sem mudança de comportamento para o Admin. Cada item do rascunho do Checklist passa a ter um tipo (Foto, Sim/Não, Texto curto, Múltipla escolha), opções (só para a múltipla escolha) e a marca "a resposta exige foto", do editor ao banco e de volta. Hoje o servidor grava todo item como foto e o editor mostra o seletor de tipo travado; qualquer item de outro tipo bloqueia a edição inteira. Depois desta tarefa existe um único lugar que diz quais tipos estão liberados; só Foto está. Os próximos tickets liberam um tipo por vez, cada um junto do que o Promotor precisa para respondê-lo. Spec: `checklist-tipos-de-item`, seções "Modelo do item e do rascunho" e "Divergências" (itens 1, 2 e 7).

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] O corpo do rascunho aceita o tipo, as opções e a marca "exige foto" de cada item; sem tipo informado (cliente antigo), vale Foto, como hoje.
- [ ] Um tipo ainda não liberado (Sim/Não, Texto, Múltipla escolha) é recusado com 422 e mensagem em português ("este tipo de item ainda não está disponível"); Foto segue igual, inclusive mínimo e máximo de fotos.
- [ ] A leitura da configuração do Checklist devolve o tipo, as opções e a marca "exige foto" de cada item (e não filtra mais só os de foto). O contador de itens "não suportados" passa a contar só itens de tipo não liberado.
- [ ] Se uma versão já tem um item de tipo ainda não liberado (criado fora do editor), o editor continua bloqueando a edição com a mensagem atual, e o servidor continua recusando com 409; para os tipos liberados esse bloqueio não existe.
- [ ] O modelo do editor (cliente) carrega o tipo e as opções de cada item, valida por tipo (a regra de fotos só vale para Foto) e envia no rascunho; o seletor de tipo do editor passa a listar só os tipos liberados (hoje só Foto) em vez de ficar travado.
- [ ] A lista de tipos liberados fica num só lugar no servidor e no cliente, e o teste falha se os dois divergirem.
- [ ] A publicação, o pacote do dia entregue ao Promotor, o encerramento e as fotos se comportam exatamente como antes para um Checklist só de fotos (os testes existentes de rascunho, publicação, pacote e encerramento continuam passando sem alteração).
- [ ] Testes pela API cobrem: rascunho de foto com e sem tipo explícito, recusa 422 de tipo não liberado, leitura da configuração com tipo, e que um Admin de outra Empresa não vê nem altera o rascunho.
