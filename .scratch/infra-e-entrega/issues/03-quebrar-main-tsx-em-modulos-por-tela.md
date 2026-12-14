# 03: Quebrar o arquivo principal da interface em módulos por tela

**What to build:** o arquivo principal do app do Promotor e do painel concentra quase 100 KB, com o painel do Admin inteiro numa única linha. Esta fatia o divide em módulos pequenos e focados, um por tela e um por aplicativo (login e primeiro acesso, painel do Admin, app do Promotor, central do Master), sem mudar nada que o usuário vê ou faz. É um prefactor: as próximas specs (painéis, app do Supervisor, Pendências, fila offline) vão adicionar telas, e hoje cada adição obriga a editar o mesmo arquivo gigante.

É uma refatoração mecânica: o comportamento, a marcação, o estilo e os textos ficam idênticos. Telas que hoje carregam sob demanda continuam assim.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent (código pronto em 13/12/2026; navegador local conferido para Admin, Supervisor e Promotor; faltam Diretoria e Master e o aceite do dono do produto)

- [x] Cada tela do painel e cada área do app do Promotor mora em seu próprio módulo, e o arquivo de entrada só monta a aplicação, escolhe o aplicativo pelo perfil e cuida de autenticação
- [x] Nenhum módulo novo passa de cerca de 400 linhas, e nenhuma linha única carrega uma tela inteira; a função do painel do Admin deixa de ser uma linha só
- [x] `npm test`, `npm run typecheck` e `npm run build` passam sem alterar nenhum arquivo de teste existente
- [x] O bundle final não cresce além de uma margem pequena (anotar o tamanho antes e depois no PR), e o carregamento sob demanda das telas que já o usavam continua
- [x] Os testes de lógica do app do Promotor (rascunhos, fila de envio, sessão offline, camadas do botão Voltar) passam como estão
- [ ] Abrir o painel e o app no navegador local mostra as mesmas telas e a mesma navegação por perfil (Admin, Supervisor, Diretoria, Promotor, Master) de antes
- [x] O PR não mistura nenhuma mudança de comportamento, correção de texto ou ajuste de estilo com a quebra

## Andamento

Em 13/12/2026, no branch `refactor/main-tsx-por-tela`. `src/main.tsx` caiu de 912 linhas (100 KB) para 162 e só monta a aplicação, escolhe o aplicativo pelo perfil e cuida da autenticação.

Módulos novos (todos abaixo de 400 linhas, maior linha com 237 caracteres):
- Compartilhados: `app-types.ts`, `app-helpers.ts`, `app-shared.tsx`, `admin-nav.ts`.
- Autenticação: `auth-screens.tsx` (login, primeiro acesso) e `master-auth-screens.tsx` (login e troca de senha do Master).
- Painel: `admin-app.tsx` e uma tela por arquivo (`admin-summary-screen`, `admin-regions-screen`, `admin-users-screen`, `admin-pdvs-screen`, `admin-products-screen`, `admin-visits-screen`).
- App do Promotor: `promoter-app.tsx` (casca), uma aba por arquivo (`promoter-route-tab`, `promoter-journey-tab`, `promoter-history-tab`, `promoter-profile-tab`) e a lógica em três hooks (`use-promoter-data`, `use-promoter-flow`, `use-promoter-app`).

Como foi conferido:
- 145 das 147 declarações do arquivo original aparecem literalmente nos módulos novos (comparação sem espaços, depois de formatar o original com o mesmo Prettier). As duas exceções são a casca do `PromoterApp`, que foi conferida por partes (fora das abas idêntica, as quatro abas presentes), e a tela `RoutesScreen`.
- `RoutesScreen` era código morto: não era usada em lugar nenhum (o painel usa `RoutesScreenDetailed`, de `routes-screen.tsx`) e foi removida. Não muda nada que o usuário vê.
- `tsc --noEmit` e `--noUnusedLocals` limpos nos arquivos novos; `npm run build` ok; 1009 testes passam sem alterar nenhum arquivo de teste; nenhum ciclo de importação estático a partir de `main.tsx`.
- Bundle principal: 343,01 kB (gzip 103,67 kB) antes, 345,94 kB (gzip 105,72 kB) depois, +0,85%. Os 27 arquivos de JS carregados sob demanda continuam os mesmos e o CSS final tem o mesmo hash (`index-vjWOPebS.css`).
- Única mudança que toca a ordem de execução: o efeito que lê o rascunho de encerramento passou para o hook `use-promoter-flow`, então roda depois do efeito de carga em vez de antes. Os dois não dependem um do outro na montagem.

Conferência no navegador (13/12/2026, `cf dev` local com banco D1 simulado e dados fictícios, Chrome automatizado, sem nada remoto):
- Admin: as 18 telas do menu abrem (incluindo Configuração e Segurança, que começam recolhidas), com título e sem alerta de erro. Conteúdo e Auditoria mostram o aviso "em preparação" que o código já tinha.
- Supervisor: entra e vê só Resumo, Visitas, Revisão, Desempenho e PDVs em atraso, como o filtro do menu manda.
- Promotor (390 px): as quatro abas abrem; sem aceite a Jornada não inicia, com aceite inicia; "Iniciar Visita" abre a Visita em andamento com GPS, produtos vinculados e registros.
- Nenhum erro de página, de console nem resposta 5xx; os únicos 401 são `/api/me` e `/api/master/me` antes do login.

Aberto: Diretoria e Master não foram abertos (sem dados semeados para eles), e a conferência foi contra o comportamento esperado, não lado a lado com o build anterior. Por isso o critério do navegador continua sem marcar.
