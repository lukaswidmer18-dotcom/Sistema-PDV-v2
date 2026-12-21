# GALNAR — Design System

**Versão:** 1.0  
**Idioma:** Português (Brasil)  
**Escopo:** sistemas web, plataformas SaaS, dashboards, aplicações corporativas e produtos digitais da GALNAR.

Este documento é a referência de identidade visual e implementação de interfaces da GALNAR. Ele consolida o Manual de Identidade Visual V1.0 e acrescenta critérios técnicos para desenvolvimento de software. Leia-o antes de criar, alterar ou revisar qualquer interface.

> **Regra principal:** a identidade deve comunicar engenharia, precisão e confiabilidade, sem comprometer a usabilidade, a acessibilidade ou as funcionalidades do produto.

## 1. Identidade institucional

| Elemento | Definição |
|---|---|
| Nome | GALNAR |
| Assinatura institucional | Software & Intelligence |
| Slogan | Inteligência com precisão. |
| Inspiração | St. Gallen, Suíça |
| Segmento | Software, inteligência artificial, automação e inteligência de negócios |
| Personalidade | Precisa, confiável, sóbria, tecnológica e inovadora |

### 1.1 Princípios de design

A identidade combina minimalismo suíço, geometria angular e design industrial contemporâneo.

1. **Precisão:** alinhe elementos em grids consistentes e preserve proporções.
2. **Clareza:** organize informações de acordo com sua importância.
3. **Funcionalidade:** todo elemento visual deve cumprir uma função.
4. **Consistência:** utilize os mesmos componentes, tokens e padrões em todo o produto.
5. **Sobriedade:** mantenha uma linguagem corporativa, sem excesso de efeitos.
6. **Acessibilidade:** priorize legibilidade, contraste e navegação por diferentes meios.
7. **Inteligência:** comunique complexidade de processos e dados por meio de interfaces simples.

Não utilize bandeira suíça, cruz suíça, símbolos nacionais, robôs, cérebros digitais ou circuitos como substitutos do monograma. A inspiração suíça é expressa na composição, nas cores e na precisão visual, não em ornamentos temáticos.

## 2. Logotipo e ativos oficiais

O logotipo é um monograma geométrico entrelaçado GN, acompanhado pelo nome GALNAR e, na assinatura completa, por Software & Intelligence. O elemento diagonal vermelho é parte integrante da marca.

### 2.1 Versões

| Composição | Aplicação |
|---|---|
| Vertical | Login, apresentação institucional e espaços amplos |
| Horizontal | Cabeçalhos, navegação ampla e assinatura institucional |
| Símbolo | Sidebar recolhida, avatar, ícone de produto e espaços compactos |

| Versão cromática | Aplicação |
|---|---|
| Principal | Fundos claros; Carbon Black e Swiss Red |
| Negativa | Fundos escuros; Alpine White e Swiss Red |
| Monocromática preta | Impressão ou aplicação restrita a uma cor, sobre fundo claro |
| Monocromática branca | Aplicação restrita a uma cor, sobre fundo escuro |

### 2.2 Arquivos do kit

Os seguintes nomes correspondem aos arquivos oficiais do kit GALNAR. Copie os SVGs fornecidos para a área de assets do projeto e preserve os nomes originais. Adapte os caminhos à estrutura real do repositório.

```text
public/
  brand/
    galnar/
      GALNAR_vertical_principal.svg
      GALNAR_vertical_negativo.svg
      GALNAR_vertical_monocromatico-preto.svg
      GALNAR_vertical_monocromatico-branco.svg
      GALNAR_horizontal_principal.svg
      GALNAR_horizontal_negativo.svg
      GALNAR_horizontal_monocromatico-preto.svg
      GALNAR_horizontal_monocromatico-branco.svg
      GALNAR_simbolo_principal.svg
      GALNAR_simbolo_negativo.svg
      GALNAR_simbolo_monocromatico-preto.svg
      GALNAR_simbolo_monocromatico-branco.svg
      GALNAR_app-icon.svg
      GALNAR_app-icon_32.png
      GALNAR_app-icon_192.png
      GALNAR_app-icon_512.png
```

A estrutura acima é sugerida, não obrigatória. O kit original contém pastas SVG, PNG e Icones. SVG é preferencial para interfaces; PNG é alternativa para ambientes que não aceitam SVG.

- Use a versão de 32 px como alternativa de favicon.
- Use as versões de 192 e 512 px para ícones de instalação quando o produto tiver manifesto PWA.
- Não adicione suporte a PWA apenas por causa da marca.
- Crie um componente reutilizável de marca, se apropriado à arquitetura existente, com variantes vertical, horizontal e símbolo e escolha de versão clara/escura.
- Defina dimensões proporcionais; use largura/altura automáticas ou object-fit: contain.
- Use texto alternativo "GALNAR" quando a imagem identificar a marca. Se a imagem for decorativa e a marca já estiver identificada no texto adjacente, use alt vazio.

**Se os ativos oficiais não estiverem disponíveis:** solicite o kit ao responsável. Não invente, redesenhe ou aproxime o monograma com texto, CSS, ícones, SVG próprio ou imagem gerada. Durante trabalho provisório, identifique a marca em texto simples, sem apresentar essa solução como o logotipo oficial.

### 2.3 Proporção, redução e área de proteção

Tamanhos mínimos orientativos do Manual V1.0:

| Composição | Largura digital | Largura impressa |
|---|---:|---:|
| Vertical | 220 px | 35 mm |
| Horizontal | 280 px | 50 mm |
| Símbolo | 32 px | 12 mm |

A área de proteção deve ser de, no mínimo, um quarto da altura do monograma em todos os lados. O espaço transparente existente no arquivo pode contribuir para essa área, desde que a proteção total seja respeitada.

Se a assinatura completa não couber, passe para o símbolo em vez de comprimir, cortar ou tornar a assinatura ilegível. Os tamanhos são referências e devem ser avaliados no suporte real.

### 2.4 Uso incorreto

- Não distorcer, girar, esticar, recortar ou alterar o monograma.
- Não alterar posições relativas entre as formas internas.
- Não aplicar gradiente, contorno, relevo, brilho ou sombra diretamente no símbolo.
- Não modificar as cores institucionais.
- Não recriar o letreiro com fonte de texto comum.
- Não aplicar a versão principal sobre fundo escuro com baixo contraste.
- Não misturar composições ou versões arbitrariamente.

## 3. Cores institucionais

Estas quatro cores fazem parte da identidade oficial e não devem ser alteradas.

| Nome | HEX | RGB | Papel |
|---|---|---|---|
| Carbon Black | #151515 | 21, 21, 21 | Base institucional, texto, navegação escura |
| Swiss Red | #C8102E | 200, 16, 46 | Acento, identidade e ações principais |
| Alpine White | #F5F5F2 | 245, 245, 242 | Fundo claro e versão negativa do logotipo |
| Titanium | #858B92 | 133, 139, 146 | Apoio, detalhes e informação secundária |

Proporção visual de referência: 55% Carbon Black, 30% Alpine White, 10% Titanium e 5% Swiss Red. Essa composição é orientativa, não uma exigência para toda tela. Um sistema em modo claro pode naturalmente utilizar fundos claros em maior proporção.

### 3.1 Regras cromáticas

- Deixe as cores neutras dominar a composição.
- Use Swiss Red de forma intencional em CTAs, indicadores de seleção, detalhes e pontos focais.
- Não utilize vermelho em todas as bordas, ícones e cartões.
- Não confunda acento institucional com condição de erro. Use rótulo, ícone e contexto para estados.
- Titanium puro não deve ser adotado automaticamente como cor de texto pequeno sobre fundo claro; utilize um neutro mais escuro.
- Em superfícies escuras, utilize Alpine White como texto principal.
- Não use cor como único meio de comunicar informação.

## 4. Design tokens

Os tokens fundamentais preservam a marca. Os tokens de interface abaixo são **extensões propostas para produtos digitais**, não novas cores institucionais. Ajuste-os apenas quando necessário para contraste, contexto ou integração técnica, preservando a identidade.

Centralize os tokens em um único ponto de verdade. Utilize a estrutura do projeto (CSS custom properties, tema do design system, Tailwind, biblioteca de componentes ou configuração equivalente). Não crie sistemas de tema paralelos. Se já houver componentes que consomem tokens, faça o mapeamento semântico para os existentes.

### 4.1 Tokens de marca, tipografia, espaçamento e forma

```css
:root {
  /* Marca: não alterar */
  --galnar-carbon: #151515;
  --galnar-red: #C8102E;
  --galnar-alpine: #F5F5F2;
  --galnar-titanium: #858B92;

  /* Tipografia */
  --font-sans: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --font-weight-regular: 400;
  --font-weight-medium: 500;
  --font-weight-semibold: 600;
  --font-weight-bold: 700;
  --text-xs: 0.75rem;
  --text-sm: 0.875rem;
  --text-base: 1rem;
  --text-lg: 1.125rem;
  --text-xl: 1.25rem;
  --text-2xl: 1.5rem;
  --text-3xl: 2rem;
  --leading-tight: 1.25;
  --leading-normal: 1.5;

  /* Escala de espaçamento base 4 px */
  --space-1: 0.25rem;
  --space-2: 0.5rem;
  --space-3: 0.75rem;
  --space-4: 1rem;
  --space-5: 1.25rem;
  --space-6: 1.5rem;
  --space-8: 2rem;
  --space-10: 2.5rem;
  --space-12: 3rem;
  --space-16: 4rem;

  /* Formas discretas */
  --radius-sm: 4px;
  --radius-md: 6px;
  --radius-lg: 10px;
  --radius-xl: 12px;
  --radius-full: 9999px;

  /* Movimento: rápido e funcional */
  --duration-fast: 120ms;
  --duration-normal: 180ms;
  --ease-standard: cubic-bezier(0.2, 0, 0, 1);
}
```

### 4.2 Tema claro

```css
:root {
  color-scheme: light;

  --background: var(--galnar-alpine);
  --surface: #FFFFFF;
  --surface-secondary: #EBEBE8;
  --surface-hover: #E5E5E2;
  --foreground: var(--galnar-carbon);
  --foreground-secondary: #62676D;
  --foreground-muted: #62676D;
  --border: #DEDEDA;
  --border-strong: #92969B;

  --primary: var(--galnar-red);
  --primary-hover: #A80D26;
  --primary-active: #920C22;
  --primary-foreground: #FFFFFF;
  --primary-subtle: #FCE8ED;
  --primary-subtle-foreground: #9F1231;

  --sidebar: var(--galnar-carbon);
  --sidebar-foreground: var(--galnar-alpine);
  --sidebar-muted: #B4B8BD;
  --sidebar-hover: #272727;
  --sidebar-active: #2F2427;
  --sidebar-indicator: #E34D64;

  --focus-ring: #C8102E;
  --disabled-background: #E4E4E1;
  --disabled-foreground: #62676D;

  --success: #166534;
  --success-subtle: #DCFCE7;
  --warning: #854D0E;
  --warning-subtle: #FEF3C7;
  --danger: #B91C1C;
  --danger-subtle: #FEE2E2;
  --info: #1D4ED8;
  --info-subtle: #DBEAFE;

  --shadow-sm: 0 1px 2px rgb(21 21 21 / 6%);
  --shadow-md: 0 8px 24px rgb(21 21 21 / 10%);
}
```

### 4.3 Tema escuro

```css
[data-theme="dark"] {
  color-scheme: dark;

  --background: var(--galnar-carbon);
  --surface: #1E1E1E;
  --surface-secondary: #272727;
  --surface-hover: #303030;
  --foreground: var(--galnar-alpine);
  --foreground-secondary: #A5ABB2;
  --foreground-muted: #A5ABB2;
  --border: #363636;
  --border-strong: #73777C;

  --primary: var(--galnar-red);
  --primary-hover: #D61939;
  --primary-active: #A80D26;
  --primary-foreground: #FFFFFF;
  --primary-subtle: #3A2027;
  --primary-subtle-foreground: #FF9CB0;

  --sidebar: #151515;
  --sidebar-foreground: var(--galnar-alpine);
  --sidebar-muted: #B4B8BD;
  --sidebar-hover: #272727;
  --sidebar-active: #2F2427;
  --sidebar-indicator: #E34D64;

  --focus-ring: #FF9CB0;
  --disabled-background: #303030;
  --disabled-foreground: #A5ABB2;

  --success: #86EFAC;
  --success-subtle: #143422;
  --warning: #FCD34D;
  --warning-subtle: #3C3016;
  --danger: #FCA5A5;
  --danger-subtle: #421F23;
  --info: #93C5FD;
  --info-subtle: #1B2E4B;

  --shadow-sm: 0 1px 2px rgb(0 0 0 / 20%);
  --shadow-md: 0 8px 24px rgb(0 0 0 / 32%);
}
```

Utilize, se existente, a estratégia de temas do framework (por exemplo, classe de tema no elemento raiz). Não obrigue a adoção de um mecanismo específico. Os seletores acima são um exemplo de implementação.

Se o sistema já suporta temas, aplique a marca em ambos. Se não suporta, não introduza um novo recurso de troca de tema sem autorização; aplique os tokens ao modo existente e mantenha a arquitetura extensível.

### 4.4 Semântica de uso

| Elemento | Token recomendado |
|---|---|
| Fundo geral | background |
| Painel ou card | surface |
| Área aninhada | surface-secondary |
| Texto principal | foreground |
| Texto auxiliar | foreground-secondary / foreground-muted |
| Borda decorativa | border |
| Borda necessária para identificar controle | border-strong |
| Botão principal | primary + primary-foreground |
| Destaque suave e texto sobre ele | primary-subtle + primary-subtle-foreground |
| Navegação escura | sidebar + sidebar-foreground |
| Foco | focus-ring |
| Sucesso | success + success-subtle |
| Aviso | warning + warning-subtle |
| Erro | danger + danger-subtle |
| Informação | info + info-subtle |

Não reutilize indiscriminadamente a cor de borda decorativa em controles que dependem de limites visíveis. Verifique o contraste no contexto final de uso. Para vermelho empregado como texto sobre fundo escuro, utilize foreground de destaque com contraste adequado, e não o vermelho institucional puro automaticamente.

### 4.5 Implementação de referência

```css
body {
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
  color: var(--foreground);
  background: var(--background);
}

:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 3px;
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

A implementação deve respeitar a biblioteca, o tema e os componentes atuais. Não aplique um reset global que elimine estados ou interações existentes.

## 5. Tipografia

**Inter** é a tipografia principal para interfaces, comunicação digital e documentos. O letreiro do logotipo utiliza Montserrat adaptada, já convertida em curvas no SVG; a marca não depende de Montserrat instalada.

Use Inter localmente, se já disponível ou devidamente licenciada. Caso não esteja instalada, adote temporariamente a pilha de fontes do sistema e informe a pendência. Não introduza dependência externa de fontes sem necessidade.

| Uso | Tamanho sugerido | Peso | Altura de linha |
|---|---|---:|---:|
| Título hero | 32–48 px | 700 | 1.15–1.25 |
| Título de página | 24–32 px | 700 | 1.25 |
| Título de seção | 18–20 px | 600 | 1.35 |
| Título de card | 16 px | 600 | 1.4 |
| Texto padrão | 14–16 px | 400 | 1.5 |
| Labels de formulário | 13–14 px | 500 | 1.4 |
| Navegação | 14 px | 500 | 1.4 |
| Valores de KPI | 28–36 px | 700 | 1.2 |
| Metadados auxiliares | 12–13 px | 400 | 1.5 |

- Use tamanhos relativos quando a arquitetura permitir, preservando o zoom do usuário.
- Priorize caixa de frase em títulos, labels e botões. Caixa alta deve ser pontual.
- Use espaçamento entre caracteres neutro e evite tracking amplo em texto corrido.
- Alinhe texto à esquerda, salvo contextos justificadamente diferentes.
- Para números, use font-variant-numeric: tabular-nums quando o alinhamento comparativo beneficiar a leitura.
- Não use textos excessivamente pequenos ou truncamento sem possibilidade de acesso à informação completa.

## 6. Layout e responsividade

### 6.1 Composição

- Use uma escala de espaçamento baseada em múltiplos de 4 px.
- Alinhe títulos, cards, tabelas, gráficos e formulários pela mesma grade.
- Prefira 24–32 px de margem interna no desktop e 16 px em telas compactas.
- Utilize 16–24 px entre componentes relacionados e 32–48 px entre grandes seções.
- Cards devem ter padding de 16–24 px, adequado ao conteúdo.
- Preserve espaços de respiro sem sacrificar informação operacional.
- Use superfícies distintas apenas quando ajudarem a entender a hierarquia.
- Evite aninhar cards em excesso.
- Não use bordas, divisores ou indicadores visuais redundantes.

### 6.2 Estrutura de sistema

Referência para aplicações com navegação lateral:

- Sidebar expandida: 240–264 px de largura.
- Sidebar recolhida: 64–72 px.
- Header: aproximadamente 56–64 px.
- Área de conteúdo: flexível, ocupando o espaço disponível.
- Limites de largura devem depender da natureza do conteúdo. Dashboards e tabelas podem usar toda a área útil.

Não substitua uma navegação existente por uma sidebar apenas para obedecer à referência. Adapte o padrão à arquitetura de informação do produto.

### 6.3 Breakpoints sugeridos

| Faixa | Referência |
|---|---|
| Compacta | abaixo de 640 px |
| Intermediária | 640–1023 px |
| Desktop | 1024–1439 px |
| Ampla | a partir de 1440 px |

Respeite os breakpoints do projeto quando já houver um padrão estabelecido. Em telas menores, reduza colunas, preserve ordem de leitura e permita acesso aos controles. Nunca esconda uma ação essencial sem alternativa. Tabelas complexas podem usar rolagem horizontal localizada; evite rolagem horizontal na página inteira.

Teste, como referência, em 360, 768, 1024, 1440 e 1920 px.

## 7. Componentes

As dimensões abaixo são referências. Mantenha o padrão do framework e ajuste conforme conteúdo, densidade e acessibilidade.

### 7.1 Navegação lateral

- Fundo Carbon Black.
- Logotipo negativo quando houver espaço suficiente; monograma negativo quando recolhida ou quando a assinatura não couber.
- Itens com ícone e label legível, padding de 10–12 px e altura confortável.
- Item ativo: superfície escura diferenciada e pequeno indicador Swiss Red.
- Utilize estado ativo semântico, além de cor.
- Agrupe destinos relacionados. Não crie categorias artificiais.
- Recolhimento com tooltip ou nome acessível para ícones.
- Preserve o estado funcional da navegação e rotas.
- Em telas móveis, utilize gaveta ou navegação adaptada, com foco e fechamento acessíveis.

### 7.2 Header

- Superfície neutra, com borda inferior se necessária.
- Título contextual da página e ações relevantes.
- Buscas, notificações e perfil somente quando existentes ou necessários.
- Breadcrumbs apenas quando a hierarquia ajudar a orientação.
- Evite repetir logotipo e título em múltiplas áreas da mesma tela.

### 7.3 Botões

| Tipo | Aparência |
|---|---|
| Primário | Swiss Red, texto claro, peso 600 |
| Secundário | Superfície neutra, borda identificável e texto principal |
| Terciário/ghost | Fundo transparente e hover neutro |
| Destrutivo | Cor semântica de perigo e rótulo claro |

- Altura sugerida: 36 px compacto, 40 px padrão, 44–48 px confortável/touch.
- Padding horizontal: 12–16 px.
- Raio de 6 px.
- Inclua default, hover, focus-visible, active, disabled e loading.
- Use uma ação primária por grupo de ações quando possível.
- Ações destrutivas importantes exigem confirmação ou mecanismo de reversão, de acordo com o fluxo atual.
- Não represente botão desabilitado apenas visualmente: mantenha seu comportamento coerente.
- Botões somente com ícone precisam de nome acessível.

### 7.4 Cards e superfícies

- Use surface e border.
- Raio de 6–10 px.
- Sombra leve apenas quando comunicar elevação real.
- Títulos e conteúdo alinhados. Não use números decorativos ou badges sem função.
- Cards de KPI devem dar destaque ao valor, seguido por label, unidade e comparação real, se disponível.
- Preserve hierarquia entre conteúdo principal e secundário.

### 7.5 Formulários

- Label acima do campo; placeholder não substitui label.
- Altura padrão de 40–44 px quando adequada.
- Fundo surface; borda identificável; texto principal.
- Indique campos obrigatórios de maneira consistente e acessível.
- Exiba estado de foco, erro e desabilitado.
- Mensagens de validação devem ser específicas e próximas ao campo.
- Preserve preenchimento, validação, máscara, comportamento e regras já existentes.
- Em formulário complexo, agrupe campos por assunto e mantenha a ordem lógica de tabulação.

### 7.6 Tabelas e listas

- Utilize estrutura semântica de tabela para dados tabulares.
- Cabeçalho com texto claro, peso 600 e distinção sutil de superfície.
- Divisores discretos, sem grades pesadas em todas as células.
- Linhas de 36–48 px como referência. Permita altura variável para conteúdo longo.
- Alinhe números pela direita, textos pela esquerda e ações de linha com consistência.
- Mantenha unidade de medida próxima ao valor ou no cabeçalho.
- Represente ordenação, seleção e filtro com indicadores visíveis.
- Preserve paginação, busca, ordenação, exportações e outras funções existentes.
- Truncamento precisa ter alternativa para consultar o valor completo.
- Para ausência de resultados, apresente mensagem contextual e possível ação de recuperação.

### 7.7 Dashboards e visualização de dados

- Destaque os indicadores mais importantes através de hierarquia, não somente cor.
- Use rótulos, unidades, períodos e escalas claras.
- Utilize Swiss Red como realce pontual de uma série, seleção ou alerta de marca, quando adequado.
- Use Carbon Black, Titanium, tons neutros e cores semânticas complementares para séries comparativas.
- No modo escuro, escolha tons legíveis sobre a superfície.
- Não use exclusivamente um conjunto de tons de vermelho para várias séries sem diferenças claras.
- Preserve consistência da mesma categoria entre gráficos.
- Não invente valores ou informações durante uma alteração de interface.
- Evite efeitos 3D, gradientes decorativos e excesso de linhas de grade.
- Para dados positivos/negativos, utilize significado semântico, direção, rótulo e cor quando aplicável.
- Facilite leitura em telas menores e ofereça acesso ao valor exato em interações já suportadas.

Paleta categórica complementar sugerida, a validar para contraste e distinção no tema: #C8102E, #64748B, #167C80, #5156A6, #A16207, #68764A. No modo escuro, utilize equivalentes mais claros se necessário. Não trate essa paleta como cor institucional.

### 7.8 Modal, drawer e popover

- Utilize superfície neutra, borda discreta e elevação moderada.
- Título direto e ação principal clara.
- Mantenha fechamento acessível e foco de teclado apropriado.
- Preserve os comportamentos funcionais existentes.
- Evite modais para ações simples que possam ocorrer na página.
- Em telas pequenas, considere ocupar a largura disponível ou utilizar drawer, sem perder acesso ao conteúdo.

### 7.9 Badges, alertas e feedback

- Badges devem representar estados, categorias ou informações úteis.
- Use cor de estado com fundo sutil e texto contrastante.
- Combine ícone, texto e cor quando o conteúdo comunicar problema ou sucesso.
- Não crie badges de marketing decorativos.
- Loading deve refletir processamento real; preserve skeletons e spinners já existentes.
- Erros devem explicar o ocorrido e indicar recuperação quando possível.
- Notificações não devem bloquear leitura desnecessariamente.

### 7.10 Ícones

- Utilize uma família consistente, preferencialmente a biblioteca já presente no projeto.
- Caso não exista biblioteca definida, priorize uma família de traços simples, como Lucide.
- Tamanhos de referência: 16, 20 e 24 px.
- Traço consistente, com peso adequado ao tamanho.
- Evite mesclar emojis, ilustrações e estilos de ícones sem motivo.
- Ícone sozinho não deve substituir um texto necessário para a compreensão.

## 8. Tela de login e autenticação

O login é uma oportunidade de transmitir a identidade institucional, sem prejudicar a tarefa principal.

- Utilize logo oficial em proporção adequada.
- Prefira fundo sólido Carbon Black ou Alpine White, conforme a composição.
- Explore divisões geométricas e alinhamentos rigorosos.
- Formulário simples, limpo e legível.
- Botão principal Swiss Red.
- Slogan opcional, somente quando a composição tiver espaço e contribuir para a apresentação institucional.
- Sem imagens genéricas de robôs, IA, circuitos, tecnologia holográfica ou ornamentos.
- Não introduza slogans em todas as páginas internas do sistema.
- Não modifique o fluxo de autenticação, recuperação de senha, SSO, permissões ou validação.

## 9. Acessibilidade e experiência

- Priorize contraste conforme os critérios de acessibilidade aplicáveis; como referência, texto normal deve atingir 4,5:1, texto grande 3:1 e elementos não textuais essenciais 3:1.
- Não dependa apenas de vermelho/verde para comunicar resultados ou estados.
- Elementos interativos devem apresentar foco visível, inclusive sobre botões vermelhos e superfícies escuras. Use combinação de contorno e offset contrastantes quando necessário.
- Preserve navegação por teclado e ordem lógica do foco.
- Use controles HTML semânticos ou equivalentes acessíveis da biblioteca.
- Respeite preferências de redução de movimento.
- Garanta ações essenciais acessíveis por toque; priorize áreas de toque confortáveis de 44 px quando possível.
- Preserve zoom e ampliação de texto.
- Não adicione texto em imagem quando puder ser texto real.
- Verifique contraste das combinações reais de texto, superfícies, bordas e estados; os tokens não comprovam automaticamente a conformidade da interface.

## 10. Diretrizes de estilo e conteúdo

### Adotar

- Minimalismo industrial de inspiração suíça.
- Predomínio de superfícies neutras e tipografia funcional.
- Geometria limpa, espaçamento previsível e bordas discretas.
- Destaques vermelhos intencionais.
- Textos claros, curtos e orientados à ação.
- Fotografias realistas e pertinentes somente onde acrescentarem valor.
- Elementos gráficos derivados de diagonais e alinhamentos, sem distorcer o símbolo.

### Evitar

- Glassmorphism excessivo, neon ou holografia decorativa.
- Gradientes e sombras exagerados.
- Cantos excessivamente arredondados.
- Excesso de cartões e separadores.
- Ícones aleatórios, elementos flutuantes e imagens genéricas.
- Animações longas ou que atrasem interação.
- Subtítulos que apenas repitam os títulos.
- Transformar uma interface corporativa em uma landing page promocional.
- Forçar a marca GALNAR sobre a identidade de cliente ou produto white-label sem autorização.

## 11. Estratégia de implementação para Claude Code

Quando receber uma tarefa de interface neste repositório, siga este fluxo.

### 11.1 Diagnóstico

1. Leia o CLAUDE.md, as instruções locais do repositório e este documento.
2. Identifique stack, estrutura de pastas, tema, componentes compartilhados, estilos globais e padrões de roteamento.
3. Identifique os arquivos de marca oficiais disponíveis e seus caminhos reais.
4. Analise as principais telas e registre inconsistências relevantes.
5. Identifique temas, estados, densidade de informação, dependências e testes existentes.
6. Defina o plano de alterações visuais com o menor impacto funcional possível.

### 11.2 Implementação

1. Mapeie os tokens GALNAR aos tokens existentes ou crie uma camada única de tokens se ainda não houver.
2. Configure a tipografia no ponto de entrada apropriado.
3. Adapte componentes de marca reutilizáveis.
4. Padronize componentes base: botões, campos, cards, tabelas, alertas e menus.
5. Ajuste a estrutura de navegação e as telas dentro do escopo autorizado.
6. Aplique as regras de responsividade, contraste e estados.
7. Reutilize componentes compartilhados e evite duplicação.
8. Mantenha as dependências existentes sempre que possível.
9. Faça mudanças incrementais e testáveis, revisando o diff.
10. Documente decisões e exceções relevantes.

### 11.3 Restrições

Uma alteração de identidade visual não autoriza:

- Alterar regras de negócio ou cálculos.
- Alterar APIs, banco de dados, modelos ou estrutura de dados.
- Alterar autenticação, permissões ou políticas de segurança.
- Remover rotas, telas ou funcionalidades.
- Alterar contrato de componentes de forma incompatível sem necessidade.
- Introduzir conteúdo fictício como dado real.
- Reescrever o projeto integralmente.
- Substituir marca de cliente sem autorização.
- Instalar novas dependências sem necessidade demonstrada.
- Publicar, implantar ou executar migrações em produção sem autorização.

Caso uma alteração estrutural ou funcional seja indispensável, explique o motivo, os impactos e a alternativa antes de executá-la.

### 11.4 Validação

Execute os comandos de qualidade disponíveis no projeto (lint, typecheck, testes e build), respeitando a configuração e os scripts reais. Não invente comandos ou declare testes executados quando não os executou.

Sempre que houver ambiente de visualização disponível:

- Abra as telas alteradas.
- Verifique alinhamento, densidade, hierarquia, responsividade e rolagem.
- Teste os temas existentes.
- Revise estados de foco, hover, disabled, loading, vazio, erro e sucesso.
- Verifique o logotipo em fundos adequados.
- Verifique rotas e fluxos funcionais afetados.
- Compare antes e depois quando possível.

Se não puder realizar uma verificação, informe-a como pendência.

### 11.5 Entrega de cada tarefa

Ao finalizar, relate objetivamente:

- Arquivos e componentes alterados.
- Melhorias visuais implementadas.
- Testes ou verificações efetivamente executados e seus resultados.
- Funcionalidades preservadas que foram verificadas.
- Pendências, limitações e decisões que precisem de aprovação.

Não entregue apenas recomendações se a solicitação for de implementação. Aplique-as no código dentro do escopo permitido.

## 12. Checklist de aprovação

- [ ] As quatro cores institucionais foram preservadas.
- [ ] Inter é utilizada ou há fallback adequado documentado.
- [ ] O logotipo oficial foi utilizado, sem alteração.
- [ ] A versão da logo é compatível com o fundo e o tamanho.
- [ ] Os componentes usam tokens centralizados.
- [ ] Swiss Red é usado de maneira estratégica.
- [ ] Hierarquia, alinhamento e espaçamento são consistentes.
- [ ] Os estados interativos estão presentes e funcionais.
- [ ] As telas permanecem utilizáveis em dispositivos móveis.
- [ ] Contraste e navegação por teclado foram avaliados.
- [ ] Tabelas e gráficos preservam significado, dados e funcionalidade.
- [ ] Não foram introduzidas funcionalidades ou dependências desnecessárias.
- [ ] As regras de negócio, autenticação e contratos existentes foram preservados.
- [ ] O projeto foi validado com os testes disponíveis.
- [ ] Eventuais pendências e exceções foram comunicadas.

## 13. Referência no CLAUDE.md

Adicione uma instrução como a seguinte ao CLAUDE.md existente, sem sobrescrever outras regras do projeto:

```md
## Identidade Visual GALNAR

Antes de criar, modificar ou revisar qualquer interface, leia o arquivo DESIGN_SYSTEM.md na raiz do repositório.

Siga suas diretrizes de identidade visual, tokens, tipografia, logotipos, componentes, acessibilidade e responsividade.

Preserve a arquitetura, as regras de negócio e as funcionalidades existentes. Utilize somente os ativos oficiais da marca fornecidos no projeto.
```

## 14. Fontes e governança

- Manual de Identidade Visual GALNAR V1.0: referência institucional de logotipo, tipografia, cores e aplicações.
- Kit de Marca GALNAR V1.0: fonte dos arquivos vetoriais e imagens oficiais.
- Este Design System: extensão técnica de interface e implementação.

Quando houver dúvida sobre o logotipo ou as quatro cores institucionais, prevalecem os ativos oficiais e o manual original. As cores complementares, escalas, breakpoints, dimensões e estados de interface são recomendações técnicas ajustáveis com justificativa. As regras de negócio, segurança e requisitos do projeto permanecem prioritários.

**GALNAR — Software & Intelligence**  
**Inteligência com precisão.**
