# Antifraude: sinais e consequências

Type: grilling
Status: open
Blocked by: 06, 09
Map: ../map.md

## Question

Quais sinais de fraude a v2 coleta (GPS falso, distância até o PDV, foto fora da câmera, horário do aparelho divergente, Visita curta demais) e o que cada um provoca: bloquear a ação, marcar a Visita como suspeita para o Supervisor, ou só registrar? Quem revisa e o que acontece depois da revisão?

Insumo do ticket resolvido "Perfis e permissões": o Supervisor da Região sinaliza Visita como suspeita ou a revisar, mas não altera nota nem apaga; o Admin pode anular a Visita com motivo (ela sai de notas e relatórios e fica guardada). Visita encerrada nunca é apagada. Decidir aqui o que cada sinal automático dispara e como a sinalização entra no fluxo.

Insumo do ticket resolvido "Stack do PWA do Promotor" (06/12/2026): o app é um PWA. O navegador não informa localização simulada nem integridade do aparelho; GPS falso só aparece por heurística no servidor e **só pode marcar a Visita como suspeita, nunca bloquear sozinho**. QR code no PDV como prova de presença está fora da fase 1. A foto entra só pela câmera aberta no PWA (sem galeria), com marca d'água nos pixels e metadados assinados pela chave do Aparelho; o servidor detecta foto repetida por hash. Troca de Aparelho é a chave não exportável mais a Liberação do Admin. Falta decidir aqui: a lista de sinais, o limite de cada um, o que cada sinal dispara (marcar como suspeita, pedir revisão ou só registrar) e o fluxo de revisão. Fatos nas seções 1.3 e 8 de `docs/research/2026-12-capacidades-do-pwa.md`.