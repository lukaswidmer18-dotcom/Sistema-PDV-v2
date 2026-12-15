# 02: Relatório de Validade

**What to build:** Na área Conteúdo, uma nova aba **Validade** mostra ao Admin e ao Supervisor (nas Regiões dele) o que o Promotor registrou como data de vencimento: o que já está vencido, o que vence em até 30 dias e o que vence depois, por Produto, por PDV e em lista de registros. A situação de cada registro é calculada contra o dia de hoje no fuso da Região do PDV, para o "vencido" mudar sozinho à meia-noite local. O recorte de período filtra a data da Visita em que o registro foi colhido, e cada registro mostra essa data e leva ao detalhe da Visita.

**Blocked by:** conteudo-do-painel/01 (estrutura comum, filtros, paginação e escopo).

**Status:** implementado em 15/12/2026; falta o aceite do dono do produto, a conferência da tela no navegador (filtros, ordenação, link colado, troca de aba) e o primeiro run no CI.

- [x] A aba Validade aparece na área Conteúdo para Admin e Supervisor, e não para Diretoria nem Promotor.
- [x] Visão por Produto: quantidade vencida, quantidade a vencer em até 30 dias e número de PDVs afetados.
- [x] Visão por PDV: os mesmos números por PDV, e lista de registros com Produto, PDV, data de vencimento, quantidade, situação e data da Visita.
- [x] Filtro de situação de vencimento (vencido, vence em até 30 dias, vence depois) além dos filtros comuns e do filtro de Produto.
- [x] A situação usa o dia de hoje no fuso da Região do PDV: registro que vence hoje não é "vencido"; vence amanhã conta como "até 30 dias"; o dia 30 conta e o dia 31 não.
- [x] A janela de 30 dias é a mesma constante que a Nota de Execução Perfeita usa no Pilar de Validade, sem segunda definição.
- [x] Os campos extras de Validade configurados pela Empresa aparecem como colunas adicionais na lista de registros, quando existirem.
- [x] Visita anulada e em andamento nunca entram; Visitas incompletas entram por padrão e podem ser filtradas fora.
- [x] Clicar numa linha agregada abre a lista de registros do recorte; cada registro tem link para o detalhe da Visita.
- [x] Supervisor só recebe registros das Regiões dele; Admin da Empresa A nunca vê registro da Empresa B; nenhuma resposta traz coordenada.
- [x] Testes cobrem a fronteira de vencimento (hoje, 30 e 31 dias), o fuso da Região mudando o dia de hoje, a paginação, o recorte vazio e a recusa de Diretoria e Promotor.
- [x] Os dados saem com as mesmas colunas e filtros da tela, prontos para exportação (pendencias-e-paineis/08, dependência opcional e sem bloqueio).

## Andamento (15/12/2026)

- API: `GET /api/content/validity` em `src/content-routes.ts`; regra pura em `src/content-validity-domain.ts` (situação de vencimento, filtros, colunas ordenáveis) e consulta em `src/content-validity-service.ts`. Os filtros comuns do ticket 01 viraram genéricos (`parseReportFilters`, `reportSearchParams`) para as próximas abas reaproveitarem. `GET /api/content/filters` passou a devolver também os Produtos ativos. Sem migration.
- Situação de vencimento calculada na consulta contra o hoje do fuso da Região do PDV (um valor por fuso em uso; PDV sem Região usa o hoje da Empresa). Vence hoje não é vencido; o dia 30 conta e o 31 não; a janela é `VALIDITY_WARNING_DAYS`, a constante da Nota.
- Tela: aba Validade (`src/content-validity-tab.tsx`) com Produto e Vencimento como filtros próprios, visões Por Produto, Por PDV e Registros, totais, "dados até hh:mm", "Ver Visita" e colunas dos campos extras. A área virou uma casca com abas (`src/content-screen.tsx`); o estado comum está em `src/use-content-report.ts` e as peças em `src/content-report-parts.tsx`; a aba Caixas abertas foi para `src/content-boxes-tab.tsx`. Ao trocar de aba o período e os filtros comuns seguem.
- Testes: `tests/content-validity-api.test.ts` (fronteiras de hoje, 30 e 31 dias contra a função pura, fuso de São Paulo contra Auckland, virada da meia-noite local, PDV sem Região, visões e totais, filtros, campos extras, exclusões, paginação, 12 meses, perfis, escopo do Supervisor, Empresa A sem dado da B, sem coordenada nem preço sugerido) e `tests/content-validity-domain.test.ts`.
- Decisões assumidas: "afetado" é registro vencido ou a vencer em até 30 dias; a visão Por PDV traz "Produtos afetados" no lugar de "PDVs afetados"; o campo extra desativado depois não aparece, mesmo em registro antigo; o catálogo de Produtos do filtro é o da Empresa inteira, também para o Supervisor.
- Não verificado em navegador real: a tela inteira.
