# Agentes de IA especialistas por Empresa

Type: grilling
Status: in-progress
Blocked by: 19 (jurídico: dado fora do Brasil; vale também para enviar dado a um provedor de IA)
Map: ../map.md

## Pedido do dono do produto

Adicionar agentes de IA especialistas, um grupo por Empresa cadastrada, que o Admin usa escrevendo em linguagem natural. Cada especialidade pode ter um personagem. Os agentes ficam mais úteis conforme a Empresa alimenta mais informação. Vendido por Empresa.

## Decisões já tomadas (conversa de 23/12/2026)

1. **Quem usa:** só o Admin da Empresa. Supervisor, Diretoria e Promotor não usam agentes nesta fase.
2. **Quem alimenta:** só o Admin. O Supervisor não alimenta.
3. **Isolamento absoluto entre Empresas.** O que uma Empresa alimenta nunca serve a outra. Sem comparação anônima entre Empresas. Se o provedor de IA for externo, o contrato tem de proibir o treino com esses dados.
4. **Venda por Empresa:** a Central Master (ticket 31) liga cada agente por Empresa, com limite de uso e custo medido por Empresa.
5. **Interface:** o Admin escreve em linguagem natural, no painel. Também escreve regras da Empresa em texto livre ("nossa meta de Cobertura é 90%"), que o agente guarda como contexto.
6. **Personagens:** cada especialidade pode ter nome, tom e avatar (persona), sobre um motor único. A persona define o escopo (o que sabe e que ferramentas usa); criar um personagem novo é configuração.
7. **Duas especialidades de partida:**
   - **Planejador de Rotas:** se a Rota faz sentido (distância, gasto com combustível, retorno do PDV).
   - **Analista de dados:** analisa os números da Empresa, monta dashboards para apresentação e faz análises individuais de Promotores.

8. **Primeira versão sem custo de terceiros** (23/12/2026). Nesta versão nenhum serviço pago entra: nem provedor de rotas, nem modelo de IA. Evolui para pago quando houver mais Empresas. Consequências: o provedor de matriz começa gratuito (ver "Provedor de rotas") e o modelo roda na própria Cloudflare (Workers AI, dentro da franquia gratuita, a verificar) até o volume pedir outra coisa. O desenho mantém **interfaces próprias** para o provedor de matriz e para o modelo, de modo que trocar para um pago não mexa nos agentes.

9. **Retorno do PDV: começa pela Classe A, B ou C, depois a planilha de venda** (23/12/2026). A primeira versão do Planejador mede o retorno só pela Classe que o Admin já dá ao PDV. Numa etapa seguinte o Admin passa a carregar uma planilha de venda por PDV (período e valor, a definir), no mesmo padrão das planilhas de importação existentes, e o Planejador cruza distância, Frequência e venda. A integração automática com o sistema comercial continua no ticket 27. Enquanto não houver venda, o agente diz que o "retorno" é só pela Classe e não calcula retorno financeiro.

10. **Custo do Planejador: só distância e combustível** (23/12/2026). Sem salário, sem hora e sem custo por Promotor nesta fase. O combustível sai de dois parâmetros que o Admin cadastra por Empresa: preço do litro e consumo médio (km por litro). *(Revisto em 24/12/2026 pela decisão 15: passam a ser por Promotor; a regra de não ter salário nem hora continua.)* Isto confirma a restrição herdada (ADR 0007; tickets 02, 16 e 20). Custo com pessoal só volta a ser discutido depois do parecer jurídico do ticket 16.

11. **Personagens: nome simples por função, só os dois de partida** (23/12/2026). Os agentes se chamam **Planejador de Rotas** e **Analista de dados**, sem nome próprio nem gênero. Nenhum terceiro agente entra agora. O nome serve só para o Admin saber com quem fala; escopo, ferramentas e limites vêm do motor único (decisão 6). Trocar por personagem com nome próprio depois não mexe no motor. Tom: o Planejador é objetivo e marca "estimativa" quando o número não é exato; o Analista mostra de onde veio cada número e apresenta dados sem opinar sobre pessoas.

12. **Dashboards: tela dentro do sistema, com botão "Baixar PDF"** (23/12/2026). O Analista de dados devolve uma especificação de gráfico e a interface desenha na tela (tokens `--pdv-*`). Um botão baixa a mesma tela em PDF para levar à reunião. PowerPoint fica fora desta fase. O PDF é gerado no aparelho do Admin, a partir da tela já carregada: não custa nada por Empresa (decisão 8) e não leva dado que o Admin não estivesse vendo. Como gerar (layout de impressão do navegador ou biblioteca que baixa o arquivo direto) fica para a especificação técnica; o repositório ainda não tem geração de PDF. A tela e o PDF mostram a fonte e a data de cada número (princípio de rastreabilidade).

13. **Modelo: Workers AI no piloto, outras fontes e preço por uso depois** (23/12/2026). Este é um projeto piloto. O modelo roda no Workers AI da Cloudflare, dentro da franquia gratuita, com um modelo candidato (`glm-4.7-flash`, comparado ao `gemma-4-26b-a4b-it`). Mais adiante o desenho olha outras fontes de IA e o preço para as Empresas passa a ser calculado em cima do uso medido, não antes. Pesquisa de 23/12/2026, que sustenta isto:
    - **Franquia:** 10.000 Neurons por dia por conta Cloudflare, somando todas as Empresas; zera às 00:00 UTC; acima disso a chamada falha. Pago: plano Workers Paid (US$ 5 por mês) e US$ 0,011 por 1.000 Neurons.
    - **Ordem de grandeza (estimativa nossa, não da Cloudflare):** com 3 chamadas ao modelo por pergunta, cerca de 3.000 tokens de entrada e 400 de saída por chamada, o `glm-4.7-flash` gasta cerca de 93 Neurons por pergunta (cerca de 107 perguntas por dia na franquia, para todas as Empresas) e o `gemma-4-26b-a4b-it` cerca de 115 (cerca de 87 por dia). No plano pago, mil perguntas custam cerca de US$ 1,3, fora a mensalidade. Serve para piloto com uma Empresa.
    - **Modelos só do plano pago:** Kimi K2.6 e K2.7-code, GLM-5.2, 5.3 e 5.3-flash, DeepSeek V4, Inkling 2 small. Ficam fora do piloto.
    - **Não confirmado:** nenhuma página da Cloudflare diz que o modelo entende português nem quais modelos chamam ferramentas. O `glm-4.7-flash` declara 100+ idiomas e chamada de ferramentas em várias voltas, o Gemma declara 140+ idiomas, mas só teste real decide.
    - **Antes de fixar o modelo:** montar 20 a 30 perguntas reais em português sobre os dados e rodar nos candidatos (conjunto de avaliação do princípio de auditoria).
    - **Catálogo muda:** a Cloudflare retira modelos com aviso. Por isso a interface própria para o modelo (decisão 8) vale desde o primeiro dia.
    - **Dado do Admin passa pelo Workers AI:** o ticket 19 continua valendo, mesmo sendo Cloudflare.
    - **Evolução:** ao entrar a segunda Empresa, ir para o Workers Paid; outras fontes de IA (inclusive externas, com o jurídico) entram na avaliação quando o piloto der números de uso reais. Cada pergunta registra Empresa, agente, modelo e Neurons gastos, para o preço sair do uso medido.

14. **Provedor de rotas: recomendação aprovada** (23/12/2026). Ordem de entrega: (0) estimativa própria (linha reta vezes fator de circuidade, sempre rotulada "estimativa"); (1) OpenRouteService hospedado atrás de interface própria "provedor de matriz", com cache por par de PDVs no D1 (guardando a versão da coordenada de cada PDV) e linha reta como plano de reserva, só depois de a HeiGIT confirmar o uso comercial e com limite de uso por Empresa; (2) servidor próprio ou provedor pago quando o volume pedir, sem mexer no Planejador. **Pendente fora do código:** a pergunta sobre uso comercial do plano gratuito precisa ser feita à HeiGIT por uma pessoa; sem a resposta, o degrau 1 não entra. Conferir preços nas páginas oficiais antes de vender.

15. **Transporte, consumo e preço do litro por Promotor** (24/12/2026). O dono do produto trocou o consumo único por Empresa (decisão 10) por dados do Promotor, perguntados no cadastro dele: meio de transporte (carro, moto, a pé ou transporte público); para carro e moto, consumo em km por litro, tipo de combustível e preço do litro da região (o preço varia por região). Moto gasta combustível. A pé: o km aparece e o custo não é calculado, sem tratar como falta de dado. Transporte público tem custo em dinheiro (passagem). O custo por pessoa é visível só ao Admin e **nunca em comparação nem ranking entre Promotores** (ADR 0007). Passagem é despesa de deslocamento, não salário nem hora: o Admin informa o valor e a Rota conta uma por perna entre PDVs; a Empresa vê esse custo por Rota e por período. Há também a opção **"não se aplica"**: sem custo, sem usar o padrão da Empresa e sem contar como pendência; quem ainda não tem cadastro continua no padrão da Empresa. Fichas `agentes-planejador-de-rotas/08` e `09`.
16. **Os agentes ficam numa aba Agentes, com chat** (24/12/2026). O Planejador de Rotas é um agente de conversa, não uma tela de análise: o Admin abre a aba Agentes, vê o catálogo, escolhe o agente e conversa. A análise por código das fichas 01 a 04 vira o conjunto de ferramentas do agente. A Rota vem da aba Rotas de Visita. Começadas em 24/12/2026: conversa na ficha 05 e aba na ficha 10 de `agentes-planejador-de-rotas`. A conversa só responde na homologação até o ticket 19.
17. **Exceção à regra de movimento seco na aba Agentes** (24/12/2026). O dono do produto autorizou mais animação e motion só nesta aba (transição do catálogo para a conversa, entrada de mensagens, "pensando", escrita da resposta). O resto do sistema segue o `design/DESIGN.md` de 16/12/2026 (seco e tátil). "Reduzir movimento" continua desligando tudo.
18. **Teste na máquina local com chave de API gratuita** (24/12/2026). Para testar a conversa sem publicar, o `npm run dev` usa a Groq (`openai/gpt-oss-120b`), só com dado fictício; produção e homologação ignoram a chave. Não muda a decisão 13: o piloto publicado continua no Workers AI, e o modelo definitivo é avaliado nele. Como usar: `docs/runbooks/agente-planejador.md`.
19. **O Planejador sai do menu e mora dentro do agente** (30/12/2026). A tela separada em Indicadores podia fazer o usuário se perder. O agente é **uma conversa só** (a primeira versão, com três abas, foi recusada pelo dono do produto no mesmo dia): o sistema pergunta ao Admin, sem IA, o que falta (transporte de cada Promotor, combustível de reserva, regras), grava a resposta e deixa editar em "O que o agente já sabe"; o resumo do período e a análise de uma Rota são perguntas prontas, calculadas por código. Assim funciona com a conversa desligada ou sem modelo, e a camada 1 continua de todo Admin (decisão de 23/12/2026). Pergunta livre só onde há modelo. Fecha o item "destino da tela Planejador" da ficha 10. Ajuste no mesmo dia, depois do dono do produto ver o agente perguntar sobre um Promotor que ele não tinha escolhido: o agente pergunta primeiro **sobre quem** (um Promotor ou todos), e o resto segue a escolha; o transporte só é perguntado com um Promotor escolhido, nunca em "Todos". "Todos" é uma varredura do dia que aponta o que corrigir em cada Rota, em ordem alfabética, sem km total por Promotor (ADR 0007 continua valendo).
20. **Informações importantes** (30/12/2026). Constrói a parte de "regras em texto livre" da decisão 5: um texto por Empresa e agente (até 2.000 caracteres), escrito só pelo Admin e lido em toda conversa, com os nomes do cadastro trocados por códigos. O agente nunca grava nele.

## Princípios propostos (a confirmar)

- **Lê e sugere; nunca age sozinho.** O Planejador cria rascunho de Rota e o Admin publica. Nenhum agente escreve no sistema sem o Admin.
- **Ferramentas, não SQL livre.** O agente chama consultas prontas, já filtradas pelo papel e pela Empresa do Admin. Texto livre (Justificativas, observações) é entrada não confiável: o agente não tem ferramenta de escrita, para a injeção de instruções não ter efeito.
- **Cálculo no código.** Distância, combustível, Cobertura e Nota saem do código; a IA interpreta e recomenda.
- **Dashboards:** o agente devolve a especificação do gráfico e a interface desenha com os componentes do sistema. Sem código nem HTML gerado.
- **Diz quando não sabe.** Cada agente declara os dados de que precisa e mostra um indicador de completude ("Planejador de Rotas: 40%; faltam venda por PDV e consumo do veículo"). Cada número mostra a fonte e a data.
- **Memória aprovada.** O que o agente aprende na conversa só entra no contexto depois de o Admin aprovar.
- **Auditoria e avaliação.** Guardar pergunta, resposta, ferramentas chamadas e custo, por Empresa. O Admin marca respostas boas e ruins, e isso vira conjunto de testes por Empresa.
- **LGPD:** nome e coordenada saem do texto enviado ao modelo sempre que a pergunta não precisar deles. Cada dado alimentado tem finalidade, prazo de guarda e quem pode apagar.

## Restrições herdadas de decisões anteriores

- **Sem salário nem horas.** O custo por Visita, a duração média e as Visitas por hora estão fora (ADR 0007; risco de controle de horário, art. 62, I, da CLT; tickets 02, 16 e 20). O "custo" do Planejador é distância, combustível e, para quem usa transporte público, a passagem (decisão 15); a "análise individual" do Analista não usa horas. Pendente com o jurídico (ticket 16).
- **Retorno do PDV:** hoje só existe a Classe A, B ou C dada pelo Admin; volume e venda ficam para a integração (ticket 27).
- **Distância e combustível:** os PDVs têm latitude e longitude, mas "controle de despesas e quilometragem" ficou fora da fase 1 e o cálculo de trajeto por ruas saiu (ticket 13). Linha reta dá para estimar; por ruas exige provedor de rotas, que receberia só endereços de PDV.
- **Permissões:** o agente herda o escopo do Admin. A Diretoria não vê posição individual (ticket 20) e não usa agentes.

## Provedor de rotas do Planejador (pesquisa de 23/12/2026)

O Planejador não precisa de um provedor de rotas completo: precisa de uma **matriz de distâncias** (km e minutos entre cada par de PDVs). A ordem das paradas é calculada no código a partir da matriz.

| Opção | Custo | Ponto de atenção |
|---|---|---|
| OpenRouteService (hospedado) | Gratuito; limite diário de 500 matrizes e 40 por minuto | Atribuição ao OpenStreetMap obrigatória; **termo de uso comercial não encontrado, confirmar com a HeiGIT** |
| Servidor próprio (OSRM, Valhalla ou GraphHopper com o mapa do Brasil) | Sem custo por consulta; paga a máquina | Não roda no Worker, exige servidor à parte; o OSRM público (demo) não serve para produção |
| Mapbox Matrix | 100 mil elementos grátis por mês, depois US$ 2 por mil (fonte: comparativo de terceiros) | Termos padrão proíbem guardar o resultado |
| Google Routes (matriz) | 10 mil elementos grátis, depois US$ 5 por mil (fonte: comparativo de terceiros) | Melhor dado de trânsito, o mais caro; restringe guardar resultado |
| HERE Matrix | Fontes divergem sobre a franquia grátis | Confirmar na página oficial |

**Critério que decide:** poder guardar cada par de PDVs no D1. A distância entre dois PDVs quase não muda; com cache, cada par é consultado uma vez. As opções baseadas em OpenStreetMap permitem guardar; Mapbox e Google, pelos termos padrão, não. Estimativa (não medida): uma Rota de 15 PDVs gera 225 pares; sem cache, 30 Rotas por dia dariam cerca de 200 mil elementos por mês.

**Privacidade:** só coordenadas de PDV saem do sistema, que não são dado pessoal. Nenhuma coordenada de Promotor vai a terceiro.

**Trânsito:** as opções OpenStreetMap dão distância e tempo sem trânsito, o que basta para planejar a Rota; horário exato exigiria Google ou HERE.

**Versão sem custo (decisão 8):** os dois riscos do plano gratuito do OpenRouteService são o limite compartilhado (500 matrizes por dia na chave, somando todas as Empresas) e a dúvida se o plano gratuito vale para um produto vendido a Empresas (a página dos planos fala em "free single end user"; termo comercial não encontrado). Por isso o degrau zero não depende de terceiro:
- **Estimativa própria:** distância em linha reta entre os PDVs, multiplicada por um fator de circuidade (urbano costuma ficar em torno de 1,3; a calibrar com o dado real), mostrada como "estimativa" e nunca como km exato. Sem custo, sem fornecedor, sem dado fora do sistema.
- **Refino opcional:** OpenRouteService para a matriz real, só depois de a HeiGIT confirmar o uso comercial, com cache por par e limite de uso por Empresa para ninguém esgotar a cota das outras.

**Recomendação (aprovada em 23/12/2026, decisão 14):**
0. Entregar primeiro a estimativa própria (acima), que já responde "a Rota faz sentido?" com ordem de grandeza.
1. Começar com o OpenRouteService hospedado atrás de uma interface própria ("provedor de matriz"), com cache por par de PDVs no D1 (guardando a versão da coordenada de cada PDV, para refazer o par quando o PDV mudar de lugar) e distância em linha reta como plano de reserva.
2. Migrar para servidor próprio ou provedor pago quando o volume por Empresa pedir. A interface própria evita mexer no Planejador.
3. Antes de vender, confirmar o uso comercial do plano gratuito com a HeiGIT e conferir preços nas páginas oficiais dos provedores.

Não verificado: preços de Mapbox e Google vêm de sites comparativos; o tamanho do mapa do Brasil e a memória que um servidor próprio exige não foram levantados.

## Primeira versão proposta do Planejador (com o que existe)

Km estimado por Rota; km por Visita concluída; PDVs fora do caminho; PDV de Classe C visitado acima da Frequência; custo de combustível por parâmetros da Empresa (preço do litro e consumo médio); retorno do PDV pela Classe até haver venda no sistema.

## Perguntas abertas

1. ~~Retorno do PDV~~ Respondida (decisão 9): Classe primeiro, planilha de venda depois. Falta definir o layout da planilha de venda (período, valor, chave do PDV) quando essa etapa começar.
2. ~~Custo~~ Respondida (decisão 10): só distância e combustível, sem salário nem horas. Falta definir onde o Admin cadastra preço do litro e consumo médio, e se o consumo é um só por Empresa ou por Promotor/veículo.
3. ~~Personagens de partida~~ Respondida (decisão 11): nome simples por função, só Planejador de Rotas e Analista de dados.
4. ~~Dashboards para apresentação~~ Respondida (decisão 12): tela com botão "Baixar PDF"; PowerPoint fora.
5. ~~Onde roda o modelo~~ Respondida (decisão 13): Workers AI no piloto; outras fontes e preço por uso depois.
6. **Preço e limite:** como o uso entra no plano de cada Empresa (franquia mensal de perguntas, por agente ou geral). Decisão 13: o preço será calculado em cima do uso medido do piloto; por ora não há preço nem limite fechado.
7. ~~Provedor de matriz de distâncias~~ Respondida (decisão 14): recomendação aprovada. Resta a pergunta de uso comercial à HeiGIT, a fazer por uma pessoa.

## Fora do escopo desta fase

- Agente que escreve no sistema (aprovar Justificativa, publicar Rota, alterar cadastro).
- Uso por Supervisor, Diretoria ou Promotor.
- Comparação entre Empresas.
- Reconhecimento de imagem (ruptura e planograma pela foto): segue como fase futura do mapa.
