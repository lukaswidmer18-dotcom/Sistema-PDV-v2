# 05: Posição de referência e duração típica por PDV

**What to build:** cada PDV passa a ter uma posição de referência (começa igual à coordenada do cadastro) e uma duração típica de Visita, aprendidas só com Visitas confirmadas. A referência vira a mediana das posições de fachada das últimas 10 Visitas que "ensinam" quando há 3 ou mais de leitura boa (precisão até 100 m); a duração típica é a mediana das últimas 10 Visitas completas que ensinam. Só ensina Visita sem Sinal de distância ou que um humano fechou como "sem problema", então a deriva automática fica presa a 1 km do cadastro. Os Sinais de distância e de Visita curta (ticket 01) passam a usar a referência e a mediana aprendidas e guardam qual usaram ("aprendida, 8 Visitas, a 220 m do cadastro"). O Admin vê no PDV a distância da referência ao cadastro e pode promovê-la a coordenada do cadastro com um clique, ou ignorar; também copia a coordenada da Foto de fachada de uma Visita para o PDV com um clique; na lista, Sinais de distância do mesmo PDV aparecem numa linha só ("3 Visitas longe da coordenada, no mesmo ponto") e o Admin os fecha em lote como "sem problema", o que os faz ensinar. O sistema nunca sobrescreve a coordenada cadastrada.

**Blocked by:** `revisao-e-antifraude/04`.

**Status:** ready-for-agent

- [ ] Com menos de 3 Visitas de leitura boa que ensinam, a referência continua igual ao cadastro; com 3 ou mais ela vira a mediana das últimas 10 que ensinam.
- [ ] Visita com Sinal de distância ainda não revisado, ou fechada como "suspeita", não ensina; Visita fechada como "sem problema" passa a ensinar (inclusive em lote) e atualiza a referência.
- [ ] A referência aprendida nunca se afasta mais de 1 km da coordenada do cadastro sozinha; passar disso exige o Admin promover ou corrigir o cadastro.
- [ ] A duração típica usa só Visitas completas sem Sinal ou confirmadas; PDV com menos de 5 Visitas continua usando o piso fixo de 3 min no Sinal de Visita curta.
- [ ] O Sinal guarda a referência usada e quantas Visitas a formaram; mudar a referência depois não reescreve Sinal antigo.
- [ ] No PDV, o Admin vê "referência a N m do cadastro" e pode promover (a coordenada do cadastro passa a ser a referência) ou ignorar; Supervisor não promove nem edita.
- [ ] Na Visita, o Admin copia a coordenada da Foto de fachada para o PDV com um clique; a coordenada do cadastro nunca muda sem ação do Admin.
- [ ] A lista agrupa Sinais de distância do mesmo PDV numa linha com a contagem; o Admin fecha o grupo como "sem problema" de uma vez e a trilha de cada Visita registra a decisão.
- [ ] Testes de lógica pura cobrem mediana, regra de ensino, trava de 1 km e piso de 3 min; testes pelo seam da API cobrem promoção, fechamento em lote, permissões e isolamento entre Empresas.
