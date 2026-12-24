# 05: Conversa do Planejador (camada 2, modelo no Workers AI)

**What to build:** O Admin pergunta em linguagem natural ("quais Rotas do João estão mais longas esta semana?") e recebe resposta com os números das fatias 02 a 04, a fonte e a data de cada um. O modelo só escolhe e chama as funções como ferramentas e redige o texto: não recebe SQL, não calcula e não escreve no sistema. O Master liga a conversa por Empresa, e ela nasce desligada. Spec: `agentes-planejador-de-rotas`, seção "Camada 2"; ticket 32, decisões 5, 8 e 13 e princípios de auditoria e LGPD.

**Blocked by:** 03; 09 (aba Agentes e tela de conversa, que esta ficha liga ao modelo); e o conjunto de avaliação em português (primeiro critério abaixo).

**Status:** ready-for-agent

- [ ] **Antes de fixar o modelo:** conjunto de avaliação de 20 a 30 perguntas reais em português, versionado no repositório, com a resposta esperada por pergunta; rodar em `glm-4.7-flash` e `gemma-4-26b-a4b-it` e registrar no ticket 32 o acerto da escolha da ferramenta e do número citado. O modelo escolhido sai desse resultado.
- [ ] Interface própria `LanguageModel` (mensagens e ferramentas entram; texto, chamadas de ferramenta e Neurons gastos saem); implementação Workers AI atrás dela; modelo falso nos testes.
- [ ] Ferramentas = as funções das fatias 02 a 04 e das configurações, cada uma com esquema de entrada validado; o modelo só chama ferramenta declarada; texto livre do Admin é entrada não confiável e não amplia ferramenta.
- [ ] Nenhum agente escreve no sistema: nenhuma ferramenta de escrita existe; aplicar ordem continua pelo botão do Admin.
- [ ] Regras da Empresa em texto livre ("Rota acima de 120 km por dia é alta") guardadas por Empresa como contexto de leitura; memória nova só depois de aprovação do Admin.
- [ ] LGPD: nomes de Promotor e PDV e coordenadas saem da entrada do modelo quando não forem necessários (identificadores neutros, nomes devolvidos pelo sistema na resposta).
- [ ] Quando não souber, o agente diz que não sabe e o que falta (incluindo "retorno só pela Classe"), com a completude da fatia 03.
- [ ] Chave por Empresa, desligada por padrão, ligada pelo Master na Central (ticket 31): decidir entre recriar `company_switches` (o `CHECK` fechado em três chaves exige recriar a tabela) e tabela própria `company_agents` (`agent_key`, `enabled`, limite diário), e registrar a decisão.
- [ ] Registro de uso por Empresa: pergunta, ferramentas chamadas, resposta, modelo, Neurons gastos, hora e nota boa ou ruim do Admin; teto diário por Empresa que corta com aviso claro quando acabar.
- [ ] Rotas só para `admin`, só da própria Empresa; Master vê o uso medido por Empresa.
- [ ] Revisão de 24/12/2026: as ferramentas leem o transporte, o consumo e o preço do litro **de cada Promotor** (ficha 08), e o agente nunca ordena nem compara Promotores por km ou custo (ADR 0007). A tela de conversa é a da ficha 09; esta ficha só troca o "agente ainda não está ligado" pela resposta do modelo.
- [ ] Testes: só chama ferramenta declarada; texto malicioso não amplia ferramenta; nome e coordenada não vão na entrada do modelo quando não precisam; limite diário corta; registro grava Empresa, modelo e Neurons; Empresa A nunca recebe dado da B; conversa desligada responde como desligada.
- [ ] Não liga em produção antes do parecer do ticket 19 (dado fora do Brasil).
