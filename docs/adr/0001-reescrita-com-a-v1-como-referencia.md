# Reescrita da v2 em código novo, com a v1 como referência

A v2 é um código novo, e não uma refatoração da v1. A v1 é usada como fonte das regras de negócio (checklist ordenado, Foto de fachada, regras de encerramento, ranking, custo por caixa). Escolhemos reescrever porque as falhas da v1 são estruturais: regra de negócio dentro dos controllers, nenhum teste, erros assíncronos não tratados, fila offline que trava e horários gravados na sincronização em vez do momento real. Corrigir isso aos poucos custaria mais do que reconstruir com a base certa.

## Consequences

- Não há migração de dados: a v2 começa do zero, sem o histórico da v1 e sem v1 e v2 em paralelo. O dono do produto decidiu isso em 06/12/2026, revisando a premissa anterior (05/12/2026) de migrar todos os dados da v1. Os cadastros iniciais (PDVs, produtos, Promotores) entram na v2 por carga inicial, não por migração.
- Uma regra da v1 que a v2 não reproduza precisa ser uma decisão explícita, e não um esquecimento.
