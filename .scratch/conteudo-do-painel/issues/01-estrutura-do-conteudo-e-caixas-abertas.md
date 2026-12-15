# 01: Área Conteúdo com filtros comuns e o relatório de Caixas abertas

**What to build:** A área "Conteúdo" do painel deixa de mostrar "em preparação" e passa a abrir uma tela com abas de relatório. Esta fatia entrega a estrutura comum que os outros quatro relatórios vão reaproveitar e, de ponta a ponta, o primeiro relatório: **Caixas abertas**. O Admin e o Supervisor (que passa a ver a área no menu, só nas Regiões dele) escolhem o período e os filtros e leem o total de caixas abertas por Promotor, por PDV e no período, mais a lista das Visitas que formaram cada número. Diretoria e Promotor não têm acesso.

A estrutura comum que fica pronta aqui: período (padrão mês corrente, atalhos hoje, ontem, 7 dias, mês corrente, mês anterior e intervalo livre de até 12 meses), filtros de Região, Promotor, PDV (nome ou Clifor) e situação da Visita (completas e incompletas, ou só completas), filtros no endereço da tela, listas de 50 linhas ordenáveis e paginadas, aviso "dados até hh:mm", mensagem de recorte vazio, escopo por perfil e a regra de nunca contar Visita anulada nem mostrar coordenada.

**Blocked by:** None (can start immediately).

**Status:** implementado em 15/12/2026; falta o aceite do dono do produto, a conferência da tela no navegador (filtros, ordenação, endereço colado, "dados até hh:mm") e o primeiro run no CI.

- [x] O item "Conteúdo" do menu abre a tela de relatórios com a aba "Caixas abertas" funcionando; as demais abas só aparecem quando seus relatórios forem entregues.
- [x] O Supervisor vê "Conteúdo" no menu; a Diretoria não vê; o Promotor não tem a área.
- [x] O relatório mostra o total de caixas abertas por Promotor, por PDV e geral no período, e a lista de Visitas com a quantidade e um link para o detalhe da Visita existente.
- [x] Clicar numa linha por Promotor ou por PDV abre a lista de Visitas daquele recorte.
- [x] Visita sem a quantidade preenchida fica fora da soma; Visita anulada e Visita em andamento nunca entram.
- [x] O padrão conta Visitas completas e incompletas e um filtro permite contar só as completas.
- [x] O total por Promotor e por Região bate com o total de caixas do Desempenho para o mesmo recorte de Visitas completas.
- [x] Não há média por hora, produtividade entre Promotores nem duração da Visita em nenhum ponto da tela.
- [x] Período de até 12 meses é aceito; 12 meses e um dia, data inexistente ou início depois do fim são recusados com mensagem clara.
- [x] Os filtros ficam no endereço e, ao colar o link, a tela reabre com o mesmo recorte.
- [x] Listas de 50 linhas, ordenáveis por coluna, com página seguinte indicada; a tela escreve "dados até hh:mm".
- [x] Supervisor só recebe as Regiões dele nos filtros e nos dados; pedir outra Região devolve vazio ou "não encontrado".
- [x] Teste de contrato: Admin da Empresa A nunca vê dado da Empresa B; Diretoria e Promotor recebem 403; anônimo recebe 401; nenhuma resposta traz coordenada.
- [x] Os dados de cada relatório saem já paginados e com as mesmas colunas da tela, prontos para o mecanismo de exportação do painel consumir quando existir (pendencias-e-paineis/08, dependência opcional e sem bloqueio).

## Andamento (15/12/2026)

- API: `GET /api/content/filters` e `GET /api/content/boxes` (`src/content-routes.ts`), regra de filtros e período em `src/content-report-domain.ts` (usada também pela tela) e consultas em `src/content-report-service.ts`. Sem migration.
- Tela: aba "Caixas abertas" em `src/content-screen.tsx`, com atalhos de período, Região, Promotor, PDV (nome ou Clifor), situação da Visita, visões por Promotor, por PDV e lista de Visitas, ordenação por coluna, 50 linhas por página e "dados até hh:mm". Os filtros ficam no endereço (`?tela=conteudo&...`) e o link reabre a tela com o mesmo recorte.
- O detalhe da Visita saiu da tela Visitas para `src/visit-detail-panel.tsx` e é o mesmo nas duas telas.
- O menu do Supervisor ganhou "Conteúdo" (`visibleNavItems`, com teste); a Diretoria continua sem.
- Testes: `tests/content-boxes-api.test.ts` (contagem, exclusões, bate com o Desempenho, escopo do Supervisor, Região da Jornada, Diretoria e Promotor 403, anônimo 401, Empresa A sem dado da B, sem coordenada, sem média nem duração, 12 meses e 12 meses e um dia, página 2, ordenação), `tests/content-report-domain.test.ts`, `tests/admin-nav.test.ts`.
- Runbook novo: `docs/runbooks/conteudo-do-painel.md`.
- Decisão assumida: o padrão de ordenação é pelo nome do Promotor ou do PDV, e pela data mais recente na lista de Visitas, para a tela não virar ranking (ADR 0007). O aviso de "Promotores com envio pendente" da spec não existe ainda no servidor; fica para quando houver essa informação.
- Não verificado em navegador real: a tela inteira.
