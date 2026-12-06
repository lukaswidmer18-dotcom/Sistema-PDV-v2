# Capacidades nativas do app (Android e iPhone): Capacitor × React Native/Expo

Pesquisa do ticket 01 (`.scratch/v2/issues/01-capacidades-nativas-do-app.md`), feita em 06/12/2026.
Só levanta fatos: **não recomenda stack**. A decisão é do ticket seguinte, com o dono do produto.

Legenda usada ao longo do texto:

- **[F]** fato verificado em fonte primária (doc oficial, código-fonte, registro npm, repositório do plugin), com a fonte na seção 9.
- **[I]** inferência minha a partir de fatos; não está escrito em nenhuma fonte.
- **[L]** lacuna: não achei fonte, ou a fonte não responde.

"Issues abertas" abaixo contam issues e PRs abertos que a API do GitHub devolve em `open_issues_count`, exceto quando eu listo issues específicas.

## 1. Versões atuais e requisitos de base

| Item | Capacitor | React Native / Expo |
|---|---|---|
| Versão atual [F] | Capacitor **9.1.0** (04/12/2026); 9.0.0 saiu em 30/11/2026 | Expo **SDK 58** (npm `latest` 58.1.1 em 02/12/2026; post de lançamento datado de 15/10/2026), com **React Native 0.88.1** e **React 19.3.0** |
| Ritmo de majors [F] | v6 abr/2024, v7 jan/2025, v8 dez/2025, v9 nov/2026 (cerca de uma major por ano) | RN: uma versão a cada ~2 meses (0.84 fev, 0.85 abr, 0.86 jun, 0.87 ago, 0.88 out/2026). Expo SDK: 55 fev, 56 mai, 57 jun, 58 set/out de 2026 |
| iPhone mínimo [F] | iOS **16.0** (v9); v8 era iOS 15.0 | iOS **16.4** (SDK 58) |
| Android mínimo [F] | **API 26** (Android 8.0) na v9; v8 era API 24 | **Android 7 (API 24)** no SDK 58 |
| Alvo Android [F] | `compileSdk`/`targetSdk` **37** (Android 17) | `compileSdk` 37, `targetSdk` **36** |
| Ferramentas [F] | Node ≥ 24, **Xcode ≥ 27.0**, Android Studio 2026.1.4, AGP 9.4.1, Gradle 9.8.2 | Node ≥ 22.13, Xcode ≥ 26.4 |
| Política de suporte [F] | v9 "Active"; **v8 em "Maintenance" até 30/05/2027** (só correções críticas), suporte estendido até 30/11/2027; v7 já em "End of Support" | Não achei janela de suporte escrita para SDKs antigos [L]. Observado no npm: SDKs 54 a 56 receberam patch em 21/10/2026; SDK 52 e 53 tiveram o último patch em jan/fev de 2026 |
| Modelo [F] | Runtime nativo para **app web** rodando em WebView (React + Vite do jeito que está) | React Native: interface nativa, JavaScript sem DOM. Expo é o conjunto de módulos e ferramentas por cima |
| Teste rápido no aparelho | Não achei equivalente do Expo Go; o app nativo é compilado a cada mudança de plugin nativo [L/I] | Expo Go **não** serve para localização em segundo plano (Android e iPhone) nem para `react-native-image-marker`: exigem *development build* [F]; plugins de configuração como `useSQLCipher` também pedem build nativo [I] |
| Build de iPhone sem Mac [F] | Doc diz "para compilar apps iOS você precisa de macOS". Nuvem de build oficial (Ionic Appflow) está em desligamento (fim anunciado para 31/12/2027, fonte secundária); há serviços de terceiros | Doc do Expo: "builds de iOS rodam em runners macOS hospedados na nuvem do Expo" (o serviço é pago acima de um limite grátis; ver seção 9) |

Notas:

- O Play exige **targetSdk 36** para apps novos e atualizações desde 31/08/2026 (prorrogável até 01/11/2026) [F]. Capacitor 9 já mira 37; Expo 58 mira 36 [F]. O alvo 37 aciona a regra do "botão de localização" do Play (seção 5.1).
- Capacitor 9 exige Xcode 27, Expo 58 aceita Xcode ≥ 26.4 [F]. Não verifiquei se o Xcode 27 já está disponível para o Mac de quem for compilar [L].

## 2. Localização simulada (GPS falso)

### 2.1 O que o sistema operacional expõe

**Android [F]**

- `Location.isMock()` (API 31+) devolve `true` se a localização está marcada como simulada. `isFromMockProvider()` foi **depreciado na API 31** em favor do `isMock()`. A doc diz que apps podem submeter localizações "mock" pelo `LocationManager` e que `isMock()` as identifica.
- A própria doc do Android pondera: "o usuário pode ter um bom motivo para simular a localização", e apps devem rejeitar mock "só quando for essencial" ao caso de uso.
- Não achei fonte sobre taxa de contorno no Android (root, módulos que mexem no sistema) [L]. Um fornecedor de plugin afirma que "nenhuma flag isolada é confiável" (seção 2.3), mas é afirmação de marketing, sem medição.

**iPhone [F]**

- iOS 15+: `CLLocation.sourceInformation` (`CLLocationSourceInformation`) traz duas flags:
  - `isSimulatedBySoftware`: "o sistema gerou a localização por simulação de software no aparelho". A doc exemplifica com arquivos GPX carregados pelo depurador do Xcode.
  - `isProducedByAccessory`: a localização veio de acessório externo (dongle GPS "Made for iPhone", CarPlay).
- A Apple diz que o app pode rejeitar localizações com a flag ligada quando o desenvolvedor não está depurando, e recomenda usar a propriedade quando "conhecer a localização verdadeira é crítico".
- **Limite reconhecido pela Apple [F]:** no fórum de desenvolvedores, uma pessoa relata que `isSimulatedBySoftware` nunca sinalizou localização falsificada com a ferramenta iTools AnyTo em aparelho real (ago/2025). A resposta de um engenheiro da Apple (DTS) foi que **não é possível saber como cada ferramenta contorna o Core Location**, então não se deve esperar que o sinal pegue todas, e pediu um Feedback Report. Em jun/2026 outro engenheiro voltou ao tópico pedindo um pedido de melhoria. Sem correção nem método alternativo recomendado.
- Não existe API pública para ler se o Modo Desenvolvedor do iPhone está ligado (README do plugin da Capgo) [F].
- Conclusão factual: no iPhone o sinal oficial existe, mas a própria Apple diz que não cobre todas as ferramentas. Detecção por outras vias (heurística de movimento impossível, correlação com acelerômetro) é por conta do app.

### 2.2 Capacitor

| Opção | Android | iPhone | Maturidade |
|---|---|---|---|
| `@capacitor/geolocation` 9.0.0 (oficial, 01/12/2026) | **Não expõe** flag de simulação: o `Position` tem só `coords` e `timestamp` [F] | idem | Mantido; 1,0 M downloads/semana; 7 issues abertas, algumas de bugs de entrega de localização (#91, #100) |
| `@capacitor-community/background-geolocation` 1.3.2 (24/11/2026) | campo `simulated` = `location.isFromMockProvider()` [F, código] | `simulated` = `sourceInformation.isSimulatedBySoftware` [F, código] | MIT, 250 estrelas, 143 mil downloads/semana |
| `@capgo/background-geolocation` 9.0.1 (02/12/2026) | campo `simulated` (desde 7.0.0) [F] | idem | MPL-2.0, criado em 07/2025, 67 mil downloads/semana |
| `@transistorsoft/capacitor-background-geolocation` 9.8.1 (25/11/2026) | campo `mock` ("gerado por app de Fake Location ou simulador") [F, tipagem do repo RN irmão] | O tipo não diz a plataforma [L] | Pago (seção 5.3) |
| `@capgo/capacitor-mock-location-detector` 9.0.0 (01/12/2026) | camadas: flag do sistema, opções de desenvolvedor, apps de mock conhecidos, ADB ligado, provedores mock concedidos, anomalia de movimento, simulador [F, README] | flag do sistema, apps de mock conhecidos (por esquema de URL), anomalia de movimento, correlação com acelerômetro, simulador [F, README] | Criado em 25/06/2026, **status "beta"** no README, 31 mil downloads/semana, um único fornecedor (Capgo) |

Nenhum plugin Capacitor que li expõe `isProducedByAccessory` [F, código e READMEs]. Os plugins `capacitor-mock-location-checker` (0.3.1, ~100 downloads/semana) e `@dewakoding/capacitor-mock-location` (~24/semana) são marginais.

### 2.3 React Native / Expo

- `expo-location` 58.0.24 (02/12/2026): `LocationObject.mocked` [F, doc e código].
  - Android: `location.isMock` se API ≥ 31, senão `isFromMockProvider`.
  - iPhone: `sourceInformation?.isSimulatedBySoftware ?? false`.
  - `isProducedByAccessory` **não** é exposto [F, código].
- `react-native-background-geolocation` 5.9.1 (Transistorsoft): mesmo campo `mock` do item acima.
- Bibliotecas de GPS da comunidade estão paradas: `react-native-geolocation-service` (último release 23/09/2022) e `@react-native-community/geolocation` (01/09/2024) [F, npm].
- `react-native-turbo-mock-location-detector` 2.3.1 (último release 10/2023): parado [F, npm].
- Não achei equivalente maduro ao detector em camadas da Capgo para RN [L].

## 3. Câmera só ao vivo, com marca d'água

### 3.1 Capacitor

- `@capacitor/camera` 9.0.0 (30/11/2026). Desde a 8.1.0, `takePhoto()` (só câmera) e `chooseFromGallery()` (galeria) são métodos separados; `getPhoto`/`pickImages` ficaram depreciados e o antigo seletor "câmera ou galeria" saiu [F]. Chamar só `takePhoto()` não oferece galeria.
- **Como captura [F]:** o README diz que a API "lança uma Activity separada" para tirar a foto e manda tratar `appRestoredResult` caso o Android mate o app enquanto a câmera está aberta. No código Android (`ion-android-camera`, `IONCAMRCameraManager.takePhoto`) a captura é feita por **Intent de câmera** (`launcher.launch(intent)`). Ou seja, a interface é da câmera do fabricante [I], e o app não controla a tela de captura.
- **Marca d'água:** o plugin não tem opção de texto/overlay em `TakePhotoOptions` [F]. Tem `includeMetadata` para **ler** EXIF; não há opção para **gravar** EXIF/GPS. Gravar data/hora/GPS na imagem exigiria desenhar em `canvas` no WebView (ou código nativo próprio) depois da captura [I].
- **Issues abertas relevantes (repo `ionic-team/capacitor-camera`, 34 abertas, 06/12/2026):** #70 e #59 (`targetWidth/targetHeight` e `quality` ignorados em `takePhoto` no Android; #59 cita travamento de segundos na thread principal após fechar a câmera), #88 (`editable: 'in-app'` reduz a imagem ao tamanho da tela), #73 (botão fechar da câmera não funciona no Android), #53 (`appRestoredResult` não é chamado).
- **Alternativas com câmera dentro do app (preview atrás do WebView, interface em HTML):**
  - `@capgo/camera-preview` 8.15.8 (06/12/2026, MPL-2.0): `withExifLocation: true` grava GPS no EXIF pelo lado nativo [F, README]. README diz compatível com Capacitor 7+; `peerDependencies` pede `>=8.0.0` [F]; compatibilidade verificada com Capacitor 9: não [L].
  - `@capacitor-community/camera-preview` 8.0.2 (25/09/2026, MIT, mira Capacitor 8, 95 issues abertas).
  - `capacitor-camera-view` 3.1.0 (26/11/2026, Apache-2.0, ~800 downloads/semana, exige iOS 16+).
  - Nenhum README tem marca d'água gravada nos pixels [F, busca por "watermark"/"overlay"; só o Capgo menciona overlay em HTML, que **não** entra na foto].
- Não achei plugin Capacitor que grave texto na imagem; buscas no npm por "capacitor watermark" não retornam um [L].

### 3.2 React Native / Expo

- `expo-camera` 58.0.14 (28/10/2026; 5,2 M downloads/semana): `CameraView` é câmera **dentro do app**; não há tela de galeria nesse componente [I, pelo desenho do componente].
- `takePictureAsync({ quality, exif, additionalExif, ... })`: `additionalExif` grava tags EXIF nas duas plataformas, incluindo `GPSLatitude`/`GPSLongitude` em graus decimais, com conversão e hemisfério feitos no nativo. Só tags reconhecidas pelo `ExifInterface` (Android) e pelo ImageIO (iPhone) entram no arquivo [F, tipos do pacote].
- **Marca d'água nos pixels** (nenhuma dessas faz parte do Expo SDK):
  - `react-native-image-marker` 2.1.1 (20/08/2026, MIT): camadas de texto e imagem, exporta no iOS/Android/Web. Exige development build. O README cita CI até Expo SDK 57 / RN 0.86; SDK 58 ainda não aparece na lista [F].
  - `react-native-view-shot` 6.4.0 (28/11/2026): captura uma `View` (foto + texto por cima) como imagem [F, npm]. Uso para marca d'água é inferência minha [I].
  - `@shopify/react-native-skia`: ativo (último push 03/12/2026), permite desenhar imagem + texto e exportar [F, repo]; uso para marca d'água é [I].
  - `expo-image-manipulator` 58.0.16: não verifiquei se desenha texto [L].
- `react-native-vision-camera` 5.2.5 (25/11/2026; 1,1 M downloads/semana; 148 issues abertas): alternativa mais baixa-nível de câmera [F, npm/GitHub]. Não aprofundei.
- Issue aberta de `expo-camera` no Android: #54235 (prévia da câmera não escala, resto da tela fica preto, 25/11/2026) [F].

### 3.3 Comum às duas

- Nada impede, no nível do app, que um aparelho com root ou câmera virtual injete uma imagem [I]. Isso é tema do ticket de antifraude (10); aqui só registro que nenhuma das duas stacks entrega "foto comprovadamente ao vivo" pronta.
- No Android, a EXIF grava data/hora do aparelho, que o usuário pode alterar [I].

## 4. Banco local (SQLite) e fotos até sincronizar

### 4.1 Capacitor

- **Armazenamento web não é confiável [F].** O guia de armazenamento do Capacitor diz que `localStorage` e IndexedDB (no iOS) podem ser reclamados pelo sistema quando falta espaço, e que o app deve tratar esses dados como transitórios. A v1 guardava a fila offline em IndexedDB [F, diagnóstico da v1]. O guia indica SQLite como a opção mais difundida.
- `@capacitor-community/sqlite`:
  - Última versão no npm: **8.1.1 (06/08/2026)**, para Capacitor 8. A branch `master` recebeu **"feat!: update to Capacitor 9" (#722) em 06/12/2026, ainda sem release no npm** [F, commits e npm].
  - Mantenedor listado: Robin Genz (Capawesome) [F, README]. 670 estrelas, 276 mil downloads/semana, MIT, 18 issues abertas.
  - SQLCipher nativo (Android/iPhone) para criptografar o banco; no web, banco criptografado **não** funciona [F, README]. O plugin usa SQLCipher **mesmo para banco sem criptografia**, o que pode exigir declaração de conformidade de exportação de criptografia nos EUA [F, README].
  - O README recomenda `allowBackup="false"` no Android (o Auto Backup poderia restaurar um banco antigo) e há opção `iosExcludeFromBackup` entrando na `master` (#723) [F].
  - Issues abertas relevantes: #721 (ANR na abertura no Android: chaves de criptografia inicializadas na thread principal, 02/12/2026), #702 (a chave de criptografia no Keychain do iPhone usa acessibilidade padrão `WhenUnlocked`; pedido para `AfterFirstUnlockThisDeviceOnly`, 20/11/2026), #602 (leitura nativa de 15 MB cerca de 10x mais lenta que no web, reportado por usuário), #598 (usar threads separadas no Android).
- Fotos: `@capacitor/filesystem` 9.0.0 (2,6 M downloads/semana, oficial) para gravar arquivos no diretório de dados do app; o banco guarda só o caminho [I, padrão usual]. `@capacitor/preferences` 9.0.2 serve para chaves pequenas [F].
- A equipe do Capacitor menciona uma solução SQLite "enterprise" paga, com criptografia e gestão de chaves [F, guia]. Não levantei preço.

### 4.2 React Native / Expo

- `expo-sqlite` 58.0.18 (17/11/2026; 3,6 M downloads/semana), parte do SDK. API assíncrona e síncrona, *prepared statements*, WAL [F, doc]. Config plugin com `useSQLCipher` e `enableFTS` [F]. No SDK 58 o suporte a libSQL foi **removido** (mudança incompatível) [F, changelog].
- Issues abertas recentes: #53163 (fechar o banco ficou quadrático desde 58.0.9; travou o app no iPhone por watchdog durante reinício por OTA, 07/11/2026), #53299 (statement sem linhas executa duas vezes ao iterar o resultado, 10/11/2026), #51975 (SQLCipher no Android usa OpenSSL 3.3.2 sem suporte; pedido para 3.5 LTS, 21/10/2026) [F].
- Alternativas: `@op-engineering/op-sqlite` 19.0.7 (03/12/2026, 724 mil downloads/semana), `react-native-nitro-sqlite` 10.5.1 (05/12/2026, 15 mil/semana) [F, npm]. Não aprofundei.
- Fotos: `expo-file-system` 58.0.16 (18,6 M downloads/semana). No SDK 58, `File.write()` virou assíncrono (mudança incompatível) [F, changelog].
- `expo-secure-store` configura sozinho o Auto Backup do Android para não restaurar dados que não consegue decifrar [F, doc].

### 4.3 Comum às duas

- Nenhuma fonte compara desempenho de SQLite entre as duas stacks [L]. Só há issues de usuários (acima).
- Volume de fotos por Jornada e tamanho em disco: sem número oficial [L]; depende do tamanho de cada foto e do Checklist.
- Se a chave do banco ficar no Keychain do iPhone, a acessibilidade precisa permitir leitura com o aparelho bloqueado (a localização em segundo plano grava com o telefone bloqueado) [I]; ver issue #702 acima.

## 5. Localização em segundo plano só durante a Jornada

### 5.1 Regras de plataforma e de loja

**Android (documentação do Android) [F]**

- Serviço em primeiro plano (FGS) do tipo `location` exige a permissão `FOREGROUND_SERVICE_LOCATION` (Android 14+) e uma permissão de localização concedida em tempo de execução, e **não pode ser criado com o app em segundo plano**, a menos que o app tenha `ACCESS_BACKGROUND_LOCATION`.
- A doc diz que, se o FGS de localização for iniciado enquanto há uma Activity visível, ele acessa a localização com a permissão "enquanto em uso". Iniciar a Jornada por um botão na tela é exatamente esse caso [I].
- Android 13+ exige a permissão `POST_NOTIFICATIONS` para mostrar a notificação do serviço (README dos plugins).
- Nas páginas de mudanças de comportamento do Android 17 (`behavior-changes-17` e `behavior-changes-all`) não achei item sobre FGS de localização (busca por palavra-chave, não leitura integral) [F/L]; a novidade de localização é o botão de localização (abaixo).

**Google Play [F]**

- **FGS (alvo Android 14+):** declarar o tipo no manifesto **e no Play Console**, com descrição, impacto se o sistema adiar ou interromper e **vídeo** do fluxo. Critérios da política: recurso útil ao núcleo do app; iniciado pelo usuário ou perceptível; **pode ser parado pelo usuário**; não pode ser adiado pelo sistema sem prejuízo; roda só o tempo necessário. A lista pronta de casos de uso para `location` cita "compartilhar localização iniciado pelo usuário", "navegação" e "geofencing"; casos fora da lista podem ser digitados à mão.
- **Localização em segundo plano (`ACCESS_BACKGROUND_LOCATION`):** só com aprovação pelo Formulário de Declaração de Permissões (vídeo de até ~30 s, divulgação proeminente, política de privacidade). O Play diz que FGS cujo uso "equivale" a localização em segundo plano fica sujeito aos mesmos requisitos. Localização em primeiro plano é a abordagem preferida.
- **Nova política de escopo mínimo (anunciada 15/04/2026):** todo app que pede `ACCESS_FINE_LOCATION` precisa de **declaração no Play Console** com justificativa técnica de por que o botão de localização ou a localização aproximada não bastam. Declaração disponível em **dez/2026**; **conformidade obrigatória a partir de 27/01/2027** (extensão de 60 dias disponível). Para apps que miram Android 17+, o botão de localização é obrigatório quando a localização precisa é só momentânea; esse botão "não cobre localização em segundo plano" [F]. Vale para apps novos e existentes.
- **Não achei [L]:** nenhuma fonte do Google diz se rastreamento de Jornada exigido pelo empregador cabe como caso aprovado de FGS de localização ou de localização em segundo plano. Sem precedente achado. Também não achei exemplos de apps de trade marketing aprovados.
- Resposta a "Play Store ou APK direto" está pendente no mapa (ticket de entrega); a política acima só vale se houver Play.

**iPhone (documentação da Apple) [F]**

- Precisa do modo de segundo plano `location` (`UIBackgroundModes`) no `Info.plist`. Com `allowsBackgroundLocationUpdates = true` e as atualizações **iniciadas com o app em primeiro plano**, o Core Location mantém o app rodando e as atualizações continuam em segundo plano, **mesmo com a autorização "Ao usar o app"**; o sistema mostra o indicador azul (barra ou pílula) quando necessário. A doc diz que `showsBackgroundLocationIndicator` só importa para quem tem autorização "Sempre"; com "Ao usar o app" o indicador aparece sempre.
- Fluxo novo: `CLBackgroundActivitySession` e `CLServiceSession` (a doc os descreve; não verifiquei se os plugins já os usam [L]).
- Se o sistema encerrar o app, ele só volta com serviços como `startMonitoringSignificantLocationChanges` (notificação ao mover ~500 m, no máximo uma a cada ~5 minutos) ou monitoramento de regiões. A doc que li não diz que autorização exige isso [L].
- **Encerramento manual pelo usuário (deslizar o app):** o Expo documenta que a localização em segundo plano para; no Android o app encerrado "não reinicia automaticamente" por evento de localização, no iPhone o sistema pode reiniciar por evento de geofence [F, doc do `expo-location`].
- **App Store (diretrizes, atualizadas em 16/10/2026) [F]:** 2.5.4 (serviços em segundo plano só para a finalidade prevista: VoIP, áudio, **localização**, conclusão de tarefa, notificações locais); 5.1.5 (usar localização só quando diretamente relevante, **avisar e obter consentimento**, explicar a finalidade no app).
- Não achei [L]: critério objetivo da revisão da Apple para rastreamento de funcionário durante o expediente.

**Qualquer plataforma Android: fabricantes [F, fonte comunitária]:** o site dontkillmyapp.com classifica Huawei, Xiaomi, OnePlus e Samsung entre os que mais matam apps em segundo plano. Sem dado por modelo [L]; é risco real para promotores com celulares variados [I].

### 5.2 Capacitor

| Opção | O que faz | Observações |
|---|---|---|
| `@capacitor/geolocation` 9.0.0 | Só primeiro plano (`watchPosition`). O README diz que o plugin "não suporta localização em segundo plano diretamente" [F] | Android: opções `interval` e `minimumUpdateInterval` |
| `@capacitor-community/background-geolocation` 1.3.2 | `addWatcher` com `backgroundMessage`: no Android mostra notificação e roda FGS tipo `location`; no iPhone usa `allowsBackgroundLocationUpdates`, `showsBackgroundLocationIndicator`, `pausesLocationUpdatesAutomatically = false` e, no modo segundo plano, **pede autorização "Sempre"** (e tenta escalar de "Ao usar" para "Sempre"); só pede "Ao usar" no modo primeiro plano [F, código]. Ou seja, não usa o caminho "Ao usar + segundo plano" que a doc da Apple descreve | Manifesto do plugin declara `ACCESS_COARSE/FINE_LOCATION`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS`; **não** declara `ACCESS_BACKGROUND_LOCATION` [F]. Tabela do README lista compatibilidade até Capacitor 7; `devDependencies` na Capacitor 8; Capacitor 9: não verificado [L]. Issues abertas antigas: #135 (notificação não persiste), #126 (sem localização após uma hora), #117 (localização em segundo plano cancelada), #127 (otimização de bateria), #141 (permissão de notificação) |
| `@capgo/background-geolocation` 9.0.1 | Fork do plugin da comunidade: FGS com notificação no Android, Core Location no iPhone, geofencing nativo, **envio nativo de localizações por HTTP** com o WebView suspenso, `simulated` [F, README] | Sem licença paga (MPL-2.0). Só a major mais recente é mantida. `ACCESS_BACKGROUND_LOCATION` só se o app optar. Compatível com Capacitor 9 [F]. Um fornecedor; o texto diz que usa IA na manutenção [F] |
| `@transistorsoft/capacitor-background-geolocation` 9.8.1 | Detecção de movimento (acelerômetro etc.), persiste localizações em **SQLite nativo** e sincroniza sozinho (`autoSync`), modo *headless* no Android, `stopOnTerminate`/`startOnBoot` [F, tipagem do repo RN irmão e README] | **Licença obrigatória em builds de RELEASE em iOS e Android** (debug é grátis; teste de 30 dias): tabela de preços lida em 06/12/2026: **Starter US$ 399** (1 app, perpétua, 1 ano de atualizações), Venture US$ 599, Pro US$ 749, Studio US$ 999. `peerDependencies` pede Capacitor `^8.0.0`; Capacitor 9: não verificado [L]. Chave da v8 não vale para a v9 |
| `@capacitor/background-runner` 4.1.0 (oficial) | JavaScript fora do WebView, por tarefas agendadas; no iPhone usa `BGTaskScheduler` [F, README] | Tarefas agendadas, não fluxo contínuo [I] |

- Risco de arquitetura [I]: em app Capacitor, o JavaScript roda no WebView; se o app está em segundo plano ou a tela bloqueada, o WebView pode ser suspenso. O plugin da Capgo trata isso enviando por HTTP direto do nativo, e o Transistorsoft grava em SQLite nativo; para o plugin da comunidade não achei documentação do que acontece com o callback em JS [L]. Precisa de teste em aparelho real.

### 5.3 React Native / Expo

- `expo-location` 58.0.24 + `expo-task-manager` 58.0.15 (4,6 M e 3,3 M downloads/semana):
  - API clássica: `startLocationUpdatesAsync(task, { foregroundService: { notificationTitle, notificationBody, killServiceOnDestroy } })`. A doc manda pedir **permissão de primeiro plano e de segundo plano** para usar localização em segundo plano; no Android 11+ o pedido de segundo plano abre a tela de configurações; no iPhone, segundo plano significa autorização "Sempre" (`requestBackgroundPermissionsAsync`), e com "Permitir uma vez" o pedido posterior volta negado até o usuário mudar nos Ajustes [F, doc]. O plugin de configuração tem `isAndroidBackgroundLocationEnabled` (padrão `false`) e `isIosBackgroundLocationEnabled`.
  - Aviso da doc: ligar `FOREGROUND_SERVICE_LOCATION` ou `ACCESS_BACKGROUND_LOCATION` num build novo "exige enviar o app para revisão" do Play [F].
  - "A localização em segundo plano para se o usuário encerrar o app"; no Android o app encerrado não reinicia sozinho; no iPhone pode reiniciar por geofence [F].
  - **API nova `expo-location/next` (beta no SDK 58, "pode mudar entre SDKs") [F]:** `ensureBackgroundSessionStarted` roda como **FGS de localização com notificação**, **só pode ser iniciado com o app em primeiro plano**, precisa de `FOREGROUND_SERVICE` e `FOREGROUND_SERVICE_LOCATION`, e o exemplo da doc pede só permissão de primeiro plano e de notificação. A doc avisa que **no Android, em tarefas de segundo plano comuns, as posições chegam "só algumas vezes por hora"**; para fluxo contínuo é preciso a sessão em segundo plano. O exemplo da doc só cobre Android (`Platform.OS !== 'android'` retorna); no iPhone o fluxo segue o modo `location` e as tarefas.
  - Issue aberta: #52229, `expo-task-manager` no Android destrói e recria a instância *headless* do React a cada entrega de localização depois que o SO reinicia o app (reproduzido em build de release, 25/10/2026) [F].
  - Expo Go não suporta serviços em primeiro plano no Android nem localização em segundo plano no iPhone [F].
- `react-native-background-geolocation` 5.9.1 (Transistorsoft; 25/11/2026): mesmo SDK e mesmo modelo de licença do item Capacitor acima (README do repo lista Capacitor, RN, Expo, Flutter etc. com o mesmo preço por app) [F].
- Alternativas de comunidade em RN (`react-native-geolocation-service`, `@react-native-community/geolocation`) são só de primeiro plano e estão paradas (seção 2.3) [F].

## 6. Identificador estável do Aparelho (para o Vínculo, ticket 15)

Meta do ticket: sobrevive à reinstalação do app; muda quando o celular é formatado; funciona no Android e no iPhone.

### 6.1 O que o sistema dá

**Android [F]**

- `Settings.Secure.ANDROID_ID` (Android 8.0+): número de 64 bits, **único por combinação de chave de assinatura do app, usuário e aparelho**. A doc diz que o valor **pode mudar se houver restauração de fábrica ou se a chave de assinatura do APK mudar**. Reinstalar o app não está na lista de gatilhos (nota: apps instalados antes da atualização para o Android 8 mudam na reinstalação depois do OTA).
- Consequência [I]: ANDROID_ID cumpre a meta no Android **desde que a chave de assinatura permaneça a mesma**. Trocar a forma de distribuir (por exemplo, APK assinado com chave própria para a Play App Signing) mudaria o valor de todos os usuários. Perfis diferentes no mesmo aparelho têm valores diferentes.
- A documentação do Android recomenda ID de instalação do Firebase (FID) ou GUID próprio na maioria dos casos e diz que **persistir informação entre reinstalações não é recomendado**, porque o usuário pode querer "zerar" reinstalando. Ou seja, a meta do ticket vai contra a recomendação padrão do Android, mas ANDROID_ID continua disponível e documentado.

**iPhone [F]**

- `identifierForVendor`: igual para todos os apps do mesmo fornecedor no mesmo aparelho; **muda quando o usuário apaga todos os apps daquele fornecedor e reinstala algum**; também pode mudar em builds de teste do Xcode e distribuição ad hoc. Pode vir `nil` logo após reiniciar, antes do desbloqueio. A Apple manda "tratar com graça" as mudanças. Logo **não cumpre a meta sozinho** (reinstalar com o app sendo o único do fornecedor gera outro valor).
- **Keychain:** item gravado pelo app **costuma sobreviver à desinstalação**, mas a Apple diz que isso é **"detalhe de implementação"**, nunca documentado. Em fórum oficial, o engenheiro da Apple (DTS) escreveu que o iOS 10.3 beta chegou a apagar esses itens, que isso foi revertido por problemas de compatibilidade e que "não surpreenderia ninguém se o comportamento voltasse"; recomenda escrever o app para agir de forma razoável se o comportamento mudar. Em 2021 ele confirmou "comportamento esperado". Usuários relatam persistência até o iOS 17.5 (jun/2024). O Expo documenta o mesmo: no iPhone os dados do `SecureStore` **persistem após desinstalar** (mesmo bundle ID), "não garantido"; no Android **não** persistem.
- **Classe de acessibilidade importa:** itens `...ThisDeviceOnly` **não migram para outro aparelho** ao restaurar backup; itens `AfterFirstUnlock` (sem "ThisDeviceOnly") **migram para um novo aparelho em backup criptografado** [F, doc da Apple]. O guia de segurança da Apple diz que a versão "só neste aparelho" é protegida com a chave UID no backup e fica "inútil se restaurada em outro aparelho".
- [I] Se o iPhone for formatado e **restaurado de um backup do mesmo aparelho**, um item `ThisDeviceOnly` pode voltar (a Apple não diz nada explícito sobre esse caso) [L]; isso faria "formatar" não gerar identificador novo. Formatar **sem** restaurar apaga o Keychain [I; só fonte não-oficial].
- Em 02/2026 há relato em fórum de itens do Keychain sumindo após reabrir o app em alguns aparelhos com iOS 26 (a Apple pediu sysdiagnose; sem causa conhecida) [F]. Reforça a regra de não depender de persistência.
- **DeviceCheck (`DCDevice`) [F]:** gera um token de uso único do aparelho, que o **servidor** troca com a Apple por **2 bits por aparelho**, persistentes ("bits persistentes"); a Apple registra os bits e o desenvolvedor decide o significado e quando zerar. Exige App ID registrado. Não dá um identificador, só dois bits. A própria resposta do engenheiro da Apple indicava o DeviceCheck "para preservar dados". A doc que li não detalha se os bits sobrevivem a apagar o aparelho [L].
- **App Attest [F]:** as chaves **não sobrevivem** a reinstalação, migração de aparelho ou restauração de backup; não serve como identificador do Aparelho, só como prova de integridade do app.

**Android: opção extra [F]:** Play Integrity "device recall" (beta): guarda **3 bits** por aparelho nos servidores do Google, preservados após reinstalar e **após resetar o aparelho**, por 3 anos desde o último acesso. Beta aberto só a apps com integração ativa do Play Integrity **e do Google Play Billing** acima de limites de uso; exige Play Store e Play Services; não funciona em emulador. Provavelmente fora do alcance deste app (sem billing) [I].

### 6.2 Capacitor

- `@capacitor/device` 9.0.2: `Device.getId()` devolve `ANDROID_ID` no Android (`Settings.Secure.ANDROID_ID`) e `identifierForVendor` no iPhone [F, código]. A doc avisa que "o identificador pode mudar em plataformas modernas que só permitem IDs por instalação".
- Keychain: `capacitor-secure-storage-plugin` 0.15.0 (01/12/2026; peer `@capacitor/core >=9.0.0`; 308 mil downloads/semana): grava no Keychain com **`kSecAttrAccessibleAfterFirstUnlock` fixo** (sem `ThisDeviceOnly`), sem opção de mudar [F, código]. O README diz que os dados **não são apagados na reinstalação** e traz trecho em Swift para limpar. Por esse plugin, o item **migraria para um aparelho novo** pelo backup criptografado [I, pelo doc da Apple].
- `@aparajita/capacitor-secure-storage` 8.0.1 (23/09/2026; README para Capacitor 8; 638 mil downloads/semana): aceita as classes de acessibilidade, incluindo `AfterFirstUnlockThisDeviceOnly`; tem sincronização opcional com o iCloud Keychain (que, se ligada, espalharia o ID entre aparelhos; deixar desligada) [F, código]. Capacitor 9: não verificado [L].
- Integridade: `@capgo/capacitor-app-attest` 9.1.0 e `@capgo/capacitor-device-integrity` 9.1.0 (06/12/2026, criados em 2026) embrulham App Attest e Play Integrity [F, npm]. Não li o código.

### 6.3 React Native / Expo

- `expo-application` 58.1.2: `Application.getAndroidId()` (ANDROID_ID, só Android) e `Application.getIosIdForVendorAsync()` (`identifierForVendor`, só iPhone) [F, código].
- `expo-secure-store` 58.0.3: Keychain no iPhone, Keystore no Android; opção `keychainAccessible` com `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` e as demais classes (padrão `WHEN_UNLOCKED`, que não lê com o aparelho bloqueado) [F, código e doc].
- `@expo/app-integrity` 58.0.2 (01/10/2026): módulo oficial do Expo para Play Integrity e App Attest [F, doc].
- `react-native-device-info` 15.0.2 (21/02/2026): `getUniqueId` (não verifiquei o comportamento) [L].

### 6.4 Comum às duas

- O dado que o sistema entrega é o mesmo nas duas stacks; as bibliotecas só embrulham `ANDROID_ID`, `identifierForVendor` e Keychain [F]. A diferença prática está em qual wrapper de Keychain permite escolher `ThisDeviceOnly` (Expo e `@aparajita/...` sim; `capacitor-secure-storage-plugin` não) [F].
- Resultado por cenário (resumo factual + inferência):

| Cenário do ticket 15 | Android (ANDROID_ID) | iPhone (`identifierForVendor` sozinho) | iPhone (UUID no Keychain `ThisDeviceOnly`) |
|---|---|---|---|
| Reinstalar o app | mantém, se a chave de assinatura for a mesma [F] | **muda** se for o único app do fornecedor [F] | mantém na prática, **sem garantia da Apple** [F] |
| Formatar o aparelho | muda [F] | muda [I] | Keychain apagado; se restaurar backup do mesmo aparelho, o item pode voltar [I/L] |
| Trocar de celular com backup criptografado | muda (ANDROID_ID é por aparelho) [F] | muda [F] | não migra [F] (com classe sem `ThisDeviceOnly`, migra [F]) |

## 7. Reaproveitamento do código web do painel (React)

- **Contexto da v1 [F, diagnóstico]:** React 18 + Vite + Tailwind no painel, e o app Android já era a mesma base web embrulhada pelo Capacitor.
- **Capacitor:** o app é uma aplicação web em WebView ("runtime nativo para apps web", doc oficial). Componentes, hooks, rotas, cliente de API e estilos do painel podem rodar no app como estão [I]; o que muda é que as telas do Promotor seriam outra aplicação (ou outras rotas) e que as capacidades nativas entram por plugins. Sem acoplamento de versão do React (usa o que o projeto usar).
- **React Native / Expo:**
  - O runtime nativo "geralmente **não** suporta elementos como `<div>` ou `<img>`" [F, doc do Expo]: JSX do painel e bibliotecas de DOM (tabelas, gráficos, mapas web) **não** rodam no app. Reaproveita-se lógica em TypeScript: tipos, validações (esquemas), cliente de API, regras de negócio, hooks sem DOM [I].
  - **Componentes DOM** (`'use dom'`): trazem código web para dentro do app nativo, renderizado em WebView (`@expo/dom-webview` por padrão desde o SDK 56) [F, doc]. Serve para casos pontuais, e o painel inteiro dentro do app seria um WebView [I].
  - Caminho inverso: `react-native-web` 0.21.4 (08/10/2026; 12,2 M downloads/semana) renderiza componentes React Native no navegador, e o Expo suporta saída web [F]. Para usar isso, o painel teria de ser escrito com componentes React Native [I].
  - `nativewind` 4.2.7 (14/09/2026; v5 em *release candidate*) leva classes Tailwind para React Native [F, npm]; a cobertura de utilitários não verifiquei [L].
  - **Acoplamento de versão:** Expo SDK 58 fixa React 19.3.0 e RN 0.88; a v1 usava React 18 [F]. Um monorepo com painel e app precisa alinhar a versão do React [I].
- Sem medição de quanto do código da v1 ou do novo painel seria reaproveitável em cada caminho [L].

## 8. Lacunas e itens para validar com protótipo

1. **Aceitação nas lojas** de rastreamento de Jornada (FGS de localização no Play; revisão da App Store): nenhuma fonte diz. Precisa da declaração real (vídeo, justificativa) e de teste de envio.
2. **Compatibilidade com Capacitor 9** não verificada para: `@capacitor-community/background-geolocation` (README até v7, desenvolvido na v8), `@transistorsoft/capacitor-background-geolocation` (`peer ^8.0.0`), `@capacitor-community/sqlite` (suporte na `master` desde 06/12/2026, sem release), `@aparajita/capacitor-secure-storage` (Capacitor 8), `@capgo/camera-preview` (`peer >=8.0.0`). Plugins oficiais do Capacitor e os da Capgo (versão 9) já estão na 9. Capacitor 8 segue em manutenção até 30/05/2027.
3. **Confiabilidade real da localização em segundo plano** em Android de fabricantes variados e no iPhone com tela bloqueada, e o que acontece com o JavaScript (WebView no Capacitor, instância *headless* no Expo) quando o app está em segundo plano: sem benchmark; só teste em aparelho real responde.
4. **iPhone, Keychain e formatação:** a Apple não documenta (a) sobrevivência à desinstalação, (b) volta do item ao restaurar backup do mesmo aparelho, (c) persistência dos bits do DeviceCheck ao apagar o aparelho. O ticket 15 (resposta 5) depende disso.
5. **Taxa de contorno da detecção de GPS falso** no Android e no iPhone: só há relatos de usuário e a resposta da Apple (seção 2.1). `isProducedByAccessory` não está exposto por nenhum plugin que li.
6. **Marca d'água:** nenhuma das duas stacks tem solução pronta de "foto só ao vivo com texto gravado"; falta medir custo de desenhar em `canvas` no WebView (memória, orientação EXIF) e se `expo-image-manipulator` desenha texto.
7. Desempenho de SQLite com milhares de linhas e fotos (por Visita e por Jornada): sem dado comparativo.
8. Valor atual dos serviços de build e licenças além do que está nas seções acima (planos do Expo, Apple Developer Program): não levantado como parte deste ticket.

## 9. Pontos que mais pesam (neutro, sem recomendação)

- **Segundo plano é a necessidade mais sensível nas duas.** O que o sistema permite é igual; o que muda é o suporte: no Expo, módulos oficiais (`expo-location`, `expo-task-manager`) com API nova em beta e uma issue de Android aberta; no Capacitor, opções gratuitas de comunidade e da Capgo (menor base de uso) e uma opção madura e paga (Transistorsoft, US$ 399 por app), nenhuma delas com compatibilidade verificada com Capacitor 9 além da Capgo.
- **Capacitor 9 é novo (30/11/2026) e pede Xcode 27**; parte do ecossistema ainda está na 8, que segue em manutenção até 05/2027. O Expo SDK 58 tem 2 meses de uso.
- **Política do Google Play vale para as duas:** declaração de FGS, declaração de `ACCESS_FINE_LOCATION` (dez/2026, obrigatória em 27/01/2027) e, se usar permissão de segundo plano, revisão específica. Alvo Android 37 (Capacitor 9) aciona a regra do botão de localização; alvo 36 (Expo 58) não.
- **Identificador do iPhone:** a meta "reinstalar não pede liberação, formatar pede" depende de comportamento do Keychain que a Apple chama de detalhe de implementação, e da classe de acessibilidade escolhida. No Android, a meta é atendida pelo `ANDROID_ID` desde que a chave de assinatura não mude (decisão de distribuição influencia).
- **Câmera e marca d'água:** o plugin oficial do Capacitor usa a câmera do fabricante no Android (sem controle da interface); o Expo tem câmera dentro do app com gravação de GPS no EXIF pelo nativo. Nas duas, a marca d'água gravada na imagem fica por conta de código ou de biblioteca terceira.
- **Reaproveitamento de React:** Capacitor reaproveita telas web inteiras (como a v1); React Native reaproveita só lógica, a interface é reescrita (ou entra em WebView por componentes DOM).
- **iPhone sem Mac:** a doc do Capacitor exige macOS para compilar iOS; o Expo compila iOS na nuvem dele (a máquina de desenvolvimento aqui é Windows [F, ambiente]).
- **Sinal de GPS falso no iPhone é fraco por natureza** (reconhecido pela Apple), nas duas stacks.

## 10. Fontes (acessadas em 06/12/2026)

Registro npm e GitHub (versões, datas, downloads semanais, issues):
- https://registry.npmjs.org/ (pacotes `@capacitor/*`, `@capacitor-community/*`, `@capgo/*`, `@transistorsoft/*`, `expo*`, `react-native*`) e https://api.npmjs.org/downloads/point/last-week/
- https://github.com/ionic-team/capacitor (releases 9.0.0 e 9.1.0), https://github.com/ionic-team/capacitor-geolocation, https://github.com/ionic-team/capacitor-camera (README, CHANGELOG, issues), https://github.com/ionic-team/ion-android-camera (`IONCAMRCameraManager.kt`), https://github.com/ionic-team/capacitor-plugins (`device`), https://github.com/ionic-team/capacitor-background-runner
- https://github.com/capacitor-community/background-geolocation, https://github.com/Cap-go/capacitor-background-geolocation, https://github.com/transistorsoft/capacitor-background-geolocation, https://github.com/transistorsoft/react-native-background-geolocation (`Location.d.ts`, `Config.d.ts`)
- https://github.com/capacitor-community/sqlite, https://github.com/Cap-go/capacitor-camera-preview, https://github.com/capacitor-community/camera-preview, https://github.com/michaelwolz/capacitor-camera-view, https://github.com/Cap-go/capacitor-mock-location-detector, https://github.com/martinkasa/capacitor-secure-storage-plugin, https://github.com/aparajita/capacitor-secure-storage
- https://github.com/expo/expo (código e docs de `expo-location`, `expo-camera`, `expo-sqlite`, `expo-application`, `expo-secure-store`, `expo-task-manager`, `@expo/sdk-compatibility`, guia de componentes DOM; issues #52229, #53163, #53299, #51975, #54235), https://github.com/JimmyDaddy/react-native-image-marker

Documentação oficial:
- Capacitor: https://capacitorjs.com/docs/updating/9-0 · https://capacitorjs.com/docs/updating/8-0 · https://capacitorjs.com/docs/main/reference/support-policy · https://capacitorjs.com/docs/guides/storage · https://capacitorjs.com/docs/getting-started/environment-setup · https://ionic.io/blog/keeping-capacitors-backlog-healthy (02/02/2026)
- Expo: https://docs.expo.dev/versions/latest/ · https://docs.expo.dev/versions/latest/sdk/location/ · https://expo.dev/changelog/sdk-58 · https://docs.expo.dev/build/introduction/ · https://docs.expo.dev/guides/dom-components/ · https://expo.dev/pricing (página lida por resumo automático)
- Android: https://developer.android.com/reference/android/location/Location · https://developer.android.com/reference/android/provider/Settings.Secure · https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start · https://developer.android.com/develop/background-work/services/fgs/service-types · https://developer.android.com/develop/sensors-and-location/location/background · https://developer.android.com/identity/user-data-ids · https://developer.android.com/google/play/integrity/device-recall · https://developer.android.com/about/versions/17/behavior-changes-17
- Google Play: https://support.google.com/googleplay/android-developer/answer/17033915 (escopo mínimo e botão de localização) · https://support.google.com/googleplay/android-developer/answer/9799150 (localização em segundo plano) · https://support.google.com/googleplay/android-developer/answer/13392821 e https://support.google.com/googleplay/android-developer/answer/9888379 (FGS) · https://support.google.com/googleplay/android-developer/answer/11926878 (API alvo)
- Apple: https://developer.apple.com/documentation/corelocation/cllocationsourceinformation (e `isSimulatedBySoftware`, `isProducedByAccessory`, `CLLocation.sourceInformation`) · https://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background · https://developer.apple.com/documentation/corelocation/cllocationmanager/allowsbackgroundlocationupdates · https://developer.apple.com/documentation/corelocation/cllocationmanager/showsbackgroundlocationindicator · https://developer.apple.com/documentation/corelocation/cllocationmanager/startmonitoringsignificantlocationchanges() · https://developer.apple.com/documentation/uikit/uidevice/identifierforvendor · https://developer.apple.com/documentation/devicecheck/dcdevice · https://developer.apple.com/documentation/devicecheck/establishing-your-app-s-integrity · https://developer.apple.com/documentation/security/ksecattraccessibleafterfirstunlockthisdeviceonly (e `...afterfirstunlock`) · https://support.apple.com/guide/security/keychain-data-protection-secb0694df1a/web · https://developer.apple.com/app-store/review/guidelines/ (atualizadas em 16/10/2026)
- Fórum de desenvolvedores da Apple (respostas de engenheiros da Apple, DTS): https://developer.apple.com/forums/thread/797864 (`isSimulatedBySoftware` e ferramentas de spoofing) · https://developer.apple.com/forums/thread/36442 (Keychain e desinstalação) · https://developer.apple.com/forums/thread/815160 (itens do Keychain sumindo no iOS 26). Existe outro tópico (803179) com o mesmo tema que não consegui abrir (erro 429).

Outras:
- https://docs.transistorsoft.com/purchase/?platform=capacitor (preços, lidos por resumo automático) · https://dontkillmyapp.com/ (fonte comunitária) · Ionic Appflow: fim anunciado para 31/12/2027 segundo fontes secundárias (Capawesome, Capgo e guia de migração), sem a página própria da Ionic [L].
- Do projeto: `GLOSSARY.md`, `.scratch/v2/map.md`, `.scratch/v2/issues/15-vinculo-do-aparelho-ao-usuario.md`, `docs/research/2026-12-diagnostico-v1.md`.

Limitações do método: algumas páginas (Capacitor 9, Expo SDK 58, preços, fóruns da Apple) foram lidas pelo resumidor automático da ferramenta de busca, não em texto bruto; para os pontos críticos (requisitos do Capacitor 9, política do Play, docs do Android e da Apple, código dos plugins) conferi o texto bruto ou o código-fonte. Datas de "último release" vêm do registro npm; "issues abertas" vêm da API do GitHub em 06/12/2026.
