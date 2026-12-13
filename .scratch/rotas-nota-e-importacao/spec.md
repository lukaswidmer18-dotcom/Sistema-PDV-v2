# Especificação: Rotas com revisão e Repetição, Nota completa e Importação com desfazer

Status: ready-for-agent

Fontes de decisão (todas `resolved`, nada aqui reabre decisão): ticket 13 (Frequência e montagem de Rotas), ticket 12 e ADR 0005 (Nota de Execução Perfeita), ticket 27 (carga inicial por planilha), ticket 23 item 7 (geocodificação), ticket 29 (telas do Promotor), ticket 05 (perfis). Guias já existentes: runbooks de Frequência de visita, Nota de Execução Perfeita e Carga inicial por planilha.

## Problem Statement

Hoje o Admin monta uma Rota por vez e não consegue corrigi-la: criar uma Rota para um Promotor e uma data que já tem entradas devolve conflito, e as únicas retiradas de PDV acontecem como efeito de trocar a Região ou desativar o PDV. A Rota não tem Revisão, então o servidor não sabe qual versão o Promotor viu; a Cobertura e o Ranking leem a lista atual, o que pune ou premia o Promotor por mudança que talvez nunca tenha chegado ao Aparelho. Não existe Repetição (o Admin refaz a semana toda dia após dia), nem Dia sem Rota, e a única ajuda de cópia é um botão "Replicar semana" que dispara uma criação por dia a partir da tela.

A Nota de Execução Perfeita existe só com os três Pilares do sistema. O Admin não cria Pilares do Checklist nem consegue ajustar os pesos sem chamar a API; o Promotor vê a nota apenas depois de abrir o Histórico, não vê o resultado logo depois de encerrar a Visita e não sabe o que "ainda sincronizando" significa para a nota.

A carga por planilha grava e não desfaz: um lote errado exige conserto manual, e o PDV importado fica sem coordenada, o que desliga o sinal de distância e o mapa do painel até alguém digitar latitude e longitude PDV por PDV.

## Solution

O Admin edita Rotas de hoje e futuras (incluir, retirar e reordenar PDVs) e cada edição vira uma **Revisão da Rota** com autor, hora e o que mudou. O servidor registra qual revisão cada Aparelho recebeu, e a Cobertura passa a medir o Promotor pela revisão que ele recebeu. O Admin monta uma **Repetição** de 1 a 4 semanas por Promotor e o sistema cria as Rotas reais 14 dias à frente, respeitando exceções por edição manual e **Dias sem Rota** marcados por Promotor ou Região. A cópia de Rotas vira uma ação do servidor, por dia ou semana, para outras datas e outro Promotor, com avisos do que ficou de fora.

O Admin cria Pilares do Checklist, marca o que pontua, e ajusta os pesos numa tela com a soma de 100 conferida na hora, gerando uma nova versão de configuração. O Promotor vê o resultado da Visita (nota, Pilares e o que não pontuou, em fatos contáveis) ao encerrá-la, e vê "nota ao sincronizar" enquanto a Visita ainda está na fila.

Na Importação, o Admin desfaz o último lote de cada cadastro por até 7 dias, restaurando valores em vez de apagar, e os PDVs ganham coordenada por geocodificação do endereço, uma única vez, com o pino arrastado e o "lat, lng" colado como saídas manuais sempre abertas.

## User Stories

### Revisão da Rota
1. Como Admin, quero incluir, retirar e reordenar PDVs numa Rota de hoje ou futura, para corrigir a Rota sem apagar e recriar.
2. Como Admin, quero que cada edição gere uma Revisão da Rota com quem editou, quando e o que mudou, para ter trilha de tudo o que o Promotor deveria ter visto.
3. Como Admin, quero ver o histórico de revisões de uma Rota, para explicar por que um PDV contou ou não na Cobertura.
4. Como Admin, quero que Rota de dia fechado fique travada, para ninguém reescrever o passado.
5. Como Promotor, quero ser medido pela Rota que meu Aparelho recebeu, para não ser punido por uma mudança que não chegou a mim.
6. Como Promotor, quero que a Visita que já começou num PDV depois retirado da Rota continue "na rota", para não perder o crédito do que já fiz.
7. Como Supervisor, quero consultar as revisões da Rota dos Promotores da minha Região sem poder editar, para acompanhar mudanças.
8. Como Admin, quero que a importação de Rotas e a troca de Região ou a desativação de PDV também gerem revisão, para que toda mudança de Rota deixe trilha.
9. Como Admin, quero que a Rota de hoje só mude por minha ação, para a Repetição e o sistema nunca mexerem no dia em curso.
10. Como Admin, quero ver uma lista de confirmação ao retirar PDVs de Rotas afetadas por troca de Região ou desativação, para não perder cobertura sem perceber.

### Cobertura pela revisão entregue
11. Como Promotor, quero que a Cobertura do dia use a última revisão que o servidor entregou ao meu Aparelho até o fechamento do dia da Rota, para que o cálculo seja justo.
12. Como Admin, quero que, se nenhuma revisão chegou ao Aparelho naquele dia, valha a revisão vigente às 00:00, para quem nunca sincroniza não escapar da Rota.
13. Como Admin, quero que o fechamento do dia use as 03:00 locais da Região, para a regra ser a mesma de todo o sistema.
14. Como Promotor, quero que Rota de hoje e futura não conte como não visitada, para o cartão "Seu mês" não mostrar falta que ainda não é falta.

### Repetição
15. Como Admin, quero montar uma Repetição de 1 a 4 semanas por Promotor, de segunda a domingo, para não repetir a montagem todo dia.
16. Como Admin, quero escolher a data em que o ciclo começa, para encaixar o ciclo na semana certa.
17. Como Admin, quero usar sugestão, cópia e planilha para preencher a grade da Repetição, para ter as mesmas ferramentas da Rota.
18. Como Admin, quero que o sistema crie Rotas reais até 14 dias à frente todo dia e ao salvar a Repetição, para a Rota existir antes de eu precisar.
19. Como Admin, quero que, ao editar a Repetição, as Rotas de amanhã em diante que não editei à mão sejam refeitas com nova revisão, para a mudança valer.
20. Como Admin, quero que a Rota de hoje nunca seja refeita pela Repetição, para o dia em curso ficar estável.
21. Como Admin, quero que a Rota que editei à mão vire exceção e deixe de ser sobrescrita, para o meu ajuste não se perder.
22. Como Admin, quero um botão "voltar à repetição" numa exceção, para devolver a Rota à grade.
23. Como Admin, quero que troca de Região ou PDV desativado não apague nem edite a Repetição, e que a geração apenas pule a entrada, marcada como "suspensa" com o motivo, para a grade sobreviver a uma cobertura por período.
24. Como Admin, quero que, ao reativar o PDV ou o Promotor voltar à Região, as Rotas de amanhã em diante não editadas voltem a incluí-lo, para não refazer a grade.
25. Como Admin, quero que cada salvamento da Repetição guarde quem e quando, para ter trilha.
26. Como Admin, quero uma só Repetição por Promotor e poder copiá-la para outro, para dar a mesma grade a vários Promotores.
27. Como Admin, quero que Promotor sem Repetição não receba Rota automática, para não surgirem Rotas que ninguém montou.

### Dia sem Rota
28. Como Admin, quero marcar Dia sem Rota para um Promotor por período, para folga e férias.
29. Como Admin, quero marcar Dia sem Rota para uma Região inteira, para feriado local.
30. Como Admin, quero que a Repetição não crie Rota nos Dias sem Rota, para não gerar trabalho em feriado.
31. Como Admin, quero que uma Rota já criada num dia que passou a ser Dia sem Rota fique sem entradas, com nova revisão e lista de confirmação, para o calendário refletir a folga.
32. Como Admin, quero poder montar uma Rota à mão num Dia sem Rota, e que ela vire exceção, para cobrir uma emergência.
33. Como Admin, quero que a marca registre quem e quando, e que dia fechado não possa ser marcado, para ter trilha e não mexer no passado.
34. Como Promotor, quero que Dia sem Rota não pese na Cobertura a favor nem contra, para folga não virar falta.
35. Como Promotor, quero abrir a Jornada normalmente num Dia sem Rota e, se visitar, ter a Visita como "fora da rota" a revisar, para o sistema não me impedir de trabalhar.

### Copiar Rota
36. Como Admin, quero copiar a Rota de um dia para outras datas, para reaproveitar uma Rota boa.
37. Como Admin, quero copiar uma semana inteira para outras semanas, para repetir um padrão sem Repetição.
38. Como Admin, quero copiar para outro Promotor, para dar a mesma Rota a um colega.
39. Como Admin, quero que PDV fora da Região do destino ou desativado fique de fora com aviso, para a cópia nunca criar Rota inválida.
40. Como Admin, quero que cada Rota criada pela cópia nasça com revisão 1, para a trilha começar certa.
41. Como Admin, quero ver um resumo do que a cópia criou, pulou e por quê, para decidir o que ajustar.

### Pilares do Checklist e pesos
42. Como Admin, quero criar Pilares do Checklist com nome livre (por exemplo "Espaço na gôndola"), para medir o que importa na minha Empresa.
43. Como Admin, quero marcar quais itens do Checklist pontuam, ligá-los a um Pilar e dizer qual resposta vale ponto, para a nota refletir o Checklist.
44. Como Admin, quero ser impedido de salvar um Pilar com peso maior que 0 sem nenhum item que pontua, para não criar Pilar que sempre vale 0.
45. Como Admin, quero uma tela de pesos dos Pilares com a soma conferida na hora, para não depender da API.
46. Como Admin, quero que cada mudança de pesos ou Pilares crie uma versão de configuração, para o histórico nunca ser recalculado.
47. Como Admin, quero ver o que muda e a partir de quando uma nova configuração vale, para não me surpreender com a nota.
48. Como Admin, quero desligar um Pilar com peso 0, para testar sem apagar.
49. Como Supervisor, quero ver nos detalhes da Visita o valor de cada Pilar do Checklist e o que não pontuou, para dar retorno ao Promotor.
50. Como Diretoria, quero que as médias agregadas incluam os Pilares do Checklist sem expor Promotor nem Visita, para comparar Regiões.

### Nota ao sincronizar e resultado da Visita
51. Como Promotor, quero ver a nota da Visita, o valor de cada Pilar e o que não pontuou assim que a Visita é encerrada, para saber como fui.
52. Como Promotor, quero ver "nota ao sincronizar" enquanto a Visita está na fila, para entender que a nota ainda vem.
53. Como Promotor, quero que a nota apareça sozinha quando a Visita sincronizar, para não precisar procurar.
54. Como Promotor, quero ver o que não pontuou em fatos contáveis ("3 de 20 Produtos sem gôndola"), nunca o preço sugerido, para melhorar sem conhecer o preço alvo.
55. Como Promotor, quero ver "Sem nota" com o motivo numa Visita incompleta, para não achar que tirei zero.
56. Como Promotor, quero ver "Anulada" com o motivo e "corrigida pelo Admin em dd/mm" sem o valor anterior, para entender mudanças no meu histórico.
57. Como Promotor, quero que a tela de resultado funcione sem rede para o que já está no aparelho, para não depender de sinal na loja.

### Desfazer importação
58. Como Admin, quero desfazer o último lote de cada cadastro por até 7 dias, para corrigir uma planilha errada.
59. Como Admin, quero que o que o lote criou e ninguém usou seja excluído, para voltar ao estado anterior.
60. Como Admin, quero que o que o lote criou e já tem uso (Visita, Rota, Promotor com histórico) seja desativado, nunca apagado, para não perder histórico.
61. Como Admin, quero que o que o lote atualizou volte ao valor anterior apenas nos campos que ninguém mudou depois, para não desfazer o trabalho de colegas.
62. Como Admin, quero ver a lista do que não voltou e por quê ("3 PDVs editados depois"), para decidir o que fazer.
63. Como Admin, quero que o desfazer também apareça em "Importações" com quem, quando e as contagens, para ter trilha.
64. Como Admin, quero que o desfazer de Rotas só afete hoje e futuras, para não reescrever dia fechado.
65. Como Admin, quero que Promotores criados por lote e desfeitos percam o acesso sem deixar login preso, para a conta não ficar órfã.
66. Como Admin, quero ser impedido de desfazer lote que não é o último do cadastro ou que passou de 7 dias, com explicação, para a regra ser previsível.

### Geocodificação
67. Como Admin, quero que o PDV importado ou salvo ganhe coordenada a partir do endereço, para o sinal de distância e o mapa funcionarem sem digitar coordenada.
68. Como Admin, quero ver o andamento da geocodificação (pendente, encontrada, não encontrada, falhou), para saber o que falta.
69. Como Admin, quero que o sistema nunca regeocodifique sozinho um PDV que já tem coordenada, para a coordenada gravada ser o cache.
70. Como Admin, quero arrastar o pino ou colar "latitude, longitude" quando o endereço não for encontrado, para sempre ter uma saída manual.
71. Como Admin, quero que a planilha aceite endereço ou latitude e longitude, para escolher o caminho mais fácil.
72. Como dono do produto, quero que só o endereço do PDV saia para o serviço externo, nunca dado de Promotor, para respeitar a LGPD.
73. Como dono do produto, quero poder trocar o serviço de geocodificação por configuração, para não depender de um terceiro que pode retirar o acesso.

### Classe do PDV pela planilha
74. Como Admin, quero informar a Classe (A, B ou C) na planilha de PDVs, para classificar centenas de PDVs de uma vez em vez de um por um na tela.
75. Como Admin, quero que a célula de Classe vazia nunca mude a Classe que o PDV já tem, para reimportar a planilha sem desclassificar PDVs que já ajustei.
76. Como Admin, quero que uma Classe inválida derrube só a linha e me diga a coluna e o valor, para corrigir no arquivo de erros sem perder as outras linhas.
77. Como Admin, quero ver na conferência quais PDVs mudam de Classe antes de gravar, para não alterar a Frequência de visita por engano.
78. Como Admin, quero que o relatório "PDVs em atraso" já use a Classe carregada, para que o intervalo de 7, 14 ou 30 dias valha logo depois da importação.

## Implementation Decisions

### Revisão da Rota e Cobertura (ticket 13, itens 3, 4, 8, 9 e 10)
- A Rota (Promotor e data) ganha revisão numerada. Cada revisão guarda a lista ordenada de PDVs naquele momento, quem editou, quando e um resumo do que mudou. A primeira revisão é a 1.
- Hoje não existe edição de Rota: criar para Promotor e data que já tem entradas ativas devolve conflito, e a retirada de entradas só acontece por troca de Região ou desativação de PDV. A edição (incluir, retirar, reordenar PDVs de Rota de hoje e futura, só Admin) é entregue junto com a Revisão, porque "uma revisão a cada edição" não existe sem editar.
- A edição de hoje em diante vale só para a data local da Região do Promotor. Dia fechado (depois das 03:00 locais do dia seguinte) é travado para todos. Erro em dia fechado é Justificativa do Admin em nome do Promotor, que pertence à spec `revisao-e-antifraude` (ticket 10 daquela spec).
- Toda mudança de Rota gera revisão: edição manual, importação por planilha (já substitui a lista do par Promotor e data), troca de Região, desativação de PDV e, depois, a Repetição e Dia sem Rota. Cada ponto de entrada registra a origem da mudança.
- O mesmo PDV entra uma vez por Rota. Em Rotas de Promotores diferentes no mesmo dia pode, com aviso ao Admin, e cada entrada conta na Cobertura do seu Promotor.
- Uma entrada retirada não pode ser simplesmente recriada hoje (a restrição de PDV único por Rota e o histórico de retiradas atrapalham): a edição precisa permitir que um PDV retirado volte à mesma Rota, reativando a entrada retirada em vez de inserir outra. Esta decisão destrava o desfazer e a Repetição.
- A entrega do pacote do dia registra, por Promotor, Aparelho e Rota, qual revisão foi entregue e quando. A Cobertura de uma Rota fechada usa a última revisão entregue até o fechamento; se nenhuma chegou durante a existência da Rota, usa a revisão vigente às 00:00 daquele dia. Rota de hoje e futura não entra no denominador.
- "Fora da rota" é julgado pela revisão que o app tinha ao iniciar a Visita. A Visita guarda a revisão (a especificação `01-visita-completa` já prevê o campo); uma Visita iniciada num PDV depois retirado continua "na rota".
- A Cobertura exibida (Ranking, "Seu mês", Desempenho) passa a ler a revisão entregue e não mais a lista atual de entradas. O Ranking recebe números prontos e não muda de contrato.
- O Supervisor lê as revisões das Rotas da sua Região; o Promotor e a Diretoria não veem histórico de revisões.
- Troca de Região do Promotor ou do PDV e desativação de PDV valem na hora, com lista de confirmação das Rotas de hoje e futuras afetadas; sem confirmação, a troca não grava; cada Rota afetada ganha revisão. Dias fechados e Visitas ficam como estão. "Hoje" é o dia local da Região nova; troca de fuso perto da meia-noite é caso raro a tratar na implementação.

### Repetição (ticket 13, itens 12 a 14)
- Uma Repetição por Promotor: ciclo de 1 a 4 semanas, grade de segunda a domingo, cada dia uma lista ordenada de PDVs; o Admin escolhe a data de início do ciclo. Sem mês de calendário (mensal é "a cada 4 semanas").
- O servidor cria Rotas reais até 14 dias à frente, todo dia por rotina agendada e ao salvar a Repetição. O 14 é constante do sistema. A rotina agendada existe só na homologação por decisão do dono do produto; a geração diária em produção depende de ligar essa rotina e deve ser tratada como pendência explícita (a geração ao salvar funciona sem o Cron).
- Ao editar a Repetição, o sistema refaz as Rotas de amanhã em diante que o Admin não editou à mão, cada uma com nova revisão. A Rota de hoje nunca é refeita pela Repetição.
- Rota editada à mão (ou por planilha) vira exceção e não é mais sobrescrita; "voltar à repetição" a refaz. Retirada feita pelo sistema (troca de Região, desativação de PDV) não conta como edição à mão.
- Troca de Região ou PDV desativado nunca apaga nem edita a Repetição: a geração pula a entrada e o editor a marca como "suspensa" com o motivo. Ao voltar, as Rotas de amanhã em diante não editadas voltam a incluir o PDV. A lista de confirmação de troca de Região e desativação vale só para as Rotas já criadas.
- Promotor inativo não recebe Rota nem Repetição; as Rotas futuras já criadas ficam sem entradas, com a lista de confirmação. Cada salvamento da Repetição guarda quem e quando, sem versões restauráveis (a Rota continua tendo revisões).
- A grade se monta com as mesmas ferramentas da Rota: PDVs sugeridos pela Frequência, cópia e planilha.

### Dia sem Rota (ticket 13, item 15 e premissas a e c)
- O Admin marca Dia sem Rota para um Promotor, por período, ou para uma Região inteira, de hoje em diante, com motivo opcional, registrando quem e quando. Dia fechado não se marca. O sistema não conhece feriado nacional.
- Nas datas marcadas a Repetição não cria Rota; a Rota já criada fica sem entradas (nova revisão, com a lista de confirmação). O Admin pode montar uma Rota à mão naquela data, e ela vira exceção.
- Dia sem Rota não tem denominador na Cobertura. Não bloqueia Jornada nem Visita; Visita nesse dia é "fora da rota" e nasce "a revisar".
- A lista "Promotores sem Rota amanhã" e o aviso correspondente pertencem à spec `pendencias-e-paineis`.

### Copiar Rota (ticket 13, item 8)
- Existe hoje o botão "Replicar semana", que dispara uma criação de Rota por dia a partir da tela, só da semana visível para a seguinte, para o Promotor selecionado, e para na primeira falha deixando a cópia pela metade. Esta spec o substitui por uma operação única no servidor.
- A cópia leva um dia ou uma semana para outras datas e/ou outro Promotor, copiando só as entradas e a ordem. PDV fora da Região do destino ou desativado fica de fora com aviso; cada Rota criada nasce com revisão 1; a operação devolve o resumo (criadas, puladas, motivo). Só de hoje em diante; destino que já tem entradas ativas é pulado com aviso, nunca sobrescrito.

### Pilares do Checklist e pesos (ticket 12, itens 2, 3, 11 e 12; ADR 0005)
- O cálculo já aceita Pilares do Checklist; faltam cadastro e tela. O Admin cria Pilares com nome livre; marca cada item do Checklist como "pontua", ligado a um Pilar, com a resposta que vale ponto (foto: a presença; Sim/Não: a certa; múltipla escolha: as opções certas). Item de texto não pontua.
- Itens publicados são imutáveis: marcar "pontua" faz parte da edição do Checklist e entra numa nova versão publicada. A Visita usa a versão fixada ao começar.
- O banco já aceita os quatro tipos de resposta (foto, texto, Sim/Não, múltipla escolha), mas o editor e o app do Promotor só tratam item de foto. Os Pilares nascem para o que o editor suporta; ligar Sim/Não e múltipla escolha a um Pilar vale quando esses tipos existirem no editor e no app (fora deste ticket, ver Out of Scope).
- A configuração de pesos continua versionada: mudar pesos ou Pilares cria versão nova, vale só para Visitas completas posteriores e o histórico nunca é recalculado. Peso 0 desliga o Pilar; soma 100; inteiros. Pilar do Checklist com peso maior que 0 exige ao menos um item que pontua, e o painel recusa salvar sem isso.
- Sem nenhuma linha de configuração, a Empresa usa o padrão (50/30/20) como versão 0, implícita; a primeira gravação do Admin cria a versão 1. A criação de Empresa não grava configuração hoje, e isso se mantém (divergência com o ticket 12 registrada abaixo).
- A tela é só do Admin (a decisão sobre Admin terceiro e pesos continua pendente do dono do produto). O Supervisor e a Diretoria só leem o resultado.

### Nota ao sincronizar e resultado da Visita (ticket 12, itens 16 a 18; ticket 29)
- Ao encerrar a Visita, a tela de resultado mostra a nota (0 a 100), o valor de cada Pilar e o que não pontuou em fatos contáveis; Visita incompleta é "Sem nota" com o motivo; "Anulada" mostra o motivo escrito pelo Admin e "corrigida pelo Admin em dd/mm" nunca revela o valor anterior.
- Enquanto a Visita ainda está na fila de envio, o app mostra "nota ao sincronizar"; quando o servidor aceita a Visita, o app busca a nota e a exibe sem ação do Promotor. A nota sempre vem do servidor; o app nunca calcula.
- O preço sugerido nunca chega ao app: os fatos de Preço dizem quantos Produtos ficaram fora de ±5%, não o valor.
- O resultado reutiliza o endpoint de nota da Visita (já devolve estado, Pilares e fato contável sem preço sugerido) e a tela "Ver nota" do Histórico.

### Desfazer importação (ticket 27, item 12)
- O lote passa a guardar o que criou e os valores anteriores do que atualizou (hoje só guarda contagens). Nunca guarda a planilha, valores de célula soltos nem senhas além do necessário para restaurar campos de cadastro.
- Desfazer só vale para o último lote de cada cadastro e até 7 dias depois. Criado e sem uso: excluído. Criado e com uso (Visita, Rota, Promotor com histórico): desativado, nunca apagado. Atualizado: volta ao valor anterior só nos campos que ninguém mudou depois; o resto aparece na lista "não voltaram". Rotas voltam à lista anterior, só de hoje em diante, e o desfazer gera revisão quando a Revisão da Rota existir.
- Desfazer lote de Promotores também remove ou desativa o login no banco de controle, sem deixar nome preso.
- O desfazer fica registrado em "Importações" (quem, quando, contagens). O Time Travel do D1 é só ferramenta técnica de emergência, fora da tela do Admin.

### Geocodificação (ticket 23, item 7)
- Ao salvar o PDV ou importar a planilha, o sistema geocodifica o endereço uma vez, em fila de 1 pedido por segundo, com User-Agent que identifica o sistema (sem dado pessoal), e grava a coordenada no PDV; a coordenada gravada é o cache e nunca é regeocodificada sozinha. PDV que já tem coordenada não entra na fila.
- Cada PDV guarda o estado da geocodificação (pendente, encontrada, não encontrada, falhou) para o Admin ver o andamento. A tela mostra o andamento e o que falta.
- O serviço é Nominatim por padrão e a URL e o User-Agent são configuração, para trocar de serviço sem mudar código. Só o endereço do PDV sai do sistema.
- Como a rotina agendada só existe na homologação e uma requisição do Worker tem limite de chamadas externas, a geocodificação em lote é conduzida a partir da tela (pedidos pequenos em sequência, um por segundo, com andamento) e não por tarefa de fundo; a decisão final de mecanismo fica com a implementação, preservando a regra de 1 por segundo.
- Saídas manuais permanecem sempre abertas: arrastar o pino e colar "lat, lng". A planilha de PDVs aceita endereço ou latitude e longitude.

### Classe do PDV pela planilha (ticket 27, colunas do PDV; ticket 13)
- Detalhado em `issues/09-classe-do-pdv-pela-planilha.md`. A coluna Classe da planilha de PDVs deixa de ser só conferida e passa a ser gravada no campo de Classe que o cadastro de PDV já tem.
- Regras iguais às dos demais campos do PDV: criar com a célula vazia vale C; reimportar atualiza só o que veio preenchido e nunca apaga; valor fora de A, B e C (sem diferenciar maiúscula de minúscula) é erro da linha, não do arquivo; "Atualizado" e "Sem mudança" na conferência passam a considerar a Classe.
- Mudar só a Classe não afeta Rota (não entra na lista de impacto nem exige confirmação). A mudança por planilha é feita com o mesmo vínculo de Empresa da sessão e só pelo Admin.
- O desfazer da importação restaura a Classe anterior como qualquer outro campo atualizado.

## Testing Decisions

- Um bom teste exercita o comportamento externo: pedidos HTTP ao Worker e o resultado visível (corpo, estado, o que o Promotor ou o Admin enxergam), nunca a forma interna das consultas.
- Seam único: a API do Worker pelo `createAppHarness` com `app.request`, com bancos SQLite de teste (controle e Empresa), como nos testes atuais. O que roda no aparelho (reação do app à nota pendente, cálculo de estado da tela de resultado) vai em testes de lógica pura, como os de `promoter-logic`, `pending-sync` e `ranking`.
- Módulos testados: edição de Rota e Revisão (permissão, dia fechado, entrada retirada que volta, trilha); entrega do pacote e escolha da revisão da Cobertura (com e sem entrega, fechamento às 03:00, Rota futura fora do denominador); Repetição (geração 14 dias, hoje intocado, exceção, "voltar à repetição", entradas suspensas); Dia sem Rota; cópia (Região do destino, PDV inativo, revisão 1, destino ocupado); configuração de pesos e Pilares (soma 100, Pilar sem item, versão nova, histórico intacto); resultado da Visita (estados e ausência de preço sugerido); desfazer por tipo de cadastro; geocodificação (fila de 1 por segundo, cache, estado por PDV, sem chamada para PDV com coordenada).
- Chamadas externas (Nominatim) são sempre simuladas; nenhum teste fala com a rede.
- Isolamento e papéis fazem parte do contrato: Admin de outra Empresa recebe "não encontrado"; Supervisor só lê a Região dele e não edita; Promotor não vê revisão de colega nem Ranking de colega; Diretoria só agregado.
- Prior art: `frequency-api`, `visit-frequency`, `execution-score`, `execution-score-api`, `ranking`, `ranking-api`, `import-api`, `import-domain`, `import-people-routes`, `import-screen` e `pdv-coordinates`. A fórmula da Nota já tem exemplos conferidos; novos exemplos entram nos mesmos arquivos de teste.

## Out of Scope

- Ordem otimizada da Rota por deslocamento; mapa com traçado por ruas.
- Classe do PDV por volume de vendas ou rede (depende do sistema comercial, ticket 28).
- Justificativa (pedido, aprovação, Cobertura neutra, Justificativa do Admin em Rota fechada): spec `revisao-e-antifraude`.
- Fluxo de anulação e correção da Visita pelo Admin (a tela de resultado só exibe o estado).
- Fila offline em si e a Jornada e Visita offline: spec `fila-offline`.
- Aviso "Promotores sem Rota amanhã" e Pendências: spec `pendencias-e-paineis`.
- Ligar Sim/Não e múltipla escolha a Pilares antes de esses tipos existirem no editor e no app.
- Carga em lote do recálculo de Visitas anteriores à migration de nota.
- Ligar a rotina agendada em produção.

## Further Notes

- **Interação com `revisao-e-antifraude/10` (Justificativa do Admin em Rota fechada):** o ticket 13 decide que Rota de dia fechado é travada e que o erro vira Justificativa do Admin em nome do Promotor, sem prazo de 2 dias, já aprovada e neutra na Cobertura. A Revisão da Rota (ticket 01 desta spec) é quem define "dia fechado" e trava a edição; o ticket 10 daquela spec depende dessa trava e da Cobertura pela revisão entregue para ser neutra no lugar certo.
- **Divergências entre tickets e código, encontradas ao escrever esta spec:**
  1. Não existe edição de Rota (incluir, retirar, reordenar) nem Revisão da Rota; a importação de Rotas substitui a lista sem registrar revisão. O ticket 13 e o roteiro tratam "edição manual" como existente.
  2. O pacote do dia não registra qual revisão da Rota foi entregue a cada Aparelho; a Cobertura lê a lista atual de entradas.
  3. "Replicar semana" existe só no cliente (uma criação por dia, só para a semana seguinte, para o Promotor selecionado, sem aviso de PDV excluído, parando na primeira falha). O ticket 13 pede cópia de dia ou semana, para outras datas e outro Promotor.
  4. A importação de Rotas não consegue devolver um PDV que já saiu daquela Rota (a restrição de PDV único por Rota não permite reativar a entrada retirada); isso conflita com Revisão, Repetição e desfazer e é resolvido no ticket 01.
  5. O ticket 12 diz que a configuração padrão é criada pelo comando técnico que cria Empresa; o código usa o padrão implícito (versão 0) sem gravar linha.
  6. O ticket 12 diz que a configuração vale para Visitas que **começam** depois; o código e o runbook gravam a nota com a configuração vigente quando a Visita **termina**. O ticket 05 desta spec deve registrar a regra aplicada e alinhar o texto.
  7. O banco aceita quatro tipos de resposta de Checklist, mas editor e app do Promotor só tratam item de foto; Pilares com Sim/Não e múltipla escolha exigem esses tipos antes.
  8. O ticket 27 inclui Classe do PDV na planilha de PDVs; o código aceita a coluna e não a grava (a Classe se dá na tela de PDVs). Fechada pelo ticket `09-classe-do-pdv-pela-planilha`.
  9. A importação tem limite de 5.000 linhas (o ticket dizia 10.000) e Rota tudo-ou-nada por Promotor e dia: decisões pendentes do dono do produto no roteiro de homologação, não alteradas aqui.
- **Pendências de aval, fora desta spec:** os tiles e a geocodificação dependem de terceiro (OpenStreetMap/Nominatim); a pergunta sobre o endereço do PDV ir a um terceiro acompanha o ticket 19 (decisões em `.scratch/v2/issues`). A geração diária da Repetição em produção depende de ligar a rotina agendada, hoje só na homologação.
- **Ordem sugerida:** 01 libera 02 e 03; 04, 05, 07, 08 e 09 podem começar em paralelo; 06 espera `fila-offline/02` e o ticket 05 daqui.
