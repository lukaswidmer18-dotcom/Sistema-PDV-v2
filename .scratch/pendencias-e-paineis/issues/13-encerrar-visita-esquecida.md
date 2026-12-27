# 13: Admin encerra Visita esquecida

**What to build:** no detalhe de uma Visita em andamento, o Admin encerra à força, com motivo. A regra já estava decidida (ticket v2/09, item 1; ticket v2/08, item 5) e não estava construída. Em produção a rotina das 03:00 não roda, então hoje a Visita esquecida só fecha se o Promotor a concluir.

**Blocked by:** None (can start immediately).

**Status:** implementado em 27/12/2026; o dono do produto testou na máquina local e disse que funcionou

- [ ] O Admin vê "Encerrar Visita" no detalhe de uma Visita em andamento; Supervisor, Diretoria e Promotor não veem e o servidor recusa.
- [ ] O motivo é obrigatório (5 a 500 caracteres). A Visita fica incompleta, com o motivo "Encerrada pelo Admin: …", que o Promotor vê no Histórico.
- [ ] A Visita entra na revisão só do Admin, e o histórico de eventos guarda quem encerrou (numa sessão de suporte, também o Master).
- [ ] O que o Promotor fez antes do encerramento e chega depois é aceito, inclusive o encerramento dele, que passa a valer. O que foi feito depois é recusado, com cópia guardada.
- [ ] Encerrar duas vezes, ou uma Visita já encerrada, é recusado sem mudar nada. Outra Empresa não enxerga a Visita.

Fora deste ticket: anular Visita, encerrar Jornada esquecida, ligar a rotina agendada em produção.

## Notas da implementação

- `POST /api/visits/:id/force-close`, sem migration. O motivo vai em `incomplete_reason`, a pendência é `closed_by_admin` (só Admin) e quem encerrou fica no evento `visit_incomplete` da Visita.
- O corte é o instante do encerramento. A regra de "encerrada sem o Promotor" (`late-closure.ts`) vale para o sistema e para o Admin.
- O instante do clique do Admin não conta como último registro do Promotor quando o sistema encerra a Jornada (ticket v2/08).
- A marca de encerrada sai depois de qualquer encerramento do Promotor que seja aceito, inclusive o online.

