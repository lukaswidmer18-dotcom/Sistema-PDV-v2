# Histórico de design do Primor: direção "Neobrutalismo"

> **Estado:** este documento registra a direção aprovada em 09/12/2026 e foi mantido como histórico. Em 10/12/2026, o dono do produto aprovou experimentar as superfícies suaves da tela de login no restante do sistema, mantendo os botões de ação com sombra 3D e resposta ao toque. A referência visual aplicada agora está em `src/styles.css`; esta especificação ainda não foi reescrita para refletir o experimento.

> **Atualização visual — 11/12/2026:** a identidade de fundo e cores permanece. Os containers principais também devem usar o tratamento 3D aprovado: contorno escuro e sombra dura deslocada, com relevo menor nos elementos internos.

> **Atualização — 21/12/2026: paleta GALNAR.** Primor continua sendo o nome do sistema; GALNAR é a empresa que o desenvolve. A direção Neobrutalismo (contorno em tudo, sombra dura, raios pequenos, movimento seco, fonte Geist) foi mantida, e as cores passaram a ser as da marca GALNAR: Carbon `#151515`, Swiss Red `#C8102E`, Alpine `#F5F5F2` e Titanium `#858B92` (ver `DESIGN_SYSTEM.md`, na raiz). A fonte de verdade das cores é `tokens.css`. A introdução e as seções de histórico (Tátil, Rodada 5) descrevem a decisão original; onde houver divergência de cor, vale este parágrafo e a tabela de Paleta.

> **Atualização — 28/12/2026: fundo das telas de acesso.** Login, Central Master, primeiro acesso e senha nova têm como fundo o mapa de uma Rota (ruas, paradas e PDVs), desenhado em SVG com os tokens `--pdv-*` (`src/auth-scene.tsx`). O dono do produto escolheu entre três propostas e, ao ver aplicado, pediu o desenho mais enxuto: sem o promotor, sem os cartões e com a vitrine lisa. Revisa, só para essas telas, a seção 8 do `DESIGN_SYSTEM.md` (fundo sólido e sem ornamentos). É decoração: fica escondido do leitor de tela, não se toca e não se move. Em telas de até 900 px os desenhos saem e ficam as ruas e o canto. Nomes e números do desenho são fictícios.

> **Atualização — 28/12/2026: acabamento único do painel.** Título de tela em 24 px e de bloco em 20 px, sem cartão em volta do cabeçalho; campos e botões secundários com contorno Carbon de 2 px; desabilitado tracejado; cabeçalho de tabela escuro em todas as telas (regras 4, 7 e 11). Vale também para a Central Master e para o app do Promotor. As regras comuns ficam em `src/consistency.css`: tela nova não precisa repetir esses estilos. No celular, o rótulo de cada campo do cartão é o nome da coluna (`src/table-labels.ts`), nunca um nome fixo pela posição.

Produto: **Primor** (sistema de controle de PDV, antes "Sistema PDV v2"). Em 08/12/2026 a identidade nasceu na direção "Tátil" (botões 3D). Em 09/12/2026 o dono do produto testou o estilo neobrutalista no próprio Primor, aprovou ("vamos usar o Neobrutalismo") e fechou as decisões da Rodada 5 do ticket "Identidade visual e padrões de tela": fonte, escala, fundo, tema escuro, toque, símbolo e destino desta pasta. O Tátil fica no histórico do git e no branch local `prototype/identidade-visual-tatil`.

Nada do site de terceiros que motivou o teste foi copiado (marca, textos, paleta exata): o estilo é o gênero, a paleta e os tamanhos são do Primor.

## Arquivos desta pasta

| Arquivo | Para quê |
|---|---|
| `tokens.css` | Cores (claro e escuro), fonte local, escala de tipo, raios, contorno, sombra dura, espaçamento e alvos de toque como variáveis CSS (`--pdv-*`). |
| `components.css` | Classes prontas: botões, cartões, pastilhas, marca, chips, pastilha "Agora", número grande, progresso, campos, barra inferior, menu lateral, tabela. |
| `fonts/` | Geist variável (subconjunto latin, cobre o português) e a licença OFL. Nada vem do Google. |
| `marca/primor-tecla.svg` | Símbolo: letra P numa tecla Swiss Red com contorno e sombra dura. Favicon, marca ao lado da palavra, avatar. |
| `marca/primor-icone.svg` | Ícone de instalação do app: Swiss Red em tela cheia, P na zona segura. Origem dos PNGs. |
| `referencia.html` | Abra num servidor local (`python -m http.server` dentro de `design/`): catálogo, escala de tipo, marca e as telas de referência, com botão de tema claro e escuro. |

Importe `tokens.css` e depois `components.css` no ponto de entrada do app, do painel e do portal. As classes mantêm o prefixo `.pdv-*` da direção anterior, então o mapeamento do Tailwind e do shadcn não muda de nome.

## A ideia em uma frase

Tudo tem **contorno**; tudo que se toca tem também uma **sombra dura, sem desfoque, deslocada para baixo e para a direita**, e "cai" sobre ela ao toque (desloca o tamanho da sombra, que vai a zero). Alpine por trás, cartões brancos, cores fortes só no que é ação ou atenção.

## Regras

1. **Uma ação principal por tela no app**, sempre com `.pdv-btn.pdv-btn--primary.pdv-btn--main` (58 px de altura, 17 px, maiúsculas). Ex.: CONTINUAR VISITA, TIRAR FOTO, ENCERRAR VISITA.
2. **Swiss Red = ação.** Botões principais, campo em foco, aba ativa e item ativo do menu (bloco vermelho). O cartão "Item atual" do checklist usa o contorno forte (`--pdv-line-strong`). No escuro o vermelho continua `#C8102E` (texto branco 5,9:1) e quem separa o botão do cartão é o contorno cinza.
3. **Titanium `#858B92` = progresso e item em andamento; âmbar = atenção.** Barra de progresso, número grande, pastilha "Agora" (Carbon), aviso de envio pendente (fundo `--pdv-accent-soft`), cartão "Precisa de você". **Nunca use Titanium como cor de texto sobre branco**: para texto de atenção use `--pdv-accent-text` (`#854D0E` no claro, `#FCD34D` no escuro); sobre Titanium, texto `--pdv-accent-ink` `#151515`.
4. **Contorno e sombra.** Contorno `--pdv-bw` (2,5 px no claro, 2 px no escuro) em cartão, botão, campo, chip, trilho e barra inferior. Sombra dura só no que importa, em quatro tamanhos: 3 px (botão pequeno, campo, aba ativa), 4 px (botão, cartão de lista, número grande), 5 px (ação principal), 6 px (cartão de destaque, "Item atual", "Precisa de você"). Raios pequenos (7 a 12 px). A sombra sai do elemento: deixe folga à direita e abaixo.
5. **Ao tocar, tudo que se toca cai sobre a sombra** (botão, cartão tocável, aba): desloca o tamanho da sombra e a sombra vai a zero, em 80 ms. Com "reduzir movimento" a transição some e o efeito continua, só que instantâneo. Falta confirmar em aparelho real (efeito de toque e sombra ao sol): são checagens acrescentadas ao ticket do protótipo do PWA.
6. **Fonte Geist, variável:** 400 texto, 500 rótulo, 600 título, botão e número (`--pdv-fw-regular`, `-bold`, `-black`). O 700 existe só na palavra "Primor" (`.pdv-brand`). A regra "nunca abaixo de 700" do Tátil acabou. Números sempre tabulares (`.pdv-app` já liga).
7. **Escala de tipo** (tokens `--pdv-fs-*`): 11 só na pastilha "Agora"; 12 rótulo em caixa-alta e chip; 13 secundário; 14 linha de tabela e de lista; 15 corpo; 16 título de seção; 17 botão principal; 18 título de tela do app; 20 título de cartão; 24 título de tela do painel; 30 indicador do painel; 46 número grande do app. Títulos com espaçamento de letra `-.02em`. Não crie tamanho fora da escala.
8. **Alvo de toque:** 48 px no app (envolva a tela em `.pdv-surface-app`), 44 px no painel e no portal, 58 px na ação principal do app. Botão pequeno (`.pdv-btn--sm`) é menor só em largura e fonte, nunca abaixo do alvo. **O alvo conta o contorno, não a sombra.** Entre alvos vizinhos, no mínimo 12 px (`--pdv-touch-gap`).
9. **Contraste:** texto 4,5:1 (AA) nos dois temas; texto secundário é `--pdv-ink-soft`, não clareie mais. O contorno é de controle (passa de 3:1 nos dois temas) e identifica botão, campo e cartão tocável.
10. **Estados por cor + texto, nunca só cor:** chip é **bolinha + palavra** ("Em visita", "Aparelho bloqueado"), com fundo do estado e o texto sempre em `--pdv-ink`. Progresso sempre com o número ao lado ("4 de 9"): o Titanium sobre o trilho é decoração.
11. **Desabilitado:** tracejado, sem sombra, cinza neutro, e o motivo no texto ("ENCERRAR VISITA · faltam 5").
12. **Sem emojis, sem gradientes decorativos.** Ícones Lucide de traço (2,5 a 3 px), herdando a cor do texto.
13. **Ação repetida em linha de tabela usa o botão suave** (`.pdv-btn--soft .pdv-btn--sm`: Aprovar, Reagendar), com "Reprovar" e "Ver" como secundário. O vermelho cheio fica para a ação principal da tela e para a tela de detalhe da visita.
14. **Foco visível sempre:** anel de 3 px afastado 2 px, `--pdv-focus` (Swiss Red no claro, branco no escuro; no menu lateral Carbon, `--pdv-side-focus`). Nunca remova o outline.
15. **Campos:** rótulo sempre visível acima (`.pdv-label`), texto de ajuda abaixo (`.pdv-help`), erro junto do campo com ícone e texto (`.pdv-error`, contorno na cor de perigo). Placeholder nunca substitui o rótulo.
16. **Marca:** a Empresa (Bello, Levo, Pluma) aparece só como texto. O produto tem uma identidade só; não há logo nem cor por Empresa.
17. **Crédito GALNAR:** o sistema se chama Primor e a GALNAR aparece como autoria ("Desenvolvido por GALNAR"), nunca no lugar da marca Primor. Usa só os arquivos oficiais de `marca/galnar/`, sem distorcer, recolorir, aplicar sombra, gradiente ou contorno. Mínimos: vertical 220 px, horizontal 280 px, monograma 32 px. Versão negativa sobre fundo escuro, principal sobre claro. Fica no rodapé do login, no rodapé do portal de degustação e nas barras laterais do Admin e da Central Master.

### Traços que viram regra (Rodada 5)

Seis traços do teste são parte da identidade, não enfeite: a **pastilha escura com bolinha vermelha** para o "Agora" (`.pdv-pill`); o **número grande em bloco Titanium** (`.pdv-bignum`); o **cabeçalho de tabela escuro** (`.pdv-table th`); a **aba ativa e o item de menu ativo em bloco vermelho**; o **chip com bolinha mais palavra** (`.pdv-chip`); os **rótulos pequenos em maiúsculas com espaçamento** ("SEU MÊS", `.pdv-eyebrow`).

## Movimento

> Aprovado em 16/12/2026: movimento **seco e tátil**, como o "cai sobre a sombra". Implementação em `src/motion.css`; tokens `--pdv-motion-*` em `tokens.css`. Em 19/12/2026 entraram os carimbos de confirmação e a sacudida de campo com erro.

A peça é rígida e tem sombra dura: ela só se desloca no eixo da sombra (baixo e à direita) e para. A única exceção é o campo com erro, que sacode de lado. Sem fade longo, sem ressalto (bounce), sem desfoque, sem escalonar itens de lista. Só `transform` e `box-shadow` se movem; nunca largura, altura, rolagem ou listas longas (a Rota chega a 300 PDVs).

> **Exceção autorizada em 24/12/2026: a aba Agentes.** O dono do produto liberou mais movimento só nessa aba (transição do catálogo para a conversa, entrada das mensagens, "pensando" e escrita da resposta). O resto do sistema continua seco e tátil, e "Reduzir movimento" desliga tudo, inclusive na aba Agentes.
>
> Na aba (`src/agents-screen.css`): cartão e cabeçalho sobem com fade e o cartão disponível levanta ao passar o mouse; mensagem do Admin entra pela direita e a do agente pela esquerda (320 ms, `--pdv-motion-agent-enter`, curva `--pdv-motion-agent-ease`); a resposta aparece palavra a palavra (18 ms cada, `--pdv-motion-agent-word`, no máximo cerca de 1 s); "pensando" são três bolinhas que pulam em ciclo de 900 ms (`--pdv-motion-agent-think`).
>
> **Personagem do agente (25/12/2026, escolha "Teclas"):** a tecla do Primor com rosto e, na cabeça, o que o agente faz (o Planejador de Rotas leva um pino de mapa). Cores fixas como as do símbolo. Parado respira e pisca; pensando olha de um lado para o outro, a tecla bate na sombra e o pino pula; respondendo mexe a boca e volta ao sorriso. Aparece no cartão, no topo da conversa, no "pensando" e ao lado da última resposta. Agente que não dá para usar fica cinza e parado. Desenho em `src/agent-character.tsx`, movimento em `src/agent-character.css`.

| Situação | Movimento | Tempo |
|---|---|---|
| Toque (botão, cartão tocável, aba, item de menu) | Cai sobre a sombra, que vai a zero | 80 ms (`--pdv-motion-press`) |
| Soltar | Volta ao repouso, sem ressalto | 120 ms (`--pdv-motion-settle`) |
| Entrada (diálogo, painel de Histórico, aviso de sucesso ou erro) | Sobe da posição apertada (deslocada 6 px, sem sombra) até o repouso. Sem fade | 120 ms |
| Saída | Instantânea | 0 |
| Aba e item ativo | Assenta no lugar com o deslocamento da sombra pequena (3 px) | 80 ms |
| Carregando (blocos de esqueleto) | Bloco tracejado, o mesmo traço do desabilitado, que pisca em dois degraus. Sem varredura de brilho | 1 s por ciclo |
| Tela de carregamento | Só aparece depois de 150 ms (carga rápida não pisca). A tecla do P bate sobre a própria sombra em loop | 1,2 s por ciclo |
| Foto que chegou ao servidor | A miniatura carimba (cai 3 px sobre a sombra e volta), uma vez. As que já estavam na tela ao abrir não animam | 200 ms (`--pdv-motion-stamp`) |
| Etapa concluída | A marca de check carimba (3 px), só na passagem de pendente para concluída; etapa que já abre concluída não anima | 200 ms |
| "N a enviar" muda | O número carimba (3 px) a cada mudança da contagem | 200 ms |
| Visita encerrada | O cartão da Rota daquele PDV carimba (6 px), uma vez, quando o servidor confirma. Encerramento guardado no aparelho não carimba | 200 ms |
| Campo com erro | Sacode de lado em 4 posições secas de 6 px, sem suavização. Só em campos marcados `.field-shake` (motivo da Justificativa, código de duas etapas, texto da resposta acima do limite); campo que valida a cada tecla não sacode | 200 ms (`--pdv-motion-shake`) |
| "Reduzir movimento" ligado | Nada anima; o estado final continua (o botão ainda "cai", só que de uma vez) | 0 |

Fora desta rodada: pulso do pino "ao vivo" no mapa e bloco do número que bate na Nota e no Ranking. Falta confirmar em aparelho real a sensação do toque e a leitura do esqueleto ao sol.

## Tema claro e escuro

Os dois pares nasceram juntos. Todos os pares de texto foram medidos em 09/12/2026 por script (WCAG) e passam de 4,5:1; os de componente (contorno, foco, azul sobre cartão) passam de 3:1.

**Claro:** Alpine `#F5F5F2` nas três superfícies (app, painel, portal), cartões brancos, contorno e sombra Carbon `#151515`. O texto sobre o Alpine mede 16,7:1.

**Escuro** (não é o claro invertido): fundo Carbon `#151515`, cartão `#1E1E1E`. Duas decisões:
- **Contorno cinza médio `#92969B` de 2 px**, no lugar do contorno de 2,5 px do claro. Luz sobre fundo escuro parece mais grossa que tinta sobre papel. Mede 6,1:1 sobre o fundo. As divisórias de tabela e o cabeçalho da tabela perdem o branco, o texto desce meio degrau de peso (470 e 560 em vez de 500 e 600) e o branco fica só para o foco.
- **Sombra Swiss Red `#C8102E`** (3,1:1 sobre o fundo). A sombra preta some sobre o Carbon. O cartão "Item atual" mantém contorno claro `--pdv-line-strong` (`#F5F5F2`) para continuar se destacando.

Como aplicar: o tema vale pelo atributo `data-theme` na tag `<html>` (`light` ou `dark`). Um script curto no `<head>`, antes da primeira pintura, define o valor a partir de `prefers-color-scheme` (decisão de 07/12/2026: o tema segue o aparelho). Escolha manual do usuário não foi decidida; se o produto passar a oferecê-la, gravar a escolha e lê-la nesse mesmo script. Veja o script em `referencia.html`. **Hoje o `index.html` fixa o tema claro:** o escuro existe só nos tokens e não há alternador na interface.

Se o escuro ainda pesar depois de ver em aparelho, o próximo passo é reduzir os blocos grandes de cor e deixar só contorno e texto.

## Paleta

| Papel | Claro | Escuro | Texto em cima |
|---|---|---|---|
| Fundo (Alpine / Carbon) | `#F5F5F2` | `#151515` | `#151515` / `#F5F5F2` |
| Cartão, campo, trilho | `#FFFFFF` | `#1E1E1E` | `#151515` / `#F5F5F2` |
| Texto secundário | `#62676D` | `#B4B8BD` | — |
| Contorno | `#151515` | `#92969B` | — |
| Contorno forte ("Item atual") | `#151515` | `#F5F5F2` | — |
| Borda de campo sem contorno grosso | `#858B92` | `#6B7076` | — |
| Sombra dura | `#151515` | `#C8102E` | — |
| Principal (Swiss Red) | `#C8102E` | `#C8102E` | `#FFFFFF` |
| Principal ao passar o mouse | `#A80D26` | `#A80D26` | `#FFFFFF` |
| Suave | `#FCE8ED` | `#3B1219` | `#151515` / `#F5F5F2` |
| Destaque (Titanium) | `#858B92` | `#858B92` | `#151515` |
| Aviso suave (âmbar) | `#FEF3C7` | `#3A2A0A` | `#151515` / `#F5F5F2` |
| Texto de atenção | `#854D0E` | `#FCD34D` | — |
| Sucesso (fundo) | `#DCFCE7` | `#0F2E1A` | `#151515` / `#F5F5F2` |
| Perigo (fundo) | `#FEE2E2` | `#451818` | `#151515` / `#F5F5F2` |
| Texto sucesso / perigo | `#166534` / `#B91C1C` | `#86EFAC` / `#FCA5A5` | só sobre cartão |
| Desabilitado | `#E4E4E1` | `#272727` | `#62676D` / `#92969B` |
| Foco | `#C8102E` | `#FFFFFF` | — |
| Cabeçalho de tabela | `#151515` | `#2A2A2A` | `#FFFFFF` / `#F5F5F2` |
| Pastilha "Agora" | `#151515` | `#333333` | `#FFFFFF` / `#F5F5F2` |
| Menu lateral | `#151515` | `#0E0E0E` | `#F5F5F2` / `#B4B8BD` |

Medidos em 21/12/2026 por script (WCAG; claro / escuro): texto principal 16,7:1 sobre o fundo nos dois temas; texto secundário 5,2:1 sobre o Alpine e 5,7:1 sobre branco / 9,2:1; texto branco sobre o Swiss Red 5,9:1 (7,6:1 no hover `#A80D26`); foco vermelho 5,4:1 sobre o Alpine / foco branco 18,3:1; link `#A80D26` 7,0:1 sobre o Alpine; contorno escuro 6,1:1 sobre o Carbon; borda de campo Titanium 3,4:1 sobre branco e 3,2:1 sobre o Alpine; texto sobre o Titanium 5,3:1; texto de atenção `#854D0E` 6,9:1 sobre branco; sucesso e perigo sobre cartão 7,1 e 6,5:1; texto do chip sobre os cinco fundos de estado 15,0 a 16,6:1; texto do menu Carbon: `#F5F5F2` sobre hover 13,7:1 e rótulo de grupo `#B4B8BD` 9,2:1. A sombra vermelha do escuro mede 3,1:1 sobre o fundo. A sombra e o contorno grosso não carregam informação, então não entram na regra de contraste.

## Marca

- **Símbolo:** letra P em traço grosso e arredondado, `#F5F5F2` (Alpine), numa tecla Swiss Red `#C8102E` com contorno e sombra dura Carbon `#151515` (`marca/primor-tecla.svg`). É o mesmo no claro e no escuro. Marca no cabeçalho: tecla de 32 a 40 px, 10 px de espaço e a palavra "Primor" em Geist 700 (`.pdv-brand` + `.pdv-mark`).
- **Favicon:** o mesmo SVG (`<link rel="icon" type="image/svg+xml" href="/marca/primor-tecla.svg">`). Em aba escura o contorno `#151515` some e a tecla vermelha segue legível.
- **Ícone de instalação:** `marca/primor-icone.svg`, Swiss Red `#C8102E` em tela cheia, sem recorte (o sistema aplica o círculo ou o arredondado), com o P em `#F5F5F2`. O P fica dentro da zona segura de 80%, então o mesmo arquivo vale como "any" e "maskable" no manifesto. Quem já instalou o app mantém o ícone antigo até reinstalar.
- **PNGs finais** (192, 512, maskable 512 e apple-touch 180) saem desse SVG por `scripts/generate-pwa-icons.mjs`, script local; nenhum serviço de IA externo.
- **GALNAR:** arquivos oficiais em `marca/galnar/`, cópia byte a byte do kit `assets/GALNAR_Kit_de_Marca/SVG/` (`GALNAR_horizontal_principal`, `GALNAR_horizontal_negativo`, `GALNAR_simbolo_principal`, `GALNAR_simbolo_negativo`). O componente `GalnarCredit` (`src/galnar-credit.tsx`) é o único ponto de uso. Regras na regra 17.
- Não é pino de mapa nem ícone da biblioteca Lucide: é uma letra desenhada à mão em traço, para o símbolo não depender de nenhuma biblioteca.
- **Registro do nome:** antes de comprar o domínio, o dono do produto confere o INPI (manual). Se houver conflito, o nome volta à lista (Estive, Campeiro, Tropeiro) e a marca é refeita.

## Se o projeto usa Tailwind

As cores do tema mudam com `data-theme`, então o Tailwind lê as variáveis em vez de copiar os hex.

**Tailwind v4** (no CSS principal, depois de importar `tokens.css`):

```css
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));

@theme inline {
  --font-sans: "Geist", system-ui, sans-serif;
  --color-pdv-bg: var(--pdv-bg);
  --color-pdv-card: var(--pdv-card);
  --color-pdv-ink: var(--pdv-ink);
  --color-pdv-ink-soft: var(--pdv-ink-soft);
  --color-pdv-line: var(--pdv-line);
  --color-pdv-ctl: var(--pdv-ctl);
  --color-pdv-shadow: var(--pdv-shadow);
  --color-pdv-primary: var(--pdv-primary);
  --color-pdv-primary-soft: var(--pdv-primary-soft);
  --color-pdv-accent: var(--pdv-accent);
  --color-pdv-accent-ink: var(--pdv-accent-ink);
}
```

**Tailwind v3** (`tailwind.config.js`, em `theme.extend`, com `darkMode: ['selector', '[data-theme="dark"]']`):

```js
colors: {
  pdv: {
    bg: 'var(--pdv-bg)', card: 'var(--pdv-card)', ink: 'var(--pdv-ink)', 'ink-soft': 'var(--pdv-ink-soft)',
    line: 'var(--pdv-line)', ctl: 'var(--pdv-ctl)', shadow: 'var(--pdv-shadow)',
    primary: 'var(--pdv-primary)', 'primary-soft': 'var(--pdv-primary-soft)',
    accent: 'var(--pdv-accent)', 'accent-ink': 'var(--pdv-accent-ink)',
  },
},
fontFamily: { sans: ['Geist', 'system-ui', 'sans-serif'] },
```

Botão só com utilitários (ação principal): `bg-pdv-primary text-white font-semibold uppercase rounded-[10px] min-h-[58px] border-[length:var(--pdv-bw)] border-pdv-line shadow-[5px_5px_0_var(--pdv-shadow)] active:translate-x-[5px] active:translate-y-[5px] active:shadow-none transition`.

**shadcn/ui** (variáveis do tema, em `:root` e no `[data-theme="dark"]`): `--background` = `--pdv-bg`, `--foreground` = `--pdv-ink`, `--card` = `--pdv-card`, `--primary` = `--pdv-primary`, `--primary-foreground` = `--pdv-primary-ink`, `--secondary` = `--pdv-card`, `--muted-foreground` = `--pdv-ink-soft`, `--accent` = `--pdv-primary-soft`, `--destructive` = `--pdv-danger-text`, `--border` e `--input` = `--pdv-line`, `--ring` = `--pdv-focus`, `--radius` = `8px` (era 14 px no Tátil). As variantes de botão e cartão do shadcn trocam a borda inferior 3D por contorno mais sombra dura (`border-[length:var(--pdv-bw)] shadow-[4px_4px_0_var(--pdv-shadow)] active:translate-x-1 active:translate-y-1 active:shadow-none`); as classes `.pdv-*` deste arquivo são o modelo.

## Telas de referência

- **Rota de hoje (app):** saudação + botão de aviso "2 a enviar" (fundo âmbar) (abre a tela Envios); número grande "3/8" em bloco Titanium; barra em blocos (`.pdv-steps`); cartão "Seu mês" (Nota média, Cobertura e posição no Ranking); cartão "Agora" com a pastilha "Agora · desde 10:42", o PDV atual, "Obrigatórias 3 de 8" e CONTINUAR VISITA; lista "Próximos" em cartões, sem distância e sem mapa; barra inferior Rota/Jornada/Histórico/Perfil com a aba ativa em bloco vermelho.
- **Visita em andamento (app):** voltar + nome do PDV + "Desde 10:42" (sem selo de posição e sem duração); "Obrigatórias 3 de 8" (fachada, Validade, Caixas abertas e Checklist obrigatório); etapas feitas em mini-cartões 2×2; etapa atual em `.pdv-card--focus` com área da foto, TIRAR FOTO e o aviso "só pela câmera, com data e hora"; próximas etapas em cartão sem sombra e Preço como opcional; ENCERRAR VISITA desabilitado, com o que falta escrito embaixo, e "Não consegui concluir" sempre visível.
- **Painel do Admin (web):** menu lateral Carbon com troca de Empresa e badges; 4 indicadores (cobertura, Execução Perfeita, promotores em campo, rupturas); tabela "Promotores agora" com cabeçalho escuro e chips de situação (Em visita, Aparelho bloqueado, Almoço, Rota encerrada); coluna "Precisa de você" (liberação de aparelho com Liberar/Recusar, visita a revisar, degustações). Esta tela já segue os tickets 06, 10 e 20: não há mapa ao vivo, "Em trânsito", "No PDV" nem "GPS simulado".
- **Origem e protótipos descartáveis** (fora desta pasta e fora da `main`): a página de teste Tátil contra Neobrutalismo, com a comparação do escuro antes e depois e as três sombras, está no branch local `prototype/identidade-visual-neobrutalismo`, em `.scratch/v2/prototypes/identidade-visual-neobrutalismo/`. O protótipo Tátil, com Pendências de envio, Visitas a revisar, PDVs em atraso e o portal da Degustação nos dois temas, está no branch `prototype/identidade-visual-tatil`, em `.scratch/v2/prototypes/identidade-visual/`. Essas telas extras precedem a direção suave aprovada em 10/12/2026 e precisam seguir o padrão visual aplicado em `src/styles.css` quando forem implementadas.

Nomes, PDVs e números das telas de referência são fictícios.
