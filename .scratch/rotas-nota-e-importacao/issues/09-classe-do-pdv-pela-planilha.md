# 09: Classe do PDV gravada pela planilha de PDVs

**What to build:** A coluna Classe da planilha de PDVs passa a valer. Hoje ela é lida e conferida (A, B ou C), mas descartada com um aviso dizendo que o cadastro não tem Classe, embora o cadastro de PDV já tenha a Classe desde a Frequência de visita. O Admin carrega ou atualiza a Classe de muitos PDVs de uma vez, sem passar PDV por PDV pela tela, e o relatório "PDVs em atraso" e a sugestão de PDVs na Rota passam a usar o que veio da planilha. Spec: `rotas-nota-e-importacao`, seção "Classe do PDV pela planilha"; ticket 27 (colunas do PDV) e ticket 13 (Classe e Frequência).

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] PDV novo criado pela planilha com Classe preenchida nasce com essa Classe; com a célula vazia, nasce com C, como no cadastro pela tela.
- [ ] Reimportar um PDV existente com Classe preenchida e diferente da atual atualiza a Classe. Célula vazia nunca muda a Classe existente e nunca a "apaga".
- [ ] A conferência conta a mudança de Classe: uma linha em que só a Classe mudou aparece como "Atualizado"; se a Classe da planilha é igual à atual (e nada mais mudou), aparece como "Sem mudança". Reenviar o mesmo arquivo depois de gravar mostra tudo como "Sem mudança", sem lote novo.
- [ ] A Classe aceita A, B ou C em maiúscula ou minúscula e é gravada em maiúscula. Valor fora desse conjunto é erro da linha (coluna Classe, valor original no arquivo de erros), não do arquivo: as demais linhas válidas continuam gravando e a linha inválida não altera nada do PDV, nem os outros campos.
- [ ] O aviso "a coluna Classe é lida mas ainda não é gravada" desaparece da conferência, do modelo .xlsx (dica da coluna) e do guia de carga inicial; o guia e o roteiro de frequência passam a dizer que a Classe vem pela planilha ou pela tela.
- [ ] O lote registra quem e quando, como todo lote de PDVs, e o resumo do lote inclui quantos PDVs mudaram de Classe. Se a mudança de Classe pela tela do Admin passar a ter trilha própria, a da planilha segue o mesmo formato; hoje a tela não tem trilha separada, então este ticket não cria uma só para a planilha.
- [ ] PDV que só muda de Classe pela planilha não entra na lista de impacto em Rotas nem exige confirmação (Classe não mexe em Rota; só a mudança de Região e a desativação mexem).
- [ ] Só o Admin importa; Supervisor, Promotor e Diretoria recebem recusa; um Admin de outra Empresa não vê nem altera PDV da Empresa dona do lote.
- [ ] Testes pela API (mesmo padrão dos testes de importação existentes, com `createAppHarness`) cobrem: criar com Classe, criar sem Classe (vale C), atualizar a Classe, célula vazia que preserva a Classe, minúscula aceita, valor inválido derrubando só a linha, "Sem mudança" ao reenviar o mesmo arquivo, e o PDV importado aparecendo no relatório "PDVs em atraso" com o intervalo da Classe nova.
- [ ] O desfazer da importação (ticket `07-desfazer-importacao`) restaura a Classe anterior como qualquer outro campo atualizado; se o 07 ainda não estiver pronto, isso fica anotado nele como critério a conferir, sem bloquear este ticket.

## Implementação (29/12/2026)

Branch `feat/classe-do-pdv-pela-planilha`, sem migration.

- **Conferência:** além das contagens, lista os PDVs que mudam de Classe (linha, nome, Classe atual e nova), até 300.
- **Histórico:** o resumo do lote ("2 PDVs mudaram de Classe") fica na coluna `note` de `import_batches`, que já existia.
- **Testes:** `tests/import-pdv-class.test.ts`.
- **Conferido no navegador (local):** a Conferência, a gravação e o resumo no histórico, com PDVs fictícios.
