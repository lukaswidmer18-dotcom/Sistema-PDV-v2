# Capacidades do PWA (Android Chrome e iPhone Safari): o que dá e o que não dá para o escopo da v2

Pesquisa feita em 06/12/2026, depois da decisão do dono do produto de que a v2 será um PWA. Só levanta fatos e consequências: **não escolhe a decisão**. O contraste com app nativo (Capacitor, React Native/Expo) está em `docs/research/2026-12-capacidades-nativas-do-app.md` e não é repetido aqui.

Legenda:

- **Fato** [Sn]: li a fonte; a URL está na seção "Fontes" no fim (o número Sn aponta para ela).
- **Inferência**: dedução minha a partir de fatos; não está escrito em nenhuma fonte.
- **Não verificado**: não achei fonte, a fonte não respondeu, ou só vi em resultado de busca sem ler a página.

Versões consideradas "atuais": iOS 27 (Safari 27.0 lançado em 14/09/2026 [S53]; o blog do WebKit já lista Safari 27.2 e 27.3 em beta [S54]) e Chrome para Android na versão que o caniuse lista como atual (158) [S7]. Onde o texto diz "iOS 26" é porque a mudança nasceu nele.

## Resumo executivo

1. O PWA cobre: foto ao vivo (`getUserMedia`), GPS em primeiro plano, fila offline em IndexedDB e Web Push. Não cobre: rastro em segundo plano, ID de hardware, detecção de GPS falso e sincronização com o app fechado no iPhone.
2. **GPS só com a tela do app visível.** A especificação do W3C só entrega posição a documento "totalmente ativo e visível"; o Chromium tem teste que confirma isso e o WebKit diz que não suporta rodar site em segundo plano com a tela apagada. Não existe geolocalização em segundo plano para PWA (o pedido no WebKit foi encerrado como LATER em 04/11/2025).
3. **Não há flag de localização simulada** no navegador: `GeolocationCoordinates` tem sete campos e nenhum é de "mock". Só dá para desconfiar por heurística no servidor.
4. **Câmera:** `getUserMedia` funciona em PWA instalado, mas no iPhone a permissão não persiste de forma documentada (bugs WebKit 215884 e 280394; relatos de re-prompt até a versão 26.3.1). `<input capture>` é só uma dica: o usuário pode escolher a galeria.
5. **Armazenamento:** cota grande (60% do disco nos dois), mas o despejo é por origem e tudo-ou-nada. O Safari apaga dados após 7 dias sem uso; o WebKit diz que PWA da Tela de Início tem contador próprio e não deve perder dados (post de 2020). `persist()` é decidido por heurística, sem garantia.
6. **Sync:** Background Sync é só Chromium; Periodic Background Sync só no Chrome com app instalado. No iPhone não existe nenhum dos dois nem Background Fetch: só sincroniza com o app aberto.
7. **iOS 26 e 27:** qualquer site vira web app ao adicionar à Tela de Início (iOS 26), mas a instalação continua manual, sem `beforeinstallprompt`. Web Push só em PWA instalado (iOS 16.4+). Wake Lock em PWA instalado só funciona desde o iOS 18.4. No Safari 27.0 não achei mudança em GPS, push ou instalação.
8. **Aparelho:** não existe ID de hardware. O melhor caminho com fatos é chave WebCrypto não exportável + liberação do Admin, sabendo que some se o armazenamento for limpo. Passkeys de plataforma sincronizam entre aparelhos (Google e Apple), então identificam o usuário, não o aparelho. DBSC (Chrome) só existe no Windows.
9. **Integridade:** a proposta Web Environment Integrity foi abandonada em 2023; não há equivalente de Play Integrity/App Attest para web.
10. **Distribuição e casos reais:** o mesmo PWA pode virar TWA (Play Store) com Bubblewrap; na App Store exige embrulho em WebView com risco pela regra 4.2. Não achei fonte confiável de PWA de promotor/auditoria de PDV com GPS + câmera + offline no iPhone.

## O que mudou no iOS 26 e 27 (relevante ao PWA)

| Versão | Mudança | Fonte |
|---|---|---|
| iOS 16.4 (2023) | Web Push para web apps da Tela de Início; Badging; terceiros podem oferecer "Adicionar à Tela de Início" | Fato [S36] |
| iOS 17 (2023) | Nova política de armazenamento: origem até ~60% do disco, inclusive para web app da Tela de Início | Fato [S20] |
| iOS 18.4 (31/03/2025) | "Fixed Wake Lock API for Home Screen Web Apps"; Declarative Web Push; Image Capture API; WebM no MediaRecorder | Fato [S6] |
| iOS 26 (2025) | Todo site adicionado à Tela de Início abre como web app por padrão (o usuário pode desligar "Open as Web App"); manifesto deixa de ser necessário; "zero requirements for installability"; service worker nunca foi exigido | Fato [S33] |
| iOS 27 / Safari 27.0 (14/09/2026) | Service Worker static routing; correções de IndexedDB (versão 0 após abort, transação bloqueada com outra página suspensa em segundo plano) e do File System (`removeEntry`, `resolve`); `ImageCapture.takePhoto()` com fila corrigida; orientação errada de frame capturado após rotação corrigida | Fato [S53] |
| iOS 27 | Nos trechos das notas que li não achei item sobre geolocalização, Wake Lock, Web Push, instalação ou persistência de permissão de câmera | Fato (ausência nos trechos lidos) [S53]; as notas 27.1 a 27.3 não li: **Não verificado** |

**Inferência:** com a opção "Open as Web App" desligável (iOS 26), um promotor que desligar o toggle abre o link no Safari comum, onde valem as regras de aba (contador de 7 dias, sem Web Push). O app precisa detectar que está fora do modo instalado e avisar.

## 1. Geolocalização

### 1.1 Segundo plano e tela bloqueada

| Pergunta | Android (Chrome, PWA instalado) | iPhone (Safari, PWA da Tela de Início) |
|---|---|---|
| `watchPosition` com o app em segundo plano ou tela bloqueada | **Fato** [S1][S2]: a especificação diz "Position updates are exclusively for fully-active visible documents" e manda esperar enquanto o documento não estiver visível; o teste de layout do Chromium (`watchPosition-page-visibility`) afirma que nenhum callback é entregue com a página oculta e que voltam quando fica visível. **Inferência:** tela bloqueada conta como oculta. | **Fato** [S1][S3]: mesma especificação; engenheiro do WebKit (Ryosuke Niwa, 10/06/2019): "keep running websites in background while the screen is turned off is not something WebKit supports on iOS". O Mozilla registra que Chrome e Safari já descartavam posições com o documento oculto ("This aligns with Chrome and Safari") [S4]. |
| Retoma sozinho ao voltar ao app? | **Não verificado** em aparelho | **Não verificado** em aparelho; relatos de fórum dizem que só volta quando o app é o atual (resultado de busca, não li) |
| Geolocalização em segundo plano via service worker, Background Sync ou Periodic Sync | **Fato:** nenhuma API; a especificação de Geolocation não define modo em segundo plano [S1]. **Inferência:** o MDN lista só `Navigator.geolocation` como ponto de entrada [S8b], então o service worker não tem acesso | **Fato** [S3]: bug de "background geolocation" (proposta `TravelManager` em `ServiceWorkerRegistration`) foi RESOLVED LATER em 04/11/2025 por Marcos Caceres, "até haver um padrão acordado"; Niwa questionou se expor localização em segundo plano a um site é aceitável em privacidade |
| Permissão | Só em contexto seguro (HTTPS); pede ao chamar `getCurrentPosition` ou `watchPosition`; a validade da permissão "depende do user agent" [S8b]. Prompt "Allow this time" do Chrome é só desktop (Chrome 116); "mobile web unchanged for now" [S18]. **Não verificado** se mudou no mobile desde então | Prompt do sistema. Bug WebKit 275479 (iOS 17): após duas aceitações em curto intervalo, a localização é entregue por 24 h sem novo prompt, mas a Permissions API relata `PROMPT`; resolvido como duplicata de 293089 (corrigido: a API só relata o estado real depois de usar a Geolocation na página) [S10]. O bug não menciona web apps da Tela de Início. Relatos em fórum de re-prompt a cada abertura do PWA: **Não verificado** (não li) |

**Consequência:** a Jornada precisa tolerar buracos no rastro. O app só registra posição enquanto está na tela. Qualquer requisito de "rastro contínuo durante o dia" não é atendido por PWA em nenhum dos dois sistemas.

### 1.2 Wake Lock (manter a tela ligada)

| | Android | iPhone |
|---|---|---|
| Suporte | **Fato** [S7]: caniuse lista Chrome Android atual como suportado. MDN: Baseline 2025, "desde março de 2025" [S5] | **Fato** [S7]: Safari iOS 16.4+. **Fato** [S6]: só no Safari 18.4 (31/03/2025) saiu "Fixed Wake Lock API for Home Screen Web Apps", ou seja, antes disso não funcionava em PWA da Tela de Início. Bug 255363 (lock perdido após `visibilitychange` ao ir para a Tela de Início): vi só em resultado de busca, **Não verificado** se foi corrigido |
| Limites | **Fato** [S5]: o lock é liberado quando o documento deixa de estar ativo ou visível; um `WakeLockSentinel` liberado não pode ser reaproveitado (pedir outro, por exemplo no `visibilitychange`); o pedido pode ser recusado por economia de bateria ou bateria baixa; o navegador pode mostrar indicador e o usuário pode desligar; exige HTTPS e `Permissions-Policy: screen-wake-lock` | Mesmos limites de especificação |

**Consequência (Inferência):** Wake Lock mantém a tela acesa **com o app na frente**; não cria rastro em segundo plano. Serve para o promotor não perder GPS e câmera durante a visita, ao custo de bateria.

### 1.3 Precisão e sinais para detectar GPS falso

- **Fato** [S8]: `GeolocationCoordinates` expõe só `latitude`, `longitude`, `altitude`, `accuracy`, `altitudeAccuracy`, `heading`, `speed` (os três últimos e a altitude podem ser `null`). Nenhum campo indica posição simulada. A especificação define `accuracy` como raio com 68% de confiança [S1].
- **Fato** [S9]: no Android nativo existe `Location.isMock()` (e a doc diz que apps podem identificar "mock locations" e que o usuário pode ter bom motivo para simular). Isso **não** chega à página web.
- Contraste iPhone nativo (`sourceInformation.isSimulatedBySoftware`): ver `2026-12-capacidades-nativas-do-app.md`; também não chega à web.
- **Fato** [S9]: o relógio do aparelho "may be changed at any time by the user"; `getTime()` pode estar incorreto. Timestamp do cliente não é prova.
- **Inferência (heurísticas possíveis no servidor):** salto de posição impossível entre dois pontos (distância/tempo acima de um limite); `accuracy` sempre idêntico ou "perfeito"; `speed`/`heading` sempre `null` ou `0` com posição mudando; ausência de jitter natural; `position.timestamp` muito diferente do horário de recebimento no servidor; IP do envio longe do ponto de GPS; mesma coordenada exata em visitas diferentes; muitas visitas "chegadas" sem deslocamento. Nenhuma é prova, e todas geram falso positivo (celular em prédio, Wi-Fi) e falso negativo (app de GPS falso bem feito).
- **Inferência (prova de presença que não depende do GPS):** QR code impresso no PDV que o promotor escaneia pela câmera. Um caso real de PWA fez algo parecido: o MishiPay trocou a geolocalização por QR codes geolocalizados que abrem o web app dentro da loja [S48]. Exige logística de impressão e colagem em cada loja. **Não verificado** se faz sentido operacional para a Pluma.

## 2. Câmera ao vivo

### 2.1 `getUserMedia` em PWA instalado

| | Android (Chrome, PWA instalado) | iPhone (Home Screen web app) |
|---|---|---|
| Funciona em standalone? | **Não verificado** em fonte específica de PWA instalado no Android. **Inferência:** sim, é o mesmo Chrome (WebAPK) [S35] | **Fato** [S12][S13]: os bugs 215884 e 280394 tratam de prompts repetidos, não de falha total, o que indica que `getUserMedia` roda em web app da Tela de Início. O bug 185448 (não funcionava em apps da Tela de Início, iOS 13 beta) só vi em resultado de busca: **Não verificado** |
| Permissão persiste entre aberturas? | **Fato** [S17]: MDN diz que navegadores "podem oferecer permissão uma vez por domínio", mas precisam perguntar ao menos a primeira vez. **Fato** [S18]: "Allow this time" (Chrome 116) é só desktop; mobile "unchanged for now". **Não verificado** no Android atual. **Inferência:** a escolha "Permitir" fica salva por origem | **Fato** [S12]: bug 215884 (aberto em 27/08/2020, hoje RESOLVED CONFIGURATION CHANGED, última edição 12/10/2026): em standalone o iOS pedia permissão a cada mudança de hash; Youenn Fablet (WebKit) em 05/01/2021: "The fix is not in WebKit but in Safari standalone mode implementation"; usuários relatam em 2023 a 2025 (iOS 16.3.1 e 18.5) que os prompts continuam; em 03/02/2026 ele pediu novo bug para permissão persistente em app da Tela de Início. **Fato** [S13]: bug 280394 "Persist permissions for getUserMedia" está NEW (aberto 25/09/2024, última edição 08/07/2026): o iPhone não tem "sempre permitir" nem no PWA; comentário de usuário em 24/03/2026 diz que o re-prompt voltou possivelmente a partir do 26.3.1 (parecia persistir em jan/2026 no 26.2); outro, em 22/05/2026, diz que o re-prompt ocorre se o stream da câmera estiver ativo quando a tela apaga, e não ocorre se o stream for parado antes. Esses dois comentários são relatos de usuários no tracker, não declaração de engenheiro. **Fato** [S14]: tópico de fórum Apple (jun/2025) relata prompt intermitente ao navegar entre rotas de uma SPA em fluxo de ~40 fotos; sem resposta da Apple |

**Consequência (Inferência):** no iPhone, projetar o fluxo de fotos como uma única tela sem mudança de rota/hash durante a captura, parar o stream antes de a tela apagar (`visibilitychange`), e esperar um prompt de câmera a cada abertura do app. Isso tem que ser testado em iPhone real.

**Chrome para Android e permissões por inatividade:** **Fato** [S19]: o Chrome (Android e desktop) revoga a permissão de notificação de sites com pouquíssimo engajamento e alto volume de notificações, mas "does not revoke notifications for any installed web apps" (10/10/2025). Para câmera e localização o reset por inatividade existe no Chrome (resultado de busca), mas se PWA instalado é isento: **Não verificado**.

### 2.2 `<input type="file" capture>` versus câmera ao vivo

- **Fato** [S15]: `capture` "specifies that, optionally, a new file should be captured"; valores `user` e `environment`; no MDN a feature é "Limited availability" (não Baseline). O MDN diz que, com `capture`, sistemas com câmera "display a user interface allowing the selection from an existing file or the creating of a new one".
- **Fato** [S16]: na especificação (W3C HTML Media Capture), o user agent "SHOULD invoke a file picker of the specific capture control type" (é recomendação, não obrigação), "MUST NOT save the captured media to any data storage" e deve agir como se não houvesse `capture` quando o tipo não tem controle associado. A preferência de câmera é "a hint". A especificação não diz se o usuário ainda pode escolher da galeria.
- **Conclusão (Inferência):** `capture` não garante foto "tirada na hora". Depende do sistema e do navegador, e é uma dica.
- **Como garantir foto na hora com o que existe:** (1) só aceitar imagem vinda de um quadro do stream de `getUserMedia` desenhado num canvas, sem `<input type=file>` (**Inferência**: a imagem sai do driver de câmera, não de um arquivo do usuário); (2) `ImageCapture.takePhoto()` devolve um `Blob` [S55]; a Image Capture API entrou no Safari 18.4 [S6] e o 27.0 corrigiu a fila de `takePhoto()` [S53]; suporte no Chrome Android: **Não verificado** nesta pesquisa; o MDN não diz se a resolução é a do sensor nem se traz EXIF: **Não verificado** por plataforma; (3) checagens no servidor (hash/perceptual hash para achar foto repetida, horário de recebimento). Limite **Inferência:** o navegador não atesta que a câmera é real; câmera virtual em aparelho com root/emulador pode alimentar o stream. **Não verificado** quão fácil é isso em Android sem root.

### 2.3 Marca d'água, EXIF, resolução, memória

- **Marca d'água via canvas:** desenhar o quadro + texto (data/hora, GPS, loja) no canvas e exportar com `canvas.toBlob`. **Fato** [S52]: o navegador deve suportar `image/png`; JPEG e WebP em muitos; se o formato não for suportado exporta PNG; `quality` de 0 a 1 vale para formatos com perda; o MDN não diz se metadados são preservados. **Inferência:** a exportação re-codifica o bitmap e não leva o EXIF original; gravar EXIF exige biblioteca JS que insira o segmento no JPEG. Um EXIF escrito pelo cliente é só uma afirmação do cliente, não é à prova de adulteração.
- **Inferência de desenho:** queimar a marca d'água nos pixels e enviar os metadados (horário, GPS, accuracy, chave do aparelho) como campos assinados pelo aparelho (ver seção 7); o EXIF fica como cópia de conveniência.
- **Limite de canvas no iPhone:** **Fato** [S51]: o limite de canvas no iOS era 4096x4096 desde 2015; o bug 271002 (14/03/2024) subiu para 8192x8192 e foi corrigido (commit 276145@main). **Não verificado:** em qual versão de iOS isso chegou e se limites de área total e de memória somada dos canvases ainda existem (há relatos em fórum de "Total canvas memory use exceeds the maximum limit").
- **Memória (Inferência, aritmética):** um canvas RGBA custa largura x altura x 4 bytes: 12 MP ≈ 48 MB; 48 MP ≈ 195 MB. Reduzir para ~1600 a 2048 px no lado maior antes de desenhar e liberar o bitmap/canvas após cada foto evita derrubada da página por falta de memória no iPhone. **Não verificado** o limite real nos iPhones mais antigos da frota.
- **Resolução do stream:** as restrições de `getUserMedia` são pedidos (`ideal`), não garantias [S17]. **Não verificado** a resolução real obtida em cada aparelho.

## 3. Armazenamento offline

| Aspecto | Android (Chrome) | iPhone (Safari / Tela de Início) |
|---|---|---|
| Cota por origem | **Fato** [S22]: até 60% do disco, tanto em modo persistente quanto best-effort | **Fato** [S20][S22]: desde iOS 17, app de navegador: origem até ~60% e total até 80% do disco; app que só embute web: 15% e 20%. **Web app da Tela de Início usa a mesma cota do navegador** (~60%) |
| Tecnologias na mesma cota | **Fato** [S22]: IndexedDB, Cache API e OPFS ficam sob o mesmo gerenciamento por origem; estourar dá `QuotaExceededError` | **Fato** [S20]: localStorage, Cache API, IndexedDB, Service Worker e File System; cookies e HTTP cache fora da política |
| Despejo por falta de espaço | **Fato** [S22]: LRU entre origens "best-effort"; pula origens com `persist()`; o despejo é **tudo ou nada por origem** | **Fato** [S20][S22]: idem, "the data of an origin will be deleted as a whole" |
| Regra de 7 dias (ITP) | Não existe (**Fato** [S22]: "proativamente... só no Safari") | **Fato** [S21]: após 7 dias de uso do Safari sem interação do usuário no site, apaga todo armazenamento gravado por script (IndexedDB, LocalStorage, SessionStorage, registros e cache de Service Worker); cookies de servidor ficam [S22]. **Fato** [S21]: "Web applications added to the home screen are not part of Safari and thus have their own counter of days of use", e "We do not expect the first-party in such a web application to have its website data deleted". Esse texto é de 2020; o post de 2023 [S20] não fala do cap de 7 dias. **Não verificado** se algo mudou no iOS 26/27 |
| `navigator.storage.persist()` | **Fato** [S22][S23]: Chrome decide sozinho, sem prompt; critérios citados: engajamento do site, se está instalado ou favoritado, se tem permissão de notificação; pedido negado pode ser refeito depois; uma vez dado, só o usuário remove | **Fato** [S20][S23]: Safari decide por heurística, "like whether the website is opened as a Home Screen Web App"; suporte desde Safari 15.2 [S23] |
| Estabilidade do IndexedDB no iOS | n/a | **Fato** [S53]: o Safari 27.0 ainda corrigiu IndexedDB (banco versão 0 após abort no `onupgradeneeded`; transações bloqueadas por muito tempo se outra página tinha transação suspensa em segundo plano; conexões em worker após queda do processo de rede) e File System (`removeEntry`, `resolve`). **Inferência:** o armazenamento no iOS teve bugs de estabilidade até setembro de 2026; usar gravação defensiva (confirmar leitura após escrever) |

**Risco de perder foto ainda não sincronizada (Inferência a partir dos fatos acima):** (a) o usuário limpar dados do site ou desinstalar; (b) despejo por pressão de armazenamento se `persist()` não for concedido; (c) no iPhone, uso do app dentro de uma aba do Safari (toggle "Open as Web App" desligado) sob o contador de 7 dias; (d) o despejo apaga tudo da origem, não só as fotos. **Não verificado:** se desinstalar o PWA do Android apaga o IndexedDB do site no Chrome, e se backup do iCloud/Google restaura IndexedDB em outro aparelho.

## 4. Sincronização offline

| | Android (Chromium) | iPhone |
|---|---|---|
| Background Sync (`sync`) | **Fato** [S25]: Chrome desktop 49+; Chrome Android na versão atual; Samsung Internet 5+; **Safari macOS e iOS: nenhuma versão** (até 27.3 TP e 27.2); Firefox: não suporta (até 161). **Fato** [S24]: MDN marca como "Limited availability". **Fato** [S26]: o evento dispara "when the browser believes connectivity has returned, even if the user has left the app" | **Fato** [S25]: não suportado (até iOS 27.2). **Fato** [S26]: sem Background Sync, o Workbox tenta de novo quando o service worker inicia, o que "requires the controlling page to be running", ou seja, só com o app aberto |
| Periodic Background Sync | **Fato** [S27]: só Chrome; exige app instalado e aberto como aplicativo, engajamento do site diferente de zero e rede já usada antes; a frequência "will align with how often the app is used"; o desenvolvedor não controla o horário. **Fato** [S27b]: Chrome 80, Edge 80; Firefox e Safari "not supported" | **Fato** [S27b]: Safari "not supported" |
| Background Fetch | **Fato** [S29]: MDN "experimental", não Baseline; o navegador faz o fetch de forma visível (progresso e botão de cancelar) e depois acorda o service worker. **Não verificado** se serve para upload de foto e as versões exatas (a página do caniuse não carregou) | **Não verificado** em fonte primária; a tabela do Firtman (secundária, atualizada em 13/10/2026) marca como não suportado [S50] |
| Push como gatilho de sync | O service worker pode rodar ao receber push no Chrome (**Inferência**) | **Fato** [S37]: o WebKit exige `userVisibleOnly`: "Allowing websites to remotely wake up a device for silent background work is a privacy violation and expends energy". Não há "push silencioso" para sincronizar |
| Upload de foto grande com app fechado | Possível só com Background Sync/Background Fetch no Chromium; **Não verificado** quanto tempo o service worker pode ficar vivo durante o `sync` para um upload grande | Não existe. O upload só continua com o app na frente |

**Consequência:** no iPhone a fila offline só esvazia com o app aberto; "Finalizar jornada" deve poder esperar o envio ou deixar claro o que ficou pendente. No Android, Background Sync reduz mas não elimina a dependência de abrir o app. **Inferência:** fotos pequenas (por exemplo 300 a 600 KB depois de reduzir e comprimir) aumentam a chance de terminar o envio numa janela curta de rede.

## 5. Instalação e atualização

### 5.1 Instalação

| | Android (Chrome) | iPhone |
|---|---|---|
| Como instala | **Fato** [S30]: Chrome oferece instalação quando o site tem manifesto (`name` ou `short_name`, ícones de 192 e 512 px, `start_url`, `display` standalone/fullscreen/minimal-ui/window-controls-overlay), HTTPS e engajamento (clique ao menos uma vez e 30 s de visualização); "many browsers will fire a `beforeinstallprompt`". A página não cita service worker, então não dá para afirmar se ainda é exigido. **Fato** [S31]: `beforeinstallprompt` é "Limited availability", vem da especificação incubada do WICG, e `prompt()` devolve uma promessa com o resultado | **Fato** [S32][S36]: instalação manual por "Adicionar à Tela de Início" (menu Compartilhar); desde iOS 16.4 também por outros navegadores (terceiros precisam do entitlement `com.apple.developer.web-browser`). **Fato** [S50]: sem `beforeinstallprompt` e sem `appinstalled` (tabela secundária) |
| Tipo de instalação | **Fato** [S35]: WebAPK é "the standard and most integrated way to install PWAs on Android"; o Chrome pede a um servidor de "minting" um APK real | iOS 26: **Fato** [S33] todo site vira web app por padrão (toggle "Open as Web App"); manifesto e service worker não são necessários; ícones do manifesto são usados |
| Abrir por link | WebAPK/TWA abrem links do escopo (**Não verificado**) | **Fato** [S50][S49]: sem link capturing; link aberto leva ao Safari, não ao PWA instalado (Oracle: "clicking a deep link URL on an Apple device will take the user to the Safari browser"). **Inferência:** link de WhatsApp com convite abre no Safari |
| Estado ao reabrir | n/a | **Fato** [S49] (documentação de fornecedor): "The PWA state is not saved between sessions. If a user exits a PWA, the app is restarted". **Inferência:** gravar o estado da tela (visita em andamento) em IndexedDB a cada passo |

### 5.2 Atualização do service worker e como forçar versão nova

- **Fato** [S34]: o navegador verifica atualização em navegação para página no escopo e, em eventos funcionais (`push`, `sync`), a não ser que tenha verificado nas últimas 24 h; considera atualizado se o script for diferente byte a byte. O worker novo fica em "waiting" até o antigo parar de controlar clientes; `skipWaiting()` ativa de imediato, mas o novo worker pode passar a controlar páginas carregadas com a versão antiga ("If this might break things, don't use skipWaiting()"); `clients.claim()` assume clientes não controlados. O Chrome 68+ ignora o cache HTTP ao checar o script do worker por padrão (`updateViaCache`).
- **Fato** [S35]: no Android a atualização do WebAPK é feita por `WebApkUpdateManager` e uma tarefa em segundo plano.
- **Inferência:** um PWA mantido aberto/em segundo plano por dias só pega a versão nova quando navega ou é fechado e reaberto. Padrão para forçar versão: o servidor devolve a "versão mínima aceita" em toda resposta da API; o cliente que estiver abaixo mostra "Atualize" e recarrega (`skipWaiting` + `location.reload()` após terminar de sincronizar a fila). **Não verificado:** o tempo que um web app da Tela de Início no iOS leva para pegar uma versão nova de fato.

## 6. Notificações push

| | Android | iPhone |
|---|---|---|
| Suporte | Web Push no Chrome. O WebAPK recebe as notificações do Chrome por AIDL [S35]. Backend (FCM): **Não verificado** em fonte primária | **Fato** [S36]: iOS e iPadOS 16.4+; **só para web apps da Tela de Início** ("not available in Safari or other browsers" na tabela [S50]); a permissão só pode ser pedida em resposta a interação direta do usuário; usa Push API, Notifications API e Service Workers; entrega por APNs, sem conta paga no Apple Developer Program; integra com Focus; Badging API (`setAppBadge`) |
| Sem service worker | n/a | **Fato** [S6][S37]: Declarative Web Push desde 18.4: mensagem com `"web_push"`, o navegador mostra a notificação sem JavaScript, e a assinatura pode ser gerida por `window.pushManager`. Motivo citado: o ITP pode apagar o registro do service worker e inutilizar a assinatura |
| Limites e confiabilidade | **Fato** [S19]: o Chrome revoga notificação de sites com pouco engajamento e alto volume, mas não de web apps instalados (10/10/2025). Atraso por economia de bateria dos fabricantes: **Não verificado** | **Fato** [S37]: sem push silencioso (`userVisibleOnly` obrigatório). Falha ao exibir notificação pode levar à revogação da assinatura (o texto cita "bugs in a service worker script, networking conditions, or local device conditions"). Entrega com Focus ligado e vida útil da assinatura: **Não verificado** |

**Consequência (Inferência):** push serve para avisar o promotor ("Admin liberou seu aparelho", "visita pendente"), não para acionar GPS nem sincronização em segundo plano. Não depender dele para nada crítico sem fallback.

## 7. Identificação do Aparelho (um Aparelho por usuário)

Fato central: o navegador não expõe ID de hardware. Não achei API para isso nas especificações lidas (Geolocation, WebAuthn, WebCrypto) nem no MDN. **Inferência:** a regra "um Aparelho por usuário" só pode ser aproximada por "uma chave de navegador/instalação por usuário".

| Opção | Limpeza de dados / despejo | Reinstalar o PWA | Copiar para outro aparelho | Outro navegador no mesmo aparelho | Fatos e observações |
|---|---|---|---|---|---|
| A. ID aleatório em localStorage / IndexedDB / cookie | Some (**Fato** [S22]: despejo tudo ou nada; limpeza pelo usuário apaga) | Some (**Inferência**) | Não copia sozinho; mas qualquer um se cadastra de novo | Outro navegador = armazenamento separado = "aparelho novo" | Simples, sem prova de posse; quem lê o ID (XSS, DevTools no desktop) pode reusar em outro cliente |
| B. Par de chaves WebCrypto não exportável (ECDSA) em IndexedDB; servidor guarda a chave pública e exige assinatura de um desafio | Some junto com o IndexedDB | Some | **Fato** [S43]: com `extractable: false` a chave privada não pode ser exportada por `exportKey()`/`wrapKey()` (a pública sempre pode). **Inferência:** não dá para clonar o IndexedDB entre aparelhos sem acesso ao armazenamento do app (root/jailbreak) | Outro navegador = outro par de chaves | **Não verificado:** o MDN não diz se a chave fica em hardware nem sobre guardar `CryptoKey` em IndexedDB. **Inferência:** é chave em software; quem executa código na sua origem (XSS) consegue **usar** a chave para assinar, só não exportar. Melhor que A porque prova posse a cada requisição |
| C. WebAuthn / passkey de plataforma | Passkey fica no gerenciador do SO, não no armazenamento do site: sobrevive à limpeza de dados do site (**Inferência**) | Sobrevive (**Inferência**) | **Fato** [S39]: a flag BE (backup eligibility) fica ligada exatamente quando o credencial é "multi-device"; o RP lê BE e BS no `authenticatorData`; BE não muda após o registro. **Fato** [S40]: Google Password Manager "stores, serves and synchronizes passkeys on Android and Chrome"; passkeys em Android 9+. **Fato** [S41]: "Passkeys sync across a user's devices using iCloud Keychain". **Fato** [S40]: login em outro aparelho via passkey do celular (cross-device) existe no Chrome em todas as plataformas. **Inferência:** a passkey de plataforma em Android e iPhone é multi-device (BE=1) e identifica o **usuário** em vários aparelhos, não um aparelho | Passkey do iCloud não existe no Android e vice-versa; no mesmo celular vale para navegadores que acessem o gerenciador (**Não verificado**) | Atestado: **Fato** [S42]: o RP pode pedir "attestation"; MDN diz que atestado prova que a chave nasceu num dispositivo específico, em geral "relying parties aren't encouraged to request attestation"; o navegador pode perguntar ao usuário ou removê-lo (`none`). **Fato** [S39]: com `none` não há informação identificadora. **Não verificado** o que Chrome Android e Safari devolvem para passkeys de plataforma (**Inferência:** `none`). Bom para autenticar o usuário com biometria; fraco como prova de aparelho |
| D. Device Bound Session Credentials (DBSC, Chrome) | n/a | n/a | n/a | n/a | **Fato** [S38]: disponível ao público no Windows no Chrome 146 (09/04/2026), macOS "em breve"; chave não exportável em TPM/Secure Enclave; cookies de sessão curtos renovados só com prova de posse; o site precisa de endpoints de registro e renovação; "chaves por software" ainda em exploração. O post não cita Android nem iPhone. Safari: **Não verificado** (não achei menção). **Conclusão:** hoje não serve para celular |
| E. Client Hints (`Sec-CH-UA-Model`) | Não depende de armazenamento | Igual | Muda com o aparelho | Chromium: envia | **Fato** [S44]: informa o modelo ("Pixel 3 XL"), precisa de `Accept-CH`, está "Limited availability" e "Experimental". **Inferência:** o modelo não é único por aparelho e pode ser falsificado. Só serve como sinal auxiliar de mudança |
| F. Fingerprinting (canvas, fontes, etc.) | n/a | n/a | n/a | n/a | **Fato** [S33]: o Safari 26 bloqueia scripts de fingerprinting conhecidos de gravar armazenamento de longa duração. **Inferência:** frágil, mistura aparelhos iguais e tem implicação de privacidade/LGPD. Não pesquisei além disso |

**Dá para fazer "um Aparelho por usuário" com Liberação do Admin com algo confiável?** Com fatos: dá para fazer "uma instalação do PWA por usuário", não "um aparelho físico". O melhor caminho com o que existe, **sem decidir por vocês**:

1. No primeiro uso o PWA gera um par WebCrypto não exportável (opção B) e envia a chave pública ao servidor, que cria o registro "Aparelho" do usuário em estado pendente ou ativo conforme a regra.
2. Operações críticas (iniciar/fim de Jornada, envio de foto) vão assinadas com a chave; o servidor guarda também o snapshot de sinais auxiliares (modelo por Client Hints, `user agent`, modo standalone) para dar contexto ao Admin.
3. Sem a chave (limpeza, despejo, reinstalação, outro navegador) o app cai em "Aparelho não reconhecido": o promotor não opera até o Admin liberar. A Liberação revoga a chave antiga e autoriza o cadastro de uma nova (uma chave ativa por usuário).
4. A passkey (C) entra como forma forte de login (biometria), não como prova de aparelho.

**Consequências (Inferência):** (a) perda de armazenamento (seção 3) vira Liberação de Admin, com falso positivo esperado; (b) o promotor pode emprestar o celular desbloqueado e a chave continua válida; (c) restauração de backup em aparelho novo: **Não verificado** se carrega a chave; (d) em Android com root/iPhone com jailbreak a chave pode ser extraída (não avaliado).

## 8. Antifraude no navegador

| Ameaça | Dá para detectar no navegador? | Fonte |
|---|---|---|
| App de GPS falso / opções de desenvolvedor | **Não.** Nenhum campo de mock em `GeolocationCoordinates`; nenhuma API de "Modo Desenvolvedor" | **Fato** [S8]; ausência de API: **Inferência** |
| Root, jailbreak, emulador | **Não** por API do navegador | **Inferência** (nenhuma especificação lida expõe isso) |
| Atestado de integridade do aparelho/app (equivalente a Play Integrity e App Attest) | **Não existe para web.** **Fato** [S45]: em 02/11/2023 o Chrome anunciou "we've decided to no longer pursue the Web Environment Integrity proposal" e a reversão do código; a equipe Android passaria a testar "a narrowly scoped WebView only feature" que não irá para navegadores. Private Access Tokens (Apple) e Private State Tokens (Chrome): **Não verificado**, não pesquisei | Fato [S45] |
| Foto vinda da galeria | Parcial: usar só stream (seção 2); não há atestado de que o quadro veio da câmera real | **Inferência** |
| Troca de aparelho | Parcial: chave WebCrypto + Liberação (seção 7) | **Inferência** |
| Relógio adulterado | Parcial: comparar horário do cliente com o do servidor | **Fato** [S9] (relógio mutável pelo usuário) |

**O que dá (todos Inferência, no servidor):** inconsistência de precisão/velocidade entre pontos, salto impossível entre posições, IP versus GPS, diferença entre `position.timestamp`, `Date.now()` e horário de recebimento, repetição exata de coordenadas, duplicidade de fotos, assinatura de cada envio com a chave do Aparelho, biometria via WebAuthn para ações de alto risco. **Fato** [S42]: atestado WebAuthn identifica o modelo/fabricante da chave quando existe, mas em geral não é pedido e pode vir vazio (`none`).

## 9. Distribuição

| | Android | iPhone |
|---|---|---|
| Sem loja | Link + instalar pelo Chrome (WebAPK) | Link + "Adicionar à Tela de Início"; sem loja |
| Mesmo PWA na loja depois | **Fato** [S35][S47]: TWA (Trusted Web Activity) abre o site no Chrome em tela cheia, sem UI do navegador, e **compartilha cookies e armazenamento com o perfil principal do Chrome**; permissões do app podem ser delegadas à origem web. **Fato** [S47]: o Bubblewrap gera o projeto Android que abre o PWA; exige JDK 17 e Android SDK; precisa de um arquivo Digital Asset Links no domínio; tem opções de delegação de notificação e de localização ("Delegates the location permission dialog to the Android system, instead of showing the browser dialog"), Play Billing, assinatura por keystore e `play publish`. **Fato** [S56]: TWA exige Chrome 72+ e cai para Custom Tab se o Chrome não suportar. PWABuilder: a documentação não carregou, **Não verificado** | **Fato** [S46]: o Guideline 4.2 diz que o app "should include features, content, and UI that elevate it beyond a repackaged website"; o 2.5.6 manda apps que navegam na web usarem o framework WebKit. **Inferência:** o caminho é embrulhar o PWA em WKWebView num projeto Xcode (precisa de Mac ou build na nuvem); a aprovação não é garantida: relatos em fórum Apple de rejeição repetida por 4.2 (resultado de busca, não li o texto). PWABuilder/iOS: **Não verificado** |
| Limitações | **Inferência:** TWA roda no Chrome, então herda as regras de visibilidade da seção 1; delegar a permissão de localização ao Android só muda quem mostra o diálogo. **Não verificado** se a delegação de localização permite entrega em segundo plano | **Inferência:** um PWA empacotado em WebView vira, na prática, um app híbrido (comparar com o Capacitor da pesquisa nativa) |

## 10. Casos reais (força de campo, promotores, auditoria de loja)

- **Não achei fonte confiável** de PWA de promotor, merchandising ou auditoria de PDV que opere com GPS, câmera e offline e que relate limitações no iPhone. Procurei em web.dev, Trailhead (Salesforce Consumer Goods Cloud: não dá para saber se é nativo) e blogs de fornecedores.
- **Caso adjacente (Fato [S48], web.dev):** MishiPay, PWA de autoatendimento em loja. Usa `getUserMedia` com a câmera traseira, desenha quadros num canvas e decodifica código de barras com `BarcodeDetector`, com Scandit como alternativa onde a API não existe; começou com `getCurrentPosition()` com fallback por IP e depois passou a usar QR codes geolocalizados nas lojas; a página mostra 92,68% das transações pela web (382.184), 3,98% iOS (16.397) e 3,34% Android (13.769); não descreve offline nem limitações do iPhone, e não traz data.
- **Limitações listadas por fornecedor (Fato [S49], Oracle Visual Builder):** no iOS, instalar só pelo ícone de compartilhar, estado do PWA não salvo entre sessões, sem trava de orientação, sem deep link. Não cita câmera, GPS nem segundo plano.
- **Opinião de fornecedor, baixa confiança (resultado de busca, não li o texto):** um guia da Rork afirma que GPS contínuo só funciona com a aba aberta e que a fila de escrita offline é limitada no PWA. O Mendix recomenda testar câmera, geolocalização e biometria em aparelho físico (a página do Mendix não carregou; **Não verificado**).
- Tabela de compatibilidade de iOS de Maximiliano Firtman (atualizada em 13/10/2026; fonte secundária, bem conhecida, que usei só para cruzar com fontes primárias): Background/Periodic Sync e Background Fetch não suportados; Web Push 16.4 só em PWA instalado; Wake Lock 18.4 para PWA instalado; cota de armazenamento desde o 17; "Only a push message can open an installed PWA" [S50].

## Lacunas que só aparelho real resolve

Máquina de desenvolvimento é Windows, sem Mac e sem iPhone garantido. **Inferência:** no Android dá para depurar o Chrome remoto pelo cabo; o Web Inspector do Safari fica no menu Develop do Safari do Mac [S33], então depurar o iPhone sem Mac é limitado. Alguém precisa de um iPhone (ideal: um com iOS 26/27 e outro mais antigo da frota) e de um Android intermediário com economia de bateria do fabricante ativa.

| # | Lacuna | O que testar | Severidade |
|---|---|---|---|
| 1 | Android: `watchPosition` com tela bloqueada e app em segundo plano | Quanto dura, se retoma ao voltar, efeito da otimização de bateria (Samsung, Xiaomi, Motorola) | Alta |
| 2 | iPhone: prompt de geolocalização e de câmera a cada abertura do web app da Tela de Início (iOS 26/27) | Abrir/fechar o app, trocar de rota/hash, bloquear a tela com stream ativo (relato de 22/05/2026) [S13] | Alta |
| 3 | Android: persistência de permissão de câmera e localização no WebAPK; reset por inatividade de permissões em PWA instalado | Esperar semanas sem abrir; conferir Safety Check | Média |
| 4 | Foto: resolução real de `takePhoto()` versus quadro do stream; EXIF de `<input capture>`; orientação | Comparar bytes/pixels em Android e iPhone | Média |
| 5 | iPhone: limite de canvas/memória e queda da página durante captura em modelo antigo | Fluxo de 30 a 40 fotos seguidas (como no relato [S14]) | Média |
| 6 | Despejo: regra de 7 dias hoje no iOS 26/27 para web app da Tela de Início e com "Open as Web App" desligado | Deixar o app sem uso por mais de 7 dias com fila em IndexedDB | Alta |
| 7 | `persist()` concedido ou negado no Android instalado e no iPhone da Tela de Início | Ler o retorno em aparelhos reais | Média |
| 8 | Service worker: tempo de vida em `sync` no Android para upload grande; comportamento em segundo plano no iPhone | Enviar 20 fotos, fechar o app, medir | Alta |
| 9 | Tempo até o PWA instalado pegar versão nova (iPhone e WebAPK) | Publicar versão, medir | Média |
| 10 | Backup e restauração: IndexedDB e chave WebCrypto voltam em aparelho novo? | Restaurar backup do iCloud/Google | Média |
| 11 | Atestado de passkey de plataforma (Chrome Android, Safari): `none` ou algo útil | Registrar com `attestation: "direct"` e inspecionar | Baixa |
| 12 | Push em fabricantes agressivos de bateria e com Focus ligado no iPhone | Disparar push com app fechado | Média |
| 13 | TWA: delegação de localização e se permite algo além do Chrome | Gerar com Bubblewrap e testar | Baixa |

## O que o PWA não consegue entregar do escopo da v2

| Item do escopo | O que acontece | Severidade | Mitigação possível (sem decidir por vocês) |
|---|---|---|---|
| Rastro contínuo em segundo plano | Impossível em iPhone e Android: posição só chega com o app visível (spec do W3C e comportamento do Chromium/WebKit) [S1][S2][S3] | Alta, se o requisito for "rota do dia" | Registrar pontos por evento (início de Jornada, chegada, foto de fachada, saída, fim) com `accuracy`; Wake Lock durante a visita; lembrete por push para reabrir o app; prova de presença por QR no PDV. Rastro contínuo de verdade exige app nativo (ver pesquisa nativa) |
| ID de hardware do Aparelho | Não existe no navegador; o melhor é chave por instalação que some com a limpeza de dados [S22][S43] | Alta para "um Aparelho por usuário" rígido; Média se a regra aceitar Liberação do Admin | Chave WebCrypto não exportável + registro no servidor + Liberação do Admin (seção 7); sinais auxiliares; passkey para login |
| Detecção de GPS falso | Sem flag, sem atestado; só heurística [S8][S45] | Alta | Heurísticas no servidor (seção 1.3), cruzar com foto de fachada ao vivo, QR no PDV, auditoria por amostragem, tratar como "suspeita" e não como bloqueio automático |
| Foto garantidamente ao vivo | `capture` é só dica [S16]; o navegador não atesta a câmera | Média a Alta | Só `getUserMedia` + canvas, sem `<input type=file>`; marca d'água nos pixels; metadados assinados pela chave; hash/perceptual hash no servidor para fotos repetidas; auditoria por amostragem |
| Sincronização com o app fechado | iPhone: nenhuma (sem Background Sync nem Periodic nem push silencioso) [S25][S37]; Android: só com Background Sync, e sem garantia de tempo | Alta no iPhone; Média no Android | Fila local em IndexedDB com reenvio ao abrir/`online`/`visibilitychange`; fotos reduzidas; "Fim de jornada" que mostra e exige o que está pendente; `persist()`; Background Sync no Chromium como bônus |
| Atestado de integridade (root, emulador) | Não existe para web (WEI abandonado) [S45] | Média | Auditoria e heurística; aceitar o risco ou usar app nativo para os casos sensíveis |
| Armazenamento garantido para fotos não enviadas | Despejo tudo-ou-nada, regra de 7 dias no Safari fora da Tela de Início [S21][S22] | Média a Alta | `persist()`; instalar o PWA (obrigar o modo standalone no iPhone); limitar o tamanho da fila; avisar quantos itens não foram enviados; exigir sincronização antes de fechar a Jornada |
| Instalação automática no iPhone | Sem `beforeinstallprompt`; manual [S50][S32] | Baixa | Tutorial dentro do app, detecção de modo standalone, orientação por Admin |

## Fontes

Classificação: **P** = primária (especificação, documentação oficial do fornecedor, notas de versão, tracker do projeto); **S** = secundária (comunidade, tabela de terceiros); **B** = resultado de busca que não li na íntegra. O que depende de B ou S está sinalizado no texto como **Não verificado** ou "baixa confiança".

Observação: as páginas foram lidas por uma ferramenta que as resume; as citações entre aspas foram devolvidas por ela a partir do texto da página. Falhas: o caniuse de `background-fetch` e a página de Background Fetch do developer.chrome.com não carregaram (404/sem dados); `docs.pwabuilder.com`, a página de limitações do Mendix e a doc "Supporting passkeys" da Apple vieram vazias.

| Id | Fonte | URL | Tipo |
|---|---|---|---|
| S1 | W3C Geolocation API (Candidate Recommendation Draft de 18/11/2026) | https://www.w3.org/TR/geolocation/ | P |
| S2 | Chromium, teste `watchPosition-page-visibility.html` | https://chromium.googlesource.com/chromium/src.git/+/69.0.3457.2/third_party/WebKit/LayoutTests/geolocation-api/watchPosition-page-visibility.html | P |
| S3 | WebKit bug 193946 (background geolocation, RESOLVED LATER em 04/11/2025) | https://bugs.webkit.org/show_bug.cgi?id=193946 | P |
| S4 | Mozilla bug 1653549 (não enviar posição com documento oculto, alinhado a Chrome e Safari) | https://bugzilla.mozilla.org/show_bug.cgi?id=1653549 | P |
| S5 | MDN, Screen Wake Lock API | https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API | P |
| S6 | Notas de versão do Safari 18.4 (31/03/2025) | https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes.md | P |
| S7 | caniuse, Screen Wake Lock | https://caniuse.com/wake-lock | P |
| S8 | MDN, `GeolocationCoordinates` | https://developer.mozilla.org/en-US/docs/Web/API/GeolocationCoordinates | P |
| S8b | MDN, Geolocation API | https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API | P |
| S9 | Android, `Location` (`isMock`, relógio) | https://developer.android.com/reference/android/location/Location#isMock() | P |
| S10 | WebKit bug 275479 (permissão de geolocalização de 24 h; duplicata de 293089) | https://bugs.webkit.org/show_bug.cgi?id=275479 | P |
| S12 | WebKit bug 215884 (prompts recorrentes de getUserMedia em standalone) | https://bugs.webkit.org/show_bug.cgi?id=215884 | P |
| S13 | WebKit bug 280394 (persistir permissão de getUserMedia) | https://bugs.webkit.org/show_bug.cgi?id=280394 | P |
| S14 | Fórum de desenvolvedores Apple, prompts repetidos de câmera | https://developer.apple.com/forums/thread/788518 | S |
| S15 | MDN, atributo `capture` | https://developer.mozilla.org/en-US/docs/Web/HTML/Attributes/capture | P |
| S16 | W3C HTML Media Capture | https://w3c.github.io/html-media-capture/ | P |
| S17 | MDN, `getUserMedia` | https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia | P |
| S18 | Chrome, one-time permissions (Chrome 116, desktop) | https://developer.chrome.com/blog/one-time-permissions | P |
| S19 | Google, revogação automática de notificação (10/10/2025) | https://blog.google/chromium/automatic-notification-permission/?hl=en | P |
| S20 | WebKit, Updates to Storage Policy (10/08/2023) | https://webkit.org/blog/14403/updates-to-storage-policy/ | P |
| S21 | WebKit, Full Third-Party Cookie Blocking and More (ITP, cap de 7 dias) | https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/ | P |
| S22 | MDN, Storage quotas and eviction criteria | https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria | P |
| S23 | web.dev, Persistent storage | https://web.dev/articles/persistent-storage | P |
| S24 | MDN, Background Synchronization API | https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API | P |
| S25 | caniuse, Background Sync | https://caniuse.com/background-sync | P |
| S26 | Workbox, background sync | https://developer.chrome.com/docs/workbox/modules/workbox-background-sync | P |
| S27 | Chrome, Periodic Background Sync (condições) | https://developer.chrome.com/docs/capabilities/periodic-background-sync | P |
| S27b | web.dev, Periodic Background Sync (suporte por navegador) | https://web.dev/articles/web-apps/periodic-background-sync.md.txt | P |
| S29 | MDN, Background Fetch API | https://developer.mozilla.org/en-US/docs/Web/API/Background_Fetch_API | P |
| S30 | web.dev, critérios de instalação | https://web.dev/articles/install-criteria | P |
| S31 | MDN, `beforeinstallprompt` | https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt_event | P |
| S32 | MDN, Installing PWAs | https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing | P |
| S33 | WebKit, Features in Safari 26.0 | https://webkit.org/blog/17333/webkit-features-in-safari-26-0/ | P |
| S34 | web.dev, ciclo de vida do service worker | https://web.dev/articles/service-worker-lifecycle | P |
| S35 | Chromium, Android Web App Architectures (WebAPK e TWA) | https://chromium.googlesource.com/chromium/src/+/main/components/webapps/docs/android_architecture.md | P |
| S36 | WebKit, Web Push for Web Apps on iOS and iPadOS | https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ | P |
| S37 | WebKit, Meet Declarative Web Push | https://webkit.org/blog/16535/meet-declarative-web-push/ | P |
| S38 | Google, Device Bound Session Credentials (09/04/2026) | https://blog.google/security/protecting-cookies-with-device-bound-session-credentials/ | P |
| S39 | W3C WebAuthn Level 3 (Recommendation de 25/08/2026) | https://www.w3.org/TR/webauthn-3/ | P |
| S40 | Google, suporte a passkeys no Android e Chrome | https://developers.google.com/identity/passkeys/supported-environments | P |
| S41 | Apple, segurança de passkeys | https://support.apple.com/en-us/102195 | P |
| S42 | MDN, Attestation and Assertion | https://developer.mozilla.org/en-US/docs/Web/API/Web_Authentication_API/Attestation_and_Assertion | P |
| S43 | MDN, `SubtleCrypto.generateKey` | https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/generateKey | P |
| S44 | MDN, `Sec-CH-UA-Model` | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Sec-CH-UA-Model | P |
| S45 | blink-dev, abandono do Web Environment Integrity (02/11/2023) | https://mid.mail-archive.com/blink-dev@chromium.org/msg08253.html | P |
| S46 | Apple, App Review Guidelines (4.2, 4.7, 2.5.6) | https://developer.apple.com/app-store/review/guidelines/ | P |
| S47 | Bubblewrap CLI | https://github.com/GoogleChromeLabs/bubblewrap/tree/main/packages/cli | P |
| S48 | web.dev, estudo de caso MishiPay | https://web.dev/case-studies/mishipay.md.txt | P |
| S49 | Oracle Visual Builder, diretrizes de PWA (limitações no iOS) | https://docs.oracle.com/en/cloud/paas/visual-builder/visualbuilder-building-applications/guidelines-using-pwa-support.html | S |
| S50 | Maximiliano Firtman, iOS PWA Compatibility (atualizada em 13/10/2026) | https://firt.dev/notes/pwa-ios/ | S |
| S51 | WebKit bug 271002 (limite de canvas no iOS para 8192x8192) | https://bugs.webkit.org/show_bug.cgi?id=271002 | P |
| S52 | MDN, `HTMLCanvasElement.toBlob` | https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob | P |
| S53 | Notas de versão do Safari 27 (14/09/2026) | https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes.md | P |
| S54 | Blog do WebKit (lista de posts: Safari 27.1, 27.2, 27.3 beta) | https://webkit.org/blog/ | P |
| S55 | MDN, `ImageCapture.takePhoto()` | https://developer.mozilla.org/en-US/docs/Web/API/ImageCapture/takePhoto | P |
| S56 | Chrome, visão geral de Trusted Web Activity | https://developer.chrome.com/docs/android/trusted-web-activity/overview | P |
