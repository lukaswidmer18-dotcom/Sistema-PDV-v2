# Spec: Revisão, antifraude e Justificativa

Status: ready-for-agent

Origem: tickets de decisão 10 (Antifraude), 09 (Fluxo da Visita), 05 (Perfis e permissões), 12 (Nota de Execução Perfeita), 13 (Frequência e Rotas), 08 (Sincronização offline), 20 (Relatórios e painéis) e 29 (Telas do app); ADRs 0005 e 0006; `GLOSSARY.md` (seções Execução, Medição e Antifraude). Tickets de implementação em `issues/`.

## Problem Statement

O Admin e o Supervisor precisam olhar as Visitas que merecem atenção, mas hoje a Revisão do sistema só sabe de três motivos de entrada: Visita fora da Rota, Visita incompleta sem Foto de fachada e Visita encerrada pelo sistema por esquecimento. Não existe nenhum Sinal calculado pelo servidor (distância até o PDV, salto impossível, Visita curta, relógio, atraso, foto repetida, foto não recebida, duplicada). A decisão do revisor é só uma nota de texto: não há veredito "sem problema" ou "suspeita", o Admin não reverte o Supervisor, a Visita nunca volta para a fila quando chega um Sinal novo e não há marcação manual. O Supervisor e o Admin não têm como saber se um limite está apertado demais, nem se um Promotor reincide.

Do lado do Promotor, a Justificativa (explicação de um PDV da Rota que não recebeu Visita completa) está decidida nos tickets 05, 09, 12 e 13, mas não existe no sistema. Com isso todo PDV de Rota fechada sem Visita completa conta como não visitado na Cobertura e no Ranking, o Promotor não tem como explicar uma loja fechada, e o Admin não tem como corrigir uma Rota de dia fechado montada errada.

Na v1, "Promotor no local e GPS em outro lugar" deu muito problema. O risco central desta spec é repetir isso: o sistema não pode acusar, bloquear ou punir por Sinal. O falso positivo pesa mais que a fraude não detectada.

## Solution

O servidor passa a calcular Sinais ao receber cada registro e põe a Visita "a revisar", com o tipo do Sinal, o valor medido, o limite da época e a referência usada. Nunca bloqueia o Promotor, nunca muda nota, Cobertura ou Ranking e nunca usa a palavra "fraude": só uma pessoa (Supervisor da Região ou Admin) dá o veredito "suspeita". A lista de revisão é uma só, com filtro por motivo e por Região; o revisor fecha como "sem problema" ou "suspeita" com nota, pode marcar à mão qualquer Visita, e o Admin reverte o Supervisor. Sinal novo que chega depois de um "sem problema" devolve a Visita à fila.

Cada PDV aprende, só com dado confirmado, uma posição de referência e uma duração típica de Visita. Os limites globais são constantes do sistema que nunca se autoajustam. Um relatório de calibração mostra quanto de cada Sinal foi fechado como "sem problema", e um indicador de reincidência por Promotor informa sem consequência automática.

A Justificativa passa a existir: o Promotor a pede para um PDV da Rota sem Visita completa, em até 2 dias; o Supervisor da Região ou o Admin aprova ou reprova; a aprovada fica neutra na Cobertura e no Ranking, sem componente próprio. O Admin registra Justificativa em nome do Promotor, sem prazo, para corrigir Rota de dia fechado, e ela já nasce aprovada.

## User Stories

### Sinais automáticos (Admin e Supervisor)

1. Como Supervisor, quero que uma Visita cuja Foto de fachada foi tirada muito longe do PDV apareça na minha lista "a revisar", para eu conferir sem depender de o Promotor avisar.
2. Como Admin, quero que o Sinal de distância só dispare quando a distância descontada a precisão passar de 1 km, para o sistema não marcar Visita boa por GPS impreciso dentro da loja.
3. Como Admin, quero que leitura ruim (precisão pior que 500 m, leitura com mais de 2 min ou ausência de posição) só fique registrada como "leitura sem precisão", para a permissão negada nunca virar Sinal.
4. Como Supervisor, quero que a distância no encerramento da Visita seja um Sinal separado da distância na Foto de fachada, para saber em que momento a posição ficou fora.
5. Como Supervisor, quero ver o valor medido, o limite da época e a referência usada em cada Sinal ("fachada a 1,4 km do PDV, precisão 20 m, referência: cadastro"), para decidir sem refazer a conta.
6. Como Admin, quero que PDV sem coordenada não gere Sinal de distância e apenas registre o dado, para o cadastro incompleto não encher a fila.
7. Como Supervisor, quero que um salto impossível entre duas posições do mesmo Promotor no mesmo dia (acima de 200 km/h e de pelo menos 10 km líquidos) marque a Visita, para detectar GPS falso por heurística.
8. Como Supervisor, quero que só leituras de precisão boa (até 500 m) entrem na conta do salto, para a leitura ruim não gerar Sinal.
9. Como Supervisor, quero que uma Visita completa curta demais (abaixo de 30% da mediana do PDV, com piso de 1 min) seja marcada, para perceber visitas "de passagem".
10. Como Admin, quero que PDV com menos de 5 Visitas de histórico use o piso fixo de 3 min, para o sistema não inventar uma mediana sem dado.
11. Como Admin, quero que Visita incompleta nunca dispare o Sinal de Visita curta e que não exista Sinal de Visita longa, para só avaliar o que foi concluído.
12. Como Supervisor, quero que a Visita seja marcada quando o envio chegar mais de 48 h depois do fato, para saber de registros feitos muito tempo atrás.
13. Como Supervisor, quero que a segunda Visita completa do mesmo PDV no mesmo dia (recusada pelo banco) marque a primeira Visita, para o Admin tratar a cópia guardada.
14. Como Admin, quero que um Sinal por tipo por Visita guarde o pior valor medido, para dez registros com relógio errado não virarem dez linhas.
15. Como Admin, quero que o servidor avalie cada Sinal uma única vez, ao receber, para mudar um limite ou corrigir a coordenada do PDV depois não reescrever sinais antigos.
16. Como Admin, quero que Sinal, "a revisar" e "suspeita" nunca mudem a nota, a Cobertura, o Ranking nem o acesso do Promotor, para só a anulação mudar números.
17. Como Admin, quero que o servidor grave e marque em vez de recusar quando o Sinal indicar algo, para nenhum Promotor perder registro por causa de heurística.
18. Como Admin, quero ver como informação, sem disparar nada, o IP do envio, a precisão ou velocidade perfeitas ou nulas e a coordenada idêntica entre Visitas, para ter contexto no detalhe da Visita.

### Sinais de relógio, fora de ordem e foto

19. Como Supervisor, quero que a divergência de mais de 5 min entre o instante bruto do aparelho e o instante corrigido pelo servidor marque a Visita, para detectar relógio mexido.
20. Como Supervisor, quero que instante corrigido mais de 2 min depois do recebimento (futuro) marque a Visita, para detectar data adiantada.
21. Como Supervisor, quero que registro anterior à Foto de fachada, ou sem fachada, marque a Visita, para ver quando a ordem do fluxo foi quebrada.
22. Como Supervisor, quero que uma foto com o mesmo checksum de outra foto da Empresa marque a Visita posterior, para detectar foto reaproveitada.
23. Como Supervisor, quero que o detalhe das duas Visitas mostre "mesma foto da Visita X", mesmo que só a posterior ganhe o Sinal, para comparar as duas.
24. Como Promotor, quero que reenviar a mesma foto pelo mesmo registro (retry da fila, mesmo UUID) nunca conte como foto repetida, para a rede ruim não me prejudicar.
25. Como Admin, quero que uma foto não recebida em 7 dias marque a Visita para mim, para saber de envio incompleto.
26. Como Admin, quero que "foto não recebida", "duplicada", "encerrada pelo sistema" e "encerrada à força" só apareçam para mim e não para o Supervisor, para os motivos operacionais ficarem com quem os resolve.
27. Como Supervisor, quero que a Visita que estava "sem problema" volte para "a revisar" quando chegar Sinal novo (por exemplo foto tardia repetida), com o veredito antigo guardado na trilha.

### Revisão e veredito

28. Como Supervisor, quero uma lista única "a revisar" das Visitas das minhas Regiões, com filtro por motivo, para trabalhar em um lugar só.
29. Como Admin, quero a mesma lista para toda a Empresa, com filtro por motivo e Região, para ver o conjunto.
30. Como Supervisor, quero ver a idade de cada item e o destaque do que passou de 7 dias, para não deixar nada esquecido.
31. Como Admin, quero que a Visita nunca saia da lista por silêncio, para "sem decisão" nunca virar "sem problema".
32. Como Supervisor, quero fechar uma Visita como "sem problema" com nota opcional, para liberar a fila mantendo os Sinais guardados.
33. Como Supervisor, quero dar o veredito "suspeita" com nota interna obrigatória de pelo menos 10 caracteres, para registrar por que olhei diferente.
34. Como Supervisor, quero que a nota interna nunca chegue ao Promotor e que o comentário ao Promotor seja um campo separado e opcional, com o aviso "o Promotor lê este comentário", para não vazar a sinalização.
35. Como Admin, quero reverter o veredito do Supervisor com motivo, para corrigir decisão equivocada, e quero que o Supervisor não reverta o meu, para a decisão mais alta prevalecer.
36. Como Supervisor ou Admin, quero marcar à mão qualquer Visita como "a revisar" ou dar "suspeita" sem Sinal, com nota, para registrar uma observação de campo.
37. Como Admin, quero a trilha de cada Visita (quem, quando, veredito e nota), que só cresce, para auditar quem decidiu o quê.
38. Como Admin, quero que "suspeita" não dispare nenhuma ação automática, para anular, corrigir, liberar Aparelho ou desativar usuário serem sempre decisões minhas, separadas.
39. Como Admin, quero que o sistema nunca use a expressão "fraude confirmada", para essa decisão ficar com a gestão.
40. Como Supervisor, quero que uma "suspeita" continue "suspeita" se chegar Sinal novo, apenas acrescentando o Sinal, para o veredito humano não ser desfeito pela máquina.

### Referência por PDV

41. Como Admin, quero que cada PDV tenha uma posição de referência que começa igual à coordenada do cadastro, para o sistema usar um ponto certo para medir.
42. Como Admin, quero que a referência vire a mediana das posições de fachada das últimas 10 Visitas que "ensinam" quando houver 3 ou mais de leitura boa (precisão até 100 m), para o sistema aprender onde a loja realmente é.
43. Como Admin, quero que só ensine Visita sem Sinal de distância ou fechada por um humano como "sem problema", para a deriva automática ficar presa a 1 km do cadastro.
44. Como Admin, quero ver no PDV "referência a 220 m do cadastro" e promovê-la a coordenada do cadastro com um clique, ou ignorar, para só eu mudar o cadastro.
45. Como Admin, quero que o sistema nunca sobrescreva a coordenada que cadastrei, para ter controle do dado.
46. Como Admin, quero copiar a coordenada da Foto de fachada de uma Visita para o PDV com um clique, para corrigir coordenada errada de cadastro.
47. Como Admin, quero ver numa só linha "3 Visitas longe da coordenada, no mesmo ponto" para o mesmo PDV, e fechá-las em lote como "sem problema", para tratar a causa e não cada Visita.
48. Como Admin, quero que a duração típica de Visita de cada PDV aprenda só com Visitas completas sem Sinal ou confirmadas, para a mediana não ser contaminada.

### Calibração e reincidência

49. Como Admin, quero um relatório de calibração por Empresa com a distribuição dos valores medidos de cada tipo de Sinal e a parte fechada como "sem problema", para saber se um limite está apertado demais.
50. Como Admin, quero que mudar um limite seja uma decisão humana por versão do sistema, sem tela de configuração, para o limite nunca mudar sozinho.
51. Como Supervisor, quero um indicador por Promotor das Regiões dele (30 dias: Visitas com Sinal por tipo, parte "sem problema", suspeitas, anuladas), para ver padrão e não evento isolado.
52. Como Admin, quero destaque quando um Promotor passa de 3 suspeitas em 30 dias, sem nenhuma consequência automática, para decidir por conta própria.
53. Como Admin, quero o destaque "pode ser problema do aparelho" quando metade ou mais das últimas 10 Visitas do Promotor tiveram leitura sem precisão, para orientar sobre permissão de localização em vez de desconfiar.

### Justificativa

54. Como Promotor, quero pedir Justificativa para um PDV da minha Rota de hoje ou passada que não recebeu Visita completa, para explicar a loja fechada ou sem acesso.
55. Como Promotor, quero ver "Para justificar" no topo do Histórico, para saber quais PDVs ainda posso explicar.
56. Como Promotor, quero que o app me ofereça criar a Justificativa já com o motivo preenchido quando encerro uma Visita como incompleta, para não digitar de novo.
57. Como Promotor, quero escrever pelo menos 10 caracteres, sem foto, para o pedido ser simples.
58. Como Promotor, quero poder pedir só até 2 dias depois da data da Rota e nunca para data futura, para o prazo ser claro.
59. Como Promotor, quero uma Justificativa por PDV da Rota, que depois de decidida eu não possa reescrevê-la, para o registro ser confiável.
60. Como Promotor, quero ver o estado de cada Justificativa (pendente, aprovada, reprovada) no Histórico, para saber o que mudou na minha Cobertura.
61. Como Supervisor, quero aprovar ou reprovar as Justificativas dos Promotores das minhas Regiões, para decidir quem conheço o contexto.
62. Como Admin, quero aprovar ou reprovar as Justificativas de Região sem Supervisor e de qualquer Região, para nada ficar sem dono.
63. Como Admin, quero que a Justificativa fique sem efeito se uma Visita completa no PDV chegar depois, para a Cobertura contar a Visita.
64. Como Promotor, quero que justificar nunca piore minha nota e que aprovar não me dê crédito de Visita, para o Ranking continuar justo.
65. Como Promotor, quero que a Justificativa aprovada tire a entrada da Cobertura (nem visitada, nem falta), e que reprovada, pendente e sem Justificativa contem como não visitada, para eu saber exatamente o efeito.
66. Como Promotor, quero que meu Ranking continue com posição quando houver Rota fechada, e que eu fique "Sem posição" se só tiver Justificativa aprovada, para a regra não me dar 0 ou 100 por acaso.
67. Como Admin, quero registrar Justificativa em nome do Promotor, com motivo e sem o prazo de 2 dias, para corrigir Rota de dia fechado montada errada ou PDV que fechou.
68. Como Admin, quero que essa Justificativa já nasça aprovada e deixe trilha (quem, quando, motivo), para a correção ser auditável e neutra na Cobertura.
69. Como Admin, quero que não exista "editar Rota passada" nem apagar entrada, só a Justificativa do Admin, para o histórico da Rota ficar intacto.
70. Como Diretoria, quero que a Cobertura agregada de Região e Empresa use os mesmos números com Justificativa aprovada neutra, para o painel agregado bater com o detalhe.

## Implementation Decisions

### Estado atual confirmado (o que existe e o que falta)

- Existe a fila de Revisão: motivos `route_deviation` (audiência Admin e Supervisor), `incomplete_without_facade` (só Admin) e `closed_by_system` (só Admin, criado pela rotina agendada). A decisão grava autor, data e nota (5 a 500 caracteres), por Supervisor da Região ou Admin, inclusive pelo Suporte Primor. Uma decisão tomada é imutável por gatilho de banco e não pode ser reaberta nem apagada.
- Não existem: nenhum Sinal, o veredito "sem problema" ou "suspeita", marcação manual, reversão pelo Admin, reabertura por Sinal novo, motivo "encerrada à força", relatório de calibração, indicador de reincidência, posição de referência, duração típica, comentário ao Promotor, anulação de Visita (só existe a coluna) e a Justificativa inteira.
- O Ranking e a Cobertura existem sem Justificativa: toda entrada de Rota fechada sem Visita completa conta como não visitada. O Ranking recebe números prontos de Cobertura e não precisa mudar a conta; a mudança está na origem do denominador.

### Modelo de revisão e veredito

- A sinalização continua sendo "um Sinal por tipo por Visita" (a restrição de unicidade por Visita e motivo já existe), guardando também valor medido, limite da época, referência usada e instante da avaliação. Os motivos novos entram na mesma lista: distância na fachada, distância no encerramento, salto impossível, Visita curta, envio com atraso, relógio divergente, relógio no futuro, registro fora de ordem ou sem fachada, foto repetida, foto não recebida, Visita duplicada, encerrada à força, marcação manual.
- Motivos só do Admin: encerrada pelo sistema, encerrada à força, foto não recebida e duplicada. Os demais aparecem para Supervisor (Regiões dele) e Admin.
- O veredito é registrado numa trilha que só cresce, separada do estado do Sinal. O estado visível da Visita deriva da última linha: "a revisar" (sem veredito ou reaberta por Sinal novo), "sem problema" ou "suspeita". A imutabilidade de decisões já tomadas deve ser preservada ou deliberadamente substituída por uma trilha equivalente; a reabertura (item 11 do ticket 10) e a reversão pelo Admin não podem apagar nem reescrever linha anterior.
- Regras do veredito: "sem problema" com nota opcional; "suspeita" com nota interna obrigatória de pelo menos 10 caracteres, visível só a Supervisor e Admin; o comentário ao Promotor é campo separado e opcional; a nota interna nunca vai ao Promotor. Admin reverte o veredito do Supervisor com motivo; Supervisor não reverte o do Admin. Quem fecha primeiro fecha. Marcação manual à mão disponível a Supervisor (Regiões dele) e Admin.
- Sinal novo após "sem problema" devolve a Visita a "a revisar" (veredito antigo na trilha); após "suspeita", o Sinal só é acrescentado.
- A Visita "a revisar" conta normalmente em notas, Cobertura e Ranking. Silêncio nunca fecha. A lista mostra a idade e destaca o que passou de 7 dias. Aviso de fila parada é do canal de notificações, fora desta spec.
- Corrigir a coordenada do PDV e promover a referência são só do Admin. Anular continua só do Admin e é outro fluxo (ver Out of Scope).

### Constantes do sistema

Todos os limites são constantes de código, mudam por versão e nunca se autoajustam; cada Sinal guarda o limite da época:

- Distância: dispara com (distância até a referência − precisão) > 1 km. Leitura ruim (precisão pior que 500 m, leitura mais velha que 2 min no instante da foto, sem posição) só registra.
- Salto impossível: mais de 200 km/h e distância líquida de pelo menos 10 km, só leituras até 500 m, mesmo dia local, ordem por instante corrigido, incluindo as leituras de início e fim da Jornada.
- Visita curta: abaixo de 30% da mediana das últimas 10 Visitas completas do PDV que ensinam, com piso de 1 min; menos de 5 Visitas de histórico usa o piso de 3 min; só Visita completa.
- Relógio: divergência bruto versus corrigido acima de 5 min; futuro acima de 2 min depois do recebimento.
- Atraso: recebimento mais de 48 h depois do instante corrigido.
- Foto repetida: mesmo checksum já visto na Empresa, sem janela de tempo, na Visita posterior; reenvio pelo mesmo registro não conta.
- Foto não recebida: 7 dias.
- Reincidência: janela de 30 dias, destaque acima de 3 suspeitas; "pode ser problema do aparelho" com metade ou mais das últimas 10 Visitas com leitura sem precisão.
- Referência por PDV: 3 ou mais Visitas de leitura boa (até 100 m), mediana das últimas 10 que ensinam; deriva automática presa a 1 km do cadastro.

### Referência por PDV

- Cada PDV guarda: coordenada do cadastro (só o Admin altera), posição de referência, quantas Visitas a formaram e a duração típica. A referência começa igual ao cadastro. Só ensina Visita sem Sinal de distância ou fechada por humano como "sem problema". O Admin vê a distância da referência ao cadastro e pode promovê-la ou ignorar.
- A leitura de localização da Foto de fachada precisa ser guardada com precisão e instante (hoje a Visita guarda posição de início e fim e a Foto não guarda coordenada). Esse dado é pré-requisito do Sinal de distância na fachada e da referência. A coordenada nasce na marca d'água só da Foto de fachada, regra do ticket 11.
- Correção em lote: Sinais de distância do mesmo PDV aparecem agrupados; o Admin fecha todos como "sem problema" (e eles passam a ensinar).

### Justificativa

- Uma Justificativa por entrada de Rota (PDV da Rota de hoje ou de dia passado sem Visita completa), com texto de pelo menos 10 caracteres, sem foto. O prazo é de até 2 dias depois da data da Rota, no fuso da Região, nunca data futura. Nasce pendente; o Supervisor da Região ou o Admin aprova ou reprova; decidida, não muda e o Promotor não reescreve. Se uma Visita completa chegar depois, a Justificativa fica sem efeito.
- A origem da Justificativa é guardada: Promotor ou Admin. A do Admin nasce aprovada, com motivo, sem prazo, com trilha. Não existe editar Rota passada nem apagar entrada.
- Efeito na Cobertura (ADR 0005, ticket 12 item 9): aprovada sai do denominador; reprovada, pendente e sem Justificativa contam como não visitada; Visita anulada também conta como não visitada, salvo Justificativa aprovada. A Justificativa não entra na nota por Visita e não é componente do Ranking (Nota média 50 e Cobertura 50 permanecem). Promotor cujo único item é Justificativa aprovada fica "Sem posição". A entrada contada é a da revisão da Rota entregue ao Aparelho (ticket 13).
- O nome "Justificativa" é reservado a esta entidade. O campo de motivo de Visita fora da Rota digitado ao iniciar a Visita já existe com outro significado e não deve ser confundido nem renomeado nesta spec.
- A criação pelo Promotor usa identificador do cliente idempotente para a fila offline adotá-la depois sem mudar o contrato; nesta spec ela é online.

### Permissões e escopo

- Admin: tudo da Empresa; Admin Terceiro herda as permissões de Admin hoje (decisão em aberto no roteiro de homologação, não reaberta aqui).
- Supervisor: só Regiões dele, em lista, veredito, marcação manual e decisão de Justificativa; não corrige coordenada, não anula, não reverte o Admin.
- Promotor: nunca vê Sinal, distância, "a revisar", "suspeita" nem nota interna; vê só o estado da Justificativa e, quando existir, o comentário (exibição fica com o app).
- Diretoria: nenhum dado individual; só a Cobertura agregada.
- A Empresa vem sempre da sessão; os dados de Sinal, veredito e Justificativa moram no banco da Empresa.

## Testing Decisions

- Um bom teste exercita comportamento externo: dado que o Promotor ou a sincronização envia X, a lista de Revisão e as notas mostram Y, sem conhecer tabelas nem funções internas. Não se testa a ordem de queries nem nomes de coluna.
- Seam único: API do Worker pelo harness de testes (`createAppHarness` com `app.request`, banco de controle e banco da Empresa com todas as migrations). Os limites e conversões (distância haversine, velocidade, mediana, regra de ensino, janela de 30 dias, prazo de 2 dias, efeito na Cobertura) ficam como funções puras com testes de lógica, como já se faz para a Nota, o Ranking e a Frequência.
- Modelos de teste existentes (prior art): `tests/review-storage.test.ts` (fila, audiência, Região, Suporte Primor, imutabilidade da decisão); `tests/ranking.test.ts` e `tests/ranking-api.test.ts` (Ranking, Cobertura, empate, "Sem posição"); `tests/performance-api.test.ts` e `tests/performance-queries.test.ts` (Cobertura, escopo de Supervisor e Diretoria); `tests/visit-frequency.test.ts` e `tests/frequency-api.test.ts` (relatórios derivados); `tests/scheduled-closing.test.ts` e `tests/scheduled-api.test.ts` (relógio fixado com `vi.useFakeTimers` para fechamento de dia); `tests/photo-routes.test.ts` e `tests/photo-storage.test.ts` (checksum e idempotência de foto); `tests/execution-score-api.test.ts` (nota gravada na Visita).
- Cada ticket entrega testes de comportamento para: o Sinal ou fluxo novo; o que não deve acontecer (nada bloqueia o Promotor, nota e Cobertura não mudam, leitura ruim não dispara); isolamento entre Empresas; escopo do Supervisor por Região; o Promotor nunca recebe Sinal na API dele.
- Nota por Visita, Cobertura e Ranking devem ter teste de regressão mostrando que Sinal e veredito não alteram números e que só a Justificativa aprovada e a anulação alteram.
- Não há E2E nesta spec. A tela do Promotor ("Para justificar") e as telas do revisor são cobertas por testes de lógica e do harness; teste em navegador é da spec de qualidade e entrega.

## Out of Scope

- Anulação de Visita pelo Admin (motivo, recálculo da nota, efeito em relatórios) e correção de respostas pelo Admin: fluxo próprio, ainda sem endpoint no código.
- Bloquear, impedir ou punir o Promotor por qualquer Sinal; nota manual por Visita; "fraude confirmada" no sistema.
- Hash perceptual de foto, QR code no PDV, detecção de câmera virtual ou root e assinatura inválida como Sinal (fora da fase 1, ticket 10).
- Sinal de Visita longa demais; nível de gravidade por Sinal; ajuste automático de limites ou tela de limites do Admin.
- Notificações (aviso de Visita a revisar, de Justificativa pendente ou decidida e de fila parada) e página Pendências: spec de notificações.
- App do Supervisor (abas Revisar e Justificativas), painel Resumo, exports e Dossiê da Visita em PDF: spec de painéis e Supervisor. Esta spec entrega as APIs e as telas mínimas do painel do Admin e do Supervisor.
- Fila offline: Justificativa pelo Promotor e sinais de relógio e fora de ordem dependem da fila para o caso offline; a fila em si é outra spec.
- Geocodificação do PDV e planilha de coordenadas (spec de importação).
- Exibição do comentário ao Promotor no Histórico (parte do app do Promotor).
- Retenção de coordenadas guardadas dentro de Sinais aos 12 meses (rotina de retenção já existente cobre coordenadas; ajustar o que for novo ao implementar, mantendo o valor medido em metros e a velocidade).

## Further Notes

- **Divergências encontradas entre decisão e código:** (1) o ticket 10 manda "sem problema" com nota opcional e "suspeita" com nota de 10 caracteres; o código exige 5 a 500 caracteres em toda decisão e não tem veredito. (2) O ticket 10 manda reabrir a Visita quando chega Sinal novo após "sem problema" e deixar o Admin reverter; o gatilho de imutabilidade da migration 0024 proíbe reabrir ou reescrever. A trilha de veredito precisa ser uma estrutura que só cresce, sem enfraquecer a prova de decisão já tomada. (3) O ticket 10 supõe a posição da Foto de fachada; o código guarda posição só de início e fim da Visita e da Jornada. (4) O ticket 09 prevê "encerrada à força" pelo Admin; esse caminho não existe. (5) O ticket 12 já diz que Justificativa e Cobertura com Justificativa não foram feitas; o comentário do Ranking confirma que a função só espera os números prontos. (6) O ticket 29 desenha "Para justificar" no Histórico do Promotor e a aba Justificativas do Supervisor no app; aqui só a primeira entra, a segunda é da spec de painéis.
- **Ordem sugerida:** 01 e 07 podem começar já, em paralelo. O ticket 01 é o maior; se não couber numa janela de contexto, dividir por Sinal sem mudar o contrato (distância e Visita curta primeiro, salto, atraso e duplicada depois).
- **Dependências entre specs:** sinais de relógio e fora de ordem esperam a fila offline (instante bruto, corrigido e de recebimento por registro); foto repetida e foto não recebida esperam o armazenamento de fotos definitivo da spec de infraestrutura.
- **Calibração é humana:** os limites (1 km, 500 m, 100 m, 200 km/h, 10 km, 30%, 1 e 3 min, 5 e 2 min, 48 h, 7 dias, 3 suspeitas, 10 Visitas) são ponto de partida sem medição; o teste em aparelho real do ticket 17 pode calibrá-los antes do piloto.
- **LGPD e jurídico:** coordenadas dentro de Sinais seguem os 12 meses do ticket 11 (provisório até os tickets 16 e 19); o texto do Promotor nunca usa "suspeita".
