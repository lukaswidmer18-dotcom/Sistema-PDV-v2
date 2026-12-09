# Design do Primor: direção "Tátil"

Produto: **Primor** (sistema de controle de PDV, antes "Sistema PDV v2"). Direção visual escolhida em 08/12/2026; tema escuro, nome, símbolo e ajustes de acessibilidade fechados no mesmo dia (ticket "Identidade visual e padrões de tela").
Referência interativa original (só claro): https://claude.ai/artifact/9q51Qae11GJUAzJwj1veEc (fileira "Direção escolhida").

## Arquivos desta pasta

| Arquivo | Para quê |
|---|---|
| `tokens.css` | Cores (claro e escuro), fonte local, raios, profundidade 3D, espaçamento e alvos de toque como variáveis CSS (`--pdv-*`). |
| `components.css` | Classes prontas: botões 3D, cartões 3D, pastilhas, marca, chips, progresso, campos, barra inferior, menu lateral, tabela. |
| `fonts/` | Nunito variável (subconjunto latin, cobre o português) e a licença OFL. Nada vem do Google. |
| `marca/primor-tecla.svg` | Símbolo: letra P numa tecla laranja com borda 3D. Favicon, marca ao lado da palavra, avatar. |
| `marca/primor-icone.svg` | Ícone de instalação do app: laranja em tela cheia, P na zona segura. Origem dos PNGs. |
| `referencia.html` | Abra num servidor local (`python -m http.server` dentro de `design/`): catálogo, marca e as telas de referência, com botão de tema claro e escuro. |

Importe `tokens.css` e depois `components.css` no ponto de entrada do app, do painel e do portal.

## A ideia em uma frase

Tudo que se toca tem volume: botões e cartões têm uma **borda inferior grossa e mais escura** que "afunda" alguns pixels no toque, como uma tecla. Cores fortes só no que é ação; o resto é branco sobre fundo azul-acinzentado claro (ou, no escuro, cartão azul-marinho sobre fundo mais profundo).

## Regras

1. **Uma ação principal por tela no app**, sempre com `.pdv-btn.pdv-btn--primary.pdv-btn--main` (58 px de altura, texto em maiúsculas). Ex.: CONTINUAR VISITA, TIRAR FOTO, ENCERRAR VISITA.
2. **Azul-marinho = ação.** Botões principais, item atual do checklist, menu lateral. No escuro o azul sobe para `#3F63DD`, para o texto branco passar de 4,5:1.
3. **Laranja `#F97316` = atenção e progresso.** Barra de progresso, bloco "agora", aviso de envio pendente, item ativo do menu, cartão "Precisa de você". **Nunca use laranja como cor de texto sobre branco**: para texto use `--pdv-accent-text` (`#9A3412` no claro, `#FDBA74` no escuro); sobre laranja, texto `--pdv-accent-ink` `#431407`.
4. **Profundidade conforme a importância:** 6 px (ação principal, cartão de destaque), 5 px (botões médios, cartões de lista), 4 px (chips, botões pequenos). Ao tocar, afunda 3 px e o espaço é compensado para o layout não pular.
5. **Fonte Nunito, pesada:** 700 no texto comum, 800 em rótulos, 900 em títulos e botões. Não use pesos abaixo de 700. Números sempre tabulares (`.pdv-app` já liga). Em tabela densa do painel, confira a largura: o 700 ocupa mais espaço.
6. **Alvo de toque:** 48 px no app (envolva a tela em `.pdv-surface-app`), 44 px no painel e no portal, 58 px na ação principal do app. Botão pequeno (`.pdv-btn--sm`) é menor só em largura e fonte, nunca abaixo do alvo. O alvo inclui a borda.
7. **Contraste:** texto 4,5:1 (AA) nos dois temas; texto secundário é `--pdv-ink-soft`, não clareie mais. Borda de controle tocável (botão secundário, cartão tocável, campo) usa `--pdv-ctl`, que passa de 3:1. A borda suave `--pdv-line` (1,3:1) é decoração: o texto é que identifica o cartão.
8. **Estados por cor + texto, nunca só cor:** chips sempre com palavra ("Em visita", "Aparelho bloqueado"), com ícone quando couber. Progresso sempre com o número ao lado ("4 de 9"), porque o laranja sobre o trilho mede só 2,3:1.
9. **Desabilitado** fica cinza-azulado com borda 3D mais clara e o motivo no texto ("ENCERRAR VISITA · faltam 5").
10. **Sem emojis, sem gradientes decorativos.** Ícones Lucide de traço (2,5 a 3 px), herdando a cor do texto.
11. **Ação repetida em linha de tabela usa o botão suave** (`.pdv-btn--soft .pdv-btn--sm`: Aprovar, Reagendar), com "Reprovar" e "Ver" como secundário. O azul-marinho cheio fica para a ação principal da tela e para a tela de detalhe da visita.
12. **Foco visível sempre:** anel de 3 px afastado 2 px, `--pdv-focus` (azul-marinho no claro, `#FDBA74` no escuro; no menu lateral, `--pdv-side-focus`). Nunca remova o outline. Respeite `prefers-reduced-motion`.
13. **Campos:** rótulo sempre visível acima (`.pdv-label`), texto de ajuda abaixo (`.pdv-help`), erro junto do campo com ícone e texto (`.pdv-error`). Placeholder nunca substitui o rótulo.
14. **Marca:** a Empresa (Bello, Levo, Pluma) aparece só como texto. O produto tem uma identidade só; não há logo nem cor por Empresa.

## Tema claro e escuro

Os dois pares nasceram juntos. O escuro não é o claro invertido: fundo `#0B1230`, cartão `#131C45`, borda 3D mais escura que a face, laranja mantido. Todos os pares de texto foram medidos em 08/12/2026 por script (WCAG) e passam de 4,5:1; os de componente (borda de controle, foco, azul sobre cartão) passam de 3:1.

Como aplicar: o tema vale pelo atributo `data-theme` na tag `<html>` (`light` ou `dark`). Um script curto no `<head>`, antes da primeira pintura, define o valor a partir de `prefers-color-scheme` (decisão de 07/12/2026: o tema segue o aparelho). Escolha manual do usuário não foi decidida; se o produto passar a oferecê-la, gravar a escolha e lê-la nesse mesmo script. Veja o script em `referencia.html`.

Pontos de atenção: a borda do cartão no escuro (1,4:1) e no claro (1,3:1) é só decoração; o volume vem da borda inferior. O azul principal do escuro sobre o cartão mede 3,2:1, suficiente para componente, não para texto fino.

## Paleta

| Papel | Claro | Escuro | Borda 3D (claro / escuro) | Texto em cima |
|---|---|---|---|---|
| Principal | `#1E3A8A` | `#3F63DD` | `#0F1E4F` / `#1A2B86` | `#FFFFFF` |
| Destaque (laranja) | `#F97316` | `#F97316` | `#C2410C` | `#431407` |
| Suave | `#DEE5F5` | `#1F2E6B` | `#B3C1E3` / `#151F4E` | `#0F1E4F` / `#DCE5FF` |
| Cartão | `#FFFFFF` | `#131C45` | `#D8DFEC` / `#060B22` | `#0F1E4F` / `#EEF2FF` |
| Fundo | `#F5F7FB` | `#0B1230` | — | `#0F1E4F` / `#EEF2FF` |
| Texto secundário | `#4A5A85` | `#A9B6E0` | — | — |
| Borda de controle | `#62729F` | `#6F83C6` | — | — |
| Foco | `#1E3A8A` | `#FDBA74` | — | — |
| Sucesso | `#DCF5E6` | `#11351F` | — | `#14532D` / `#86EFAC` |
| Perigo | `#FDE2E0` | `#451818` | — | `#991B1B` / `#FCA5A5` |
| Desabilitado | `#E5EAF3` | `#1B2550` | `#C4CCDC` / `#121A3E` | `#4A5A85` / `#8F9CCB` |
| Menu lateral | `#0F1E4F` | `#070D26` | — | `#D5DDF2` / `#C9D3F5` |

## Marca

- **Símbolo:** letra P em traço grosso e arredondado (`#431407`) numa tecla laranja com borda 3D (`marca/primor-tecla.svg`). É o mesmo no claro e no escuro. Marca no cabeçalho: tecla de 32 a 40 px, 10 px de espaço e a palavra "Primor" em Nunito 900 (`.pdv-brand` + `.pdv-mark`).
- **Favicon:** o mesmo SVG (`<link rel="icon" type="image/svg+xml" href="/marca/primor-tecla.svg">`).
- **Ícone de instalação:** `marca/primor-icone.svg`, laranja em tela cheia, sem recorte (o sistema aplica o círculo ou o arredondado). O P fica dentro da zona segura de 80%, então o mesmo arquivo vale como "any" e "maskable" no manifesto.
- **PNGs finais** (192, 512, maskable 512 e apple-touch 180) saem desse SVG na implementação, por script local; nenhum serviço de IA externo.
- Não é pino de mapa nem ícone da biblioteca Lucide: é uma letra desenhada à mão em traço, para o símbolo não depender de nenhuma biblioteca.
- **Registro do nome:** antes de comprar o domínio, o dono do produto confere o INPI (manual). Se houver conflito, o nome volta à lista (Estive, Campeiro, Tropeiro) e a marca é refeita.

## Se o projeto usa Tailwind

As cores do tema mudam com `data-theme`, então o Tailwind lê as variáveis em vez de copiar os hex.

**Tailwind v4** (no CSS principal, depois de importar `tokens.css`):

```css
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));

@theme inline {
  --font-sans: "Nunito", system-ui, sans-serif;
  --color-pdv-bg: var(--pdv-bg);
  --color-pdv-card: var(--pdv-card);
  --color-pdv-ink: var(--pdv-ink);
  --color-pdv-ink-soft: var(--pdv-ink-soft);
  --color-pdv-line: var(--pdv-line);
  --color-pdv-ctl: var(--pdv-ctl);
  --color-pdv-primary: var(--pdv-primary);
  --color-pdv-primary-edge: var(--pdv-primary-edge);
  --color-pdv-primary-soft: var(--pdv-primary-soft);
  --color-pdv-accent: var(--pdv-accent);
  --color-pdv-accent-edge: var(--pdv-accent-edge);
  --color-pdv-accent-ink: var(--pdv-accent-ink);
}
```

**Tailwind v3** (`tailwind.config.js`, em `theme.extend`, com `darkMode: ['selector', '[data-theme="dark"]']`):

```js
colors: {
  pdv: {
    bg: 'var(--pdv-bg)', card: 'var(--pdv-card)', ink: 'var(--pdv-ink)', 'ink-soft': 'var(--pdv-ink-soft)',
    line: 'var(--pdv-line)', ctl: 'var(--pdv-ctl)',
    primary: 'var(--pdv-primary)', 'primary-edge': 'var(--pdv-primary-edge)', 'primary-soft': 'var(--pdv-primary-soft)',
    accent: 'var(--pdv-accent)', 'accent-edge': 'var(--pdv-accent-edge)', 'accent-ink': 'var(--pdv-accent-ink)',
  },
},
fontFamily: { sans: ['Nunito', 'system-ui', 'sans-serif'] },
```

Botão 3D só com utilitários: `bg-pdv-primary text-white font-black rounded-2xl min-h-[58px] border-2 border-pdv-primary border-b-[6px] border-b-pdv-primary-edge active:translate-y-[3px] active:border-b-[3px] active:mb-[3px] transition`.

**shadcn/ui** (variáveis do tema, em `:root` e no `[data-theme="dark"]`): `--background` = `--pdv-bg`, `--foreground` = `--pdv-ink`, `--card` = `--pdv-card`, `--primary` = `--pdv-primary`, `--primary-foreground` = `--pdv-primary-ink`, `--secondary` = `--pdv-card`, `--muted-foreground` = `--pdv-ink-soft`, `--accent` = `--pdv-primary-soft`, `--destructive` = `--pdv-danger-text`, `--border` e `--input` = `--pdv-ctl`, `--ring` = `--pdv-focus`, `--radius` = 14px. As variantes de botão e cartão do shadcn ganham a borda inferior 3D (as classes `.pdv-*` deste arquivo são o modelo).

## Telas de referência

- **Rota de hoje (app):** saudação + chip laranja 3D "2 a enviar" (abre a tela Envios); contador grande "3/8"; barra em blocos (`.pdv-steps`); cartão "Seu mês" (Nota média, Cobertura e posição no Ranking); cartão "Agora" com o PDV atual, "Obrigatórias 3 de 8" e CONTINUAR VISITA; lista "Próximos" em cartões 3D, sem distância e sem mapa; barra inferior Rota/Jornada/Histórico/Perfil.
- **Visita em andamento (app):** voltar + nome do PDV + "Desde 10:42" (sem selo de posição e sem duração); "Obrigatórias 3 de 8" (fachada, Validade, Caixas abertas e Checklist obrigatório); etapas feitas em mini-cartões 2×2; etapa atual em `.pdv-card--focus` com área da foto, TIRAR FOTO e o aviso "só pela câmera, com data e hora"; próximas etapas bloqueadas e Preço como opcional; ENCERRAR VISITA desabilitado, com o que falta escrito embaixo, e "Não consegui concluir" sempre visível.
- **Painel do Admin (web):** menu lateral azul-marinho com troca de Empresa e badges; 4 indicadores (cobertura, Execução Perfeita, promotores em campo, rupturas); tabela "Promotores agora"; coluna "Precisa de você" (liberação de aparelho com Liberar/Recusar, visita suspeita, degustações).
- **Também prototipadas** (descartável, no branch `prototype/identidade-visual-tatil`, em `.scratch/v2/prototypes/identidade-visual/`; não fazem parte desta pasta nem da `main`): Pendências de envio (offline), Visitas a revisar, PDVs em atraso e o portal da Degustação, nos dois temas.

As telas do app foram ajustadas em 09/12/2026 pelo ticket "Telas e navegação do app do Promotor" (sem mapa, sem distância, posição só na Foto de fachada, quatro abas). O painel de referência e a galeria de chips ainda trazem "Mapa ao vivo", "Em trânsito", "No PDV", "Visita suspeita" e "GPS simulado detectado", que contradizem decisões dos tickets 06, 10 e 20: a correção fica para o desenho do painel.

Nomes, PDVs e números das telas de referência são fictícios.
