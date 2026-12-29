# 07: Desfazer a última importação de cada cadastro

**What to build:** O Admin desfaz o último lote de cada cadastro (Regiões, Produtos, PDVs, Produtos por PDV, Promotores e Rotas) por até 7 dias, restaurando em vez de excluir: o que o lote criou e ninguém usou é excluído, o que criou e tem uso é desativado, e o que atualizou volta ao valor anterior só nos campos que ninguém mudou depois. Hoje o lote guarda apenas quem, quando e contagens. Spec: `rotas-nota-e-importacao`, seção "Desfazer importação"; ticket 27, item 12.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Cada lote gravado passa a guardar o que criou e os valores anteriores do que atualizou, sem guardar a planilha, nem senhas, nem valores de célula além do necessário para restaurar campos de cadastro.
- [ ] A tela "Importações" oferece "Desfazer" só no último lote de cada cadastro e até 7 dias depois; lote mais antigo, ou que não é o último do cadastro, mostra o motivo da recusa.
- [ ] Criado e sem uso é excluído; criado e com uso (Visita, Rota, Promotor com histórico) é desativado, nunca apagado.
- [ ] Atualizado volta ao valor anterior só nos campos que ninguém mudou depois; o resto aparece na lista "não voltaram" com o motivo (por exemplo, "3 PDVs editados depois").
- [ ] Lote de Rotas: as listas voltam ao que eram antes, só de hoje em diante; dia fechado nunca é tocado; quando a Revisão da Rota do ticket 01 estiver disponível, o desfazer é registrado como nova revisão. Visita nunca é apagada.
- [ ] Lote de Promotores: o acesso criado é removido ou desativado também no banco de controle, sem deixar nome de usuário preso.
- [ ] O desfazer aparece em "Importações" com quem, quando e as contagens (restaurados, excluídos, desativados, não voltaram).
- [ ] Desfazer duas vezes seguidas é seguro: a segunda recusa, sem alterar nada.
- [ ] Só o Admin desfaz; Admin terceiro segue a decisão pendente do dono do produto; Admin de outra Empresa recebe "não encontrado".
- [ ] Testes pela API cobrem, para cada tipo de cadastro, criado sem uso, criado com uso, atualizado e depois editado, lote que não é o último, lote com mais de 7 dias e desfazer repetido.

**A conferir (anotado pelo ticket 09, 29/12/2026):** o desfazer restaura a Classe anterior do PDV como qualquer outro campo atualizado pela planilha.
