# 06: Ranking de Regiões por Empresa

**What to build:** Admin, Supervisor e Diretoria passam a ver o Ranking de Regiões, calculado por Empresa e nunca misturando Empresas, com a mesma conta do Ranking dos Promotores: Nota média 50 e Cobertura 50. A Nota média da Região é a média das Visitas completas dela; a Cobertura é a soma das entradas com Visita completa sobre a soma das entradas encerradas. Região sem entrada de Rota encerrada no período aparece "Sem posição" com o motivo, nunca 0 ou 100 por acaso. Empate divide a posição. Sem mínimo de Visitas e sem ajuste por dificuldade de território. O Admin vê todas as Regiões da Empresa, o Supervisor só as dele, e a Diretoria lê o Ranking de Regiões de cada Empresa em separado (compara Regiões, não pessoas; a regra de "pesos próprios" e de agrupar Região com menos de 3 Promotores vale como no ticket 05).

**Blocked by:** 05 (Resumo do Supervisor e da Diretoria: reaproveita a Cobertura por soma de entradas, o agrupamento de Região pequena e os endpoints agregados).

**Status:** ready-for-agent

- [ ] No Desempenho, a aba Regiões mostra posição, Nota média, Cobertura e Ranking de cada Região da Empresa, para o Admin.
- [ ] O Supervisor só vê as Regiões dele; a Diretoria vê o Ranking de Regiões por Empresa, sem linha de Promotor e com Região pequena agrupada em "Outras Regiões".
- [ ] Região sem entrada de Rota encerrada no período aparece "Sem posição" com o motivo em texto.
- [ ] Duas Regiões empatadas dividem a posição; um teste com valores iguais confirma.
- [ ] O Ranking nunca mistura Empresas: um teste com duas Empresas e Regiões homônimas confirma posições independentes.
- [ ] A tela explica numa dica como a Cobertura é calculada e mostra o aviso quando o período cruza troca de pesos.
- [ ] Todo número desce até a lista de Visitas que o formou (para Admin e Supervisor).
- [ ] Testes de API cobrem: Supervisor sem acesso a Região alheia; Diretoria sem dado individual; Promotor recusado.
