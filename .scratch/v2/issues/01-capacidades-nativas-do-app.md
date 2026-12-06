# Capacidades nativas do app (Android e iPhone)

Type: research
Status: open
Map: ../map.md

## Question

Para o app da v2, no Android e no iPhone, o que o Capacitor (versão atual) oferece e o que o React Native/Expo oferece em cada necessidade abaixo? Para cada uma: existe plugin mantido, nível de maturidade, limitações conhecidas, separando Android e iPhone sempre que o comportamento for diferente.

- Detectar localização simulada (GPS falso): no Android `isFromMockProvider` / provedor mock ativo; no iPhone, o que o iOS expõe sobre localização simulada por software.
- Câmera que só tira foto na hora (sem galeria), com marca d'água de data/hora/GPS gravada na imagem.
- Banco local robusto para offline (SQLite) com fotos guardadas no aparelho até sincronizar.
- Localização em segundo plano apenas durante a Jornada (serviço em primeiro plano com notificação), respeitando as regras atuais do Android/Play Store e do iOS/App Store (o iOS é mais restritivo com localização em segundo plano).
- Identificador estável do Aparelho que sobreviva à reinstalação do app e mude ao formatar, no Android e no iPhone (no iPhone o identificador por fornecedor pode mudar ao desinstalar o app; avaliar alternativas como guardar um identificador no Keychain) (para o Vínculo do Aparelho, ticket 15).
- Reaproveitamento do código web do painel (React).
