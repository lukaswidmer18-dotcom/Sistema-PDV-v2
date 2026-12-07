# Antifraude: sinais e consequências

Type: grilling
Status: open
Blocked by: 06, 09
Map: ../map.md

## Question

Quais sinais de fraude a v2 coleta (GPS falso, distância até o PDV, foto fora da câmera, horário do aparelho divergente, Visita curta demais) e o que cada um provoca: bloquear a ação, marcar a Visita como suspeita para o Supervisor, ou só registrar? Quem revisa e o que acontece depois da revisão?

Insumo do ticket resolvido "Perfis e permissões": o Supervisor da Região sinaliza Visita como suspeita ou a revisar, mas não altera nota nem apaga; o Admin pode anular a Visita com motivo (ela sai de notas e relatórios e fica guardada). Visita encerrada nunca é apagada. Decidir aqui o que cada sinal automático dispara e como a sinalização entra no fluxo.

Insumo do ticket resolvido "Stack do PWA do Promotor" (06/12/2026): o app é um PWA. O navegador não informa localização simulada nem integridade do aparelho; GPS falso só aparece por heurística no servidor e **só pode marcar a Visita como suspeita, nunca bloquear sozinho**. QR code no PDV como prova de presença está fora da fase 1. A foto entra só pela câmera aberta no PWA (sem galeria), com marca d'água nos pixels e metadados assinados pela chave do Aparelho; o servidor detecta foto repetida por hash. Troca de Aparelho é a chave não exportável mais a Liberação do Admin. Falta decidir aqui: a lista de sinais, o limite de cada um, o que cada sinal dispara (marcar como suspeita, pedir revisão ou só registrar) e o fluxo de revisão. Fatos nas seções 1.3 e 8 de `docs/research/2026-12-capacidades-do-pwa.md`.

Insumo do ticket resolvido "Backend, banco e hospedagem" (06/12/2026): cada Empresa tem seu banco D1, então a detecção de foto repetida por hash roda dentro do banco da Empresa e não atravessa Empresas (coerente com a ADR 0002). O Worker já calcula o checksum da foto ao recebê-la, para conferir a integridade.

Insumo do ticket resolvido "Fluxo da Visita na v2" (06/12/2026): a revisão humana é só comentário (o Promotor vê) e sinalização de suspeita ou a revisar (o Promotor não vê), feita pelo Supervisor da Região ou pelo Admin; não há nota manual por Visita. Já nascem sinalizadas, sem decisão deste ticket: a Visita fora da rota (para Supervisor e Admin) e a Visita incompleta sem Foto de fachada. Entram na lista de revisão do Admin as Visitas encerradas pelo sistema (esquecidas) e pelo Admin à força. A distância até o PDV não impede iniciar nem encerrar Visita (o raio de 150 m da v1 existia e nunca foi usado). Decidir aqui: a lista de sinais, o limite de cada um (distância, duração mínima, que a v1 não tinha), o que cada sinal dispara e o que acontece depois da revisão.

Insumo do ticket resolvido "Modelo de sincronização offline" (06/12/2026): o servidor nunca recusa por sinal, só grava e marca. Sinais que a sincronização já produz: (1) divergência entre o instante bruto do aparelho e o instante corrigido pelo relógio do servidor, e instante no futuro; (2) envio com muito atraso (chegada bem depois do instante do fato); (3) registro fora de ordem (anterior à Foto de fachada, ou sem fachada); (4) foto não recebida em 7 dias; (5) segunda Visita completa duplicada, recusada e guardada para o Admin. Decidir aqui o limite de cada um e o que dispara. O servidor guarda o instante bruto, o corrigido e o de recebimento, em UTC.