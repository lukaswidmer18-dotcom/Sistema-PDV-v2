# Capacidades nativas do app (Android e iPhone)

Type: research
Status: resolved
Map: ../map.md

## Question

Para o app da v2, no Android e no iPhone, o que o Capacitor (versão atual) oferece e o que o React Native/Expo oferece em cada necessidade abaixo? Para cada uma: existe plugin mantido, nível de maturidade, limitações conhecidas, separando Android e iPhone sempre que o comportamento for diferente.

- Detectar localização simulada (GPS falso): no Android `isFromMockProvider` / provedor mock ativo; no iPhone, o que o iOS expõe sobre localização simulada por software.
- Câmera que só tira foto na hora (sem galeria), com marca d'água de data/hora/GPS gravada na imagem.
- Banco local robusto para offline (SQLite) com fotos guardadas no aparelho até sincronizar.
- Localização em segundo plano apenas durante a Jornada (serviço em primeiro plano com notificação), respeitando as regras atuais do Android/Play Store e do iOS/App Store (o iOS é mais restritivo com localização em segundo plano).
- Identificador estável do Aparelho que sobreviva à reinstalação do app e mude ao formatar, no Android e no iPhone (no iPhone o identificador por fornecedor pode mudar ao desinstalar o app; avaliar alternativas como guardar um identificador no Keychain) (para o Vínculo do Aparelho, ticket 15).
- Reaproveitamento do código web do painel (React).

## Answer

Pesquisa completa em `docs/research/2026-12-capacidades-nativas-do-app.md` (cada afirmação marcada como fato verificado, inferência ou lacuna, com URL e data). Levanta fatos; não escolhe a stack (isso é do ticket "Stack do app mobile").

Versões em 06/12/2026: Capacitor 9.1.0 (exige iOS 16, Android API 26; v8 em manutenção até 30/05/2027); Expo SDK 58 com React Native 0.88 (exige iOS 16.4, Android API 24).

| Necessidade | Capacitor 9 | React Native / Expo 58 |
|---|---|---|
| GPS falso, Android | O plugin oficial `@capacitor/geolocation` não expõe a flag; plugins de segundo plano (comunidade, Capgo, Transistorsoft) expõem `mock` | `expo-location`, campo `mocked` |
| GPS falso, iPhone | `simulated` (isSimulatedBySoftware, iOS 15+) nos mesmos plugins | `mocked` (mesma API) |
| Foto só ao vivo | `@capacitor/camera` separa câmera de galeria, mas não grava marca d'água nem GPS; Android usa a câmera do fabricante | `expo-camera` (câmera dentro do app); GPS via EXIF; marca d'água por biblioteca de terceiros (build de desenvolvimento) |
| SQLite e fotos | `@capacitor-community/sqlite`: suporte ao Capacitor 9 só na `master`, sem release; fotos em `@capacitor/filesystem` | `expo-sqlite` e `expo-file-system` (SQLCipher por config plugin, issues recentes) |
| Segundo plano na Jornada | O plugin oficial não faz segundo plano; opções: comunidade 1.3.2, Capgo 9.0.1 (gratuito), Transistorsoft (US$ 399 por app) | `expo-location` + `expo-task-manager`; API nova em beta; exige build de desenvolvimento |
| ID do Aparelho, Android | ANDROID_ID: sobrevive à reinstalação (mesma assinatura), muda ao formatar | Mesmo valor |
| ID do Aparelho, iPhone | `identifierForVendor` muda ao reinstalar se o app for o único do fornecedor; Keychain costuma sobreviver, mas a Apple não documenta | `expo-secure-store` com `ThisDeviceOnly` configurável |
| React do painel | App web inteiro roda em WebView, como na v1 | Só a lógica TypeScript reaproveita; telas viram componentes nativos (ou componentes DOM em WebView) |

Lacunas e limitações que pesam na decisão:

1. Nenhuma fonte diz se Play Store e App Store aceitam rastreamento de Jornada exigido pelo empregador; o Play tem novas declarações (FGS e `ACCESS_FINE_LOCATION`, obrigatória em 27/01/2027).
2. Compatibilidade com Capacitor 9 não verificada para os plugins da comunidade (segundo plano, SQLite, armazenamento seguro) e para o Transistorsoft; só os oficiais e os da Capgo já estão na 9.
3. iPhone: a Apple não documenta se o Keychain sobrevive à formatação ou volta ao restaurar backup; isso toca o Vínculo do Aparelho (resposta 5 do ticket resolvido). O plugin comum de Keychain para Capacitor migraria o ID para um celular novo.
4. `isSimulatedBySoftware` é sinal fraco (um engenheiro da Apple disse que não cobre todas as ferramentas de spoofing); sem medição de contorno no Android.
5. Nenhuma das stacks traz "foto só ao vivo com marca d'água" pronta, e ninguém mediu a confiabilidade do segundo plano em Androids de vários fabricantes. Só aparelho real responde.
