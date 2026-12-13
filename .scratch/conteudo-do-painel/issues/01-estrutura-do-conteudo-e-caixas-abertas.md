# 01: Área Conteúdo com filtros comuns e o relatório de Caixas abertas

**What to build:** A área "Conteúdo" do painel deixa de mostrar "em preparação" e passa a abrir uma tela com abas de relatório. Esta fatia entrega a estrutura comum que os outros quatro relatórios vão reaproveitar e, de ponta a ponta, o primeiro relatório: **Caixas abertas**. O Admin e o Supervisor (que passa a ver a área no menu, só nas Regiões dele) escolhem o período e os filtros e leem o total de caixas abertas por Promotor, por PDV e no período, mais a lista das Visitas que formaram cada número. Diretoria e Promotor não têm acesso.

A estrutura comum que fica pronta aqui: período (padrão mês corrente, atalhos hoje, ontem, 7 dias, mês corrente, mês anterior e intervalo livre de até 12 meses), filtros de Região, Promotor, PDV (nome ou Clifor) e situação da Visita (completas e incompletas, ou só completas), filtros no endereço da tela, listas de 50 linhas ordenáveis e paginadas, aviso "dados até hh:mm", mensagem de recorte vazio, escopo por perfil e a regra de nunca contar Visita anulada nem mostrar coordenada.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] O item "Conteúdo" do menu abre a tela de relatórios com a aba "Caixas abertas" funcionando; as demais abas só aparecem quando seus relatórios forem entregues.
- [ ] O Supervisor vê "Conteúdo" no menu; a Diretoria não vê; o Promotor não tem a área.
- [ ] O relatório mostra o total de caixas abertas por Promotor, por PDV e geral no período, e a lista de Visitas com a quantidade e um link para o detalhe da Visita existente.
- [ ] Clicar numa linha por Promotor ou por PDV abre a lista de Visitas daquele recorte.
- [ ] Visita sem a quantidade preenchida fica fora da soma; Visita anulada e Visita em andamento nunca entram.
- [ ] O padrão conta Visitas completas e incompletas e um filtro permite contar só as completas.
- [ ] O total por Promotor e por Região bate com o total de caixas do Desempenho para o mesmo recorte de Visitas completas.
- [ ] Não há média por hora, produtividade entre Promotores nem duração da Visita em nenhum ponto da tela.
- [ ] Período de até 12 meses é aceito; 12 meses e um dia, data inexistente ou início depois do fim são recusados com mensagem clara.
- [ ] Os filtros ficam no endereço e, ao colar o link, a tela reabre com o mesmo recorte.
- [ ] Listas de 50 linhas, ordenáveis por coluna, com página seguinte indicada; a tela escreve "dados até hh:mm".
- [ ] Supervisor só recebe as Regiões dele nos filtros e nos dados; pedir outra Região devolve vazio ou "não encontrado".
- [ ] Teste de contrato: Admin da Empresa A nunca vê dado da Empresa B; Diretoria e Promotor recebem 403; anônimo recebe 401; nenhuma resposta traz coordenada.
- [ ] Os dados de cada relatório saem já paginados e com as mesmas colunas da tela, prontos para o mecanismo de exportação do painel consumir quando existir (pendencias-e-paineis/08, dependência opcional e sem bloqueio).
