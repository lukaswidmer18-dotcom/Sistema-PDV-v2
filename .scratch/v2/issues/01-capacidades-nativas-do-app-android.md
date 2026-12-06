# Capacidades nativas do app Android

Type: research
Status: open
Map: ../map.md

## Question

Para o app Android da v2, o que o Capacitor (versão atual) oferece e o que o React Native/Expo oferece em cada necessidade abaixo? Para cada uma: existe plugin mantido, nível de maturidade, limitações conhecidas.

- Detectar localização simulada (GPS falso: `isFromMockProvider` / provedor mock ativo).
- Câmera que só tira foto na hora (sem galeria), com marca d'água de data/hora/GPS gravada na imagem.
- Banco local robusto para offline (SQLite) com fotos guardadas no aparelho até sincronizar.
- Localização em segundo plano apenas durante a Jornada (serviço em primeiro plano com notificação), respeitando as regras atuais do Android e da Play Store.
- Identificador estável do Aparelho que sobreviva à reinstalação do app e mude ao formatar (para o Vínculo do Aparelho, ticket 15).
- Reaproveitamento do código web do painel (React).
