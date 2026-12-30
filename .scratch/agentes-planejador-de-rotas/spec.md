# Especificação: Planejador de Rotas (agente de IA, primeira especialidade)

Status: ready-for-agent (avalizada pelo dono do produto em 23/12/2026; **revisada em 24/12/2026**: consumo e preço do litro passam a ser por Promotor, perguntados no cadastro, e o agente passa a morar numa aba Agentes com conversa; camada 1 liberada a todo Admin)

Fontes de decisão: ticket 32 (agentes de IA especialistas por Empresa; decisões 1 a 14), ticket 13 (Classe, Frequência, Revisão da Rota), ticket 20 (relatórios; sem custo por Visita), ADR 0007 (localização prova a Visita e não controla jornada), ticket 19 (jurídico: dado fora do Brasil, aberto), ticket 31 (Central Master). Specs vizinhas: `rotas-nota-e-importacao` (Rota, Revisão, Repetição), `revisao-e-antifraude`.

## Problem Statement

O Admin monta as Rotas à mão e hoje não tem como saber se elas fazem sentido. O sistema mostra a Frequência dos PDVs e a Cobertura do Promotor, mas não mostra quantos quilômetros a Rota pede, quanto isso custa em combustível, se um PDV distante está puxando a Rota para fora do caminho, nem se um PDV de Classe C está sendo visitado mais do que a Frequência dele pede. Cada Rota custa distância e combustível, e a pergunta "o PDV está dando retorno?" não tem resposta nenhuma.

## Solution

O **Planejador de Rotas** é o primeiro agente do ticket 32. Só o Admin o usa. Ele **lê e sugere; nunca altera Rota, PDV ou parâmetro** (aplicar uma sugestão passa pela edição de Rota que já existe, com Revisão e autor).

A entrega tem duas camadas, nesta ordem:

1. **Análise por código, sem IA.** Funções puras e telas que calculam: km estimado por Rota, custo de combustível, km por Visita completa, PDVs fora do caminho, PDV de Classe C visitado acima da Frequência, distribuição de km e Visitas por Classe, e uma ordem de paradas mais curta (somente sugestão). Tudo mostrado como **estimativa**, com a origem e a data de cada número. Funciona sem modelo e sem terceiro, e já responde "a Rota faz sentido?".
2. **Conversa em linguagem natural.** Quando a camada 1 existir, o Admin passa a perguntar em texto livre ("quais Rotas do João estão mais longas esta semana?"). O modelo só escolhe e chama as funções da camada 1 (ferramentas) e redige a resposta; ele nunca calcula nem consulta o banco por SQL livre. Modelo no Workers AI do piloto, atrás de uma interface própria (ticket 32, decisões 8 e 13).

A distância vem de uma interface própria, o **provedor de matriz**. O degrau zero é a **estimativa própria**: distância em linha reta entre PDVs vezes um fator de circuidade. Provedor real (OpenRouteService com cache no D1) é uma fatia posterior, bloqueada pela resposta da HeiGIT (ticket 32, decisão 14).

### Revisão de 30/12/2026

A tela **Planejador** sai do menu Indicadores. O agente, na aba Agentes, é uma conversa só: começa perguntando sobre quem o Admin quer ver (um Promotor ou todos; "todos" abre a varredura das Rotas do dia, em ordem alfabética e sem km total por Promotor), o sistema pergunta o que falta e guarda as respostas com edição, e o resumo do período e a análise de Rota (camada 1) são perguntas prontas, calculadas por código, disponíveis mesmo sem modelo. Onde esta especificação diz "tela do Planejador", vale o agente.

### Revisão de 24/12/2026

O dono do produto corrigiu dois pontos do que foi entregue até a ficha 04:

- **O Planejador é um agente de conversa, não uma tela de análise.** Os agentes ficam numa aba **Agentes**: o Admin vê o catálogo, escolhe o agente (o Planejador de Rotas é um deles) e abre o chat. A análise por código das fichas 01 a 04 continua valendo, mas passa a ser o conjunto de **ferramentas** que o agente chama. A tela **Planejador** do menu Indicadores é a base disso; o destino dela (ficar como "ver detalhes" ou sair) se decide quando a aba Agentes existir.
- **Transporte e combustível são do Promotor, não da Empresa.** Ao cadastrar um Promotor, o sistema pergunta como ele se desloca e, quando for o caso, o consumo e o preço do litro da região dele. Isto **substitui** a decisão de 23/12/2026 ("um consumo médio só por Empresa").

A Rota continua vindo da aba **Rotas de Visita** (`src/routes-screen.tsx`), onde o Admin monta as Rotas do dia; o Planejador só lê o que está lá.

## User Stories

### Parâmetros
1. Como Admin, quero cadastrar o preço do litro e o consumo médio (km por litro) da minha Empresa, para o Planejador estimar combustível.
2. Como Admin, quero que, sem esses parâmetros, o Planejador mostre km e avise "combustível não calculado: cadastre preço e consumo", para eu não ler um custo zero como custo real.
3. Como Admin, quero ver quem alterou os parâmetros e quando, para ter trilha.

### Análise de uma Rota
4. Como Admin, quero ver o km estimado de uma Rota, perna a perna, na ordem em que está, para saber o que ela pede.
5. Como Admin, quero ver o combustível estimado da Rota (km, litros e valor), para saber o custo.
6. Como Admin, quero que PDV sem coordenada fique de fora do cálculo e apareça listado ("3 PDVs sem coordenada; km parcial"), para eu saber que o número está incompleto.
7. Como Admin, quero ver quais paradas estão "fora do caminho" (o desvio que cada uma causa), para decidir se o PDV fica na Rota.
8. Como Admin, quero ver uma ordem de paradas mais curta, com os km economizados, sem que a Rota mude sozinha, para decidir se aplico.
9. Como Admin, quero aplicar a ordem sugerida pela edição de Rota que já existe, para a mudança gerar Revisão com meu nome.

### Análise de um período
10. Como Admin, quero ver, por período e Região ou Promotor, a soma de Rotas, km estimado, combustível estimado, Visitas completas e km por Visita completa, para comparar Regiões e semanas.
11. Como Admin, quero ver a distribuição de km e de Visitas por Classe A, B e C, para saber quanto da distância vai para PDV de menor importância.
12. Como Admin, quero ver os PDVs de Classe C visitados antes do vencimento da Frequência, para cortar visita que não precisa.
13. Como Admin, quero que o "retorno" seja dito como "pela Classe" enquanto não houver venda no sistema, e que o agente nunca calcule retorno financeiro, para não inventar número.
14. Como Admin, quero ver o indicador de completude do Planejador (por exemplo "Planejador de Rotas: 40%") e o que falta para subir, para saber quanto confiar.

### Conversa (camada 2)
15. Como Admin, quero perguntar em linguagem natural e receber resposta com os números da camada 1, a fonte e a data de cada um, para poder conferir.
16. Como Admin, quero escrever regras da minha Empresa em texto livre ("Rota acima de 120 km por dia é alta"), que o agente guarda como contexto da Empresa, para ele falar a minha língua.
17. Como Admin, quero que, quando o agente não souber, ele diga que não sabe e o que falta, em vez de chutar.
18. Como Admin, quero marcar cada resposta como boa ou ruim, para a Empresa formar o próprio conjunto de testes.
19. Como Master, quero ligar e desligar a **conversa** do Planejador (camada 2) por Empresa e ver o uso medido por Empresa, para vender e cobrar (ticket 31). A análise por código (camada 1) fica liberada a todo Admin, sem chave.

### Transporte do Promotor (revisão de 24/12/2026)
23. Como Admin, ao cadastrar um Promotor, quero informar como ele se desloca (carro, moto, a pé ou transporte público), para o Planejador estimar o custo certo para ele.
24. Como Admin, para carro e moto, quero informar o consumo (km por litro), o tipo de combustível e o preço do litro da região do Promotor, porque o preço varia de uma região para outra.
25. Como Admin, quero que Promotor a pé tenha km estimado e nenhum custo calculado, sem aviso de erro: a pé não gasta combustível nem passagem.
26. Como Admin, para transporte público, quero informar o valor da passagem do Promotor e ver o custo de passagem da Rota e do período (uma passagem por perna entre PDVs), junto com o combustível, para saber quanto o deslocamento custa à Empresa.
27. Como Admin, quero que o Promotor sem transporte cadastrado não quebre a análise: a tela diz "transporte do Promotor não cadastrado" e usa o padrão da Empresa quando existir (confirmado pelo dono do produto em 24/12/2026).
29. Como Admin, quero marcar o transporte de um Promotor como "não se aplica", para ele ficar sem custo de deslocamento, sem usar o padrão da Empresa e sem aparecer como pendente (ficha 09).
28. Como Admin, quero ver o custo estimado de cada Promotor só para mim e nunca em comparação com outro Promotor, para o dado não virar controle de jornada (ADR 0007).

### Aba Agentes (revisão de 24/12/2026)
29. Como Admin, quero uma aba **Agentes** com o catálogo dos agentes da minha Empresa, para escolher com qual deles falar.
30. Como Admin, quero abrir um agente e conversar com ele em texto livre, vendo quando ele está pensando e quando respondeu, para saber que o pedido foi entendido.
31. Como Admin, quero que um agente desligado pelo Master apareça no catálogo como indisponível, com o motivo, em vez de sumir.

### Isolamento e limites
20. Como Admin de uma Empresa, quero que nada do que eu cadastro ou pergunto apareça para outra Empresa, nem como comparação anônima.
21. Como dono do produto, quero que nenhum agente escreva no sistema, para o Admin continuar sendo o único que muda Rota, PDV e parâmetros.
22. Como dono do produto, quero que o Planejador não compare Promotores por km nem monte ranking de deslocamento, para não virar controle de jornada (ADR 0007).

## Implementation Decisions

### Quem usa
- Só o perfil `admin` (ticket 32, decisão 1). Supervisor, Diretoria, Promotor e `admin_terceiro` recebem recusa clara. A **camada 1 (análise por código) é liberada a todo Admin**, sem chave do Master (decisão do dono do produto, 23/12/2026): não usa modelo nem terceiro e não tem custo por uso. O Master liga só a **camada 2 (conversa)** por Empresa pela Central (ticket 31); sem a chave, as rotas da conversa respondem como desligado. **Atenção, divergência com o código:** `company_switches` (migration 0039) tem `CHECK` fechado em três chaves (`location`, `third_party_map`, `journey_times`) e "sem linha = ligada". O agente é vendido, então a conversa precisa nascer **desligada** e exige uma chave nova; mudar o `CHECK` de uma tabela existente no SQLite pede recriar a tabela. Decidir na fatia 5 entre recriar `company_switches` ou criar tabela própria de agentes por Empresa (`company_agents`, `agent_key`, `enabled`, limite diário), que já serve ao Analista de dados e ao limite de uso.
- Toda consulta filtra por `company_id` e usa o banco operacional da Empresa (`operationDatabase(c)`). Admin de outra Empresa recebe "não encontrado" para Rota e PDV que não são dele.

### Parâmetros de combustível
- Tabela nova `route_cost_settings` no banco operacional, uma linha por Empresa: `company_id` (chave), `fuel_price_cents` (inteiro, centavos por litro, 1 a 5.000), `km_per_liter_tenths` (inteiro, décimos de km por litro, 10 a 400), `updated_by`, `updated_at`. Sem linha, combustível não é calculado.
- **Decidido em 23/12/2026 e revisado em 24/12/2026:** a decisão original era um consumo médio só por Empresa. O dono do produto trocou por **consumo, tipo de combustível e preço do litro por Promotor** (o preço varia por região), perguntados no cadastro do Promotor. Seção "Transporte do Promotor" abaixo. A tabela `route_cost_settings` (ficha 01, migration `0053`) fica como **padrão da Empresa** para Promotor sem transporte cadastrado, (confirmado em 24/12/2026).
- `GET` e `PUT /api/route-planner/settings`, só Admin, com validação de faixa e trilha de quem e quando. Sem salário, sem hora: nenhum campo de pessoal.
- Migration compatível com o código antigo (tabela nova, nada existente muda), rodando nos dois bancos, pelo padrão das migrations recentes (próximo número livre depois de `0052`).

### Transporte do Promotor (revisão de 24/12/2026)
- Cada Promotor tem **um** meio de transporte (não há cadastro de veículo com placa nem vários veículos): `carro`, `moto`, `a_pe`, `transporte_publico` ou `nao_se_aplica`.
- `carro` e `moto` gastam combustível: consumo (km por litro, em décimos, mesma faixa de `route_cost_settings`), tipo de combustível (gasolina, etanol, diesel, a lista final sai da ficha 08) e preço do litro em centavos. O preço é do Promotor porque a região muda o valor.
- `a_pe`: o km estimado aparece e **nenhum custo é calculado**. Não é erro nem lacuna de dado; o texto diz "a pé: sem custo de deslocamento".
- `nao_se_aplica` (ficha 09): escolha gravada pelo Admin. Sem custo, sem padrão da Empresa e sem pendência; o km da Rota continua aparecendo.
- `transporte_publico`: tem custo em dinheiro. **Decidido em 24/12/2026:** o Admin informa o valor da passagem do Promotor e a Rota conta uma passagem por perna entre PDVs (custo da Rota = passagem × número de pernas). A Empresa vê esse custo por Rota e no resumo do período, junto com o combustível. A Rota estima só entre PDVs: a ida de casa ao primeiro PDV continua fora, como hoje.
- Promotor sem transporte cadastrado (todos os existentes, no começo): usa o padrão da Empresa (`route_cost_settings`), se houver (confirmado em 24/12/2026) e, sem ele, mostrar km e "transporte do Promotor não cadastrado".
- **Privacidade e ADR 0007:** o dado é do Admin. O Promotor não vê o custo estimado dele. Nenhuma tela nem resposta do agente ordena nem compara Promotores por km ou por custo; o resumo por Região soma, mas não ranqueia. A passagem é despesa de deslocamento, não salário nem hora.
- Migration nova compatível com o código antigo (tabela nova ligada ao usuário; nada existente muda).
- O cadastro do Promotor pergunta isso no próprio formulário, sem obrigar: o Admin pode pular e completar depois. A completude do Planejador (ficha 03) passa a contar a fração de Promotores com transporte cadastrado no lugar dos "parâmetros de combustível da Empresa".

### Provedor de matriz (interface própria)
- Interface `DistanceProvider` com uma operação: dada uma lista de pontos, devolve as distâncias entre pares e a origem do dado (`"estimativa"` ou `"provedor"`). Injetada nos módulos de rota, como as dependências de `route-copy-routes.ts`.
- Implementação inicial `StraightLineProvider`: `haversineMeters` (já em `src/gps-points.ts`) vezes `ROUTE_CIRCUITY_FACTOR = 1.3`, constante do sistema a calibrar com dado real. Sempre devolve origem `"estimativa"`. Rótulo de tela e de resposta: "estimativa", nunca "km exato".
- Uma implementação com OpenRouteService e cache de pares no D1 é fatia posterior (ver "Fatias"), só depois da HeiGIT confirmar o uso comercial. Não entra neste escopo de código.

### Análise por código (módulo puro, sem I/O)
Arquivo novo `src/route-planner-analysis.ts`, funções puras, testáveis sem banco e sem rede:
- `estimateRouteKm(stops, provider)`: soma das pernas entre PDVs consecutivos na ordem da Rota. Não inclui deslocamento da casa do Promotor (não existe esse dado). Paradas sem coordenada saem do cálculo e voltam numa lista; o resultado traz `partial: true` quando há alguma.
- `fuelCost(km, settings)`: litros = km ÷ consumo; valor = litros × preço; em inteiros (centavos), arredondando uma vez no fim.
- `outOfWayStops(stops, provider)`: para cada parada interna, `desvio = d(anterior, parada) + d(parada, próxima) − d(anterior, próxima)`. Marca como "fora do caminho" a que tem desvio ≥ `OUT_OF_WAY_MIN_KM = 5` e ≥ `OUT_OF_WAY_SHARE = 0,30` do km da Rota. Constantes do sistema, a calibrar. Primeira e última parada medem pela perna única.
- `shorterOrder(stops, provider)`: vizinho mais próximo começando na primeira parada atual, melhorado por 2-opt, para Rotas pequenas (no máximo 40 paradas; acima disso não sugere e diz o motivo). Devolve a ordem nova e os km economizados. **Só sugere**: nada grava.
- `kmByClass(routes, visits)`: o km de cada perna é atribuído ao PDV de chegada; soma por Classe A, B e C, junto com a contagem de Visitas completas por Classe.
- `classCAboveFrequency(visits, frequency)`: Visita completa a PDV de Classe C cujo intervalo desde a Visita completa anterior ao mesmo PDV é menor que o intervalo da Classe C da Empresa (padrão 30 dias, de `frequency_settings`, reaproveitando `src/visit-frequency.ts`). Lista PDV, datas e quantas vezes.
- `completeness(state)`: indicador de 0 a 100. Composição inicial, constantes ajustáveis: 70% pela fração de PDVs ativos com coordenada; 30% pelos parâmetros de combustível cadastrados. Devolve também a lista do que falta, em texto, para a tela mostrar.
- Retorno do PDV: nesta fase, só distribuição por Classe. Nenhuma função calcula venda ou retorno financeiro (ticket 32, decisão 9).

### API (camada 1)
Módulo novo `src/route-planner-routes.ts`, recebendo suas dependências por injeção como os outros módulos de rota, montado em `src/index.ts`:
- `GET /api/route-planner/routes/:routeId/analysis`: km estimado, pernas, combustível (se houver parâmetros), paradas sem coordenada, paradas fora do caminho, origem do dado e data do cálculo. Usa a Revisão vigente da Rota.
- `POST /api/route-planner/routes/:routeId/suggest-order`: ordem sugerida e km economizados. Não grava. Aplicar é `PUT /api/routes/:id/stops` (já existe, gera Revisão).
- `GET /api/route-planner/summary?from=&to=&regionId=&promoterId=`: período de até 92 dias; soma de Rotas, km, combustível, Visitas completas, km por Visita completa, distribuição por Classe, Classe C acima da Frequência, completude. Rotas de hoje em diante entram como "planejadas", separadas das fechadas.
- `GET` e `PUT /api/route-planner/settings`: parâmetros de combustível.
- Todo número devolvido traz `source` (`estimativa` ou `provedor`) e `calculatedAt`.
- Erros em português para a UI, detalhe técnico só no log do servidor. Parâmetros de consulta validados (datas, intervalo máximo, IDs).

### Tela (camada 1)
- Nova aba "Planejador" no painel do Admin, só com tokens `--pdv-*` (design Neobrutalismo GALNAR, `DESIGN_SYSTEM.md`). Duas visões: **Rota** (escolhe Promotor e data; mostra pernas, km, combustível, fora do caminho e o botão "Ver ordem mais curta" com "Aplicar na Rota", que chama a edição existente) e **Período** (cartões e tabela do resumo, filtros por Região e Promotor).
- O indicador de completude fica no topo, com a lista do que falta.
- Toda tela e todo texto dizem "estimativa" ao lado de km e custo.

### Aba Agentes (revisão de 24/12/2026)
- Entrada própria no menu do Admin, **Agentes**. Mostra o catálogo: Planejador de Rotas (ativo quando a Empresa tem a conversa ligada) e, depois, o Analista de dados. Cada cartão tem o nome, o personagem, o que o agente sabe fazer e o estado (disponível, desligado pelo Master, limite do dia).
- Escolher o agente abre a conversa: campo de texto, mensagens do Admin e do agente, indicador de "pensando", resposta com os números, a fonte e a data de cada um (história 15), e botões de nota boa ou ruim (história 18).
- Fichas: a conversa é a 05 e a aba é a 10, começadas em 24/12/2026 por ordem do dono do produto. Funcionam só na homologação até o parecer do ticket 19 (`docs/runbooks/agente-planejador.md`).
- **Movimento (exceção à regra seca):** o dono do produto autorizou mais movimento nesta aba. O princípio "seco e tátil" do `design/DESIGN.md` continua no resto do sistema; na aba Agentes entram transição do catálogo para a conversa, entrada das mensagens, indicador de "pensando" e escrita da resposta. Os tempos e os tokens saem quando a aba for construída e são registrados no `DESIGN.md`. "Reduzir movimento" continua valendo e desliga tudo.

### Camada 2: conversa (detalhar quando as fatias 1 a 5 existirem)
Registrada aqui só no que já está decidido:
- **Interface `LanguageModel`** própria (uma operação: mensagens e ferramentas entram, texto e chamadas de ferramenta saem, mais Neurons gastos). Implementação do piloto no Workers AI; trocar de modelo ou de fornecedor não mexe no Planejador.
- **Ferramentas = as funções da camada 1**, cada uma com esquema de entrada validado. O modelo não recebe SQL, não escreve e não executa nada além delas. Texto livre do Admin é tratado como entrada não confiável.
- **Contexto da Empresa:** regras em texto livre guardadas por Empresa e só entram como contexto de leitura, nunca como instrução que amplie ferramentas. Memória nova só depois de aprovação do Admin.
- **LGPD:** nomes de Promotor e PDV e coordenadas saem da entrada do modelo quando não forem necessários; o modelo vê identificadores neutros e o sistema devolve os nomes na resposta. O ticket 19 continua valendo para o Workers AI.
- **Registro de uso:** tabela por Empresa com pergunta, ferramentas chamadas, resposta, modelo, Neurons gastos, hora e nota boa/ruim do Admin. É a base do preço por uso (decisão 13) e do conjunto de avaliação.
- **Limite:** teto diário por Empresa, para uma Empresa não esgotar a franquia de 10.000 Neurons por dia da conta (somada a todas). Estourou, o agente diz que o limite do dia acabou.
- **Antes de fixar o modelo:** montar 20 a 30 perguntas reais em português e rodar nos candidatos (`glm-4.7-flash` e `gemma-4-26b-a4b-it`); medir acerto da escolha da ferramenta e do número citado.

### Fatias propostas (tracer bullets, para virar tickets depois do aval)
1. Parâmetros de combustível (tabela, API, tela de cadastro).
2. Análise de uma Rota: `estimateRouteKm`, `fuelCost`, endpoint e tela Rota (sem "fora do caminho" ainda).
3. Resumo do período: km por Visita completa, distribuição por Classe, Classe C acima da Frequência, completude, tela Período.
4. Fora do caminho e ordem mais curta, com "Aplicar na Rota" pela edição existente.
5. Interface `LanguageModel`, ferramentas, conversa e registro de uso, ligado pela Central Master. Bloqueada pelo conjunto de avaliação em português.
6. Provedor real de matriz (OpenRouteService, cache de pares no D1, limite por Empresa). Bloqueada pela HeiGIT e pela fatia 2.
7. Planilha de venda por PDV e retorno financeiro. Bloqueada pela definição do layout; o ticket 27 segue tratando da integração.
8. Transporte do Promotor no cadastro (consumo, combustível, preço do litro e passagem por Promotor), com a análise e o resumo passando a usar o transporte de cada Promotor. Revisão de 24/12/2026.

Ordem: 1 libera 2; 2 libera 3 e 4; 5 pode começar depois da 3; 6 e 7 são independentes. Depois da revisão de 24/12/2026: 8 depende só da 01 e muda o que as fatias 02 a 04 leem.

Tickets das fatias em `issues/` (`01` a `08`, mesma numeração).

## Testing Decisions

- Teste só pelo comportamento visível (resposta da API, resultado da função pura), não pela estrutura interna. Cada fatia começa por teste vermelho.
- **Funções puras:** Rota de uma parada, de duas, de muitas; parada sem coordenada; todas sem coordenada; empate de distância; ordem mais curta nunca pior que a atual; Rota acima de 40 paradas não sugere; arredondamento do combustível em centavos; Classe C com intervalo menor, igual e maior que a Frequência; Empresa com Frequência própria e com a padrão.
- **API:** permissão por perfil (cada perfil recusado), Master desligou o agente, isolamento (Rota e PDV de outra Empresa respondem "não encontrado"; resumo nunca soma dado de outra Empresa), parâmetros inválidos, intervalo maior que 92 dias, Rota inexistente, Revisão vigente usada.
- **Aplicar ordem sugerida:** gera Revisão com o Admin como autor (reaproveita os testes de `route-revision`).
- **Camada 2 (quando existir):** modelo falso nos testes; garantir que só chama ferramenta declarada, que texto livre malicioso não amplia ferramenta, que nome e coordenada não vão na entrada do modelo quando não precisam, que o limite diário por Empresa corta, e que o registro de uso grava Empresa, modelo e Neurons.
- Conjunto de avaliação em português (20 a 30 perguntas) versionado no repositório, com a resposta esperada por pergunta.
- O ambiente local roda a suíte com `--pool=vmForks` (ver `CLAUDE.md` e notas do projeto).

## Out of Scope

- Qualquer agente que escreva no sistema; uso por Supervisor, Diretoria, Promotor ou `admin_terceiro`; comparação entre Empresas.
- Analista de dados, dashboards e PDF (próxima especificação; ticket 32, decisão 12).
- Reconhecimento de imagem por IA.
- Salário, horas, custo por Visita, duração da Visita, Visitas por hora e ranking de Promotores por deslocamento (ADR 0007; tickets 02, 16 e 20).
- Km realmente rodado a partir dos pings de GPS: a v2 não tem rastro (ticket 20) e isso viraria controle de deslocamento. O Planejador só estima o km planejado da Rota.
- Traçado por ruas e trânsito em tempo real (ticket 13).
- Retorno financeiro do PDV e planilha de venda (fatia 7); integração automática com o sistema comercial (ticket 27).
- Cadastro de veículo (placa, modelo) e vários veículos por Promotor. O Promotor tem um meio de transporte e um consumo (revisão de 24/12/2026).
- Preço e limite comercial por Empresa (ticket 32, pergunta 6; sai do uso medido no piloto).
- Ligar o agente em produção antes de o ticket 19 (jurídico) responder sobre dado fora do Brasil.

## Further Notes

- **Calibração:** `ROUTE_CIRCUITY_FACTOR` (1,3), `OUT_OF_WAY_MIN_KM` (5), `OUT_OF_WAY_SHARE` (0,30) e os pesos da completude são pontos de partida, não medições. Anotar no ticket quando houver Rota real para comparar com o mapa.
- **Coordenada é a base de tudo.** PDV importado por planilha pode ficar sem coordenada até a geocodificação (spec `rotas-nota-e-importacao`). Com poucos PDVs geolocalizados, o Planejador mostra pouco, e a completude diz isso. Verificar quantos PDVs ativos têm coordenada nas Empresas reais antes de prometer a tela.
- **Revisão da Rota:** a análise usa a Revisão vigente. Rota fechada e analisada depois usa a Revisão entregue ao Aparelho, a mesma da Cobertura, para o km bater com o que o Promotor viu.
- **Rota de hoje em diante** entra no período como "planejada" e nunca no denominador de nada que seja Cobertura.
- **Plano gratuito do Workers AI** é por conta, somando todas as Empresas (cerca de 100 perguntas por dia pela estimativa do ticket 32): serve a uma Empresa piloto. A segunda Empresa pede o Workers Paid.
- **Pendências fora do código:** perguntar à HeiGIT sobre uso comercial do plano gratuito; parecer do ticket 19. Decidido em 23/12/2026: a camada 1 liberada a todo Admin. O consumo médio por Empresa, também de 23/12/2026, foi trocado em 24/12/2026 por transporte, consumo e preço do litro por Promotor. Passagem do transporte público decidida em 24/12/2026: o Admin informa o valor e a Rota conta uma por perna. O padrão da Empresa como reserva para Promotor sem cadastro foi confirmado em 24/12/2026, junto com a opção "não se aplica" (ficha 09).
