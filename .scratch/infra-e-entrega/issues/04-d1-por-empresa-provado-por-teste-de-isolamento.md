# 04: D1 por Empresa concluído e provado por teste de isolamento

**What to build:** hoje o Worker já escolhe o banco da Empresa pela sessão e a Empresa de teste de produção tem D1 próprio, mas o isolamento só é provado em alguns módulos. Esta fatia entrega a prova completa e fecha o que falta da ADR 0004: um teste automático que entra pela API com a sessão de uma Empresa e tenta alcançar dado de outra Empresa e dado operacional do banco de controle, em todos os endpoints operacionais, e falha em todos. Junto, a Empresa sem banco provisionado falha fechada, e o que o banco de controle ainda carrega de herança operacional é conferido e documentado.

Visão do Admin: a Empresa A nunca vê nada da Empresa B, mesmo com ids copiados de uma para a outra. Visão do dono do produto: antes de cadastrar um Cliente independente em produção, existe uma prova repetível de que o isolamento vale.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent (implementado em 13/12/2026; falta o aceite do dono do produto)

- [x] O teste semeia dados distintos em duas Empresas e dados "envenenados" nas tabelas operacionais do banco de controle, e, com a sessão da Empresa A, percorre todos os endpoints operacionais de leitura e de escrita (Regiões, PDVs, Produtos, Rotas, Jornadas, Visitas, fotos, Degustação, GPS, Desempenho, Revisão, Importação, Aparelhos, Frequência, nota e Ranking) e só devolve dado da Empresa A
- [x] Pedir por id um recurso da Empresa B com a sessão da Empresa A devolve "não encontrado" (404), nunca 403 nem o recurso, e uma escrita com id da Empresa B não altera nada na Empresa B
- [x] O Supervisor só alcança as Regiões dele, e a Diretoria só recebe agregados, em cada endpoint que atende esses perfis
- [x] Empresa com banco não provisionado, com binding ausente ou com binding de nome inválido falha fechada com erro claro e nunca cai no banco de controle; o login dessa Empresa também recusa com mensagem controlada
- [x] Um teste varre os pontos do código que usam o banco de controle fora do caminho de autenticação e do Master, e falha se aparecer leitura ou gravação de tabela operacional por ele; a lista de usos permitidos fica explícita no teste
- [x] Está registrado, por conferência no banco de homologação (e leitura somente, sem copiar dado), se o banco de controle guarda linhas nas tabelas operacionais herdadas das primeiras migrations; se guardar, o resultado e o plano de retirada (migração de "contrair" 30 dias depois) ficam no ticket e na ADR 0004
- [x] A criação de uma Empresa nova pelo comando técnico (registrar banco, provisionar, ativar) tem teste do caminho feliz e do caso em que o esquema do banco está incompleto
- [ ] O mapa deixa de listar "concluir a separação por um D1 por Empresa" em "Open questions" quando este ticket for aceito

## Andamento

- **13/12/2026:** critérios 1 a 7 implementados e verdes; o 8 só vale depois do aceite do dono do produto.
  - `tests/isolation-api.test.ts`: duas Empresas e dado "envenenado" no banco de controle; leituras do Admin, do Promotor, do Supervisor e da Diretoria; 29 ataques por id (404 e a B não muda); 8 escritas com id da B no corpo (4xx, nada gravado); escopo do Supervisor e agregado da Diretoria. Uma mutação deliberada (ler `/api/pdvs` do banco de controle) foi pega pelo teste.
  - `tests/company-database-fail-closed.test.ts`: cinco defeitos de banco, login e requisições devolvem erro controlado (503) e nunca leem o banco de controle.
  - `tests/control-database-usage.test.ts`: varredura do código, com lista explícita de repasses permitidos do handle de controle.
  - `tests/company-creation-flow.test.ts`: Empresa nova de ponta a ponta, caminho feliz e esquema incompleto.
- **Mudanças de comportamento da API (para o aceite):** `DELETE /users/:id`, `DELETE /pdvs/:id` e `PATCH /products/:id` devolvem 404 para id inexistente na Empresa (antes 200); decidir e excluir anexo de Degustação com id inexistente devolvem 404 (antes 409; "já analisado" segue 409); sessão válida de Empresa sem banco devolve 503 `company_database_unavailable` (antes 500 genérico); criar o primeiro Admin antes de provisionar devolve 409 (antes 500). Três asserções do teste da Degustação passaram de 409 para 404.
- **Conferência do banco de controle da homologação (critério 6):** linhas herdadas em `users` (2), `regions` (1), `pdvs` (1), `products` (1), `product_pdvs` (1), `routes` (2) e `route_stops` (2); demais tabelas operacionais vazias. Somente contagem, leitura. Resultado e plano de retirada (migração de contrair só depois de 12/01/2027, a partir da 0033) estão na ADR 0004. Produção não foi conferida.
- **Pendente do dono do produto:** aceitar o ticket. Com o aceite, tirar "concluir a separação por um D1 por Empresa" de "Open questions" no mapa (critério 8).
