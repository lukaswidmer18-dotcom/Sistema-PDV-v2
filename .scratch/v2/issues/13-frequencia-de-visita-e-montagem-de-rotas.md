# Frequência de visita e montagem de Rotas

Type: grilling
Status: resolved
Blocked by: 04
Map: ../map.md

## Question

Como se define a importância de um PDV (volume de vendas, classificação manual, rede/canal) e a Frequência de visita correspondente? As Rotas continuam montadas à mão pelo Admin, ou o sistema sugere a Rota a partir da Frequência e da ordem otimizada? Quem pode alterar a Rota do dia?

Insumo do ticket resolvido "Perfis e permissões": só o Admin monta e edita Rotas; Rota e Visita fora da rota só com PDVs da Região atual do Promotor (todo PDV e todo Promotor pertencem a uma Região); cobrir outra Região é o Admin trocar a Região do Promotor pelo período; o Supervisor só consulta.

Insumo do ticket resolvido "Fluxo da Visita na v2" (06/12/2026): PDV que já teve Visita só se desativa, nunca se apaga; tirar um PDV da Rota nunca apaga a Visita feita nele (na v1 apagava). A Rota é a referência da cobertura: só Visita completa a um PDV da Rota conta, e Visita fora da rota (PDV da Região fora da Rota de hoje) não conta. A Justificativa vale para PDV da Rota de hoje ou passada, até 2 dias depois da data da Rota; decidir aqui se o Admin pode editar a Rota de um dia passado e com qual trilha, já que isso muda o que conta como PDV não visitado.

Insumo do ticket resolvido "Modelo de sincronização offline" (06/12/2026): o aparelho baixa as Rotas de 2 dias atrás até amanhã e a Visita grava a versão do pacote que o app tinha; a Rota precisa ter versão (uma revisão a cada edição) para o servidor julgar "fora da rota" pela versão que o Promotor viu. A data da Rota é a data no fuso da Região. O Promotor pode trabalhar com Rota até 2 dias desatualizada; a edição do Admin chega no próximo contato.

## Answer

Resolvido em 07/12/2026, em 3 rodadas, com o dono do produto. Todas as recomendações foram aceitas; a única correção dele foi pedir a **Repetição** de Rotas (Rodada 3), que trocou o item "sem Rota modelo recorrente" da primeira versão da pergunta sobre ferramentas de montagem.

### Rodada 1: importância, Frequência, versão da Rota e quem altera

1. **Importância do PDV.** O PDV tem uma **Classe A, B ou C**, definida pelo Admin no cadastro e na planilha de importação; só o Admin a muda; PDV sem Classe vale C. Volume de vendas e rede/canal ficam fora da fase 1: o volume só chega com a integração com o sistema comercial (névoa do mapa) e nenhuma regra pediu rede.
2. **Frequência de visita.** É o **intervalo máximo, em dias corridos, entre Visitas completas** de um PDV, por Classe. Padrão **A 7, B 14, C 30**, tirado da pesquisa de mercado (material de fornecedor, não medição nossa), então é ponto de partida. A tabela é por Empresa e o Admin a ajusta; não há exceção por PDV (quem quer outro intervalo muda a Classe). A medida é **por PDV**: o PDV está "em atraso" quando passaram mais dias que o intervalo desde a última Visita completa. Vale qualquer Visita completa, da Rota ou fora da rota, de qualquer Promotor; incompleta e anulada não contam; PDV sem Visita conta desde a data de cadastro. Aparece no relatório "PDVs em atraso" para o Admin e para o Supervisor (nas Regiões dele). Não bloqueia nada, não muda nota e o Promotor não vê.
3. **Rota com revisão e Cobertura.** A Rota (Promotor e data) ganha uma **revisão a cada edição** do Admin, e o servidor guarda qual revisão entregou a cada Aparelho. "Fora da rota" continua julgado pela revisão que o app tinha ao iniciar a Visita (ticket 08). **A Cobertura do dia usa a última revisão que o servidor entregou ao Aparelho até o fechamento do dia da Rota** (03:00 locais do dia seguinte, ticket 08); se nenhuma revisão desse dia chegou ao Aparelho, vale a vigente às 00:00 daquele dia. O Promotor não é punido (nem premiado) por mudança que não chegou a ele, e quem nunca sincroniza não escapa da Rota. Isso confirma a dedução que o ticket 12 deixou.
4. **Quem altera a Rota e até quando.** Só o Admin monta e edita Rota (ticket 05); o Supervisor consulta e o Promotor não altera. **Rota de hoje e futura:** o Admin edita à vontade; cada edição gera uma revisão e chega ao Promotor no próximo contato; tirar ou pôr PDV nunca apaga Visita (ticket 09). **Rota de dia fechado** (depois das 03:00 do dia seguinte): travada, ninguém edita. Se houver erro (PDV que fechou, Rota montada errada), o Admin registra uma **Justificativa em nome do Promotor**, com motivo, sem o prazo de 2 dias; ela já nasce aprovada, fica neutra na Cobertura (regra do ticket 12) e deixa trilha. Não existe "editar Rota passada" nem apagar entrada.
5. **A Frequência não entra no Ranking.** O Ranking segue com Nota média 50 e Cobertura 50. A Frequência mede o PDV, não o Promotor: quem decide os PDVs da Rota é o Admin e o Promotor só executa (ticket 05), e a Cobertura já mede se ele cumpriu a Rota que recebeu. PDV em atraso vira cobrança ao Admin e ao Supervisor pelo relatório do item 2. Isso fecha a dívida do ticket 12 sem mexer nos pesos.

### Rodada 2: sugestão, ordem, montagem e efeitos nas Rotas

6. **Sugestão de Rota.** O sistema **não monta nem publica Rota sozinho**. No editor da Rota (Promotor e data) o Admin vê "PDVs sugeridos": PDVs ativos da Região do Promotor cujo vencimento (última Visita completa mais o intervalo da Classe) chega até a data da Rota, do mais atrasado ao menos atrasado. Um clique põe o PDV na Rota. PDV que já está em Rota de hoje ou futura de qualquer Promotor sai da lista e mostra a data dessa Rota. Sem teto de PDVs por dia.
7. **Ordem na Rota.** O Admin define a ordem, arrastando, mas ela é **só sugestão de percurso**: o Promotor visita em qualquer ordem, sem sinal e sem efeito em Cobertura ou nota. **Ordem otimizada por deslocamento fica fora da fase 1** (fase futura, em "Out of scope" do mapa): exigiria coordenada em todo PDV (hoje opcional, ticket 10) e cálculo de trajeto, e nenhuma regra da v2 depende dela.
8. **Ferramentas de montagem e PDV repetido.** **Copiar** a Rota de um dia ou de uma semana para outras datas e/ou outro Promotor, copiando só as entradas; PDV fora da Região do destino ou desativado fica de fora, com aviso; cada Rota criada nasce com a revisão 1. **Importar Rotas por planilha** (Promotor, data, PDV, ordem), com tela de conferência antes de gravar e erro por linha, só de hoje em diante (dia fechado é travado, item 4). **O mesmo PDV só entra uma vez por Rota**; em Rotas de Promotores diferentes no mesmo dia pode, com aviso ao Admin, porque reforço existe, e cada entrada conta na Cobertura do seu Promotor. Cada revisão guarda quem editou, quando e o que mudou. (A Rota modelo recorrente, que esta rodada deixava para depois, entrou como Repetição na Rodada 3.)
9. **Mudar a Região do Promotor ou do PDV.** A mudança **vale na hora**, porque cobrir um colega hoje é o uso principal. Antes de gravar, o sistema lista as entradas de Rotas de hoje e futuras que ficam fora da nova Região; o Admin confirma a retirada e cada Rota afetada ganha uma revisão; sem confirmação, a troca não grava. Rotas de dias fechados e Visitas ficam como estão (ticket 05). **Não há retorno automático**: para "pelo período", o Admin troca de volta. A mesma regra vale quando se muda a Região de um PDV.
10. **Desativar e reativar PDV.** **Desativar** tira o PDV das Rotas de hoje e futuras, com a mesma lista de confirmação do item 9; ele some da escolha de "fora da rota" e do relatório "PDVs em atraso"; Visitas, notas e Rotas de dias fechados ficam. **Reativar** não devolve entradas sozinho (ver item 14 para a Repetição); o atraso passa a contar do maior entre a última Visita completa e a data da reativação, para o PDV não voltar "em atraso" por ter ficado parado.
11. **Promotor sem Rota no dia.** **Dia sem Rota é válido** (folga, férias, treinamento): não há entrada para a Cobertura, então não pesa a favor nem contra, e a posição no Ranking segue o ticket 12 (sem Rota fechada no período, sem posição). Não bloqueia nada: o Promotor abre a Jornada normalmente (ticket 11). Se ele visitar mesmo assim, a Visita é "fora da rota" e nasce "a revisar" (tickets 09 e 10). O painel traz a lista "Promotores sem Rota amanhã" para o Admin não esquecer.

### Rodada 3: Repetição de Rotas

12. **Forma da Repetição.** Cada Promotor tem uma **Repetição**: ciclo de **1 a 4 semanas**, com grade de segunda a domingo; cada dia da grade é uma lista ordenada de PDVs, montada como uma Rota (com a sugestão do item 6 e a cópia e a planilha do item 8). O Admin escolhe a data em que o ciclo começa. Ciclo de 1 semana cobre PDV semanal, 2 cobre quinzenal e 4 cobre mensal, o que encaixa nos intervalos 7, 14 e 30 do item 2; mês de calendário fica fora (o mensal é "a cada 4 semanas"). Uma Repetição por Promotor; para dar a mesma a outro, o Admin copia. Promotor sem Repetição não tem Rota automática.
13. **Como a Repetição vira Rotas.** O servidor **cria Rotas reais** (Promotor e data) até **14 dias à frente**, todo dia e ao salvar a Repetição; o 14 é ponto de partida, constante do sistema. A Rota criada é Rota comum (revisão 1, editada pelo Admin como no item 4). Ao editar a Repetição, o sistema refaz as Rotas **de amanhã em diante que o Admin não editou à mão**, cada uma com nova revisão. **A Rota de hoje a Repetição nunca refaz**: ela só muda por edição manual do Admin ou pelas retiradas dos itens 9 e 10. A Rota que o Admin editou à mão vira **exceção** e a Repetição não a sobrescreve mais; um botão "voltar à repetição" a refaz. Retirada feita pelo sistema (itens 9 e 10) não conta como edição à mão. O painel de sugestões do item 6 já enxerga as Rotas criadas pela Repetição.
14. **Repetição, troca de Região e PDV desativado** (ajusta os itens 9 e 10). A **Repetição nunca é apagada nem editada** por troca de Região ou desativação de PDV: a geração só **pula** a entrada cujo PDV está inativo ou fora da Região atual do Promotor, e o editor da Repetição marca essa entrada como "suspensa", com o motivo. Quando o Promotor volta à Região, ou o PDV é reativado, as Rotas de amanhã em diante que o Admin não editou voltam a incluir o PDV; assim "cobrir pelo período" não obriga a refazer a Repetição na volta. A lista de confirmação dos itens 9 e 10 vale só para as Rotas **já criadas** (hoje e futuras).
15. **Dia sem Rota (folga, férias, feriado).** O Admin marca **dia sem Rota** para um Promotor, por período, ou para uma **Região inteira** (feriado local), de hoje em diante, com motivo opcional. Nessas datas a Repetição não cria Rota; a Rota já criada fica sem entradas (nova revisão, com a lista de confirmação do item 9). Dia fechado não se marca. A marca registra quem e quando. O sistema **não conhece feriado nacional**: o Admin marca. O dia sem Rota vale como o item 11 (sem Cobertura, sem bloqueio).

### O que não foi perguntado e eu preenchi (o dono do produto muda se discordar)

- **(a)** A marca de dia sem Rota só impede a Repetição de criar Rota; **nunca impede o Admin de montar uma Rota à mão** naquela data, e essa Rota vira exceção.
- **(b)** Cada salvamento da Repetição guarda quem e quando (trilha), sem versões restauráveis; a Rota continua tendo revisões (item 3).
- **(c)** Promotor inativo não recebe Rota nem Repetição; as Rotas futuras já criadas pela Repetição para ele ficam sem entradas, com a mesma lista de confirmação do item 9. (O que é "Promotor inativo" depende do cadastro, ainda na névoa.)
- **(d)** O relatório "PDVs em atraso" calcula sempre com a Classe de hoje e não guarda histórico de Classe nem de atraso; mudar a Classe vale na hora.

## Pendências e riscos registrados

- **Valores 7, 14 e 30 dias:** vêm de material de fornecedor, sem medição na nossa operação. O relatório "PDVs em atraso" mostra na prática se são realistas; a Empresa ajusta a tabela sem mudar código.
- **14 dias de geração:** também é constante inicial; o pacote do app continua levando só até amanhã (ticket 08).
- **Fuso na troca de Região:** "hoje" da retirada (item 9) é o dia local da Região nova, e o Promotor passa a seguir o fuso dela (ticket 08). Em troca entre fusos diferentes perto da meia-noite, uma Rota pode cair num dia diferente do esperado; caso raro, a tratar no desenho da implementação.
- **Planilha de Rotas:** o formato, as mensagens de erro e o "desfazer por lote" (que a v1 tinha para PDV e Produto) ficam para a especificação junto com a importação dos cadastros (névoa "Integração com o sistema comercial").
- **Classe por volume de vendas ou rede/canal:** só quando houver dado do sistema comercial; entra como Classe sugerida pelo dado, com o Admin confirmando, se o dono do produto quiser (fora desta resposta).

## Consequências que outros tickets herdam

- **Sincronização offline** (ticket 08): o servidor guarda, a cada pacote entregue, a revisão de cada Rota que o Aparelho recebeu (item 3); a Rota de hoje só muda por ação do Admin ou retirada dos itens 9 e 10.
- **Fluxo da Visita** (ticket 09): a Visita que já começou numa entrada depois retirada da Rota continua "na rota" (julgada pela revisão do início); Justificativa em nome do Promotor pelo Admin, sem prazo de 2 dias (item 4); Visita sem Rota no dia é "fora da rota" (item 11).
- **Nota de Execução Perfeita** (ticket 12): a Frequência fica fora do Ranking (50/50 mantido); a Cobertura conta as entradas da revisão entregue ao Aparelho; a Justificativa do Admin em nome do Promotor é neutra; dia sem Rota não tem denominador.
- **Perfis e permissões** (ticket 05): o Admin muda a Região do Promotor e do PDV na hora, com a lista de confirmação; a Classe do PDV e a tabela de Frequência por Empresa são do Admin; o Supervisor só lê o relatório "PDVs em atraso".
- **Relatórios e painéis** (ticket 20): relatório "PDVs em atraso"; lista "Promotores sem Rota amanhã"; calendário de Rotas com a Repetição, as exceções e os dias sem Rota; histórico de revisões da Rota; entradas suspensas da Repetição; editor da Rota com sugestões, cópia e planilha; configuração da tabela de Frequência.
- **Integração com o sistema comercial** (névoa): Classe do PDV na planilha de importação; volume de vendas e rede/canal quando houver dado; Rotas por planilha.
- **Notificações** (névoa): avisar o Admin de Promotor sem Rota para amanhã e de entrada suspensa na Repetição; nenhum aviso pode citar horas nem atraso de entrada.

## Comments

- 07/12/2026: glossário atualizado: novos **Classe**, **PDV em atraso**, **Repetição**, **Dia sem Rota** e **Revisão da Rota**; **Frequência de visita** e **Rota** ajustados.
- Não ofereci ADR: nada aqui é difícil de reverter nem surpreendente (Classe manual, Frequência fora do Ranking, Repetição que gera Rotas reais são decisões que se refazem sem perda de dado).
- A Repetição entrou por pedido do dono do produto na Rodada 2 ("para não ficar repetindo todos os dias") e gerou a Rodada 3; os itens 9 e 10 foram ajustados pelo item 14.
