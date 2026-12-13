# 06: "Nota ao sincronizar" e tela de resultado da Visita no app do Promotor

**What to build:** Ao encerrar uma Visita, o Promotor vê o resultado: nota (0 a 100), o valor de cada Pilar e o que não pontuou, em fatos contáveis. Enquanto a Visita ainda está na fila de envio, vê "nota ao sincronizar" e, quando o servidor aceita a Visita, a nota aparece sozinha. Hoje só existe o "Ver nota" no Histórico para Visita já sincronizada. Spec: `rotas-nota-e-importacao`, seção "Nota ao sincronizar e resultado da Visita"; tickets 12 (itens 16 a 18) e 29.

**Blocked by:** fila-offline/02 (envio FIFO idempotente); 05 (Pilares do Checklist e tela de pesos, para que o resultado mostre os Pilares do Checklist)

**Status:** ready-for-agent

- [ ] Ao concluir uma Visita, o app mostra a tela de resultado: nota, valor de cada Pilar e, para o que não pontuou, fatos contáveis ("3 de 20 Produtos sem gôndola", "preço de 4 Produtos fora de ±5%"), nunca o preço sugerido nem o valor-alvo.
- [ ] Visita ainda na fila mostra "nota ao sincronizar"; quando o servidor aceita a Visita, o app busca a nota e substitui o texto, sem o Promotor fazer nada. A nota vem sempre do servidor; o app nunca a calcula.
- [ ] Visita incompleta mostra "Sem nota" com o motivo, nunca zero; Visita completa sem Pilar aplicável também é "Sem nota", com a razão.
- [ ] Visita anulada mostra "Anulada" com o motivo escrito pelo Admin; Visita corrigida mostra "corrigida pelo Admin em dd/mm" sem o valor anterior. O fluxo de anulação e correção em si fica fora deste ticket; a tela exibe o estado quando existir.
- [ ] A tela de resultado e o "Ver nota" do Histórico mostram o mesmo conteúdo; sem rede, mostram o que já está no aparelho e "nota ao sincronizar" para o que não está.
- [ ] O que o Promotor vê não inclui Sinal antifraude, nome nem nota de colega.
- [ ] O estado da tela (nota pronta, aguardando sincronização, sem nota, anulada, corrigida) é decidido por uma função de lógica pura, testada sem navegador.
- [ ] Testes pela API cobrem o conteúdo devolvido ao Promotor dono da Visita (sem preço sugerido) e a recusa para Promotor de outra Visita; testes de lógica pura cobrem os estados da tela e a transição de "ao sincronizar" para a nota.
