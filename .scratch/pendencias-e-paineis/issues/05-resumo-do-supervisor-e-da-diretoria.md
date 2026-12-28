# 05: Resumo do Supervisor e da Diretoria

**What to build:** os dois perfis que hoje abrem o Resumo e leem "em preparação" passam a ter uma tela inicial de verdade, e o Resumo do Admin ganha a faixa "Precisa de ação" e a variação contra o período anterior.

- **Supervisor:** faixa "Precisa de ação" com os contadores da Pendências dele (clicar abre a lista), topo do Desempenho (Nota média, Cobertura, Visitas completas, PDVs em atraso) com a variação contra o período anterior de mesmo tamanho e o aviso de troca de pesos, e uma tabela por Região, só das dele.
- **Admin:** o mesmo topo e a mesma tabela por Região, para a Empresa; a faixa "Precisa de ação" aproveita a página Pendências.
- **Diretoria:** uma linha por Empresa com Nota média rotulada "pesos próprios", Cobertura, Visitas completas, PDVs em atraso (número e % dos PDVs ativos) e as contagens de a revisar, suspeitas e anuladas, mais as Degustações por situação e as pendentes de data vencida (só contagens, sem lista, anexo, nome do Vendedor nem observação). Clicar na linha abre a Empresa por Região. Região com menos de 3 Promotores com Rota no período entra agrupada em "Outras Regiões". Os dados vêm de endpoints próprios, só de agregado, que somam os bancos das Empresas em paralelo, sem cache; se uma Empresa não responde, as outras aparecem e a linha dela oferece "tentar de novo".

A Cobertura de Região ou Empresa é a soma das entradas com Visita completa sobre a soma das entradas encerradas (não a média dos Promotores), com uma dica explicando isso. A Nota média da Empresa não ordena Empresas.

**Blocked by:** None (can start immediately). A soma entre bancos de Empresas aproveita o isolamento por D1 por Empresa da spec `infra-e-entrega`; sem ele, o endpoint soma os bancos que o Worker já enxerga e o teste usa dois bancos semeados.

**Status:** implementado em 27/12/2026 para uma Empresa; falta o teste do dono do produto

- [ ] O Supervisor abre o Resumo e vê só as Regiões dele, com topo do Desempenho, variação contra o período anterior e tabela por Região; nenhuma tela mostra "em preparação".
- [ ] O Admin vê o topo, a tabela por Região e a faixa "Precisa de ação" com os contadores da Pendências.
- [ ] A Diretoria vê uma linha por Empresa e abre a Empresa por Região; nenhuma resposta da API da Diretoria contém linha de Promotor ou de Visita (teste de contrato percorrendo todos os endpoints dela).
- [ ] Região com 2 Promotores com Rota no período aparece em "Outras Regiões" para a Diretoria e com 3 aparece sozinha; Admin e Supervisor veem a Região normalmente nos dois casos.
- [ ] A Cobertura de Região e de Empresa é soma de entradas sobre soma de entradas; um teste com Promotores de tamanhos de Rota diferentes mostra que o número difere da média e a tela explica por quê.
- [ ] Com uma Empresa falhando, a Diretoria ainda vê as outras e a linha da que falhou mostra "sem resposta, tentar de novo".
- [ ] A Nota média da Diretoria traz "pesos próprios" e não é usada para ordenar Empresas; períodos que cruzam troca de pesos mostram o aviso.
- [ ] As contagens de Degustação da Diretoria saem por situação e por Região do PDV, sem campo identificador de pessoa.
- [ ] Testes de API: Empresa A não lê números da Empresa B; o Supervisor não vê Região alheia; o Promotor recebe recusa.

## Notas da implementação (27/12/2026)

- **Revisão de decisão:** a Diretoria vê só a própria Empresa. A soma de várias Empresas, com o "tentar de novo" por Empresa, passou para o ticket 16.
- "Suspeitas" não aparece: ainda não existe o veredito (revisao-e-antifraude/04).
- O período é o mês até hoje, comparado com o mesmo número de dias logo antes. PDVs em atraso é a situação de hoje, sem comparação.
- Como no Desempenho da Diretoria, "Outras Regiões" só aparece quando as Regiões pequenas somam 3 Promotores ou mais; menos que isso entra só no total da Empresa.
- A Degustação não tem Região: ela vem do PDV com o mesmo Clifor. Clifor sem PDV aparece como "Sem Região". "A revisar" conta todas as Visitas com marca em aberto, de qualquer data.
- O Supervisor continua entrando em "Revisão"; o Resumo dele está no menu.
- O agrupamento de Região pequena conta cada Promotor uma vez, mesmo que tenha passado por duas Regiões; vale também no Desempenho da Diretoria.
- **Mantido por agora (dono do produto, 27/12/2026):** quando as Regiões pequenas somam menos de 3 Promotores, os números delas saem pela subtração entre o total da Empresa e as linhas visíveis. Já era assim no Desempenho; a regra é do ticket v2/20, item 18. Revisar antes de usar dados reais (opção: juntar ao grupo escondido a menor Região visível, até somar 3).
- **Custo:** cada abertura do Resumo lê as Visitas e Notas da Empresa sem índice por data, como o Desempenho. Medir antes de a Empresa acumular histórico grande.

