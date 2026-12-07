# Identidade visual e padrões de tela do app, do painel e do portal

Type: grilling
Status: resolved
Map: ../map.md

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

## Assets

- Protótipo descartável: `../prototypes/identidade-visual/` (HTML, CSS e JS puros, sem build; fontes Inter, Geist, Geist Mono, Manrope, Atkinson Hyperlegible Next e IBM Plex Sans, todas OFL, empacotadas na pasta). Rodar: `node .scratch/v2/prototypes/identidade-visual/serve.mjs` e abrir http://localhost:4174. Alternar com as setas (D, E, F), `1`/`2`/`3` (App, Painel, Portal) e `T` (tema).
- Direções da Rodada 1, rejeitadas (em `variants/rejeitadas/`): **A** sóbria corporativa, **B** operacional viva, **C** neutra com um só acento.
- A pasta é fonte primária descartável: quando uma direção vencer, o vencedor vira decisão aqui e no código real, e a pasta sai da `main` (ver a regra da skill de protótipo).

## Resposta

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
- O protótipo em `.scratch/v2/prototypes/identidade-visual/` fica como registro descartável da comparação; a direção D é a única referência válida para o código real.

### Consequências

- O ticket de domínio deve validar disponibilidade de um nome definitivo antes da compra; o domínio final precisa gerar `app.<domínio>` e `painel.<domínio>`.
- O ticket de relatórios e painéis deve usar D nas telas representativas, sem criar uma terceira linguagem visual para o painel.
- O ticket do protótipo do PWA deve testar legibilidade, alvos de toque, tema escuro e instalação usando os tokens D em aparelhos reais.
