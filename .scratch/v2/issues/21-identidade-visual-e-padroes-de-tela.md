# Identidade visual e padrões de tela do app, do painel e do portal

Type: grilling
Status: resolved
Map: ../map.md

## Atualização aplicada depois da decisão

Em 10/12/2026, o dono do produto aprovou experimentar o visual suave da tela de login no sistema inteiro, mantendo os botões de ação com sombra 3D e resposta ao toque. A direção neobrutalista descrita abaixo deixa de ser a referência visual atual. O experimento foi aplicado nos PRs [#2](https://github.com/lukaswidmer18-dotcom/Sistema-PDV-v2/pull/2), [#3](https://github.com/lukaswidmer18-dotcom/Sistema-PDV-v2/pull/3) e [#4](https://github.com/lukaswidmer18-dotcom/Sistema-PDV-v2/pull/4). O app atual em `src/styles.css` é a referência implementada até uma revisão visual futura.

**Movimento.** Aprovado em 16/12/2026: seco e tátil, só `transform` e `box-shadow`, nada com "reduzir movimento" ligado (tabela "Movimento" em `design/DESIGN.md`; implementação em `src/motion.css`). Em 19/12/2026 o PR [#53](https://github.com/lukaswidmer18-dotcom/Sistema-PDV-v2/pull/53) acrescentou os carimbos de confirmação (foto que chegou ao servidor, etapa concluída, "N a enviar", Visita encerrada) e a sacudida de campo com erro, que é a única exceção ao eixo da sombra. Ficaram de fora o pulso do pino "ao vivo" no mapa e o bloco do número que bate na Nota e no Ranking. Duas coisas seguem abertas: a sensação do toque e a leitura ao sol não foram vistas em aparelho (mesma conferência do teste 11 do ticket 17), e o cartão da Rota carimbado fora da tela ainda não é rolado para a vista.

## Question

Qual é a identidade visual da v2 e como as telas do app do Promotor, do painel web e do portal público de Degustação seguem um mesmo padrão: marca (nome, símbolo, cor e tipografia), tema claro e escuro, acessibilidade e uso em campo, estilo e densidade de cada superfície, biblioteca de componentes e ícones, e como a escolha visual é feita (protótipo para reagir, não descrição).

Saiu do mapa como névoa ("Identidade visual e padrões de tela do app e do painel") quando o dono do produto pediu para começar o design, em 07/12/2026.

Direção do dono do produto (07/12/2026): **o design é novo**. Não usar as skills de marca do grupo (`grupo-pluma-brand`, `levo-alimentos-brand`, `padrao-documentos-*`) nem herdar o visual da v1. A skill `design` e as de apoio (`ui-ux-pro-max`, `design-system`, `ui-styling`) já estão instaladas; se faltar alguma, pesquisar no GitHub e pedir o aval dele antes de instalar.

A pergunta que estava na névoa ("marcas por Empresa ou uma identidade única do grupo") fica reaberta aqui sob essa direção: nem a marca de nenhuma Empresa nem a do grupo; uma identidade nova do produto.

Insumo do ticket resolvido "Portal de Degustação v2" (07/12/2026): o portal público do Vendedor (formulário e consulta por Código) também precisa de marca por Empresa ou da identidade única; a v1 mostrava só "Grupo Pluma". O portal mora no `painel.` e é um app web mínimo, sem service worker.

Insumo do ticket resolvido "Stack do PWA do Promotor": app e painel são dois aplicativos web no mesmo repositório (React, TypeScript, Vite, Workbox, IndexedDB). O app é PWA instalado, offline-first, com câmera ao vivo; a escolha de biblioteca de componentes e de tipografia precisa funcionar offline.

Insumo do ticket "Abrir a conta Cloudflare e registrar o domínio": o nome do domínio é definitivo (o PWA instalado fica preso a `app.<domínio>`), então o nome do produto e o domínio saem da mesma escolha.

Insumo do ticket resolvido "Nota de Execução Perfeita" e dos de antifraude: estados como "a revisar", "suspeita" e a nota não podem depender só de cor; o Promotor nunca vê "suspeita".

Fatos levantados com a base da skill `ui-ux-pro-max` (07/12/2026, só leitura, nada gravado no projeto): para o painel a base recomenda "Data-Dense Dashboard" (azul e âmbar, texto AA); a busca feita para o app do Promotor desviou para um estilo de landing page de loja de apps e foi descartada, por isso o estilo do app se decide aqui, com o protótipo. A paleta típica da base para "logística / serviço de campo" é azul com acento laranja; a de "serviço B2B" é azul-marinho com azul de destaque; ambas são ponto de partida, não escolha.

Telas finais do painel dependem do ticket "Relatórios e painéis do Admin, do Supervisor e da Diretoria": este ticket decide o padrão e o protótipo de telas representativas, não a lista completa de telas.

## Decisões parciais (Rodada 1, aceita com "sim" em 07/12/2026)

Ainda não é a resposta do ticket: faltam o nome do produto, a direção visual escolhida no protótipo e o símbolo (Rodada 2).

1. **Uma identidade só, nova, do produto.** Não herda a marca de Bello, Levo nem Pluma, nem o visual da v1. Vale para app, painel e portal. A Empresa aparece só como nome em texto (cabeçalho, termo, relatórios), sem cor nem logo próprios por Empresa na fase 1. Marca por Empresa (white-label) fica para uma fase futura.
2. **Nome do produto escolhido pelo dono do produto**, a partir de uma lista curta de candidatos trazida pelo agente. Curto (cabe sob o ícone, cerca de 12 caracteres), sem acento, fácil de falar. O domínio definitivo do ticket "Abrir a conta Cloudflare e registrar o domínio" sai desse nome; antes de comprar, conferir disponibilidade no Registro.br e no INPI. Provisório até lá: "PDV v2".
3. **Tema claro e escuro desde o início**, seguindo o aparelho, com os pares de cor nascendo juntos. Contraste mínimo AA (4,5:1) em todo texto. Estado nunca só por cor (ícone ou texto junto). Alvo de toque de 48 px no app e 44 px no painel. Uma ação principal por tela, foco visível, respeito a "reduzir movimento".
4. **Dois ritmos, um sistema.** App do Promotor feito para campo (uma mão, sol): botões grandes, poucas escolhas por tela, navegação inferior com até 4 itens, estilo plano e funcional, sem sombra nem gradiente decorativos. Painel denso e desktop-first (barra lateral, tabelas, filtros, indicadores); portal simples e centrado. Os mesmos tokens (cor, tipografia, raio, espaçamento em múltiplos de 4 e 8); muda só a densidade.
5. **Componentes, ícones e fontes.** Tailwind CSS com componentes do shadcn/ui (código copiado para o repositório, sobre Radix, MIT) no app, no painel e no portal. Ícones Lucide, um só traço. Fontes empacotadas no app, nunca carregadas do Google (garante o offline e não envia o IP do Promotor ao Google). Fonte sem serifa com números tabulares nas tabelas.
6. **Cor e tipografia escolhidas por protótipo**, não por descrição: 3 direções, as mesmas telas representativas (app: Rota do dia, Visita com Foto de fachada e checklist, pendências de sincronização; painel: "Visitas a revisar" e "PDVs em atraso"; portal: formulário de Degustação).

## Rodada 2 do protótipo: A, B e C rejeitadas (07/12/2026)

O dono do produto viu as 3 direções inventadas do zero e **não gostou de nenhuma**. Direção dele: partir das referências do repositório `awesome-design-md` (fork dele: `github.com/lukaswidmer18-dotcom/awesome-design-md`, coleção de `DESIGN.md` com tokens, formas, tipografia e regras extraídos de sites reais) e "clonar" o estilo de uma delas.

- As perguntas de escolha de direção, cor e fonte (Q7 a Q9 da rodada anterior) caíram junto, porque se apoiavam em A/B/C. Nome do produto (Q10) e símbolo (Q11) continuam em aberto.
- Os arquivos de A/B/C ficam em `variants/rejeitadas/` só como registro; não são mais carregados.
- Novas direções, cada uma um clone fiel de um `DESIGN.md` de referência, traduzido de site de marketing para app, painel e portal:
  - **D**: referência Uber. Duo preto e branco, pílula em todo elemento interativo, sem cor de destaque. Contraste máximo, bom para sol.
  - **E**: referência Wise. Verde-limão como única ação, cartões brancos de 24 px sobre fundo salvia, números pesados.
  - **F**: referência Linear. Lavanda como único acento, bordas finas em escada de superfícies, tracking negativo, mono para IDs. Referência de painel denso; o tema claro é derivado (a referência é escura).
- Limites de uso das referências: os `DESIGN.md` são análises de terceiros e alguns trazem aviso de licença (manter os cabeçalhos se o arquivo for copiado); aqui só serviram de guia de tokens, **nenhum deles é copiado para o projeto**. Fontes proprietárias das marcas são trocadas por substitutas livres (OFL) empacotadas na pasta; nome, logo e wordmark das marcas de referência nunca aparecem na interface.

## Rodada 3: o dono do produto escolheu a direção Tátil (08/12/2026)

Depois da Rodada 2, o dono do produto trouxe a **própria direção** na pasta `design/` da raiz do projeto (`DESIGN.md`, `tokens.css`, `components.css`, `referencia.html`; ainda sem commit): **Tátil**. Ideia: tudo que se toca tem volume, com borda inferior grossa e mais escura que afunda 3 px ao toque, como uma tecla. Azul-marinho `#1E3A8A` é ação; laranja `#F97316` é atenção e progresso; fundo `#F5F7FB`; fonte Nunito em peso 700 a 900; ação principal do app com 58 px e texto em maiúsculas. A referência traz Rota de hoje, Visita e a Visão geral do painel. Ela **substitui a D**, que a resposta de 07/12/2026 tinha escolhido (a resposta fica abaixo só como histórico). D, E e F foram para `variants/rejeitadas/`.

Decisões (aceitas com "sim" em 08/12/2026, Q1 a Q5):

1. **Tátil é a identidade única** do app, do painel e do portal, sem marca de Empresa (regra da Rodada 1 mantida).
2. **Fonte Nunito empacotada** (OFL, arquivo local), sem o `@import` do Google que está em `design/tokens.css`. Mesma razão da Rodada 1: offline e sem enviar o IP do Promotor ao Google.
3. **Par escuro do Tátil**, desenhado aqui porque a referência só tem o claro: fundo `#0B1230`, cartão `#131C45`, azul principal `#3F63DD` (texto branco, 5,2:1), laranja mantido, borda 3D sempre mais escura que a face do botão. Os pares de texto foram medidos (todos acima de 4,5:1). `design/` só muda depois que o dono do produto aprovar o escuro.
4. **Acessibilidade que a referência não cobria:** alvo de toque mínimo de 48 px no app (ação principal continua com 58 px; painel com 44 px); anel de foco azul-marinho no claro (10,4:1 sobre branco) e laranja-claro `#FDBA74` no escuro; barra de progresso sempre com o número ao lado.
5. **Telas que a referência não tem**, montadas no protótipo em Tátil, claro e escuro: Pendências de envio (offline), Visitas a revisar, PDVs em atraso e o portal da Degustação.

Lacunas e riscos que a leitura de `design/` encontrou (medidos em 08/12/2026), para o ticket do painel e para a implementação:

- Anel de foco laranja sobre branco dá 2,8:1 (mínimo 3:1); a barra de progresso laranja sobre o trilho dá 2,3:1; a borda do cartão sobre branco dá 1,34:1 (só decorativa, o texto identifica o cartão).
- Botões pequenos da referência têm 36 a 40 px; a regra de 44 px não era cumprida em "Ver mapa" e "2 a enviar".
- `components.css` é CSS puro (`.pdv-*`); na implementação os tokens viram o tema do Tailwind e os componentes viram variantes do shadcn/ui (botão e cartão com borda 3D). Não exige decisão.
- A regra "nunca peso abaixo de 700" pode pesar em tabela densa do painel; o protótipo mostra como fica.
- A paleta azul-marinho com laranja é parecida com a da direção B (rejeitada na Rodada 2). O dono do produto escolheu o Tátil mesmo assim; o que muda é o volume 3D e a fonte.

**Nome do produto: Primor** (escolhido pelo dono do produto em 08/12/2026, Q6). Ele recusou a primeira lista (Gondolaria, Rondagem, Rondeiro, Gondolera, Ronday) e escolheu "Primor" entre quatro novas (Primor, Estive, Campeiro, Tropeiro). Primor é esmero, capricho: o que a nota de Execução Perfeita mede. Consulta ao RDAP do Registro.br em 08/12/2026: `primor.app.br` livre e `primor.com.br` ocupado; toda palavra comum do português testada (Prova, Prumo, Giro, Mirante, Farol, Norte, Pulso, Capricho e outras) está ocupada nas duas terminações, e por isso a lista nova saiu de palavras livres em `.app.br`. **Antes de comprar o domínio, conferir o INPI (manual) e a forma do endereço**: com `.app.br` os endereços seriam `app.primor.app.br` e `painel.primor.app.br`; essa escolha é do ticket "Abrir a conta Cloudflare e registrar o domínio". O nome é definitivo para o produto só se o INPI não apontar conflito; se apontar, a escolha volta à lista (Estive, Campeiro, Tropeiro). Símbolo e ícone do app: Rodada 4, na resposta abaixo.

## Rodada 5: o dono do produto decidiu trocar o Tátil pelo Neobrutalismo (09/12/2026)

O ticket foi **reaberto em 09/12/2026**. O dono do produto viu capturas de um site de terceiros em estilo neobrutalista e pediu o teste no Primor. O teste é descartável e está no branch `prototype/identidade-visual-neobrutalismo` (commit `5ceec9b`), pasta `.scratch/v2/prototypes/identidade-visual-neobrutalismo/`: as mesmas telas do ticket "Telas e navegação do app do Promotor" (Rota, Visita, Painel denso e Componentes), com o **mesmo HTML** desenhado duas vezes (Tátil e Neobrutalismo), só o CSS muda; claro e escuro; Nunito ou Geist. Nada do site de terceiros foi copiado (marca, textos e paleta ficam de fora); só a família de estilo: contorno escuro, sombra dura sem desfoque, raios pequenos, papel quente.

O que o teste mostrou (captura de tela no Edge, sem aparelho real, sem sol):

- **Claro:** lê muito bem; o contorno de 2,5 px dá mais volume visível que a borda inferior do Tátil.
- **Contraste:** todos os pares de texto do Neobrutalismo passam de 4,5:1 nos dois temas. O contorno mede 16 a 18:1 (no Tátil, a borda de controle mede 4,4 a 4,7:1 e a do cartão 1,3:1).
- **Escuro:** a sombra preta sobre o azul-marinho mede só 1,1 a 1,3:1 e quase some; o volume passa a vir do contorno claro. Sombra colorida no escuro ainda não foi testada.
- **Painel denso:** a tabela com cabeçalho escuro e linhas de contorno continua legível, mas pesa mais; com 1240 px o nome do PDV pode quebrar em duas linhas.
- **Altura:** o número "3" em bloco laranja empurra a lista uns 20 px; por isso o número caiu de 60 para 46 px.
- **Peso e tamanho:** o Geist em 700/800/900 ficou "extremamente grosso" (retorno do dono do produto) e os títulos ficaram grandes. Ajustado para Geist 400/500/600 e escala de títulos de 0,85; depois do ajuste o dono do produto aprovou ("Agora sim").
- **Não testado:** o efeito de toque (o botão cai sobre a sombra, em vez de afundar 3 px), sol de verdade e aparelho de campo.

**Decisão do dono do produto (09/12/2026): "vamos usar o Neobrutalismo".** O Tátil deixa de ser a direção visual. Os detalhes saíram da grilling desta rodada, aceita com "Sim para todos" (Q1 a Q8; a Q4 pediu um teste lado a lado antes de fixar o escuro):

1. **Fonte e pesos (Q1):** Geist variável (OFL, empacotada local, nunca do Google) no lugar da Nunito. Pesos 400 texto, 500 rótulo, 600 título, botão e número. A regra "nunca abaixo de 700" acaba.
2. **Escala de tipo (Q2):** os tamanhos do teste viram a escala oficial: corpo 15, título de seção 16, título de cartão 20, título de tela do painel 24, indicador do painel 30, número grande do app 46, botão principal 17 em maiúsculas. Na reescrita de `design/` entraram também os tamanhos que o teste já usava soltos: 11 (pastilha "Agora"), 12, 13, 14 (linha de tabela) e 18 (título de tela do app).
3. **Fundo (Q3):** papel quente `#FBF3E3` no claro, nas três superfícies; cartões brancos; contorno e sombra `#0B1230`. O texto sobre o papel mede 16,6:1.
4. **Sombra no escuro (Q4):** montei três variantes lado a lado. A preta quase some (1,1 a 1,3:1); a azul `#3F63DD` aparece e fica calma (3,2:1 sobre o cartão); a laranja é forte, mas todo cartão passa a parecer alerta e dilui "laranja = atenção". **Escolhida: azul** (Q10 abaixo).
5. **Toque (Q5):** tudo que se toca "cai" sobre a sombra (desloca o tamanho da sombra, que vai a zero), sem animação com "reduzir movimento". Alvos: 48 px no app, 58 px na ação principal, 44 px no painel; o alvo conta o contorno, não a sombra; mínimo de 12 px entre alvos vizinhos. A checagem do efeito de toque e da sombra ao sol entrou no ticket do protótipo do PWA (teste 11).
6. **Símbolo (Q6):** a tecla com P laranja ganha contorno e sombra dura no lugar da borda 3D; mesma letra e cor, P em `#0B1230`; "Primor" em Geist 700. O ícone de instalação não muda.
7. **Traços do teste que viram regra (Q7, "sim para todos"):** pastilha escura com bolinha laranja para o "Agora"; número grande em bloco laranja; cabeçalho de tabela escuro; aba ativa e item de menu ativo em bloco laranja; chip com bolinha mais palavra; rótulos pequenos em maiúsculas com espaçamento.
8. **Destino de `design/` (Q8):** reescrito em Neobrutalismo (`tokens.css`, `components.css`, `DESIGN.md`, `referencia.html`, `fonts/`, `marca/`), mantendo o prefixo `.pdv-*` para não mexer no mapeamento do Tailwind e do shadcn. A `referencia.html` nasce das telas do teste, que já seguem os tickets 29, 06, 10 e 20: isso conserta o painel de referência, que ainda trazia "Mapa ao vivo", "Em trânsito" e "GPS simulado". O Tátil fica no histórico do git e no branch `prototype/identidade-visual-tatil`.

**O escuro, em duas voltas.** Ao ver as três sombras, o dono do produto disse que a versão escura estava **"carregada demais"** e pediu para melhorá-la. A causa era o contorno quase branco de 2,5 px em tudo (luz sobre fundo escuro parece mais grossa que tinta sobre papel), o cabeçalho de tabela e a pastilha em bloco branco e as divisórias brancas. O ajuste: contorno lilás `#8E9CE0` de 2 px (7,0:1 sobre o fundo), divisórias de tabela `#2B3A80`, cabeçalho de tabela `#1F2E6B`, pastilha `#26357F`, foco branco e meio degrau a menos de peso (470 e 560). A comparação antes e depois ficou na página do protótipo (`?solo=escuro`, `escuro-visita` e `escuro-painel`). Aceitos com "sim para todos":

9. **Escuro calmo (Q9):** fica o "Depois". Se ainda pesar em aparelho, o próximo passo é tirar o laranja dos blocos grandes (número, aba ativa) e deixar só contorno e texto laranja.
10. **Sombra no escuro (Q10):** azul `#3F63DD`. Efeito colateral encontrado ao reescrever: a sombra azul é igual à do cartão "Item atual"; esse cartão ganhou contorno forte `#EEF2FF` no escuro (`--pdv-line-strong`) para continuar se destacando.

A frente de decisões ficou vazia: nada mais depende de resposta do dono do produto neste ticket. `design/` foi reescrito em 09/12/2026 (ver Resposta).

## Assets

- Protótipo descartável: fora da `main`, no branch `prototype/identidade-visual-tatil` (commit `f934e72`), pasta `.scratch/v2/prototypes/identidade-visual/` (HTML, CSS e JS puros, sem build; fontes OFL empacotadas na pasta, entre elas Nunito). Rodar: `git switch prototype/identidade-visual-tatil`, depois `node .scratch/v2/prototypes/identidade-visual/serve.mjs` e abrir http://localhost:4174. Mostra só o **Tátil** (`variants/t.js` e `t.css`), já com o símbolo C, o botão suave em tabela e a borda de controle; alternar com `1`/`2`/`3` (App, Painel, Portal) e `T` (tema). As 4 opções de símbolo estão em `simbolo.html` da mesma pasta.
- **Fonte de verdade do design:** `../../../design/` (raiz do projeto), **direção Neobrutalismo desde 09/12/2026** (Rodada 5): Geist local, papel quente, contorno e sombra dura, escuro com contorno lilás e sombra azul, marca com contorno. Até 08/12/2026 era o Tátil (Nunito, borda 3D), que continua no histórico do git e no branch `prototype/identidade-visual-tatil`.
- **Teste do Neobrutalismo (descartável):** fora da `main`, no branch local `prototype/identidade-visual-neobrutalismo` (commit `5ceec9b`, mais as edições do escuro e da comparação de sombra que vieram depois), pasta `.scratch/v2/prototypes/identidade-visual-neobrutalismo/`. Mostra o Tátil e o Neobrutalismo lado a lado com o mesmo HTML; claro e escuro; Nunito ou Geist; três sombras no escuro e o escuro antes e depois do ajuste. Rodar no worktree desse branch: `node .scratch/v2/prototypes/identidade-visual-neobrutalismo/serve.mjs` e abrir http://localhost:4175 (parâmetros `?v=lado|tatil|neo&tema=claro|escuro&fonte=nunito|geist&solo=rota|visita|painel|componentes|sombra|sombra-painel|escuro|escuro-visita|escuro-painel`). A página do protótipo ainda usa a sombra preta como padrão do escuro; a escolhida (azul) está só em `design/`.
- Rejeitadas ou substituídas (em `variants/rejeitadas/`): Rodada 1: **A** sóbria corporativa, **B** operacional viva, **C** neutra com um só acento. Rodada 2: **D** (Uber), **E** (Wise), **F** (Linear).
- A pasta é fonte primária descartável: o vencedor virou decisão aqui e em `design/`, e a pasta saiu da `main` em 08/12/2026 (regra da skill de protótipo). Ela continua inteira, com as direções rejeitadas, no branch `prototype/identidade-visual-tatil`, que não é mesclado.

## Resposta

Resolvido de novo em 09/12/2026, na Rodada 5, com o dono do produto (Q1 a Q10, todas aceitas com "Sim para todos"; a sombra do escuro e o peso do escuro passaram por comparação lado a lado antes da escolha). O dono do produto trocou o Tátil pelo Neobrutalismo e `design/` foi reescrito. **Não mudaram:** o nome Primor, a identidade única do produto (sem marca por Empresa), o tema claro e escuro seguindo o aparelho, a implementação com Tailwind, shadcn/ui e Lucide, as fontes empacotadas, uma ação principal por tela, estado nunca só por cor, o botão suave em linha de tabela e as superfícies (app de campo, painel denso, portal centrado). O ticket tem três respostas históricas; só esta vale.

### Direção aprovada: Neobrutalismo

1. **O estilo:** contorno em tudo (2,5 px no claro, 2 px no escuro); o que se toca tem também sombra dura, sem desfoque, deslocada para baixo e para a direita (3, 4, 5 ou 6 px conforme a importância) e "cai" sobre ela ao toque; raios pequenos (7 a 12 px); papel quente por trás e cartões brancos. Azul-marinho `#1E3A8A` é ação; laranja `#F97316` é atenção e progresso (e, por decisão da rodada, o bloco da aba e do item de menu ativos); sem emoji e sem gradiente decorativo.
2. **Fonte (Q1):** Geist variável, OFL, empacotada em `design/fonts/`, nunca do Google (offline e sem enviar o IP do Promotor a terceiros). 400 texto, 500 rótulo, 600 título, botão e número; o 700 só na palavra "Primor". Números tabulares.
3. **Escala (Q2):** 12 rótulo e chip, 13 secundário, 14 linha de tabela e de lista, 15 corpo, 16 título de seção, 17 botão principal, 18 título de tela do app, 20 título de cartão, 24 título de tela do painel, 30 indicador, 46 número grande do app (e 11 só na pastilha "Agora"). Tokens `--pdv-fs-*`.
4. **Fundo (Q3):** papel `#FBF3E3` no claro, nas três superfícies; cartões, campos e trilhos brancos; contorno e sombra `#0B1230`.
5. **Escuro (Q4, Q9 e Q10):** fundo `#0B1230`, cartão `#131C45`, azul principal `#3F63DD` (texto branco 5,2:1), laranja mantido, laranja de texto `#FDBA74`. Contorno lilás `#8E9CE0` de 2 px (7,0:1), sombra azul `#3F63DD` (3,5:1 sobre o fundo), cabeçalho de tabela `#1F2E6B`, divisórias `#2B3A80`, foco branco, texto meio degrau mais leve (470 e 560), "Item atual" com contorno `#EEF2FF`. O escuro anterior (contorno quase branco de 2,5 px e sombra preta) foi julgado "carregado demais".
6. **Toque (Q5):** tudo que se toca cai sobre a sombra (desloca o tamanho da sombra, que vai a zero, em 80 ms; com "reduzir movimento" sem transição). Alvos: 48 px no app, 58 px na ação principal, 44 px no painel e no portal; o alvo conta o contorno, não a sombra; mínimo de 12 px entre alvos vizinhos. Anel de foco de 3 px afastado 2 px: azul-marinho no claro, branco no escuro, branco no menu lateral do claro e `#FDBA74` no menu do escuro.
7. **Símbolo e marca (Q6):** letra P em traço grosso, `#0B1230`, numa tecla laranja com contorno e sombra dura (`design/marca/primor-tecla.svg`). Marca = tecla + "Primor" em Geist 700. Favicon em SVG; o ícone de instalação segue laranja em tela cheia, com o P na zona segura de 80% (`primor-icone.svg`, sem alteração; o P dele segue em `#431407`, e igualar ao da tecla é trocar uma cor). Os PNGs (192, 512, maskable 512, apple-touch 180) saem do SVG na implementação, por script local.
8. **Traços que viram regra (Q7):** pastilha escura com bolinha laranja para o "Agora"; número grande em bloco laranja; cabeçalho de tabela escuro; aba ativa e item de menu ativo em bloco laranja; chip com bolinha mais palavra; rótulos pequenos em maiúsculas com espaçamento.
9. **`design/` (Q8):** fonte de verdade, reescrito em 09/12/2026: `tokens.css`, `components.css` (mesmos nomes `.pdv-*`, mais `.pdv-pill`, `.pdv-bignum` e `.pdv-eyebrow`), `DESIGN.md` (regras, paleta com contrastes medidos, mapeamento do Tailwind e do shadcn), `referencia.html` (catálogo, escala, marca, Rota, Visita e Painel, com botão de tema; as telas seguem os tickets 29, 06, 10 e 20), `fonts/` (Geist) e `marca/`.
10. **Mantido da Resposta de 08/12/2026:** nome Primor (INPI e forma do endereço ainda pendentes, no ticket do domínio); botão suave em linha de tabela (Aprovar e Reagendar suaves; Reprovar e Ver secundários); superfícies; Tailwind com componentes shadcn/ui copiados para o repositório e ícones Lucide, com os tokens `--pdv-*` lidos como tema do Tailwind e `--radius` de 8 px.

Contrastes medidos por script em 09/12/2026, claro e escuro: todo par de texto passa de 4,5:1 (o menor é o verde `#15803D` sobre o papel, 4,55:1; sobre cartão mede 5,0:1); contorno 16,6:1 e 7,0:1; foco 9,4:1 e 18,4:1; azul principal sobre cartão no escuro 3,2:1 (componente, não texto).

### Riscos conhecidos (para a implementação e os tickets do painel e do protótipo)

- **Nada disso foi visto em aparelho nem ao sol.** O Neobrutalismo só passou por captura de tela no Edge e no Chrome. O efeito de toque, o contorno e a sombra ao sol e o escuro em campo são o teste 11 do ticket do protótipo do PWA.
- **Sombra sai do elemento:** botão e cartão em largura total precisam de folga de 4 a 6 px à direita e abaixo; em contêiner com `overflow:hidden` ou lista rolável a sombra pode ser cortada. Conferir na implementação.
- **Painel denso:** a tabela com contorno e cabeçalho escuro pesa mais que no Tátil; com 1240 px o nome do PDV pode quebrar em duas linhas. Testar com dados reais; o Geist 400 a 600 gasta menos largura que o Nunito 700, o que ajuda.
- **Laranja no escuro:** ainda há bastante bloco laranja (número, "2 a enviar", aba ativa). Se pesar em aparelho, tirar o laranja dos blocos grandes (Q9).
- **Sombra azul no escuro** é a mesma do "Item atual"; o contorno forte resolve na tela de referência, mas vale rever com o checklist real.
- **Pesos 470 e 560 dependem da fonte variável:** com fonte estática (por exemplo, ao trocar de empacotamento) o escuro cai para 500 e 600.
- **Telas extras sem redesenho:** Pendências de envio, Visitas a revisar, PDVs em atraso e o portal da Degustação foram prototipadas só no Tátil; refazê-las em Neobrutalismo quando o ticket dos painéis e a implementação chegarem nelas.

### Consequências

- **Ticket do protótipo do PWA:** ganhou o teste 11 (efeito de toque, sombra e contorno ao sol, escuro e alvos), que só informa.
- **Ticket "Relatórios e painéis do Admin, do Supervisor e da Diretoria":** usar o Neobrutalismo da `design/referencia.html` (menu lateral, tabela com cabeçalho escuro, ação suave em linha) como ponto de partida, sem criar outra linguagem para o painel. A referência já está sem mapa ao vivo, sem "Em trânsito" e sem "GPS simulado".
- **Ticket "Abrir a conta Cloudflare e registrar o domínio":** sem mudança; o nome é Primor, e falta INPI e a forma do endereço.
- **Implementação:** gerar os PNGs do ícone a partir do SVG; converter os tokens para o tema do Tailwind e os componentes `.pdv-*` para variantes do shadcn (contorno mais sombra dura no lugar da borda 3D; `--radius` de 8 px); empacotar o Geist variável (29 KB, latin).
- Os dois protótipos descartáveis (Tátil e o teste de Neobrutalismo) ficam em branches locais que não são mesclados; só a decisão e `design/` ficam na `main`.

## Resposta anterior (08/12/2026, Tátil), substituída em 09/12/2026

> **Histórico; a direção visual abaixo não vale mais.** Ficam substituídos: a direção Tátil e a borda 3D (itens 2 e 6, e o item 3 no desenho do símbolo), a Nunito (item 4), o par escuro com borda 3D (item 5), a borda de controle `--pdv-ctl` (item 8) e a implementação com borda 3D (item 10). Seguem valendo, repetidos na Resposta acima: o nome Primor (item 1), o botão suave (item 7), as superfícies (item 9) e `design/` como fonte de verdade (item 11).

Resolvido em 08/12/2026, em 4 rodadas, com o dono do produto (Rodadas 1 e 2 em 07/12, 3 e 4 em 08/12). O ticket tinha sido resolvido em 07/12 com a direção D (preto e branco); o dono do produto trouxe a própria direção, a Tátil, e o ticket foi reaberto e refeito. A resposta de 07/12 fica abaixo só como histórico.

### Identidade aprovada

1. **Produto: Primor.** Escolhido pelo dono do produto entre quatro nomes livres em `.app.br` (Primor, Estive, Campeiro, Tropeiro). Significa esmero e capricho, o que a nota de Execução Perfeita mede. **Pendente, fora deste ticket:** conferir o INPI (manual) e a forma do endereço antes de comprar o domínio; isso é do ticket "Abrir a conta Cloudflare e registrar o domínio". Se o INPI apontar conflito, o nome volta à lista e o símbolo é refeito.
2. **Direção visual: Tátil** (trazida pelo dono do produto em `design/`): tudo que se toca tem volume, com borda inferior grossa e mais escura que afunda 3 px ao toque. Azul-marinho `#1E3A8A` é ação; laranja `#F97316` é atenção e progresso; fundo `#F5F7FB`; Nunito em peso 700 a 900; sem emoji e sem gradiente decorativo. Identidade **única** para app, painel e portal; a Empresa aparece só como texto, sem logo nem cor própria (white-label fica para uma fase futura).
3. **Símbolo e marca (Q7 e Q8, opção C):** letra P em traço grosso numa tecla laranja com borda 3D, `#431407` sobre laranja (5,6:1). Marca = tecla + a palavra "Primor" em Nunito 900. Favicon em SVG; um único ícone de instalação laranja em tela cheia, com o P na zona segura de 80%, que serve de "any" e "maskable". Os PNGs (192, 512, maskable 512, apple-touch 180) saem do SVG na implementação, por script local, sem serviço de IA externo. Arquivos: `design/marca/primor-tecla.svg` e `primor-icone.svg`.
4. **Tipografia:** Nunito variável, **empacotada** (OFL, `design/fonts/`), nunca do Google: funciona offline e não envia o IP do Promotor a terceiros. O `@import` do Google que vinha em `tokens.css` foi removido. Números tabulares.
5. **Tema claro e escuro desde o início**, seguindo o aparelho. O par escuro foi desenhado aqui (a referência só tinha o claro): fundo `#0B1230`, cartão `#131C45`, azul principal `#3F63DD` com texto branco (5,2:1), laranja mantido, laranja de texto `#FDBA74`, borda 3D sempre mais escura que a face. Medido por script em 08/12/2026: todo texto passa de 4,5:1; borda de controle (4,4 a 5,0:1), foco (9,7 a 10,9:1) e azul sobre cartão (3,2:1) passam de 3:1 para componente.
6. **Acessibilidade e uso em campo:** alvo de toque de 48 px no app (ação principal 58 px) e 44 px no painel e no portal, incluindo a borda; botão pequeno nunca abaixo disso (a referência tinha botões de 36 e 40 px). Anel de foco de 3 px: azul-marinho no claro, `#FDBA74` no escuro, branco no menu lateral. Estado nunca só por cor (chip sempre com palavra). Progresso sempre com o número ao lado. Uma ação principal por tela no app. Respeito a "reduzir movimento".
7. **Botão suave em linha de tabela (Q9):** Aprovar e Reagendar usam a variante suave (azul-claro com borda 3D); Reprovar e Ver ficam secundários. O azul-marinho cheio fica para a ação principal da tela e para o detalhe da visita. Motivo: seis "Aprovar" cheios em fila brigavam com os dados.
8. **Borda de controle (Q10):** botão secundário, cartão tocável e campo usam `--pdv-ctl` (`#62729F` no claro, `#6F83C6` no escuro), que passa de 3:1; o cartão só de leitura mantém a borda suave decorativa. Correção de um número dito na pergunta: a borda mede 4,4 a 5,0:1, e o mínimo exigido é 3:1.
9. **Superfícies:** o app é de campo (uma mão, sol): botões grandes, poucas escolhas por tela, barra inferior com até 4 itens (Rota, Visita, Envios, Conta no protótipo). O painel é desktop-first com menu lateral azul-marinho (troca de Empresa, grupos, badges), indicadores e tabelas. O portal é centrado, com rótulo acima do campo, texto de ajuda e contadores. Mesmos tokens nos três; muda só a densidade.
10. **Implementação:** Tailwind CSS com componentes shadcn/ui (copiados para o repositório, sobre Radix), ícones Lucide de traço único. Os tokens `--pdv-*` viram o tema do Tailwind (lendo as variáveis, para o escuro valer) e os componentes `.pdv-*` viram variantes do shadcn (botão e cartão com borda 3D). O mapeamento está no `DESIGN.md`.
11. **`design/` é a fonte de verdade** (Q11, aceita em 08/12/2026): `tokens.css`, `components.css`, `DESIGN.md`, `referencia.html` (com botão de tema), `fonts/` e `marca/`. Commitada na `main` em 08/12/2026.

### Registro da escolha

- A, B e C (Rodada 1) foram inventadas do zero e rejeitadas. D (Uber), E (Wise) e F (Linear) vieram de `DESIGN.md` de referência e também foram rejeitadas, depois de o dono do produto trazer a Tátil. Todas estão em `variants/rejeitadas/`.
- A primeira lista de nomes (variações de gôndola e ronda) foi recusada por ser uma família só; a segunda saiu de palavras livres no Registro.br (RDAP, 08/12/2026), porque toda palavra comum do português testada estava ocupada em `.com.br` e `.app.br`.
- Símbolo: A (P em azul) lembrava placa de estacionamento; B (visto laranja) some no escuro (cerca de 2:1) e lembra app de tarefas; D (alvo) lembra a marca de uma varejista; C foi aceita.

### Riscos conhecidos (para a implementação e o ticket do painel)

- **Painel denso:** a tabela de 8 colunas só coube com menu de 240 px e células apertadas, com nome de PDV quebrando em duas linhas; o Nunito 700 gasta mais largura. Testar com dados reais e, se preciso, trocar colunas por detalhe expansível.
- **Volume no escuro:** a borda do cartão mede 1,4:1; o volume vem da borda inferior e fica sutil. Os botões mantêm o relevo.
- **Laranja:** o anel de foco laranja sobre branco mede 2,8:1 (por isso o foco no claro é azul-marinho) e a barra de progresso laranja sobre o trilho mede 2,3:1 (por isso o número ao lado).
- **Parecida com a direção B** (azul-marinho e laranja), rejeitada na Rodada 2; o que muda é o volume 3D e a fonte. O dono do produto escolheu mesmo assim.
- O protótipo foi validado em screenshots do Chrome, não em aparelho real nem ao sol.

### Consequências

- **Ticket "Abrir a conta Cloudflare e registrar o domínio":** o nome é Primor; falta INPI e a forma do endereço (com `.app.br` ficaria `app.primor.app.br`). O insumo já está lá.
- **Ticket "Relatórios e painéis do Admin, do Supervisor e da Diretoria":** usar o Tátil, o menu lateral, a ação suave em linha de tabela e o padrão de duas tabelas do protótipo (Visitas a revisar, PDVs em atraso) como ponto de partida, sem criar outra linguagem visual para o painel.
- **Ticket do protótipo do PWA:** testar em aparelho real a legibilidade ao sol, o alvo de 48 px, o escuro, a instalação e o ícone laranja.
- **Implementação:** gerar os PNGs do ícone a partir do SVG; converter os tokens e os componentes `.pdv-*` para o tema do Tailwind e para variantes do shadcn.
- O protótipo é descartável e já foi para o branch `prototype/identidade-visual-tatil` (ver Assets); só a decisão e o `design/` ficam na `main`. Os tickets que citam o protótipo (como o dos relatórios e painéis) apontam para esse branch.

**Atualização de 09/12/2026 (ticket "Telas e navegação do app do Promotor"):** a barra inferior do app passa a ter quatro abas (Rota, Jornada, Histórico, Perfil; a Visita em andamento ocupa a tela cheia e o chip "N a enviar" abre a tela Envios) e as telas de referência Rota e Visita de `design/` foram corrigidas (sem "Ver mapa", sem distância, sem o selo "No PDV", sem a duração, posição só na Foto de fachada, contador só de etapas obrigatórias, "Não consegui concluir" e o cartão "Seu mês"). O painel de referência e a galeria de chips ainda têm itens que contradizem os tickets 06, 10 e 20.

## Resposta anterior (07/12/2026), substituída em 08/12/2026

> **Histórico; não vale mais nas partes de direção visual.** O dono do produto escolheu o Tátil em 08/12/2026 (ver a Rodada 3 e a Resposta acima). Ficam substituídos o item 2 (nome provisório "PDV v2" e símbolo quadrado), o item 3 (direção D), o item 4 (Geist e Inter, agora Nunito) e a navegação superior do painel no item 6 (o Tátil traz menu lateral). Seguem valendo, e foram repetidos na Resposta, os itens 1, 5, 7 e 8.

Resolvido em 07/12/2026, em 3 rodadas, com o dono do produto. A direção D foi escolhida; o nome definitivo continua provisório até a validação de domínio e INPI.

### Identidade aprovada

1. **Produto:** o nome de trabalho e a marca exibida são **PDV v2**. O nome definitivo será escolhido antes do registro do domínio; até lá, nenhuma tela ou documentação técnica deve inventar um nome diferente.
2. **Símbolo:** usar o símbolo geométrico provisório do protótipo: quadrado preenchido com núcleo quadrado vazado. Ele funciona em favicon, ícone de instalação e avatar reduzido; não é um pino de mapa nem um ícone Lucide.
3. **Direção visual:** **D — preto e branco, alto contraste e pílulas**. O preto é a ação principal no tema claro; no tema escuro, o branco assume esse papel. Não existe cor de marca adicional.
4. **Tipografia:** Geist Variable para títulos e números de destaque; Inter Variable para texto, controles e tabelas; números tabulares onde houver contagens, datas, horários ou códigos.
5. **Temas e acessibilidade:** claro e escuro desde o início, seguindo o aparelho; contraste AA mínimo de 4,5:1; estados sempre combinam texto ou ícone com forma, não apenas cor; foco visível; `prefers-reduced-motion`; alvo de toque de 48 px no app e 44 px no painel e portal.
6. **Superfícies:** o app do Promotor é plano, legível ao sol, com uma ação principal por tela, navegação inferior de até quatro itens e botões grandes. O painel é desktop-first, mais denso, com navegação superior, tabelas, filtros e indicadores. O portal é centrado e mínimo. Os três compartilham tokens, tipografia, símbolo, ícones Lucide e componentes; só a densidade muda.
7. **Implementação:** Tailwind CSS e componentes shadcn/ui copiados para o repositório, sobre Radix; ícones Lucide de traço único; fontes OFL empacotadas, sem Google Fonts. O portal continua no `painel.` e não recebe service worker.
8. **Empresa:** a identidade é única do produto. A Empresa aparece como texto contextual; não há logo, cor ou tema por Empresa na fase 1. White-label fica fora do escopo.

### Registro da escolha

- **D** foi escolhida por atender melhor ao uso externo do Promotor e à acessibilidade, sem impedir densidade no painel.
- **E** foi rejeitada por depender demais do verde-limão como ação e exigir cuidado maior de contraste.
- **F** foi rejeitada por favorecer o painel escuro e denso, mas ser menos adequada ao app de campo e à leitura sob sol.
- O protótipo da comparação ficou como registro descartável, hoje no branch `prototype/identidade-visual-tatil`; a direção D **não vale mais** como referência para o código real (ver o aviso acima desta seção).

### Consequências

- O ticket de domínio deve validar disponibilidade de um nome definitivo antes da compra; o domínio final precisa gerar `app.<domínio>` e `painel.<domínio>`.
- O ticket de relatórios e painéis deve usar D nas telas representativas, sem criar uma terceira linguagem visual para o painel.
- O ticket do protótipo do PWA deve testar legibilidade, alvos de toque, tema escuro e instalação usando os tokens D em aparelhos reais.
