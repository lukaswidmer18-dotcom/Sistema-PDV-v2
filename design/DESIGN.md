# Histórico de design do Primor: direção "Neobrutalismo"

> **Estado:** este documento registra a direção aprovada em 09/12/2026 e foi mantido como histórico. Em 10/12/2026, o dono do produto aprovou experimentar as superfícies suaves da tela de login no restante do sistema, mantendo os botões de ação com sombra 3D e resposta ao toque. A referência visual aplicada agora está em `src/styles.css`; esta especificação ainda não foi reescrita para refletir o experimento.

> **Atualização visual — 11/12/2026:** a identidade de fundo e cores permanece. Os containers principais também devem usar o tratamento 3D aprovado: contorno escuro e sombra dura deslocada, com relevo menor nos elementos internos.

Produto: **Primor** (sistema de controle de PDV, antes "Sistema PDV v2"). Em 08/12/2026 a identidade nasceu na direção "Tátil" (botões 3D). Em 09/12/2026 o dono do produto testou o estilo neobrutalista no próprio Primor, aprovou ("vamos usar o Neobrutalismo") e fechou as decisões da Rodada 5 do ticket "Identidade visual e padrões de tela": fonte, escala, fundo, tema escuro, toque, símbolo e destino desta pasta. O Tátil fica no histórico do git e no branch local `prototype/identidade-visual-tatil`.

Nada do site de terceiros que motivou o teste foi copiado (marca, textos, paleta exata): o estilo é o gênero, a paleta e os tamanhos são do Primor.

## Arquivos desta pasta

| Arquivo | Para quê |
|---|---|
| `tokens.css` | Cores (claro e escuro), fonte local, escala de tipo, raios, contorno, sombra dura, espaçamento e alvos de toque como variáveis CSS (`--pdv-*`). |
| `components.css` | Classes prontas: botões, cartões, pastilhas, marca, chips, pastilha "Agora", número grande, progresso, campos, barra inferior, menu lateral, tabela. |
| `fonts/` | Geist variável (subconjunto latin, cobre o português) e a licença OFL. Nada vem do Google. |
| `marca/primor-tecla.svg` | Símbolo: letra P numa tecla laranja com contorno e sombra dura. Favicon, marca ao lado da palavra, avatar. |
| `marca/primor-icone.svg` | Ícone de instalação do app: laranja em tela cheia, P na zona segura. Origem dos PNGs. |
| `referencia.html` | Abra num servidor local (`python -m http.server` dentro de `design/`): catálogo, escala de tipo, marca e as telas de referência, com botão de tema claro e escuro. |

Importe `tokens.css` e depois `components.css` no ponto de entrada do app, do painel e do portal. As classes mantêm o prefixo `.pdv-*` da direção anterior, então o mapeamento do Tailwind e do shadcn não muda de nome.

## A ideia em uma frase

Tudo tem **contorno**; tudo que se toca tem também uma **sombra dura, sem desfoque, deslocada para baixo e para a direita**, e "cai" sobre ela ao toque (desloca o tamanho da sombra, que vai a zero). Papel quente por trás, cartões brancos, cores fortes só no que é ação ou atenção.

## Regras

1. **Uma ação principal por tela no app**, sempre com `.pdv-btn.pdv-btn--primary.pdv-btn--main` (58 px de altura, 17 px, maiúsculas). Ex.: CONTINUAR VISITA, TIRAR FOTO, ENCERRAR VISITA.
2. **Azul-marinho = ação.** Botões principais, item atual do checklist (sombra azul), campo em foco. No escuro o azul sobe para `#3F63DD`, para o texto branco passar de 4,5:1.
3. **Laranja `#F97316` = atenção e progresso.** Barra de progresso, pastilha "Agora", aviso de envio pendente, cartão "Precisa de você". Aba ativa e item ativo do menu também são bloco laranja: marcam "onde você está" (traço aceito na Rodada 5). **Nunca use laranja como cor de texto sobre branco**: para texto use `--pdv-accent-text` (`#9A3412` no claro, `#FDBA74` no escuro); sobre laranja, texto `--pdv-accent-ink` `#0B1230`.
4. **Contorno e sombra.** Contorno `--pdv-bw` (2,5 px no claro, 2 px no escuro) em cartão, botão, campo, chip, trilho e barra inferior. Sombra dura só no que importa, em quatro tamanhos: 3 px (botão pequeno, campo, aba ativa), 4 px (botão, cartão de lista, número grande), 5 px (ação principal), 6 px (cartão de destaque, "Item atual", "Precisa de você"). Raios pequenos (7 a 12 px). A sombra sai do elemento: deixe folga à direita e abaixo.
5. **Ao tocar, tudo que se toca cai sobre a sombra** (botão, cartão tocável, aba): desloca o tamanho da sombra e a sombra vai a zero, em 80 ms. Com "reduzir movimento" a transição some e o efeito continua, só que instantâneo. Falta confirmar em aparelho real (efeito de toque e sombra ao sol): são checagens acrescentadas ao ticket do protótipo do PWA.
6. **Fonte Geist, variável:** 400 texto, 500 rótulo, 600 título, botão e número (`--pdv-fw-regular`, `-bold`, `-black`). O 700 existe só na palavra "Primor" (`.pdv-brand`). A regra "nunca abaixo de 700" do Tátil acabou. Números sempre tabulares (`.pdv-app` já liga).
7. **Escala de tipo** (tokens `--pdv-fs-*`): 11 só na pastilha "Agora"; 12 rótulo em caixa-alta e chip; 13 secundário; 14 linha de tabela e de lista; 15 corpo; 16 título de seção; 17 botão principal; 18 título de tela do app; 20 título de cartão; 24 título de tela do painel; 30 indicador do painel; 46 número grande do app. Títulos com espaçamento de letra `-.02em`. Não crie tamanho fora da escala.
8. **Alvo de toque:** 48 px no app (envolva a tela em `.pdv-surface-app`), 44 px no painel e no portal, 58 px na ação principal do app. Botão pequeno (`.pdv-btn--sm`) é menor só em largura e fonte, nunca abaixo do alvo. **O alvo conta o contorno, não a sombra.** Entre alvos vizinhos, no mínimo 12 px (`--pdv-touch-gap`).
9. **Contraste:** texto 4,5:1 (AA) nos dois temas; texto secundário é `--pdv-ink-soft`, não clareie mais. O contorno é de controle (passa de 3:1 nos dois temas) e identifica botão, campo e cartão tocável.
10. **Estados por cor + texto, nunca só cor:** chip é **bolinha + palavra** ("Em visita", "Aparelho bloqueado"), com fundo do estado e o texto sempre em `--pdv-ink`. Progresso sempre com o número ao lado ("4 de 9"): o laranja sobre o trilho é decoração.
11. **Desabilitado:** tracejado, sem sombra, cinza-azulado, e o motivo no texto ("ENCERRAR VISITA · faltam 5").
12. **Sem emojis, sem gradientes decorativos.** Ícones Lucide de traço (2,5 a 3 px), herdando a cor do texto.
13. **Ação repetida em linha de tabela usa o botão suave** (`.pdv-btn--soft .pdv-btn--sm`: Aprovar, Reagendar), com "Reprovar" e "Ver" como secundário. O azul-marinho cheio fica para a ação principal da tela e para a tela de detalhe da visita.
14. **Foco visível sempre:** anel de 3 px afastado 2 px, `--pdv-focus` (azul-marinho no claro, branco no escuro; no menu lateral, `--pdv-side-focus`). Nunca remova o outline.
15. **Campos:** rótulo sempre visível acima (`.pdv-label`), texto de ajuda abaixo (`.pdv-help`), erro junto do campo com ícone e texto (`.pdv-error`, contorno na cor de perigo). Placeholder nunca substitui o rótulo.
16. **Marca:** a Empresa (Bello, Levo, Pluma) aparece só como texto. O produto tem uma identidade só; não há logo nem cor por Empresa.

### Traços que viram regra (Rodada 5)

Seis traços do teste são parte da identidade, não enfeite: a **pastilha escura com bolinha laranja** para o "Agora" (`.pdv-pill`); o **número grande em bloco laranja** (`.pdv-bignum`); o **cabeçalho de tabela escuro** (`.pdv-table th`); a **aba ativa e o item de menu ativo em bloco laranja**; o **chip com bolinha mais palavra** (`.pdv-chip`); os **rótulos pequenos em maiúsculas com espaçamento** ("SEU MÊS", `.pdv-eyebrow`).

## Movimento

> Aprovado em 16/12/2026: movimento **seco e tátil**, como o "cai sobre a sombra". Implementação em `src/motion.css`; tokens `--pdv-motion-*` em `tokens.css`. Em 19/12/2026 entraram os carimbos de confirmação e a sacudida de campo com erro.

A peça é rígida e tem sombra dura: ela só se desloca no eixo da sombra (baixo e à direita) e para. A única exceção é o campo com erro, que sacode de lado. Sem fade longo, sem ressalto (bounce), sem desfoque, sem escalonar itens de lista. Só `transform` e `box-shadow` se movem; nunca largura, altura, rolagem ou listas longas (a Rota chega a 300 PDVs).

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

**Claro:** papel quente `#FBF3E3` nas três superfícies (app, painel, portal), cartões brancos, contorno e sombra `#0B1230`. O texto sobre o papel mede 16,6:1 e cansa menos ao sol que branco puro.

**Escuro** (não é o claro invertido): fundo `#0B1230`, cartão `#131C45`. Duas decisões vieram de ver o teste lado a lado:
- **Contorno lilás médio `#8E9CE0` de 2 px**, no lugar do quase branco de 2,5 px. Luz sobre fundo escuro parece mais grossa que tinta sobre papel, e o contorno branco em tudo deixou o escuro "carregado demais". Mede 7,0:1 sobre o fundo. As divisórias de tabela e o cabeçalho da tabela perdem o branco, o texto desce meio degrau de peso (470 e 560 em vez de 500 e 600) e o branco fica só para o foco.
- **Sombra azul `#3F63DD`** (3,5:1 sobre o fundo). A preta quase some (1,1 a 1,3:1) e a laranja deixa todo cartão com cara de alerta. Como a sombra azul é igual à do cartão "Item atual", esse cartão ganha contorno claro `--pdv-line-strong` (`#EEF2FF`) para continuar se destacando.

Como aplicar: o tema vale pelo atributo `data-theme` na tag `<html>` (`light` ou `dark`). Um script curto no `<head>`, antes da primeira pintura, define o valor a partir de `prefers-color-scheme` (decisão de 07/12/2026: o tema segue o aparelho). Escolha manual do usuário não foi decidida; se o produto passar a oferecê-la, gravar a escolha e lê-la nesse mesmo script. Veja o script em `referencia.html`.

Se o escuro ainda pesar depois de ver em aparelho, o próximo passo é tirar o laranja dos blocos grandes (número, aba ativa) e deixar só contorno e texto laranja.

## Paleta

| Papel | Claro | Escuro | Texto em cima |
|---|---|---|---|
| Fundo | `#FBF3E3` | `#0B1230` | `#0B1230` / `#EEF2FF` |
| Cartão, campo, trilho | `#FFFFFF` | `#131C45` | `#0B1230` / `#EEF2FF` |
| Texto secundário | `#3A4573` | `#A9B6E0` | — |
| Contorno | `#0B1230` | `#8E9CE0` | — |
| Contorno forte ("Item atual") | `#0B1230` | `#EEF2FF` | — |
| Sombra dura | `#0B1230` | `#3F63DD` | — |
| Principal (azul) | `#1E3A8A` | `#3F63DD` | `#FFFFFF` |
| Suave | `#DCE4FA` | `#1F2E6B` | `#0B1230` / `#EEF2FF` |
| Destaque (laranja) | `#F97316` | `#F97316` | `#0B1230` |
| Laranja suave (aviso) | `#FFE6CC` | `#3A2210` | `#0B1230` / `#EEF2FF` |
| Texto laranja | `#9A3412` | `#FDBA74` | — |
| Sucesso (fundo) | `#CDF3DB` | `#11351F` | `#0B1230` / `#EEF2FF` |
| Perigo (fundo) | `#FFD6D2` | `#451818` | `#0B1230` / `#EEF2FF` |
| Texto sucesso / perigo | `#15803D` / `#B91C1C` | `#86EFAC` / `#FCA5A5` | só sobre cartão |
| Desabilitado | `#E8E0CE` | `#1B2550` | `#4A4F66` / `#8F9CCB` |
| Foco | `#1E3A8A` | `#FFFFFF` | — |
| Cabeçalho de tabela | `#0B1230` | `#1F2E6B` | `#FFFFFF` / `#EEF2FF` |
| Pastilha "Agora" | `#0B1230` | `#26357F` | `#FFFFFF` / `#EEF2FF` |
| Menu lateral | `#0B1230` | `#070D26` | `#EEF2FF` / `#C9D3F5` |

Medidos em 09/12/2026 (claro / escuro): texto principal 16,6:1 sobre o fundo / 16,4:1; texto secundário 8,4:1 / 9,1:1; contorno 16,6:1 / 7,0:1; texto branco sobre o azul principal 10,4:1 / 5,2:1; texto sobre o laranja 6,6:1 nos dois; texto do chip sobre os cinco fundos de estado 13,8 a 15,3:1 / 11,3 a 13,4:1; texto sucesso e perigo sobre cartão 5,0 e 6,5:1 / 11,7 e 8,6:1 (no claro, o verde sobre o papel mede só 4,55:1: use sobre cartão). A sombra e o contorno não carregam informação, então não entram na regra de contraste.

## Marca

- **Símbolo:** letra P em traço grosso e arredondado, `#0B1230`, numa tecla laranja com contorno e sombra dura (`marca/primor-tecla.svg`). É o mesmo no claro e no escuro. Marca no cabeçalho: tecla de 32 a 40 px, 10 px de espaço e a palavra "Primor" em Geist 700 (`.pdv-brand` + `.pdv-mark`).
- **Favicon:** o mesmo SVG (`<link rel="icon" type="image/svg+xml" href="/marca/primor-tecla.svg">`). Em aba escura o contorno `#0B1230` some e a tecla laranja segue legível.
- **Ícone de instalação:** `marca/primor-icone.svg`, laranja em tela cheia, sem recorte (o sistema aplica o círculo ou o arredondado), **sem alteração** na Rodada 5. O P fica dentro da zona segura de 80%, então o mesmo arquivo vale como "any" e "maskable" no manifesto. Observação: o P do ícone segue em `#431407` (marrom) e o da tecla passou a `#0B1230`; a diferença é pequena, e igualar é uma troca de uma cor no SVG se o dono do produto quiser.
- **PNGs finais** (192, 512, maskable 512 e apple-touch 180) saem desse SVG na implementação, por script local; nenhum serviço de IA externo.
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

- **Rota de hoje (app):** saudação + botão laranja "2 a enviar" (abre a tela Envios); número grande "3/8" em bloco laranja; barra em blocos (`.pdv-steps`); cartão "Seu mês" (Nota média, Cobertura e posição no Ranking); cartão "Agora" com a pastilha "Agora · desde 10:42", o PDV atual, "Obrigatórias 3 de 8" e CONTINUAR VISITA; lista "Próximos" em cartões, sem distância e sem mapa; barra inferior Rota/Jornada/Histórico/Perfil com a aba ativa em bloco laranja.
- **Visita em andamento (app):** voltar + nome do PDV + "Desde 10:42" (sem selo de posição e sem duração); "Obrigatórias 3 de 8" (fachada, Validade, Caixas abertas e Checklist obrigatório); etapas feitas em mini-cartões 2×2; etapa atual em `.pdv-card--focus` com área da foto, TIRAR FOTO e o aviso "só pela câmera, com data e hora"; próximas etapas em cartão sem sombra e Preço como opcional; ENCERRAR VISITA desabilitado, com o que falta escrito embaixo, e "Não consegui concluir" sempre visível.
- **Painel do Admin (web):** menu lateral azul-marinho com troca de Empresa e badges; 4 indicadores (cobertura, Execução Perfeita, promotores em campo, rupturas); tabela "Promotores agora" com cabeçalho escuro e chips de situação (Em visita, Aparelho bloqueado, Almoço, Rota encerrada); coluna "Precisa de você" (liberação de aparelho com Liberar/Recusar, visita a revisar, degustações). Esta tela já segue os tickets 06, 10 e 20: não há mapa ao vivo, "Em trânsito", "No PDV" nem "GPS simulado".
- **Origem e protótipos descartáveis** (fora desta pasta e fora da `main`): a página de teste Tátil contra Neobrutalismo, com a comparação do escuro antes e depois e as três sombras, está no branch local `prototype/identidade-visual-neobrutalismo`, em `.scratch/v2/prototypes/identidade-visual-neobrutalismo/`. O protótipo Tátil, com Pendências de envio, Visitas a revisar, PDVs em atraso e o portal da Degustação nos dois temas, está no branch `prototype/identidade-visual-tatil`, em `.scratch/v2/prototypes/identidade-visual/`. Essas telas extras precedem a direção suave aprovada em 10/12/2026 e precisam seguir o padrão visual aplicado em `src/styles.css` quando forem implementadas.

Nomes, PDVs e números das telas de referência são fictícios.
