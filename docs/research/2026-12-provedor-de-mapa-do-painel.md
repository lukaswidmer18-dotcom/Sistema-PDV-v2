# Provedor de mapa do painel: tiles de terceiro × tiles próprios (PMTiles no R2) × sem mapa embutido

Pesquisa do ticket 22 (`.scratch/v2/issues/22-provedor-de-mapa-do-painel.md`), feita em 07/12/2026.
Só levanta fatos: **não escolhe provedor nem biblioteca**. A escolha é do dono do produto.

Legenda usada ao longo do texto:

- **[F]** fato verificado em fonte primária (documentação ou termos oficiais, política do OpenStreetMap, registro npm, código do projeto), com a fonte na seção 8.
- **[I]** inferência minha a partir de fatos; não está escrito em nenhuma fonte.
- **[L]** lacuna: não achei fonte, a fonte não responde ou não consegui ler.

Convenções de conta (todas **[I]**, minhas, para comparar as opções com o mesmo volume):

- **Volume:** o ticket diz "dezenas de aberturas de mapa por dia". Uso **30 a 100 aberturas por dia**, ou **900 a 3.000 por mês**.
- **Pedidos de tile por abertura:** a calculadora de custo da Protomaps usa 10 milhões de pedidos para 625 mil sessões, ou cerca de **16 tiles por sessão** (conta minha sobre a tabela dela). Uso **16 a 50 tiles por abertura**, ou **14 mil a 150 mil pedidos de tile por mês**.
- **Câmbio:** R$ 5,6934 por dólar (PTAX de venda de 04/12/2026), o mesmo de `docs/research/2026-12-infra-backend-e-hospedagem.md`. Sem impostos nem IOF.

## 1. O que o mapa precisa e o que o projeto já fixou

- **O que mostrar [F, ticket 22 e ticket 20, item 13]:** pino da posição lida, pino do PDV, pino da posição de referência e círculo de precisão (raio em metros), na Visita e na Jornada.
- **Quem abre [F, ticket 11]:** Admin e Supervisor (este nas Regiões dele); Diretoria não vê posição nem mapa; só online; cada abertura grava uma linha de registro de acesso (pessoa, Visita ou Jornada, dia), sem coordenada, por 12 meses.
- **Teto de custo [F, ticket 07]:** R$ 500 por mês de infraestrutura; estimativa no mês 12 de ~R$ 82 a ~R$ 136, com Workers Paid, D1 e R2.
- **Hospedagem [F, tickets 07 e 11, mapa]:** Workers, D1, R2; `app.` e `painel.` servidos por um Worker só, sem CORS; os logs guardam só ids, rota, status e tempo, por 7 dias, e deixam coordenadas de fora.
- **CSP [F]:** nenhum documento do projeto define a CSP ainda (busca por "CSP" e "Content-Security" em todos os `.md`). Por isso, abaixo, cada opção traz **as diretivas que ela exige**, para a CSP ser escrita já com elas.
- **Domínio próprio [F, ticket 18, `Status: open`]:** ainda não registrado. Pesa na opção de tiles próprios (seção 4.5): o cache do Worker só funciona em domínio próprio.
- **LGPD [F, ticket 22 e ticket 19]:** pedir tiles a terceiro revela a ele a área consultada; o dado já está condicionado ao jurídico. Nada nesta pesquisa é parecer jurídico.

## 2. Bibliotecas (independem do provedor)

| Item | MapLibre GL JS | Leaflet |
|---|---|---|
| Versão atual [F, npm] | 6.21.0 | **1.9.4** (estável). O site anuncia "Leaflet 2.0 beta 6" |
| Licença [F, npm] | BSD-3-Clause; nasceu como fork do Mapbox GL JS (README) | BSD-2-Clause |
| Tamanho que o navegador baixa [F, medido por mim no jsDelivr com gzip] | `maplibre-gl.mjs` 305 kB + `maplibre-gl-worker.mjs` 152 kB + CSS 10 kB = **~467 kB** | `leaflet.js` 43 kB + CSS 3,5 kB = **~46 kB** |
| Como desenha [F, doc] | WebGL, tiles **vetoriais** (estilo em JSON) | Tiles **raster** (imagens) por padrão |
| Círculo de precisão em metros | Sem círculo em metros pronto: o exemplo oficial usa Turf.js para gerar um polígono GeoJSON de 64 lados com raio em km [F]. Gerar o polígono à mão (círculo geodésico) ou usar `circle-radius` por zoom seria alternativa [I] | `L.circle(latlng, {radius})`, "radius of the circle, in meters"; a doc avisa que se afasta de um círculo real perto dos polos [F, reference-1.9.4] |
| Pinos [F, doc] | `Marker` e `Popup` (exemplos oficiais) | `L.marker` (e `circleMarker`) |
| Com tiles próprios PMTiles [F, doc Protomaps] | Caminho recomendado: protocolo `pmtiles://` (`maplibregl.addProtocol`) | A base do Leaflet só lê raster. Vetor exige o plugin `protomaps-leaflet`, que a doc da Protomaps marca como **modo de manutenção**, "só para projetos legados", e "projetado para camadas não interativas". Raster PMTiles exigiria gerar imagens (não é o basemap da Protomaps, que é vetorial) [F+I] |
| Exige WebGL | Sim [F, "uses WebGL"]; aparelho sem WebGL não abre o mapa [I] | Não [I] |
| CSP exigida [F] | Doc da 6.x: `worker-src 'self'` e `img-src data: blob: 'self'`. Exemplos da Protomaps e do Mapbox usam `worker-src blob:` (e `child-src blob:` na Protomaps). A 5.x tinha `maplibre-gl-csp.js` e `maplibre-gl-csp-worker.js`; a 6.x traz `maplibre-gl-worker.mjs` à parte [F, listagem do jsDelivr]. Qual das duas vale na 6.21.0 sem build CSP: [L] | Não usa worker; só as origens dos tiles em `img-src` [I] |
| Relação com o Mapbox GL JS | Nasceu como fork do Mapbox GL JS 1.x (README, [F]); o Mapbox GL JS atual é outro produto, com token e telemetria (seção 3.4) | n/a |

Pacotes de apoio [F, npm; tamanho medido por mim]: `pmtiles` 4.5.0 (BSD-3, 8 kB gzip, depende só de `fflate`); `@protomaps/basemaps` 5.7.2 (BSD-3, gera o estilo do mapa, 7 kB gzip). O exemplo oficial do MapLibre usa `pmtiles@3.2.0`; a combinação `pmtiles` 4.5 + MapLibre 6.21 + basemaps 5.7 não foi testada por mim [L].

## 3. Família A: biblioteca com tiles de um provedor (terceiro)

Valem para todos: o navegador do Supervisor fala **direto** com o provedor (o Worker não participa), então o provedor vê o IP de quem abre o mapa, o `User-Agent` e, em geral, o `Referer`/`Origin` do painel [F, nas fontes de cada item; para os dois últimos, ver cada um]. O endereço do tile (`z/x/y`) revela a área que está na tela: no equador, 1 pixel mede 4,77 m no zoom 15 e 1,19 m no zoom 17 (OSM wiki), ou seja, um tile de 256 px cobre ~1,2 km no zoom 15 e ~300 m no zoom 17 [F+I: conta minha, 256 × m/px]. Com o mapa centrado na posição lida, o terceiro recebe a posição com essa precisão, junto do IP do Supervisor [I].

### 3.1 Servidor público do OpenStreetMap (`tile.openstreetmap.org`), com Leaflet ou MapLibre (raster)

- **Custo:** US$ 0. Sem plano, sem contrato [F].
- **Termos [F, política de uso lida em texto bruto]:** "OSM data is free for everyone to use. Our tile servers are not." A política não proíbe nem permite uso comercial por nome e **não traz limite numérico de uso**. Diz que o acesso pode ser bloqueado "sem aviso" se o uso degradar o serviço, que a disponibilidade é "best-effort, no SLA", e que "serviços comerciais [...] devem saber que o acesso pode ser retirado a qualquer momento". Exemplo de uso permitido: "visualização interativa normal por uma pessoa". Proibido: baixar em massa, oferecer pré-carga, "uso offline".
- **O que o terceiro recebe [F]:** a URL do tile (`/{z}/{x}/{y}.png`), IP, `User-Agent` do navegador e **`Referer` válido (obrigatório)**. A política proíbe `Referrer-Policy` restritiva que impeça o envio do `Referer` e proíbe tirar o `Referer` mesmo atrás de proxy. A política de privacidade da OSMF lista IP, tipo de navegador e aparelho, sistema operacional e "página de referência" entre os registros dos serviços; **não** dá prazo de retenção dos registros de tiles (só diz "temporário"). A OSMF publica dados agregados, incluindo "dados resumidos sobre tiles acessados e **sites/apps que usam o serviço**" [F]: o domínio do painel pode entrar nessa publicação [I].
- **CSP [F+I]:** `img-src https://tile.openstreetmap.org` (a política exige exatamente esse host). Com Leaflet, nada além disso.
- **Worker:** não participa. Proxy em cache na frente é "geralmente não recomendado" e, se existir, precisa de `User-Agent` identificável e de respeitar o cache de 7 dias; ficar atrás de `User-Agent` genérico de proxy é proibido [F].
- **Esforço:** o menor da família (o quick-start do Leaflet já usa esse servidor). Atribuição "© OpenStreetMap contributors" visível, sem esconder atrás de botão [F].
- **Limitações:** só o mapa padrão raster do OSM; sem SLA; o bloqueio pode vir sem aviso, e o contato previsto na política é pelo `User-Agent` ou por contato público; num navegador o `User-Agent` é o do navegador, então a OSMF só identifica o site pelo `Referer` e pode não conseguir avisar o projeto [I]. O recado da política para quem precisa de garantia é usar "serviço derivado do OSM" ou rodar o próprio [F].
- **Cache no PWA:** o Workbox do projeto, se guardar tiles, precisa respeitar o cabeçalho de cache do servidor, ou 7 dias [F, política §3.2].

### 3.2 MapTiler (nuvem), com MapLibre

- **Custo [F, página de preços, lida por resumidor]:** **Free US$ 0**: "adequado para teste, prova de conceito, protótipo, uso pessoal ou **não comercial**"; 100 mil pedidos de API/mês e 5 mil sessões/mês; sem cartão; ao esgotar, o serviço **pausa** até o mês seguinte. **Flex US$ 30/mês (R$ 170,80)**: 500 mil pedidos de API e 25 mil sessões por mês; excedente de US$ 0,15 por mil pedidos; logotipo da MapTiler dispensado; cobrança por cartão ou PayPal. Os termos (§3.3) só limitam a conta grátis à cota do plano gratuito e (§4.3) vedam "obra derivada comercial"; **não** trazem proibição escrita de uso comercial no Free, então a página de preços e os termos não dizem a mesma coisa sobre o caso de uma empresa usar internamente [F+L].
- **Como a MapTiler conta [F, docs]:** com o **MapTiler SDK JS**, por **sessão** (abrir a página com o mapa; recomeça ao recarregar, depois de 6 h ou de 10 mil pedidos). Com **bibliotecas de terceiros** (MapLibre, por exemplo), por **pedido de tile**: tile vetorial = 1 pedido; tile raster 512 px = 4; style, TileJSON e fontes são grátis. "Mudar para sessões não é tecnicamente possível" nesse caso. No volume desta pesquisa (14 mil a 150 mil pedidos/mês), MapLibre direto **pode passar** dos 100 mil do Free no cenário alto [I].
- **O que o terceiro recebe:** a chave da API **na URL** (`?key=`), que fica visível no navegador; a chave pode ser restrita por origem HTTP (lista de domínios) [F], o que implica conferir `Origin`/`Referer` [I]. A política de privacidade diz usar o IP "para verificações de segurança" por até 2 meses; **não** descreve registro de pedidos de tile de usuário final, nem onde ficam os servidores (diz que "alguns fornecedores ficam fora da UE e da Suíça") [F+L]. A doc de API cita um endpoint "baseado na UE" [F, resumo]. Se o SDK da MapTiler tem telemetria própria: [L].
- **CSP [F]:** a doc do SDK pede `worker-src 'self' blob: https://cdn.maptiler.com` quando carregado do CDN; com MapLibre próprio valem as diretivas da seção 2, mais `connect-src https://api.maptiler.com` e `img-src` do host dos tiles raster, se houver [I, host não confirmado em fonte].
- **Worker:** não participa. Os termos **não tratam** de cache nem de proxy (§4.1 veda revenda e redistribuição; §4.4, modificar o conteúdo do mapa) [F]; proxy pelo Worker, então, está **sem resposta escrita** [L].
- **Esforço:** baixo: criar conta, chave com restrição de origem, apontar o estilo. Atribuição "© MapTiler" e "© OpenStreetMap" visível, e logotipo no Free (§6.1, §6.2, §6.7) [F].
- **Termos:** os termos que li não trazem data de revisão; a política de privacidade também não [F].

### 3.3 Stadia Maps, com MapLibre ou Leaflet

- **Custo [F, página de preços, por resumidor]:** **Free US$ 0** com 200 mil créditos/mês, mas **"Commercial use not allowed"**; **Starter US$ 20/mês (R$ 113,87)** com 1 milhão de créditos; Standard US$ 80 (7,5 milhões); excedente do Starter 3 centavos por mil créditos. Tile vetorial ou raster padrão: **1 crédito por tile**. Nos termos: "uso comercial" inclui "uso por organização com fins lucrativos", e o Free só serve "para fins não comerciais ou de avaliação" (§1 e §13). Para o caso deste projeto, o Free fica fora; o Starter cobre 14 mil a 150 mil créditos/mês com folga [F+I].
- **O que o terceiro recebe [F]:** chave `api_key` na URL ou, no navegador, **autenticação por domínio** (a Stadia confere `Origin` e `Referer` que o navegador envia). Política de privacidade (vigente desde 09/11/2026): registros de servidor guardados "cerca de 7 a 14 dias"; "usuários finais de aplicações construídas com nossos serviços nunca recebem cookies"; a empresa é dos EUA e usa cláusulas contratuais padrão para transferências; não afirma conformidade com a GDPR. A política **não trata** de URL de tile nem de coordenada em registros [L]. Há "endpoints da UE" para GDPR (só o nome da página foi lido) [L].
- **CSP:** a Stadia não publica diretivas que eu tenha achado. As URLs de estilo ficam em `tiles.stadiamaps.com` (estilo, fontes e sprites podem apontar para lá) [F, busca]; o resto é [I]: `connect-src` e `img-src` para esse host, mais as de MapLibre.
- **Worker:** a Stadia **proíbe expressamente** "proxy ou cache de acesso aos nossos serviços" no servidor; só vale cache local do cliente, por no máximo o tempo dos cabeçalhos HTTP ou 7 dias (§8, item 5) [F]. Também proíbe falsificar `Referer`/`Origin` (§8, item 12).
- **Esforço:** baixo. **Limitação:** quem usa a conta grátis para uso comercial infringe os termos [F].

### 3.4 Mapbox, com Mapbox GL JS ou com MapLibre

- **Custo [F, página de preços]:** **Map Loads para web: 50 mil grátis por mês**, depois US$ 5,00 por mil até 100 mil. "Um *map load* é contado toda vez que o Mapbox GL JS é inicializado", e inclui pedidos ilimitados de tiles vetoriais e raster. Com bibliotecas de terceiros (MapLibre), "pedidos de tile são cobrados individualmente" [F, doc do Mapbox]: pela tabela de preços, **Vector Tiles API, 200 mil grátis por mês**, depois US$ 0,25 por mil (a doc cita "Maps API" e a tabela "Vector Tiles API"; presumo que seja o mesmo item [I]). No volume desta pesquisa o custo é **US$ 0** nas duas formas [F+I]. Se o cadastro exige cartão: [L].
- **Termos [F, ToS "last updated March 31, 2024"]:** quem tem aplicação "relacionada a inteligência de negócios ou análise, **gestão de desempenho de vendas**, sistemas de gestão de banco de dados na nuvem ou setor imobiliário" **precisa comprar licença comercial separada** para qualquer uso em produção. Se o sistema de controle de PDV cai em "gestão de desempenho de vendas" ou em "análise": [L], só a Mapbox responde. Os termos que li não trazem exigência de logotipo nem regra de cache; a documentação tem um guia de atribuição obrigatória (`docs.mapbox.com/help/getting-started/attribution/`) que não li [L].
- **O que o terceiro recebe [F]:** token de acesso nas requisições. O Mapbox GL JS (não o MapLibre) guarda no `localStorage` um **ID aleatório** (chaves `mapbox.eventData`) enviado em **eventos de telemetria**; o `STORAGE.md` do repositório diz que o dado "não é vendido" nem usado para publicidade, rastreio de usuário final ou perfil individual. O guia de CSP lista `connect-src https://api.mapbox.com https://events.mapbox.com`, ou seja, **há tráfego para `events.mapbox.com`**. O conteúdo exato dos eventos e se o GL JS tem opção de desligar a telemetria: [L] (a página de glossário só cita a opção para os SDKs de Android e iPhone). Com MapLibre, o Mapbox recebe só os pedidos de tile [I].
- **CSP [F, guia do Mapbox]:** `worker-src blob:`, `img-src data: blob:`, `connect-src https://api.mapbox.com https://events.mapbox.com`; recursos 3D do Standard exigem `script-src 'wasm-unsafe-eval'`. O guia manda **não** usar `Referrer-Policy` `same-origin` nem `no-referrer`, porque as chamadas deixam de funcionar.
- **Worker:** não participa. Termos sem regra de proxy nos trechos lidos [L].
- **Limitação:** o MapLibre "não resolve URIs `mapbox://`"; é preciso URL HTTPS direta [F].

### 3.5 Google Maps Platform (Maps JavaScript API)

- **Custo [F, página de preços e tabela]:** "Dynamic Maps" (categoria Essentials): **10 mil carregamentos grátis por mês**; depois US$ 7,00 por mil (até 100 mil). No volume desta pesquisa: **US$ 0** (900 a 3.000 aberturas) [F+I]. Planos de assinatura (Starter US$ 100/mês, 50 mil chamadas) existem e não são necessários neste volume [F]. O guia de início manda ter **cobrança ativada** no projeto Cloud e ao menos uma chave de API [F]: precisa de cartão em dólar (ticket 18 já aponta que o meio de pagamento em dólar do Grupo não está confirmado).
- **O que o terceiro recebe [F, termos §4.4(a); a página dos termos indica última modificação em 26/08/2026]:** "o Google coleta e recebe dados do Cliente e dos usuários finais, incluindo **termos de busca, endereços IP e coordenadas de latitude/longitude**", e pode usar e reter esses dados "para fornecer e melhorar produtos e serviços do Google". É a única opção desta família em que o próprio termo cita **latitude/longitude**. Se os pinos (posição lida, PDV) vão ao Google como coordenada ou só como desenho no navegador: [L].
- **Termos [F, §3.2.3]:** "não usar os serviços principais com ou perto de um mapa que não seja do Google" (proíbe trocar o mapa de fundo por outro); não fazer pré-busca, armazenamento nem cache, "exceto o permitido nos Termos Específicos"; exibir a atribuição do Google. §4.4(c)(iii): para proteger a privacidade de localização de usuários finais, o Cliente avisa antes quais dados coleta e **não obtém nem guarda a localização do usuário final sem consentimento expresso, prévio e revogável**. Os Termos Específicos por serviço (onde estariam cache de lat/lng e regras do Dynamic Maps) vieram truncados na leitura [L].
- **CSP [F, doc do Google]:** exemplo "estrito" usa nonce, `script-src ... 'strict-dynamic' https: 'unsafe-eval' blob:`, `style-src` com nonce e `https://fonts.googleapis.com`, `img-src` e `connect-src` com `*.googleapis.com`, `*.gstatic.com`, `*.google.com`, `*.googleusercontent.com`, `font-src https://fonts.gstatic.com`, `frame-src *.google.com`, `worker-src blob:`. **O exemplo oficial inclui `'unsafe-eval'`** [F]: a CSP do projeto teria de aceitá-lo na página do mapa.
- **Worker:** não participa; proxy vedado por "no scraping/no caching" [F, §3.2.3(a)(b)].
- **Limitação:** o mapa do Google não pode ser usado "com ou perto" de mapa de outro fornecedor na mesma aplicação; trocar de provedor depois exige trocar a biblioteca [F, §3.2.3(e); a segunda parte é [I]].

### 3.6 O que vale para a família toda

- **Proxy pelo Worker (o navegador só fala com o Worker, o Worker fala com o provedor) para esconder o IP e o `Referer` do Supervisor:** **nenhum** provedor lido autoriza por escrito. Stadia proíbe (servidor); Google proíbe cache e raspagem; OSM não recomenda e exige `User-Agent` próprio e `Referer` sem remoção (o Worker teria de repassar o `Referer`, o que revelaria o painel de qualquer jeito); MapTiler e Mapbox: sem regra nos trechos lidos [F+L].
- **Chave no navegador:** MapTiler, Stadia e Mapbox entregam chaves que o navegador mostra; as três oferecem restrição por origem/domínio [F]. A restrição de origem depende do `Referer`/`Origin` e some se o painel mandar `Referrer-Policy: no-referrer` (Mapbox avisa; OSM exige o `Referer`) [F]. Isto conflita com uma configuração restritiva de `Referrer-Policy` no painel [I].
- **Onde ficam os terceiros:** a Stadia diz ser dos EUA [F]; sede e local de processamento de Mapbox, Google e MapTiler: não verifiquei [L]; a OSMF diz guardar dados pessoais no Reino Unido e nos Países Baixos, mas **exclui os dados de pedidos de tile** dessa afirmação [F]. Entra no ticket 19 do jurídico [I].

## 4. Família B: tiles próprios, arquivo PMTiles no R2 servido pelo Worker

### 4.1 Como funciona [F, docs Protomaps e Cloudflare]

- **PMTiles:** arquivo único de tiles "acessível por HTTP Range Requests"; o leitor busca só o trecho que precisa. A v3 tem cabeçalho de 127 bytes, diretório raiz nos primeiros 16 KiB, diretórios-folha opcionais (a spec desencoraja mais de um nível), tipos de tile MVT, PNG, JPEG, WebP, AVIF [F, spec].
- **Basemap da Protomaps:** vetorial, feito do OpenStreetMap, **daily builds** em `build.protomaps.com/AAAAMMDD.pmtiles` (guardam as da última semana e a última de cada versão de patch); **zoom 0 a 15**; licença ODbL, com atribuição ao OpenStreetMap obrigatória; estilos: light, dark, white, grayscale, black (os dois primeiros com ícones; os outros três são para visualização de dados). A doc **não lista satélite** entre os estilos [F].
- **Recorte:** `pmtiles extract ORIGEM DESTINO --bbox=minLon,minLat,maxLon,maxLat [--maxzoom=N]`, com origem remota ou local; "extrair uma subpirâmide completa de 0 a `maxzoom` é sempre eficiente" e faz poucos pedidos à origem [F].
- **Servir pelo Worker:** o repositório do PMTiles tem um Worker pronto (`serverless/cloudflare`). Pelo código: binding `BUCKET` (R2); lê com `BUCKET.get(chave, {range, onlyIf: etagMatches})`; expõe `/{nome}/{z}/{x}/{y}.mvt` e TileJSON; guarda a resposta de cada tile no Cache API (`caches.default`) com `Cache-Control: public, max-age=86400` por padrão; devolve 204 para tile sem dado; **não tem autenticação nenhuma** (só bloqueia POST) [F]. A doc de implantação diz que o cache só funciona em **domínio próprio**, não em `workers.dev`, e que "Purge Cache" limpa a zona inteira [F].
- **Alternativa sem Worker de tiles:** o navegador, com a biblioteca `pmtiles`, lê o `.pmtiles` por `Range` direto de um endereço do Worker que repassa `Range` ao R2 [I]. O Cache API **não guarda respostas 206**: `cache.put` dá erro com status 206 [F]; cada trecho vira uma leitura no R2 (custo desprezível no volume, ver 4.3) [I].
- **Fontes e sprites:** o estilo da Protomaps aponta para `protomaps.github.io/basemaps-assets` (glifos PBF e sprites). A doc diz que dá para baixar o repositório em ZIP e hospedar por conta própria; fontes sob SIL Open Font License; o tamanho do pacote não é dado [F+L]. **Sem hospedar isso, o navegador chama o GitHub Pages**, que é terceiro; a própria doc de privacidade da Protomaps diz que bibliotecas, estilo, sprites e fontes "podem vir de origens externas" e que, com tudo no próprio armazenamento, "não é preciso processador terceiro" [F].

### 4.2 Tamanho do recorte do Brasil

- **Planeta inteiro, medido por mim (cabeçalho `Content-Length`, 07/12/2026):** `20261207.pmtiles` = **140.221.665.074 bytes (~140,2 GB)**. A doc diz "cerca de 120 GB"; está defasada: o arquivo de 18/09/2023 tinha 114,7 GB (lista `builds.json`) [F].
- **Efeito do zoom [F, doc]:** "cada nível de zoom adicional dobra aproximadamente o tamanho do arquivo". Logo o planeta até zoom 14 seria ~70 GB e até 13 ~35 GB [I, conta sobre o planeta].
- **Brasil: sem medição.** A doc oficial não dá tamanho de recorte de país [F+L]. Tentei medir com `pmtiles extract --dry-run` (CLI oficial, versão 1.31.2), mas o sistema de permissões da sessão **negou a execução do binário baixado**, e não contornei. Única referência de ordem de grandeza, de **tutorial de terceiros** (não é fonte primária): um recorte por bbox de Berlim (~1.700 km², conta minha sobre o bbox; todos os zooms) deu **84 MB** em 2025. Berlim é muito mais densa que o Brasil, então **não extrapolo**.
- **Teto seguro [F+I]:** o recorte nunca passa do planeta (140,2 GB). **Comando para medir** (a lista de opções que li não traz `--dry-run`; um resultado de busca diz que existe, [L]): `pmtiles extract https://build.protomaps.com/AAAAMMDD.pmtiles brasil.pmtiles --bbox=-74.0,-33.8,-34.7,5.3 --maxzoom=15 --dry-run`. Os limites do bbox são aproximados, meus [I]; o bbox inclui áreas de países vizinhos e do oceano, então um polígono do Brasil (`--region`) daria menos.

### 4.3 Custo mensal no volume descrito

Tabela de preços [F, Cloudflare]: R2 Standard US$ 0,015 por GB-mês; leituras (Class B, incluindo `GetObject`) US$ 0,36 por milhão; gravações (Class A) US$ 4,50 por milhão; saída de dados grátis; grátis por mês: 10 GB-mês, 1 milhão de Class A e 10 milhões de Class B (só Standard). Workers Paid: US$ 5/mês (já no orçamento do ticket 07), 10 milhões de requisições e 30 milhões de ms de CPU incluídos. Requisições de **ativos estáticos são grátis e ilimitadas**. A doc do Protomaps diz que "cada pedido `Range` conta como um GET" [F].

| Cenário (tamanho do arquivo) | Armazenamento por mês, **sem** a cota grátis | Em reais |
|---|---|---|
| 2 GB (só zooms baixos ou recorte pequeno) | US$ 0,03 | R$ 0,17 |
| 8 GB (ordem de grandeza **ilustrativa** [I]: 5,7% do planeta, a fatia da área do Brasil na terra firme; sem base em medição) | US$ 0,12 | R$ 0,68 |
| 20 GB | US$ 0,30 | R$ 1,71 |
| 140,2 GB (planeta inteiro, **teto**) | US$ 2,10 | R$ 11,97 |

- **Leituras:** 14 mil a 150 mil pedidos de tile por mês; no pior caso, cada pedido vira 2 `GET` no R2 (tile e diretório): 300 mil leituras = US$ 0,11 **sem** a cota grátis (R$ 0,61). Com o Cache API, só as perdas de cache chegam ao R2 [F+I].
- **Worker:** 150 mil requisições por mês, contra 10 milhões incluídas no Workers Paid [F+I]. **Custo marginal: ~zero**; o arquivo é o único item. A cota grátis de 10 GB do R2 é compartilhada com as fotos (ticket 07) [I].
- **Subida do arquivo:** R2 aceita objeto de até 5 TiB e envio de uma parte de até 5 GiB, com multipartes até 4,995 TiB; escrita na mesma chave limitada a 1 por segundo [F]. A doc da Protomaps diz que o envio pelo painel web do R2 é limitado a 300 MB e recomenda `rclone`; o CLI `pmtiles upload` envia a bucket S3 compatível [F].

### 4.4 O que o terceiro recebe

- **No uso:** nada. Tiles, estilo, fontes, sprites e bibliotecas saem do mesmo domínio, e o navegador não fala com outro host [F+I], desde que as bibliotecas (MapLibre, `pmtiles`) sejam **empacotadas e servidas por você**, não de CDN como `unpkg.com` (a própria doc da Protomaps cita `unpkg.com` como exemplo de terceiro e sugere SRI) [F].
- **Na manutenção:** o CLI baixa do `build.protomaps.com` (a Protomaps vê o IP de quem roda a extração; não há dado de Visita nesse pedido) [I].
- **Nos seus registros:** quem passa a ver a área consultada é você: a URL do tile (`/z/x/y`) mostra a área aberta pelo Supervisor. O ticket 07 diz que os logs guardam só ids, rota, status e tempo; **se "rota" significar o caminho completo, o tile entra no log com precisão de ~300 m a ~1,2 km** [I]. Registrar o padrão da rota, sem `z/x/y`, evita.
- **Contra acesso indevido:** a doc da Protomaps diz que bucket público deixa qualquer um baixar o arquivo todo e sugere decodificar em servidor ou função serverless. O Worker de exemplo **não autentica**; a sessão do Admin/Supervisor teria de ser conferida no Worker do projeto, que já é o ponto único de sessão [F+I]. Os tiles em si são dado público do OSM [I].

### 4.5 Compatibilidade com CSP e com o Worker

- **CSP:** a doc de privacidade da Protomaps usa de exemplo `default-src 'self'`, `worker-src blob:`, `child-src blob:`, `img-src data: blob:`, com tudo na mesma origem [F]. Pela doc do MapLibre 6.x seria `worker-src 'self'` (seção 2). Sem `connect-src` para terceiro. A diferença entre `blob:` e `'self'` na 6.21.0: [L].
- **Worker:** o Worker de tiles do repositório roda no Workers com R2 por binding e Cache API; memória de 128 MB por isolate; sem limite de tamanho de resposta imposto pelo Workers [F]. Ativos estáticos (MapLibre 1,1 MB, worker 0,5 MB, fontes, sprites) cabem: limite de 25 MiB por arquivo e 20 mil arquivos (Free) ou 100 mil (Paid) por versão [F]. Sem CORS, porque painel, app e tiles são a mesma origem [I]; a variável `ALLOWED_ORIGINS` do exemplo é desnecessária.
- **Domínio:** o cache só funciona em domínio próprio [F]; depende do ticket 18 (domínio) [F]. Em `workers.dev` os tiles funcionariam, só sem cache [I].

### 4.6 Esforço e manutenção [I, sobre fatos acima]

- **Uma vez:** extrair o recorte; criar bucket privado; subir o arquivo (`rclone` ou `pmtiles upload`); adotar o Worker de exemplo ou reescrevê-lo com a biblioteca `pmtiles`; gerar o estilo com `@protomaps/basemaps`; hospedar glifos e sprites; empacotar as bibliotecas; escrever a CSP; atribuição ao OSM; criar o círculo de precisão.
- **Atualização:** pinos sobre ruas toleram um mapa de meses atrás; ruas novas só aparecem quando a extração é refeita. Atualizar = nova extração, subir com **nome novo** e trocar o nome no Worker (a doc não trata de ETag ao substituir o mesmo arquivo; o exemplo lê com `etagMatches`, então trocar o conteúdo sob o mesmo nome pode dar `EtagMismatch` até o cache expirar) [F+I].
- **Quem roda:** a equipe é o dono do produto e o Claude; o CLI roda numa máquina com disco e rede para baixar o arquivo (tamanho de 4.2).

### 4.7 Limitações [F, salvo indicação]

- **Zoom máximo 15** nos tiles. Acima disso o MapLibre amplia o zoom do tile existente (*overzoom*) [I]; ruas e prédios não ganham detalhe. O círculo de precisão (dezenas de metros) fica visível, a rua fica menos nítida [I].
- **Sem satélite** na lista de estilos; sem busca de endereço (não pedida) [F+I].
- **Rótulos em português:** há página "Basemap Localization" que não consegui ler [L].
- **Latência do R2:** a doc da Protomaps diz que o R2 tem latência "de 500 ms ou mais" na perda de cache, com ganho em custo de armazenamento e sem taxa de saída [F]. A latência do Brasil até o R2 não foi medida (ticket 07 já marca como teste) [L].
- **Cache API:** guarda por data center; não replica; não guarda 206; `stale-while-revalidate` não é suportado [F].
- **Dependência da Protomaps:** o projeto é de código aberto (BSD e ODbL) [F]; o plugin de Leaflet vetorial está em manutenção [F]; a compatibilidade entre MapLibre 6.21, `@protomaps/basemaps` 5.7 e `pmtiles` 4.5 não foi testada [L].

## 5. Família C: sem mapa embutido (texto e link "abrir no mapa")

### 5.1 O que entrega, sem terceiro

- Latitude e longitude lidas, do PDV e de referência; **distância em metros** entre elas (fórmula de Haversine, só aritmética, no Worker ou no navegador) e **raio de precisão** em texto [I].
- Variante local: um **diagrama sem fundo de mapa** (SVG com pinos e o círculo de precisão em escala, norte para cima, regua em metros), desenhado no navegador. Não carrega nenhum arquivo externo e dá a relação espacial entre os pontos, sem ruas [I].
- **Custo:** zero. **CSP:** nenhuma diretiva nova. **Worker:** nada a servir além de texto e SVG.

### 5.2 O link "abrir no mapa" (só quando a pessoa clica)

| Destino | Formato do link | O que consegue mostrar |
|---|---|---|
| Google Maps | `https://www.google.com/maps/search/?api=1&query=LAT%2CLNG`; "não precisa de chave de API" e "abrir o link não gera cobrança" [F, doc Maps URLs] | Um ponto (consulta por coordenada) [I] |
| OpenStreetMap | `https://www.openstreetmap.org/?mlat=LAT&mlon=LON#map=ZOOM/LAT/LON`; `mlat`/`mlon` marcam "a posição do marcador vermelho" (wiki OSM; a combinação com `#map=` é montagem minha, a wiki não traz exemplo assim) [F+I] | Um marcador [F] |
| URI `geo:` | `geo:LAT,LON;u=METROS` (RFC 5870, 2010); `u` é "a incerteza da localização em metros" [F]. Em celular abre o aplicativo de mapas instalado; no navegador de computador depende de aplicativo registrado [I] | Um ponto com incerteza; como cada aplicativo desenha o `u`: [L] |
| Apple Maps | Página oficial dos links (`maps.apple.com`) não pôde ser lida [L] | [L] |

Nenhum link simples mostra **três pinos e o círculo** ao mesmo tempo; a pessoa teria de abrir um link por ponto [I].

### 5.3 O que o terceiro recebe, e quando

- **Só ao clicar.** Antes disso, nada sai do navegador [I].
- **No clique:** a coordenada **na URL**, o IP, o `User-Agent` e o `Referer`. Por padrão os navegadores mandam só a origem (`strict-origin-when-cross-origin`) em navegação para outro site, sem caminho nem parâmetros [F, MDN]; `rel="noreferrer"` no link tira o `Referer` por completo [F, MDN]. Isso evita revelar o endereço do painel com o id da Visita [I].
- **Conta do usuário:** se a pessoa estiver logada no Google ou na Apple, o aplicativo de mapas pode associar a busca à conta [I, não verifiquei nas políticas].
- **CSP:** a CSP descrita pela MDN só tem `form-action` e `frame-ancestors` como diretivas de navegação; link `<a href>` não é controlado por ela [F, MDN lista; `navigate-to`: não confirmado em fonte, [L]].

### 5.4 Limitações

- Sem leitura visual de **onde** o ponto está em relação a ruas e ao PDV (só no clique, e um ponto por vez) [I].
- **Registro de acesso (ticket 11):** o ticket grava uma linha por "abertura de mapa". Sem mapa, a abertura equivale a **exibir a coordenada na tela**; o clique no link sai do sistema e não gera registro [I]. A definição de "abertura" precisa acompanhar isso.
- O Supervisor no app (PWA, iPhone e Android) sai do PWA para o aplicativo de mapas; voltar ao PWA depende do sistema [I].
- Se os concorrentes mostram mapa na Visita: não pesquisado aqui [L].

## 6. Tabela comparativa

Valores no volume descrito (900 a 3.000 aberturas por mês; 14 mil a 150 mil tiles). R$ a 5,6934. "Terceiro recebe" = o que sai do navegador do Admin ou Supervisor a cada pedido.

| | OSM público | MapTiler | Stadia | Mapbox | Google | PMTiles no R2 | Sem mapa |
|---|---|---|---|---|---|---|---|
| **Biblioteca** | Leaflet ou MapLibre (raster) | MapLibre (ou SDK da MapTiler) | MapLibre ou Leaflet | Mapbox GL JS ou MapLibre | JS API do Google | MapLibre (Leaflet só com plugin legado) | nenhuma (ou SVG próprio) |
| **Custo por mês** | US$ 0, sem contrato | Free US$ 0 (só não comercial); **Flex US$ 30 = R$ 170,80** | Free US$ 0 (**uso comercial proibido**); **Starter US$ 20 = R$ 113,87** | US$ 0 (50 mil *loads* ou 200 mil tiles grátis) | US$ 0 (10 mil *loads* grátis); exige cobrança ativa | **~US$ 0,03 a 2,10 = R$ 0,17 a 11,97** (armazenamento); resto ~0 | US$ 0 |
| **Termos de uso x este uso** | Sem limite numérico; acesso "pode ser retirado a qualquer momento", sem SLA | Preço diz "não comercial" no Free; termos só falam da cota [L] | Free vedado para empresa com fins lucrativos | Categorias que exigem licença comercial incluem "gestão de desempenho de vendas" [L] | Não misturar com outro mapa; sem cache | ODbL: atribuição ao OSM | n/a |
| **Terceiro recebe** | URL do tile, IP, UA, `Referer` obrigatório; sem prazo de retenção publicado | chave na URL, IP (segurança até 2 meses), origem; resto [L] | chave ou `Origin`/`Referer`; logs 7 a 14 dias; sem cookie | token; telemetria com ID aleatório (GL JS) para `events.mapbox.com`; com MapLibre só tiles | IP, termos de busca e **latitude/longitude** (termos §4.4) | **nada** (bibliotecas e fontes empacotadas) | **nada até o clique**; no clique, a coordenada na URL |
| **Revela a área consultada** | sim, por tile | sim | sim | sim | sim | não a terceiro; **a você**, nos logs de `z/x/y` | só a que a pessoa abrir |
| **CSP** | `img-src tile.openstreetmap.org` | `connect-src api.maptiler.com`, `worker-src` | host `tiles.stadiamaps.com` em `connect-src`/`img-src` [I] | `connect-src api.mapbox.com events.mapbox.com`, `worker-src blob:` | nonce, **`'unsafe-eval'`**, `*.googleapis.com` etc., `frame-src` | só `'self'`; `worker-src 'self'` ou `blob:` | nada |
| **Worker** | não participa; proxy desaconselhado | não participa; proxy sem regra [L] | não participa; **proxy proibido** | não participa; proxy sem regra [L] | não participa; cache/proxy proibidos | **sim**: R2 + Cache API; domínio próprio | serve só texto |
| **Esforço** | mínimo | baixo | baixo | baixo | baixo | **alto** (pipeline, Worker, estilo, fontes, atualização) | mínimo |
| **Círculo e 3 pinos** | sim (Leaflet) | sim | sim | sim | sim | sim (MapLibre; círculo por polígono) | só em texto ou SVG sem ruas |
| **Principais limitações** | sem SLA; bloqueio sem aviso; `Referer` obrigatório | cobra por pedido com MapLibre; Free pausa ao esgotar | Free não vale | telemetria; licença por tipo de aplicação | só mapa do Google; cartão em dólar | zoom 15 (ampliado); sem satélite; tamanho do Brasil não medido | sem contexto visual |

Referência de orçamento (conta minha, com os números do ticket 07): somar o Flex da MapTiler (R$ 170,80) à estimativa de R$ 82 a R$ 136 dá **R$ 253 a R$ 307** por mês, dentro do teto de R$ 500; o Starter da Stadia (R$ 113,87) dá R$ 196 a R$ 250 [I].

## 7. Lacunas (só um teste real resolve, ou só o provedor responde)

1. **Tamanho real do recorte do Brasil** em PMTiles (zooms 0 a 15, 0 a 14, 0 a 13; bbox e polígono). Rodar `pmtiles extract ... --dry-run` numa máquina do dono do produto e anotar o tamanho; é a única medição que falta para a conta da seção 4.3 (que já cabe no teto mesmo com o planeta inteiro).
2. **Qualidade do basemap da Protomaps no Brasil:** nível de detalhe de ruas, nomes em português ("Basemap Localization", não lida), legibilidade com zoom 15 ampliado até a rua, e se o PDV (loja em shopping, posto, rodovia) aparece onde está. Precisa abrir o mapa em PDVs reais.
3. **Combinação de versões:** `pmtiles` 4.5.0 + `@protomaps/basemaps` 5.7.2 + MapLibre 6.21.0; e qual CSP de `worker-src` a 6.21.0 pede (`'self'` pela doc, `blob:` pelos exemplos antigos).
4. **MapLibre no PWA em aparelhos reais:** WebGL, memória e tempo de abertura em Android de entrada e no iPhone do Supervisor; e se o PWA com *service worker* (Workbox) deixa os tiles de terceiro passarem sem cache indevido (Stadia: no máximo cabeçalho ou 7 dias; OSM: cabeçalho ou 7 dias) [F+I].
5. **Latência do R2 e do Cache API a partir do Brasil** para tiles e para o arquivo do estilo, com o domínio próprio no ar (ticket 18).
6. **MapTiler:** se uma empresa com fins lucrativos usando internamente pode ficar no Free (a página de preços diz "não comercial", os termos só falam de cota); onde ficam os servidores e se há acordo de tratamento de dados (DPA); se o SDK da MapTiler tem telemetria.
7. **Mapbox:** se um sistema de controle de PDV com nota de execução cai em "gestão de desempenho de vendas" ou "análise" (licença comercial separada); conteúdo dos eventos de telemetria do GL JS e como desligá-la; se o cadastro exige cartão.
8. **Google:** o que a JS API envia ao Google (centro do mapa, marcadores) e as regras de cache do Dynamic Maps nos Termos Específicos (leitura truncada).
9. **OSM público:** o que a OSMF faz com os registros de tiles (retenção não publicada) e se um painel autenticado de empresa, com uso baixo, é tolerado na prática; a política não tem limite numérico. Só dá para saber vendo se há bloqueio ao longo de meses, e o aviso não chega ao projeto.
10. **LGPD:** se a área consultada nos tiles (de ~300 m a ~1,2 km, mais o IP do Supervisor) é dado pessoal do Promotor, e se a regra "terceiro fora do Brasil" do ticket 19 vale para isso. Pergunta para o jurídico, junto do ticket 19.
11. **Link "abrir no mapa":** como cada aplicativo de mapas desenha a incerteza do `geo:` (`u=`); o formato de link da Apple (página oficial não lida); como o PWA no iPhone abre o link.
12. **Registro de acesso:** o que conta como "abertura de mapa" em cada opção (seção 5.4): decisão do ticket 11, não é fato a pesquisar.

## 8. Fontes (acessadas em 07/12/2026)

Mapas e tiles livres:
- Política de uso de tiles do OSM (lida em texto bruto): https://operations.osmfoundation.org/policies/tiles/ · Política de privacidade da OSMF (última edição 25/01/2026): https://osmfoundation.org/wiki/Privacy_Policy · Wiki do OSM: https://wiki.openstreetmap.org/wiki/Slippy_map_tilenames e https://wiki.openstreetmap.org/wiki/Browsing
- Protomaps: https://docs.protomaps.com/ · https://docs.protomaps.com/deploy/cloudflare · https://docs.protomaps.com/deploy/cost · https://docs.protomaps.com/basemaps/downloads · https://docs.protomaps.com/basemaps/flavors · https://docs.protomaps.com/basemaps/maplibre · https://docs.protomaps.com/pmtiles/ · https://docs.protomaps.com/pmtiles/cli · https://docs.protomaps.com/pmtiles/cloud-storage · https://docs.protomaps.com/pmtiles/leaflet · https://docs.protomaps.com/guide/getting-started · https://docs.protomaps.com/guide/security-privacy
- Código: https://github.com/protomaps/PMTiles (`serverless/cloudflare/src/index.ts`, `spec/v3/spec.md`) · https://github.com/protomaps/basemaps-assets · https://github.com/protomaps/go-pmtiles (release 1.31.2, 22/07/2026)
- Tamanho do planeta: `Content-Length` de `https://build.protomaps.com/20261207.pmtiles` e lista `https://build-metadata.protomaps.dev/builds.json` (lidos por `curl`).
- MapLibre: https://maplibre.org/maplibre-gl-js/docs/ (seção "CSP Directives") · https://maplibre.org/maplibre-gl-js/docs/examples/draw-a-circle/ · https://maplibre.org/maplibre-gl-js/docs/examples/pmtiles-source-and-protocol/ · https://github.com/maplibre/maplibre-gl-js · listagens e arquivos no jsDelivr: https://data.jsdelivr.com/v1/packages/npm/maplibre-gl@6.21.0 (e `@5.0.0`), `cdn.jsdelivr.net/npm/{maplibre-gl@6.21.0,leaflet@1.9.4,pmtiles@4.5.0,@protomaps/basemaps@5.7.2}`
- Leaflet: https://leafletjs.com/ · https://leafletjs.com/reference-1.9.4.html (classe Circle)
- Registro npm (versão, licença, tamanho): https://registry.npmjs.org/ (`maplibre-gl`, `leaflet`, `pmtiles`, `@protomaps/basemaps`)

Provedores:
- MapTiler: https://www.maptiler.com/cloud/pricing/ · https://www.maptiler.com/terms/ · https://www.maptiler.com/privacy-policy/ · https://docs.maptiler.com/cloud/api/authentication-key/ · https://docs.maptiler.com/guides/account/sessions-vs-requests/ · https://docs.maptiler.com/guides/maps-apis/maps-platform/what-is-tile-request-in-maptiler-cloud · https://docs.maptiler.com/sdk-js/ · https://github.com/maptiler/maptiler-sdk-js
- Stadia Maps: https://stadiamaps.com/pricing/ · https://stadiamaps.com/terms-of-service/ (vigente desde 09/11/2026) · https://stadiamaps.com/privacy/ · https://docs.stadiamaps.com/authentication/ · https://docs.stadiamaps.com/ (a página de migração do OSM devolveu 403)
- Mapbox: https://www.mapbox.com/pricing · https://www.mapbox.com/legal/tos (atualizado em 31/03/2024) · https://docs.mapbox.com/mapbox-gl-js/guides/security-and-testing.md · https://docs.mapbox.com/help/dive-deeper/mapbox-in-maplibre.md · https://docs.mapbox.com/help/glossary/telemetry.md · https://raw.githubusercontent.com/mapbox/mapbox-gl-js/HEAD/STORAGE.md
- Google Maps Platform: https://developers.google.com/maps/billing-and-pricing/pricing · https://mapsplatform.google.com/pricing/ · https://developers.google.com/maps/get-started · https://developers.google.com/maps/documentation/javascript/content-security-policy · https://cloud.google.com/maps-platform/terms (última modificação 26/08/2026) · https://developers.google.com/maps/documentation/urls/get-started

Cloudflare:
- https://developers.cloudflare.com/r2/pricing/ · https://developers.cloudflare.com/r2/platform/limits/ · https://developers.cloudflare.com/r2/api/workers/workers-api-reference/ · https://developers.cloudflare.com/workers/platform/pricing/ · https://developers.cloudflare.com/workers/platform/limits/ · https://developers.cloudflare.com/workers/runtime-apis/cache/

Padrões e navegação:
- RFC 5870 (geo URI): https://datatracker.ietf.org/doc/html/rfc5870 · MDN: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Referrer-Policy e https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy
- Apple Maps URLs: https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/MapLinks/MapLinks.html (a página redirecionou para "Adopting unified Maps URLs", sem corpo legível) [L]

Do projeto: `.scratch/v2/issues/22-provedor-de-mapa-do-painel.md`, `.scratch/v2/issues/07-backend-banco-e-hospedagem.md`, `.scratch/v2/issues/11-jornada-localizacao-e-lgpd.md`, `.scratch/v2/issues/20-relatorios-e-paineis.md`, `.scratch/v2/issues/18-abrir-conta-cloudflare-e-registrar-dominio.md`, `.scratch/v2/map.md`, `docs/research/2026-12-infra-backend-e-hospedagem.md` (câmbio e estimativa).

Limitações do método:

- Muitas páginas (preços de MapTiler, Stadia, Mapbox e Google; termos; docs da Protomaps e da Cloudflare; MDN) foram lidas pelo resumidor automático da ferramenta de leitura, não em texto bruto. Li em **texto bruto** só a política de tiles do OSM; medi por `curl` o tamanho do planeta e dos arquivos das bibliotecas. Valores de preço e cotas devem ser conferidos nas páginas antes de contratar.
- Tentei medir o recorte do Brasil com o CLI oficial da Protomaps; a execução foi negada pelo sistema de permissões da sessão e não houve medição (seção 4.2).
- Não li: Termos Específicos por serviço do Google (a leitura veio truncada), página de links da Apple, "Basemap Localization", política de privacidade completa do Mapbox (a URL que tentei deu 404) e documento de limites da Stadia.
- Contas de volume (900 a 3.000 aberturas, 16 a 50 tiles) e de conversão são minhas [I]; o ticket só diz "dezenas de aberturas por dia".
