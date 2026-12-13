# 04: D1 por Empresa concluído e provado por teste de isolamento

**What to build:** hoje o Worker já escolhe o banco da Empresa pela sessão e a Empresa de teste de produção tem D1 próprio, mas o isolamento só é provado em alguns módulos. Esta fatia entrega a prova completa e fecha o que falta da ADR 0004: um teste automático que entra pela API com a sessão de uma Empresa e tenta alcançar dado de outra Empresa e dado operacional do banco de controle, em todos os endpoints operacionais, e falha em todos. Junto, a Empresa sem banco provisionado falha fechada, e o que o banco de controle ainda carrega de herança operacional é conferido e documentado.

Visão do Admin: a Empresa A nunca vê nada da Empresa B, mesmo com ids copiados de uma para a outra. Visão do dono do produto: antes de cadastrar um Cliente independente em produção, existe uma prova repetível de que o isolamento vale.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] O teste semeia dados distintos em duas Empresas e dados "envenenados" nas tabelas operacionais do banco de controle, e, com a sessão da Empresa A, percorre todos os endpoints operacionais de leitura e de escrita (Regiões, PDVs, Produtos, Rotas, Jornadas, Visitas, fotos, Degustação, GPS, Desempenho, Revisão, Importação, Aparelhos, Frequência, nota e Ranking) e só devolve dado da Empresa A
- [ ] Pedir por id um recurso da Empresa B com a sessão da Empresa A devolve "não encontrado" (404), nunca 403 nem o recurso, e uma escrita com id da Empresa B não altera nada na Empresa B
- [ ] O Supervisor só alcança as Regiões dele, e a Diretoria só recebe agregados, em cada endpoint que atende esses perfis
- [ ] Empresa com banco não provisionado, com binding ausente ou com binding de nome inválido falha fechada com erro claro e nunca cai no banco de controle; o login dessa Empresa também recusa com mensagem controlada
- [ ] Um teste varre os pontos do código que usam o banco de controle fora do caminho de autenticação e do Master, e falha se aparecer leitura ou gravação de tabela operacional por ele; a lista de usos permitidos fica explícita no teste
- [ ] Está registrado, por conferência no banco de homologação (e leitura somente, sem copiar dado), se o banco de controle guarda linhas nas tabelas operacionais herdadas das primeiras migrations; se guardar, o resultado e o plano de retirada (migração de "contrair" 30 dias depois) ficam no ticket e na ADR 0004
- [ ] A criação de uma Empresa nova pelo comando técnico (registrar banco, provisionar, ativar) tem teste do caminho feliz e do caso em que o esquema do banco está incompleto
- [ ] O mapa deixa de listar "concluir a separação por um D1 por Empresa" em "Open questions" quando este ticket for aceito
