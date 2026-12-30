# 05: Conversa do Planejador (camada 2, modelo no Workers AI)

**What to build:** O Admin pergunta em linguagem natural ("quais Rotas do João estão mais longas esta semana?") e recebe resposta com os números das fatias 02 a 04, a fonte e a data de cada um. O modelo só escolhe e chama as funções como ferramentas e redige o texto: não recebe SQL, não calcula e não escreve no sistema. O Master liga a conversa por Empresa, e ela nasce desligada. Spec: `agentes-planejador-de-rotas`, seção "Camada 2"; ticket 32, decisões 5, 8 e 13 e princípios de auditoria e LGPD.

**Blocked by:** 03; e o conjunto de avaliação em português (primeiro critério abaixo).

**Status:** in-progress (falta o conjunto de avaliação rodado)

- [ ] **Antes de fixar o modelo:** conjunto de avaliação de 20 a 30 perguntas reais em português, versionado no repositório, com a resposta esperada por pergunta; rodar em `glm-4.7-flash` e `gemma-4-26b-a4b-it` e registrar no ticket 32 o acerto da escolha da ferramenta e do número citado. O modelo escolhido sai desse resultado.
- [x] Interface própria `LanguageModel` (mensagens e ferramentas entram; texto, chamadas de ferramenta e Neurons gastos saem); implementação Workers AI atrás dela; modelo falso nos testes.
- [x] Ferramentas = as funções das fatias 02 a 04 e das configurações, cada uma com esquema de entrada validado; o modelo só chama ferramenta declarada; texto livre do Admin é entrada não confiável e não amplia ferramenta.
- [x] Nenhum agente escreve no sistema: nenhuma ferramenta de escrita existe; aplicar ordem continua pelo botão do Admin.
- [x] Regras da Empresa em texto livre ("Rota acima de 120 km por dia é alta") guardadas por Empresa como contexto de leitura; memória nova só depois de aprovação do Admin.
- [x] LGPD: nomes de Promotor e PDV e coordenadas saem da entrada do modelo quando não forem necessários (identificadores neutros, nomes devolvidos pelo sistema na resposta).
- [x] Quando não souber, o agente diz que não sabe e o que falta (incluindo "retorno só pela Classe"), com a completude da fatia 03.
- [x] Chave por Empresa, desligada por padrão, ligada pelo Master na Central (ticket 31): decidir entre recriar `company_switches` (o `CHECK` fechado em três chaves exige recriar a tabela) e tabela própria `company_agents` (`agent_key`, `enabled`, limite diário), e registrar a decisão.
- [x] Registro de uso por Empresa: pergunta, ferramentas chamadas, resposta, modelo, Neurons gastos, hora e nota boa ou ruim do Admin; teto diário por Empresa que corta com aviso claro quando acabar.
- [x] Rotas só para `admin`, só da própria Empresa; Master vê o uso medido por Empresa.
- [ ] Revisão de 24/12/2026: as ferramentas leem o transporte, o consumo e o preço do litro **de cada Promotor** (ficha 08), e o agente nunca ordena nem compara Promotores por km ou custo (ADR 0007). A aba Agentes e a tela de conversa (ticket 32, decisões 16 e 17) ainda não têm ficha própria: entram aqui quando o dono do produto mandar começar.
- [x] Testes: só chama ferramenta declarada; texto malicioso não amplia ferramenta; nome e coordenada não vão na entrada do modelo quando não precisam; limite diário corta; registro grava Empresa, modelo e Neurons; Empresa A nunca recebe dado da B; conversa desligada responde como desligada.
- [x] Não liga em produção antes do parecer do ticket 19 (dado fora do Brasil).

## Registro da implementação (24/12/2026)

- **Chave:** tabela própria `company_agents` (`agent_key`, `enabled`, `daily_neuron_limit`), sem `CHECK` fechado na chave do agente. Sem linha, desligado. Escolhida para não recriar `company_switches` e para carregar o limite diário.
- **Produção:** o binding `AI` existe só na homologação. É assim que o "não liga antes do parecer" fica garantido no código.
- **Um Promotor por pergunta:** regra do sistema, não do texto de instrução, para não haver comparação (ADR 0007). A lista de Rotas exige o Promotor.
- **Modelo:** `@cf/zai-org/glm-4.7-flash`, provisório. O formato de chamada de ferramenta segue os tipos do Workers e **não foi exercitado no Workers AI de verdade**: os testes usam modelo falso.
- **Conjunto de avaliação:** rascunho de 25 perguntas em `../conjunto-de-avaliacao.md`, esperando as perguntas reais do dono do produto. Falta o executor e a rodada nos dois modelos.
- **Ficou de fora:** regras da Empresa em texto livre (feitas em 30/12/2026, abaixo); retenção de 12 meses do registro de uso.

## Informações importantes (30/12/2026)

- Tabela `company_agent_notes` (migration `0061`): um texto por Empresa e agente, até 2.000 caracteres, com quem alterou e quando. `GET` e `PUT /api/agents/route-planner/notes`, só Admin; gravar vale também com a conversa desligada.
- O texto entra na instrução do modelo depois das regras, com a ressalva de que não as muda e não é fonte de número, e passa pela mesma troca de nomes por códigos.
- O agente não tem ferramenta para escrever nele: só o Admin grava, o que atende "memória nova só depois de aprovação do Admin".
