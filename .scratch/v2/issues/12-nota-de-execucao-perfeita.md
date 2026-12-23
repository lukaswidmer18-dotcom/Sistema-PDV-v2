# Nota de Execução Perfeita

Type: grilling
Status: resolved
Blocked by: 09
Map: ../map.md

## Question

Quais Pilares compõem a Execução Perfeita, com que pesos, e de que dado de cada Visita sai cada Pilar (Ruptura, Pesquisa de preço, Checklist...)? Os Pilares e pesos são configuráveis por Empresa? A nota é por Visita, por PDV no período, ou as duas? Como ela aparece para o Promotor e para o Supervisor?

Insumo do ticket resolvido "Modelo de separação por Empresa": Checklist e Produtos são por Empresa, e toda Visita é de uma só Empresa. Decidir aqui se pesos e Pilares da Execução Perfeita variam por Empresa.

Insumo do ticket resolvido "Perfis e permissões": a Justificativa nasce pendente e é aprovada ou reprovada pelo Supervisor da Região ou pelo Admin; a Visita anulada sai das notas. Decidir aqui como Justificativa aprovada, reprovada e pendente entram na nota e no ranking, e como a Visita sinalizada entra.

Insumo do ticket resolvido "Fluxo da Visita na v2" (06/12/2026): a Visita é completa, incompleta ou anulada (a anulada sai das notas). Decidir aqui: (1) como a Visita incompleta entra na nota (PDV só com incompleta conta como não visitado, como Justificativa, ou com nota parcial) e se o motivo (loja fechada, esquecida) muda o efeito; (2) como a falta de registro de Ruptura e de Pesquisa de preço entra (ambas são opcionais para encerrar; ausência não vale "sem ruptura"); (3) a Visita fora da rota não aumenta a cobertura, mas conta na nota e no custo; (4) a Justificativa aprovada, reprovada ou pendente, sem repetir a distorção da v1, em que justificar piorava o ranking; (5) a correção do Admin (respostas, quantidades e datas) exige recalcular a nota da Visita; (6) a v1 tinha nota manual de 0,5 a 5 sobre "qualidade das fotos", que a v2 tirou: se a qualidade da foto for um Pilar, quem a avalia (pessoa ou, na fase futura, IA)? O Supervisor não altera nota (ticket 05).

## Answer

Resolvido em conversa com o dono do produto, em quatro rodadas: a 1 em 06/12/2026 ("pode gravar" logo após a rodada, tomado como aceite dos 4 itens) e as 2 a 4 em 07/12/2026 ("Sim" a cada item). A v1 serve só de referência de regras; nada é migrado.

### Já decidido em outros tickets, sem pergunta aqui

- O Supervisor não altera nota (ticket 05).
- Não há nota manual por Visita nem Pilar avaliado por pessoa na fase 1 (ticket 09, item 7).
- A Visita anulada sai das notas (ticket 05).
- A correção do Admin recalcula a nota da Visita (ticket 09, item 6).
- Reconhecimento de imagem por IA (share de gôndola, planograma) é fase futura (mapa).
- A nota vai de 0 a 100 e é composta por Pilares ponderados (glossário).

### Rodada 1: unidade, Pilares, pesos e ausência de registro

1. **Unidade da nota.**
   - A nota é calculada **por Visita completa**, de 0 a 100 (soma dos Pilares × pesos), e fica gravada na Visita.
   - Visita incompleta e Visita anulada **não têm nota** (não é zero: é sem nota). A falta de Visita entra na Cobertura do ranking, não na nota.
   - A nota de PDV, Promotor, Região ou Empresa em um período é a **média simples** das notas das Visitas completas. Não se guarda nota de PDV à parte: sempre se deriva das Visitas. O período é filtro; o padrão é o mês corrente.
   - Visita fora da rota conta na nota normalmente (ticket 09).
   - A sinalização de suspeita **não muda** a nota; só a anulação pelo Admin tira a Visita das notas. O Promotor não percebe que foi sinalizado.
   - A Justificativa não entra na nota (PDV não visitado não tem Visita). O efeito dela é na Cobertura (Rodada 2).
2. **Pilares da fase 1.**
   - **Três Pilares do sistema**, iguais para todas as Empresas, vindos de dado estruturado: **Disponibilidade** (da Ruptura), **Validade** (dos registros de Validade) e **Preço** (da Pesquisa de preço).
   - **Pilares do Checklist**, criados pelo Admin de cada Empresa, com nome livre (Espaço na gôndola, Ponto extra, Material de PDV, o que a Empresa quiser). Cada item do Checklist pode ser marcado como "pontua", ligado a um Pilar do Checklist, e diz qual resposta vale ponto (Sim ou Não; as opções certas de uma múltipla escolha; a presença da foto). Item de texto não pontua.
   - Não pontuam: **Foto de fachada** (pré-condição da Visita, não qualidade), **Caixas abertas** (abastecimento e custo) e **Cobertura e Frequência** (são do ranking do Promotor).
   - Nenhum Pilar é avaliado por pessoa na fase 1. A qualidade da foto também não é Pilar; a foto só pontua como presença.
3. **Pesos e configuração por Empresa.**
   - O Admin de cada Empresa define o **peso de cada Pilar**, em porcentagem, somando 100. Peso 0 desliga o Pilar. A fórmula dos três Pilares do sistema é a mesma em todas as Empresas; só o peso e os Pilares do Checklist variam.
   - A configuração tem **versão**, como o Checklist: mudar pesos ou Pilares vale só para Visitas completas que começam depois. A nota de cada Visita é gravada com a configuração da época; a correção do Admin recalcula com a configuração da época, não com a atual. O histórico nunca é recalculado.
   - Toda Empresa nasce com uma configuração padrão (valores na Rodada 2), criada pelo comando técnico que cria Empresa (ticket 07).
4. **Falta de registro.**
   - Pilar sem registro vale **0** naquela Visita. Os pesos **nunca se redistribuem** (a v1 tirava o componente ausente e redistribuía, o que premiava quem deixava de registrar). Encerrar a Visita continua possível sem registrar; só não pontua.
   - A etapa de Ruptura se **conclui** de uma de duas formas: listando os Produtos em ruptura (os demais ficam como disponíveis) ou tocando em **"Todos disponíveis"**, como o "Não encontrei produtos" da Validade. Etapa nunca concluída = Disponibilidade 0.
   - Preço não tem atalho (pede número): sem registro, o Pilar vale 0. Como o Preço se mede e o que acontece sem preço sugerido é da Rodada 2.
   - Item de Checklist que pontua e não foi respondido vale 0 ponto.
   - "Não encontrei produtos" zera a Disponibilidade. Como ele entra na Validade é da Rodada 2.

### Rodada 2, parte 1: fórmulas dos Pilares do sistema, Justificativa e Visita incompleta

Confirmada em 07/12/2026 pelo dono do produto ("Sim" aos 6 itens). A v1 não pôde ser relida (repositório privado); as regras partem de `docs/research/2026-12-regras-da-visita-na-v1.md`, que não cita preço sugerido no Produto.

5. **Disponibilidade.**
   - Universo: os Produtos vinculados ao PDV quando a Visita começa. A lista fica gravada na Visita, para a correção do Admin recalcular com a lista da época.
   - Produto em ruptura é o que tem gôndola zero, mesmo com estoque no depósito.
   - Disponibilidade = (vinculados − em ruptura) ÷ vinculados × 100. Etapa de Ruptura nunca concluída vale 0.
6. **Validade.**
   - Mede o estado do PDV por Produto. O Produto passa se tem ao menos um registro de Validade e nenhuma unidade registrada vencida ou vencendo em até 30 dias.
   - Validade = Produtos que passam ÷ Produtos vinculados ao PDV × 100. O limite de 30 dias é fixo, igual em todas as Empresas.
   - Razão sobre unidades registradas ficou de fora: o Promotor tiraria 100 registrando um lote novo só.
   - Efeitos aceitos: Produto em ruptura também reprova (ausente não prova prazo); quem registra vencido derruba a própria nota, porque o Pilar mede o que ele achou na chegada, não o trabalho depois.
7. **"Não encontrei produtos".** Zera Disponibilidade, Validade e Preço. Enquanto a marca estiver ligada, o app não aceita "Todos disponíveis" nem Preço (a Validade já é exclusiva, ticket 09). A Visita continua completa e a nota sai só dos Pilares do Checklist, se houver.
8. **Preço.**
   - O Produto ganha um **preço sugerido** opcional, cadastrado pelo Admin da Empresa.
   - Preço = Produtos vinculados ao PDV **com preço sugerido** cujo preço pesquisado ficou entre −5% e +5% do sugerido ÷ Produtos vinculados com preço sugerido × 100. Tolerância fixa no sistema.
   - Produto com sugerido e sem registro reprova. Produto sem sugerido pode ser pesquisado (concorrente e tudo), mas não pontua.
9. **Cobertura e Justificativa.**
   - Cobertura = entradas de Rota com Visita completa ÷ entradas de Rota já fechadas, sem contar as de Justificativa aprovada. O dia da Rota fecha às 03:00 locais do dia seguinte (mesma hora em que o sistema encerra Visitas esquecidas, ticket 09). Rota de hoje e futura não conta (na v1 a futura contava como não visitada).
   - Justificativa **aprovada**: a entrada sai da conta (nem visitada, nem falta). **Reprovada**, **pendente** (até alguém decidir; se aprovar depois, a Cobertura sobe) e **sem Justificativa** (prazo de 2 dias esgotado): contam como não visitada.
   - A Justificativa deixa de ser componente do Ranking (era 20% na v1): só ajusta a Cobertura. Justificar nunca piora a nota, e aprovar não dá crédito de visita.
   - A Visita anulada deixa a entrada sem Visita completa: conta como não visitada, salvo Justificativa aprovada.
10. **Visita incompleta e motivo.**
    - PDV da Rota que só teve Visita incompleta conta como não visitado (ticket 09). O motivo (loja fechada, sem acesso, esquecida) não perdoa sozinho: para ficar neutro, o Promotor registra Justificativa e o Supervisor ou o Admin aprova.
    - Ao encerrar como incompleta, o app oferece criar a Justificativa já com o motivo preenchido.
    - Razão: o motivo é texto do próprio Promotor, sem prova além da Foto de fachada; perdão automático seria rota livre para fugir da Cobertura.

**Consequências para outros tickets:**

- Ticket 09 (Fluxo da Visita): com "Não encontrei produtos" ligado o app trava "Todos disponíveis" e Preço; encerrar como incompleta oferece criar a Justificativa. A Justificativa continua só para PDV da Rota sem Visita completa, com prazo de 2 dias.
- Ticket 08 (Sincronização): a lista de Produtos vinculados ao PDV é gravada com a Visita.
- Cadastros e carga inicial (fog "Integração com o sistema comercial"): o Produto tem preço sugerido opcional, no cadastro e na importação.
- Ticket 13 (Frequência e Rotas): a Cobertura lê entradas de Rota; Rota de hoje e futura não conta.

### Rodada 3: Pilar do Checklist, pesos padrão e Ranking

Confirmada em 07/12/2026 pelo dono do produto ("Sim" aos 5 itens).

11. **Pilar do Checklist.** Pilar = itens que pontuam e foram acertados ÷ itens que pontuam naquele Pilar × 100, todos com o mesmo peso. Sim/Não vale se a resposta marcada é a certa; múltipla escolha vale se a escolhida está entre as certas; foto vale se existe. Item que pontua e não foi respondido vale 0.
12. **Pilar sem item aplicável.**
    - A regra de falta de registro não muda: vale 0 e os pesos não se redistribuem.
    - Quando a falta vem do **cadastro** (PDV sem Produto com preço sugerido, que tira o Preço; PDV sem Produtos vinculados, que tira Disponibilidade e Validade), o Pilar sai da nota **daquela Visita** e os pesos dos aplicáveis se redistribuem proporcionalmente. O Promotor não causa isso, então não dá para ganhar nota com a regra.
    - Se nenhum Pilar se aplica, a Visita completa fica sem nota, como a incompleta.
    - Pilar do Checklist com peso maior que 0 exige ao menos um item que pontua: o painel recusa salvar sem isso.
13. **Pesos padrão.** Toda Empresa nasce com Disponibilidade 50, Validade 30 e Preço 20 (sem Pilares do Checklist; o Admin ajusta). Disponibilidade pesa mais, como nos benchmarks de mercado, e é o que o Promotor mais controla; Preço pesa menos porque depende da loja e só vale para Produto com preço sugerido.
14. **Componentes e pesos do Ranking dos Promotores.**
    - Dois componentes: **Nota média** 50 e **Cobertura** 50, fixos no sistema e iguais em todas as Empresas (o Admin não configura). Na v1 era 50/30/20 (nota, cobertura, justificativa), com presença somando 50; o equilíbrio entre qualidade e presença se mantém.
    - Nota média = média das notas das Visitas completas do período. Promotor com Rota fechada e nenhuma Visita completa tem Nota média 0, sem redistribuir (na v1 o componente ausente saía e premiava).
    - A Frequência de visita fica fora até o ticket 13 definir como medi-la por Promotor; se virar componente, os pesos são revistos lá.
15. **Período e quem aparece no Ranking.**
    - Período padrão: mês corrente, com filtro (mês anterior ou intervalo livre).
    - O Ranking é por Empresa. O Admin vê todos e filtra por Região; o Supervisor vê só os Promotores das Regiões dele; o Promotor vê só a própria posição (ticket 05).
    - O Promotor só aparece se a Cobertura dele tem denominador maior que 0. Quem só tem Justificativa aprovada, ou ficou sem Rota (férias, recém-chegado), fica sem posição, em vez de ganhar 0 ou 100 por acaso.
    - Sem mínimo de Visitas e sem normalização por dificuldade de território na fase 1.

**Consequências para outros tickets (acrescentadas na Rodada 3):**

- Ticket 13 (Frequência e Rotas): decidir se a Frequência de visita vira componente do Ranking e como medi-la por Promotor; se virar, revisar os pesos 50/50.
- Painel do Admin (fog "Relatórios e painéis"): a configuração de Pilares e pesos recusa salvar Pilar com peso maior que 0 sem item que pontua, e soma diferente de 100.

### Rodada 4: apresentação para Promotor e Supervisor

Confirmada em 07/12/2026 pelo dono do produto ("sim" aos 4 itens). Aqui se decidiu só *o que* cada perfil enxerga; telas, filtros, exportações e avisos ficam nos itens do mapa "Relatórios e painéis" e "Notificações".

16. **Visita encerrada, para o Promotor.** Vê a nota da Visita (0 a 100), o valor de cada Pilar e o que não pontuou, em fatos contáveis ("3 de 20 Produtos sem gôndola", "2 Produtos vencidos ou a vencer em 30 dias", "preço de 4 Produtos fora de ±5%", itens do Checklist errados ou sem resposta). A nota é calculada só no servidor, com a configuração da época; Visita ainda na fila mostra "nota ao sincronizar". O app não calcula sozinho, para não existirem duas contas.
17. **Mês do Promotor.** Na tela inicial: Nota média e Cobertura do mês e a própria posição no Ranking ("12º de 40"), sem nome nem nota dos colegas (ticket 05). Vê também os PDVs que hoje contam como não visitados e o estado das Justificativas (pendente, aprovada, reprovada). Sem posição, o app diz o motivo ("sem Rota fechada no período") em vez de mostrar 0.
18. **Visita sem nota, anulada e corrigida, para o Promotor.**
    - **Incompleta**: aparece como "Sem nota", com o motivo, nunca como 0.
    - **Anulada**: aparece marcada "Anulada", com o motivo escrito pelo Admin, porque a anulação mexe na Cobertura e no Ranking dele. O formulário do Admin avisa que o Promotor lê o motivo. A sinalização de suspeita continua invisível para ele (Rodada 1).
    - **Corrigida pelo Admin**: mostra a nota atual com a marca "corrigida pelo Admin em dd/mm", sem o valor anterior (a trilha completa fica com o Admin).
19. **Supervisor.** Nas Regiões dele vê: a nota de cada Visita com os Pilares e os itens que não pontuaram (para dar retorno ao Promotor); as notas médias por Promotor, PDV e Região; o Ranking completo dos Promotores das Regiões dele, com nome, Nota média e Cobertura; as Justificativas pendentes. Não altera nota (ticket 05); comentar e sinalizar segue o ticket 09. O Admin vê tudo da Empresa; o que a Diretoria lê da nota fica no item "Relatórios e painéis".

## Consequências que outros tickets herdam

- **Antifraude** (ticket 10): a sinalização de suspeita não muda nota nem Cobertura; só a anulação tira a Visita das contas, e o Promotor não vê a sinalização.
- **Frequência e Rotas** (ticket 13): decidir se a Frequência vira componente do Ranking e como medi-la por Promotor (revisar 50/50 se virar). Dedução, não perguntada ao dono do produto: a Cobertura deve contar as entradas da versão da Rota que o app do Promotor tinha, pelo princípio do ticket 08 (ele não é punido por mudança que não chegou a ele). O ticket 13 confirma.
- **Relatórios e painéis** (ticket novo "Relatórios e painéis do Admin, do Supervisor e da Diretoria"): herda tudo o que está nos itens 1 a 19, incluindo o caso de relatório de período que cruza mudança de pesos.
- **Notificações** (fog): "a nota caiu" no mesmo dia (prática de mercado) é decisão de aviso, não de nota.
- **Cadastros e carga inicial** (fog "Integração com o sistema comercial"): Produto com preço sugerido opcional; PDV com Produtos vinculados.
- Ticket 09 e ticket 08: refinados por este ticket (ver `## Comments` deles).
- ADR `docs/adr/0005-nota-por-visita-com-configuracao-versionada.md`.

## Comments

- 07/12/2026: glossário atualizado: novos **Cobertura**, **Ranking** e **Preço sugerido**; **Execução Perfeita** passa a ser por Visita completa e **Pilar** lista os três do sistema e os do Checklist.
- 07/12/2026 (ticket "Frequência de visita e montagem de Rotas"): fecha as duas dívidas deixadas aqui. (1) A Frequência de visita **não** entra no Ranking, que segue com Nota média 50 e Cobertura 50, sem revisar os pesos; ela é relatório "PDVs em atraso" para Admin e Supervisor. (2) A Cobertura conta as entradas da revisão da Rota que o servidor entregou ao Aparelho até o fechamento do dia da Rota (ou a vigente às 00:00 se nenhuma chegou); a dedução foi confirmada. Acrescenta: a Justificativa que o Admin registra em nome do Promotor para corrigir Rota de dia fechado nasce aprovada e é neutra na Cobertura; dia sem Rota não tem entradas, então não entra no denominador.
- 07/12/2026: o repositório da v1 é privado e o `gh` estava sem login, então o schema dela não foi relido; as regras partem de `docs/research/2026-12-regras-da-visita-na-v1.md`, que não cita preço sugerido no Produto. Se a v1 já tiver esse campo, só a carga inicial muda.
- 08/12/2026 (ticket "Escolher o provedor do mapa"): a Ruptura deixa de ter quantidades, então o item 5 ("Produto em ruptura é o que tem gôndola zero, mesmo com estoque no depósito") vira "Produto em ruptura é o que o Promotor listou". A fórmula da Disponibilidade não muda: (vinculados − em ruptura) ÷ vinculados × 100, e "Todos disponíveis" continua concluindo a etapa. O fato contável do item 16 ("3 de 20 Produtos sem gôndola") segue válido. A observação de texto livre da Ruptura não pesa na nota.
- 09/12/2026 (ticket "Integração com o sistema comercial e carga inicial dos cadastros"): na planilha o Produto tem Código (texto, chave, único na Empresa), Nome, Marca, Preço sugerido e Situação, sem EAN; os Produtos vinculados ao PDV entram por uma planilha de pares (Clifor, Código do Produto, Ação Vincular ou Desvincular). A névoa "Integração com o sistema comercial" citada nas Consequências está resolvida.
- 09/12/2026 (ticket "Telas e navegação do app do Promotor", itens 12 e 18): o Promotor não vê o preço sugerido na Pesquisa de preço (ele não vai ao pacote) e o resultado diz só quantos Produtos ficaram fora da faixa; o Histórico do app guarda 7 dias de Visitas com nota, Pilares e o que não pontuou; o cartão "Seu mês" fica na aba Rota e abre o Histórico.
- **Implementação de 12/12/2026 (homologação, migration 0028; guia em `docs/runbooks/nota-de-execucao-perfeita.md`).** Entregue: nota por Visita completa, três Pilares do sistema (Disponibilidade, Validade, Preço ±5%), pesos por Empresa (padrão 50/30/20, só pela API) com a configuração e a lista de Produtos congeladas na Visita, média por Promotor, PDV, Região e Empresa no Desempenho, nota e Pilares no detalhe da Visita do Admin. **Não feito:** Pilares do Checklist (o cálculo existe; o cadastro e a marca "pontua" não, e a API recusa `checklistPillars`), Ranking (item 9), Cobertura com Justificativa, telas do Promotor (itens 14 a 18), tela de pesos, correção e anulação pelo Admin, carga em lote das Visitas antigas. **Pergunta principal ao dono do produto:** o app não tem o botão "Todos disponíveis", então a etapa de Ruptura só conta como concluída com ao menos um Produto em ruptura e quem encontra tudo disponível recebe Disponibilidade 0; decidir antes de usar a nota para julgar alguém. Também assumidos: a lista de Produtos é gravada ao concluir e não ao iniciar a Visita; arredondamento de uma casa (meio para cima); sem Produtos vinculados saem os três Pilares em vez de valerem 0; a Diretoria lê a média agregada e por Região.
- **12/12/2026 (botão "Todos disponíveis", migration 0032).** Fecha a pergunta principal da implementação anterior: a tela de encerramento da Visita do Promotor tem "Todos disponíveis", enviado em `PATCH /api/visits/:id/finish` (`allAvailable`) e guardado em `visits.all_available`. Conclui a etapa de Ruptura sem listar Produto (Disponibilidade 100); sem Ruptura listada e sem a marca, a Disponibilidade segue 0. A marca é exclusiva com "Não encontrei produtos" e com Ruptura registrada (ticket 09; o servidor recusa com 422). Fica o desenho tela a tela do ticket 29 (hoje é uma caixa de seleção no formulário de encerramento, não a etapa própria com a lista de Produtos). Visitas anteriores à migration ficam com a marca em 0.
- **12/12/2026 (Ranking e "Seu mês", sem migration nova).** Entregue o Ranking dos Promotores pelos itens 14 e 15 (Nota média 50 + Cobertura 50; só tem posição quem tem Rota fechada; empate divide a posição; Nota média 0 na conta para quem tem Rota fechada e nenhuma Visita com nota) e as telas do item 17: Admin e Supervisor veem Posição e Ranking por Promotor no Desempenho (Supervisor só da Região dele), o Promotor vê o cartão "Seu mês" na aba Rota (Nota média, Cobertura, "12º de 40", PDVs não visitados) e "Ver nota" no Histórico. A Diretoria não recebe Ranking por nome. Guia: `docs/runbooks/nota-de-execucao-perfeita.md`. **Fica de fora:** a Justificativa não existe no sistema, então todo PDV de Rota fechada sem Visita completa conta como não visitado e o item 9 (Justificativa aprovada fora do denominador) espera o fluxo da Justificativa (ticket 09); o Ranking de Regiões (ticket 20, item 17); no app, a nota na tela logo após encerrar a Visita, "nota ao sincronizar" e as marcas "Anulada" e "corrigida pelo Admin em dd/mm" (itens 16 e 18). **Assumido pelo código, para o dono do produto confirmar:** o Ranking do Supervisor ordena só os Promotores da Região dele (a posição não é a da Empresa); o Promotor vê o mês corrente no fuso da Região dele; o Ranking do Admin segue o período escolhido na tela, não o mês.
- **15/12/2026 (Pilares do Checklist e tela "Pesos da Nota", migration 0040).** Entregue o cadastro dos Pilares do Checklist (dentro da configuração versionada), a marca "pontua" no item (Pilar e resposta certa; Foto pela presença, Sim/Não e múltipla escolha pela resposta certa; Texto nunca pontua), a nota com esses itens (item que pontua e não foi respondido vale 0, mesmo opcional; a definição vem da versão do Checklist fixada na Visita) e a tela de pesos do Admin com soma 100 na hora; guia na seção "Pilares do Checklist e tela Pesos da Nota" do runbook da Nota. **Divergência com o item 3 acima:** o texto diz que a configuração vale para Visitas que "começam depois"; o código congela a configuração quando a Visita **termina** (a nota é calculada ao concluir), e a tela diz isso ("vale para as Visitas que terminarem depois de salvar"). Decidir com o dono do produto se o certo é congelar ao começar, o que exigiria gravar a configuração no início da Visita. Também assumido: Pilar novo nasce com peso 0 (só ganha peso quando um item ativo, na versão publicada em uso, pontua nele); Pilar nunca é removido, só desligado com peso 0; no máximo 10 Pilares; a publicação do Checklist é recusada se deixar um Pilar com peso sem item que pontua.
- 23/12/2026 (Justificativa, migration 0052): entregue a Cobertura com Justificativa do item 9. Aprovada tira a parada sem Visita completa da conta (nem visitada, nem falta); pendente e reprovada continuam contando como não visitada; com Visita completa a parada conta como visitada e a Justificativa fica sem efeito. A conta mora em `src/performance-queries.ts` (coluna `excused`).
