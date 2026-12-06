# Antifraude: sinais e consequências

Type: grilling
Status: open
Blocked by: 06, 09
Map: ../map.md

## Question

Quais sinais de fraude a v2 coleta (GPS falso, distância até o PDV, foto fora da câmera, horário do aparelho divergente, Visita curta demais) e o que cada um provoca: bloquear a ação, marcar a Visita como suspeita para o Supervisor, ou só registrar? Quem revisa e o que acontece depois da revisão?

Insumo do ticket resolvido "Perfis e permissões": o Supervisor da Região sinaliza Visita como suspeita ou a revisar, mas não altera nota nem apaga; o Admin pode anular a Visita com motivo (ela sai de notas e relatórios e fica guardada). Visita encerrada nunca é apagada. Decidir aqui o que cada sinal automático dispara e como a sinalização entra no fluxo.

Insumo da decisão PWA (06/12/2026): o app é um PWA. O navegador não informa localização simulada nem integridade do aparelho, e a foto ao vivo vem da câmera do navegador. Os sinais disponíveis e os que não existem serão listados em `docs/research/2026-12-capacidades-do-pwa.md` quando pronta; este ticket decide o que fazer com os que sobram.
