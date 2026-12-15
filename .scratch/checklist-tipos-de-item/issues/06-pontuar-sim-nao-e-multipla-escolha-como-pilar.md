# 06: Pontuar Sim/Não e múltipla escolha como Pilar do Checklist

**What to build:** O Admin marca um item Sim/Não ou de múltipla escolha como "pontua", liga a um Pilar do Checklist e diz qual resposta vale ponto (Sim ou Não; uma ou mais opções). A Nota de uma Visita nova passa a usar as respostas do Promotor nesses itens, com a definição congelada na versão do Checklist fixada na Visita. Texto nunca pontua. O cálculo da Nota e a tela de Pilares e pesos já existem (este último, para foto, em `rotas-nota-e-importacao/05`); falta ligar a resposta real ao cálculo e a resposta certa ao editor. Spec: `checklist-tipos-de-item`, seção "Pontuação".

**Blocked by:** 02 (Item Sim/Não ponta a ponta), 04 (Item de múltipla escolha ponta a ponta) e `rotas-nota-e-importacao/05` (Pilares do Checklist e tela de pesos da Nota, que entrega a marca "pontua", o Pilar e a tela para foto).

**Status:** implementado em 15/12/2026 (Pilares e marca "pontua" no PR #38; lista dos itens que não pontuaram neste branch); falta o aceite do dono do produto e a conferência no navegador (tela "Ver nota" e detalhe da Visita).

- [x] No editor, um item Sim/Não ganha a marca "pontua", a escolha do Pilar e "vale ponto: Sim" ou "vale ponto: Não"; um item de múltipla escolha ganha a marca, o Pilar e a seleção de uma ou mais opções que valem ponto; a marca fica desabilitada no item de texto, e o servidor a recusa (422).
- [x] O servidor recusa salvar item que pontua sem Pilar, sem resposta certa, ou numa múltipla escolha em que todas as opções ou nenhuma valem ponto (suposição a confirmar, ver a spec), com mensagem em português; ao publicar, a definição vira parte do item imutável.
- [x] O pacote do dia nunca entrega a marca "pontua", o Pilar nem a resposta certa; o app e o Histórico do Promotor não os mostram.
- [x] A Nota de uma Visita completa nova inclui os Pilares do Checklist com os itens Sim/Não e múltipla escolha: acerto vale se a resposta é a certa (ou está entre as certas); item que pontua e não foi respondido vale 0 e o peso não é redistribuído, mesmo se o item é opcional; o Pilar vale acertos dividido por itens que pontuam, vezes 100, todos com o mesmo peso.
- [x] Exemplo conferido em teste: Pilar com dois itens Sim/Não, um certo e um errado, dá 50; somado a outro Pilar de peso 40 com valor 100 e peso 60 no primeiro, a Nota fica 70 (mesma conta do runbook da Nota).
- [x] Uma versão posterior do Checklist (outra resposta certa, outro Pilar) ou uma troca de pesos não muda a Nota gravada em Visita antiga; "o que não pontuou" cita o item errado ou sem resposta em fato contável, sem revelar a resposta certa.
- [x] O detalhe da Visita do Admin e do Supervisor da Região mostra o valor de cada Pilar do Checklist e os itens que não pontuaram; o Supervisor de outra Região recebe "não encontrado"; a Diretoria só vê médias agregadas; o Promotor vê a Nota e o que não pontuou na tela "Ver nota", sem a resposta certa.
- [x] O aviso pendente do ticket `rotas-nota-e-importacao/05` ("Sim/Não e múltipla escolha só são ligados se esses tipos já existirem") é resolvido e a pendência sai do runbook da Nota.
- [x] Testes pela API cobrem: salvar e publicar item que pontua (Sim/Não e múltipla escolha), recusas (texto, sem Pilar, sem resposta certa, todas as opções certas), Nota de uma Visita real com Pilar do Checklist, congelamento na versão, que o pacote do dia não traz a resposta certa e a leitura por perfil; testes de domínio da Nota continuam passando.

## Andamento (15/12/2026)

- A maior parte deste ticket foi entregue junto com `rotas-nota-e-importacao/05` (PR #38): marca "pontua" para Sim/Não e múltipla escolha, Pilar, resposta certa, recusas do servidor, Nota com respostas reais, congelamento na versão, sigilo da resposta certa e leitura por perfil. A pendência do runbook da Nota saiu.
- Faltava citar o item errado em "o que não pontuou". Agora o detalhe do Pilar do Checklist lista pelo nome (rótulo da pergunta) até 5 itens errados ou sem resposta, com "e mais N" para o resto, sem revelar a resposta certa. O texto é gravado com a nota, então Visita antiga não muda. Teste de domínio (`tests/execution-score.test.ts`) e de API (`tests/checklist-scoring-api.test.ts`).
- Decisão do dono do produto a confirmar: o Promotor vê esse nome na tela "Ver nota". O rótulo da pergunta ele já vê no app; o texto da nota só junta o rótulo ao resultado.
- Não verificado em navegador real: tela "Ver nota" do Promotor e detalhe da Visita do Admin e do Supervisor com Pilar do Checklist.
