# 06: Jornada e Visita offline, julgadas pelo instante do fato

**What to build:** O Promotor inicia e encerra Jornada e Visita sem sinal, e o servidor aceita esses registros quando chegam, julgando-os pelo instante em que o fato aconteceu (corrigido pelo relógio do servidor) e não pelo da chegada. Iniciar Jornada e Visita passam a ser registros idempotentes da fila, com UUID gerado no aparelho; iniciar Jornada sem rede vale só se o pacote tem a Rota de hoje (ou "dia sem Rota") e foi baixado há no máximo 2 dias. A Visita grava a versão do pacote que o aparelho tinha, e "fora da rota" é decidido por ela, no app e no servidor. Quem vê o efeito: o Promotor passa o dia inteiro em modo avião, volta ao sinal à noite e o Admin vê Jornada, Visitas e fotos como se tivessem chegado na hora, com o horário real.

**Blocked by:** 02 (Envio FIFO idempotente, com recusa que não trava a fila), 03 (Assinatura do registro pelo Aparelho validada no servidor)

**Status:** ready-for-agent

- [ ] Início e fim de Jornada e início de Visita viram registros da fila com UUID próprio; reenviar o mesmo UUID não cria Jornada ou Visita nova, devolvendo a original.
- [ ] O pacote registra o que o servidor entregou (versão do pacote e Rotas), o aparelho grava essa versão na Visita, e o servidor decide "fora da rota" por ela; mudar a Rota depois do download não transforma o Promotor em "fora da rota".
- [ ] O pacote traz o estado "dia sem Rota" para hoje e as listas de motivos (Visita incompleta e Visita fora da rota); a Jornada abre offline em dia sem Rota.
- [ ] Iniciar Jornada sem rede exige pacote com a Rota de hoje, baixado há no máximo 2 dias; caso contrário o app pede conexão e explica por quê.
- [ ] A Visita grava a lista de Produtos vinculados ao PDV no momento do início e a versão do Checklist vigente; o pacote não traz preço sugerido.
- [ ] O servidor corrige o instante pelo relógio do servidor (medido a cada contato), grava o corrigido, o bruto e o de recebimento em UTC, e usa o fuso da Região para o dia local; instante no futuro ou divergência grande é marcado, nunca recusado.
- [ ] Registro feito antes de um encerramento forçado pelo Admin vale mesmo chegando depois; registro feito depois é recusado com cópia guardada.
- [ ] Encerramento offline feito antes das 03:00 locais do dia seguinte vale com o horário original, mesmo chegando dias depois; a rotina que encerra esquecidas não sobrescreve um encerramento legítimo que chega depois.
- [ ] Registro com instante anterior à Foto de fachada, ou sem fachada, é aceito e a Visita fica marcada como fora de ordem; envio com muito atraso é aceito e sinalizado. O peso desses marcadores é da spec `revisao-e-antifraude`.
- [ ] A segunda Visita completa do mesmo Promotor, PDV e dia é recusada como duplicada; o servidor mantém a primeira por instante de encerramento e guarda cópia para o Admin.
- [ ] A Visita encerrada offline só aparece como "enviada" quando tudo, inclusive as fotos, chegou; o aparelho mostra "nota ao sincronizar" até o servidor calcular a nota.
- [ ] Testes pela API (`createAppHarness`): início de Jornada e Visita idempotente, Visita criada com instante de ontem e chegada hoje, encerramento forçado antes e depois do instante do fato, segunda Visita completa recusada, fora de ordem aceito e marcado, "fora da rota" decidido pela versão do pacote; testes de lógica pura: decisão de iniciar Jornada offline e correção do relógio.
- [ ] A rastreabilidade de Revisão da Rota (cada edição do Admin gerar uma revisão) é da spec `rotas-nota-e-importacao`; este ticket usa a versão do pacote entregue e se acopla à revisão quando ela existir.
