# 14: Admin anula Visita

**What to build:** no detalhe de uma Visita encerrada, o Admin anula, com motivo. A regra já estava decidida (ticket v2/05; v2/09, itens 1 e "Anulada"; v2/12, itens 9 e 18; v2/20, item 9) e não estava construída: o banco e os relatórios já conheciam a anulação, mas nada a gravava. Visita nunca é excluída.

**Blocked by:** 13 (encerrar Visita: a Visita em andamento é encerrada antes de anular).

**Status:** implementado em 27/12/2026; o dono do produto testou na máquina local e disse que funcionou

- [ ] O Admin vê "Anular Visita" no detalhe de uma Visita concluída ou incompleta; Supervisor, Diretoria e Promotor não veem e o servidor recusa.
- [ ] O motivo é obrigatório (5 a 500 caracteres) e a janela avisa que o Promotor o lê. Não dá para desfazer.
- [ ] A Visita anulada sai das notas, da Cobertura, do Resumo e dos relatórios. Na tela Visitas só aparece com o filtro "Anulada".
- [ ] O Promotor vê a Visita marcada "Anulada", com o motivo, e pode visitar o mesmo PDV de novo no mesmo dia.
- [ ] As pendências de revisão da Visita saem da lista como decididas, e fica uma linha "Visita anulada" com quem anulou (numa sessão de suporte, "Suporte Primor").
- [ ] Nada que chegue depois é aceito numa Visita anulada, mesmo feito antes de a anular.
- [ ] Anular duas vezes, ou uma Visita em andamento, é recusado sem mudar nada. Outra Empresa não enxerga a Visita.

Fora deste ticket: anular direto pela tela Revisão, desfazer anulação, corrigir respostas.

## Notas da implementação

- Sem migration: as colunas de anulação já existiam na Visita. A trilha é uma linha já decidida na revisão (`annulled`).
- O Promotor recebe no pacote de campo a Visita anulada nos últimos 7 dias, mesmo que ela seja mais antiga que isso.
- Foto registrada antes e ainda sem os arquivos é recusada depois da anulação; o app a marca como recusada e não reenvia.
- Os detalhes abertos a partir dos relatórios de Conteúdo recarregam o relatório depois de anular.
