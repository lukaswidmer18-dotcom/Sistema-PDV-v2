# Relatórios e painéis do Admin, do Supervisor e da Diretoria

Type: grilling
Status: resolved
Map: ../map.md

## Question

Quais telas de indicadores, exportações (Excel/PDF) e filtros a v2 precisa ter para o Admin, o Supervisor e a Diretoria, e o que cada um lê no painel em vez de no app? Inclui como a Diretoria lê a nota e o Ranking de todas as Empresas.

Saiu do mapa como névoa ("Relatórios e painéis") quando as duas dependências fecharam: perfis (ticket 05) e nota de Execução Perfeita (ticket 12).

Insumo do ticket resolvido "Nota de Execução Perfeita" (07/12/2026): a nota é por Visita completa, com valor por Pilar; a de PDV, Promotor, Região ou Empresa é a média simples das Visitas do período (padrão: mês corrente). O Ranking dos Promotores usa Nota média e Cobertura. O Supervisor já vê, nas Regiões dele: nota de cada Visita com Pilares e itens que não pontuaram, notas médias por Promotor, PDV e Região, o Ranking completo e as Justificativas pendentes. O Promotor vê só o que é dele. Falta decidir aqui o que a Diretoria lê da nota e se vê o Ranking por nome, e como um relatório de período se comporta quando os pesos mudaram dentro do período (a nota de cada Visita guarda a configuração da época e a média mistura configurações; ver `docs/adr/0005-nota-por-visita-com-configuracao-versionada.md`).

Insumo do ticket resolvido "Backend, banco e hospedagem": cada Empresa tem seu banco, então a Diretoria lê somando os bancos no código (sem junção em SQL entre Empresas); exportações grandes pesam no limite de CPU do Worker.

Insumo do ticket resolvido "Modelo de sincronização offline": o Admin precisa de uma visão de pendências por Promotor (itens a enviar e último contato) e do registro de recusas da Empresa, que guarda cópia do que o servidor recusou.

Insumo do ticket resolvido "Fluxo da Visita na v2": o Admin tem lista de revisão (Visitas encerradas pelo sistema ou por ele à força), Visita fora da rota e incompleta sem Foto de fachada nascem sinalizadas, e a anulação e a correção deixam trilha.

Insumo do ticket resolvido "Antifraude: sinais e consequências" (07/12/2026): o painel precisa de (1) a lista "a revisar", única, com filtro por motivo e por Região (Supervisor nas Regiões dele, Admin na Empresa), com os sinais de distância do mesmo PDV agrupados numa linha; (2) o detalhe da Visita com mapa, Foto de fachada, sinais com valor medido e referência usada, e a trilha de revisão; (3) o indicador de reincidência por Promotor nos últimos 30 dias (Visitas com sinal por tipo, parte fechada como "sem problema", suspeitas e anuladas, com destaque acima de 3 suspeitas e para leitura de localização ruim recorrente); (4) a lista de PDVs sem coordenada e a dos PDVs com referência aprendida longe do cadastro; (5) "suspeita" como filtro nos relatórios; (6) o relatório de calibração dos limites por Empresa (distribuição dos valores medidos e parte fechada como "sem problema" por tipo de sinal); (7) a exportação do dossiê da Visita. Falta decidir aqui em quais telas e para quais perfis.

Insumo do ticket resolvido "Jornada, localização e LGPD" (07/12/2026): o painel precisa de (1) a lista das Jornadas encerradas pelo sistema, para o Admin, com comentário e trilha (ninguém edita instante de Jornada); (2) o mapa da posição individual só para o Supervisor (nas Regiões dele) e o Admin, sem mapa nem posição individual para a Diretoria; (3) a consulta ao registro de acesso aos mapas, só para o Admin (quem abriu, de qual Visita ou Jornada, quando; uma linha por pessoa, Visita e dia; guardado 12 meses, sem coordenada); (4) "termo pendente" e "app não instalado" por Promotor; (5) a exportação dos dados de um Promotor a pedido dele, feita pelo Admin; (6) nenhuma tela nem exportação mostra horas trabalhadas, saldo, hora extra, atraso de entrada ou ranking por horário: início e fim da Jornada só como fatos do dia, e o Almoço (quando ligado) só como horário. Falta decidir aqui em quais telas.

Insumo do ticket resolvido "Frequência de visita e montagem de Rotas" (07/12/2026): o painel precisa de (1) o relatório "PDVs em atraso" (PDV, Classe, última Visita completa, dias acima do intervalo), com filtro por Região e Classe, para o Admin (Empresa) e o Supervisor (Regiões dele), sem versão para o Promotor nem para a Diretoria decidir aqui; (2) a lista "Promotores sem Rota amanhã"; (3) o calendário de Rotas por Promotor, com a Repetição, as Rotas que viraram exceção e os dias sem Rota; (4) o histórico de revisões de cada Rota (quem, quando, o que mudou); (5) a lista de entradas suspensas da Repetição (PDV inativo ou fora da Região do Promotor); (6) o editor da Rota, com "PDVs sugeridos" pela Frequência, copiar dia ou semana e importar por planilha; (7) a tela da tabela de Frequência por Empresa (padrão 7, 14 e 30 dias para A, B e C) e da Classe do PDV; (8) a Justificativa do Admin em nome do Promotor, com trilha; (9) a lista de confirmação ao trocar a Região ou desativar PDV. Falta decidir aqui em quais telas e para quais perfis.

Insumo do ticket resolvido "Portal de Degustação v2" (07/12/2026): o painel precisa de (1) a agenda da semana das Degustações aprovadas, para o Admin e o Supervisor (nas Regiões dele); (2) a lista de Degustações com filtros de período, situação (pendente, aprovada, reprovada, cancelada), Região, PDV, Vendedor e texto, com destaque para pedido pendente de data vencida; (3) o detalhe do pedido, com o anexo em PDF aberto pelo Worker, a observação ou o motivo da decisão e a trilha (decisão, troca de decisão, correção do Admin, cancelamento); (4) a decisão, a correção e o cancelamento só para o Admin, e leitura para o Supervisor; (5) a exportação da lista e a visão da Diretoria sobre Degustação, a decidir aqui (a Diretoria só lê relatórios, sem anexo nem nome do Vendedor); (6) a tela de configuração por Empresa da antecedência mínima (padrão 0 dia). A Degustação não entra em Cobertura, Frequência nem Ranking. Falta decidir aqui em quais telas e para quais perfis.

Insumo do ticket resolvido "Identidade visual e padrões de tela" (08/12/2026): o painel segue a identidade **Primor** na direção **Tátil**, em claro e escuro, definida em `design/` na raiz (tokens, componentes, `DESIGN.md`); não se cria outra linguagem visual para o painel. Padrões já decididos: menu lateral azul-marinho com troca de Empresa, grupos (Operação, Cadastros, Análise) e badges de contagem; alvo de toque de 44 px; estado sempre com palavra no chip, nunca só cor; progresso e nota sempre com o número ("84/100"); em linha de tabela a ação repetida (Aprovar, Reagendar) usa o botão suave e a decisão contrária ou de leitura (Reprovar, Ver) o secundário, com o azul-marinho cheio reservado ao detalhe da visita. O protótipo descartável (no branch `prototype/identidade-visual-tatil`, fora da `main`) tem duas telas de partida: **Visitas a revisar** (8 colunas: PDV, Promotor, Quando, Sinais de suspeita, Nota, Estado, ações; filtros por Estado, Região e Promotor; indicadores A revisar, Suspeitas e Aprovadas) e **PDVs em atraso** (indicadores por Classe). Riscos que o protótipo mostrou: a tabela de 8 colunas só coube com menu de 240 px e nome de PDV quebrando em duas linhas, e o Nunito 700 gasta mais largura; ao decidir as telas reais, considerar detalhe expansível em vez de mais colunas. O painel nunca mostra horas trabalhadas nem posição individual para a Diretoria (decisões de LGPD acima).

## Answer

Resolvido em 08/12/2026, em 3 rodadas, com o dono do produto. Todas as recomendações foram aceitas, sem correção do dono; a única correção da Rodada 1 foi minha (linha "Configurações da Empresa" do item 1, abaixo). Rodada 1 confirmada com "sim para todes" aos 6 itens. Volume de referência (pesquisa de infra, cenário S1): 3 Empresas, 60 Promotores, 10.560 Visitas por mês no total (~3.500 por Empresa); cabe calcular na hora da consulta.

### Já decidido em outros tickets, sem pergunta aqui

- O Supervisor só consulta, sinaliza e aprova Justificativas nas Regiões dele; não altera nota (ticket 05). Só o Admin anula e corrige Visita (tickets 05 e 09).
- A Diretoria só lê relatórios, sem mapa nem posição individual, sem anexo e sem nome do Vendedor (tickets 11 e 14).
- Nenhuma tela nem exportação traz horas trabalhadas, saldo, hora extra, atraso de entrada ou ranking por horário (ticket 11).
- A nota de período é a média simples das notas das Visitas completas; o Ranking dos Promotores é Nota média 50 e Cobertura 50, sem mínimo de Visitas (ticket 12).
- "Suspeita" é veredito humano e não muda nota; só a anulação tira a Visita das contas (tickets 10 e 12).
- Identidade, menu lateral, alvo de 44 px e botões em linha de tabela (ticket 21).

### Rodada 1: telas, Diretoria, pesos que mudam, filtros e exportação

1. **Mapa de telas para Admin e Supervisor.** O menu tem três grupos. `D` decide ou edita, `L` só lê; o Supervisor sempre só nas Regiões dele.

   | Grupo | Tela | Admin | Supervisor |
   |---|---|---|---|
   | Operação | Visitas a revisar (lista única) e detalhe da Visita (mapa, Foto de fachada, sinais com valor e referência, nota com Pilares, trilha) | D: sem problema, suspeita, anula, corrige | D: sem problema e suspeita; não anula nem corrige |
   | Operação | Justificativas pendentes | D | D |
   | Operação | PDVs em atraso | L | L |
   | Operação | Promotores sem Rota amanhã | L | L |
   | Operação | Degustações: agenda da semana, lista, detalhe | D | L |
   | Operação | Envios pendentes e recusas do servidor | D | só os envios pendentes, L |
   | Operação | Jornadas encerradas pelo sistema; Aparelhos e liberações | D | não vê |
   | Análise | Resumo (tela inicial) | L | L |
   | Análise | Notas por Promotor, PDV e Região, com Pilares | L | L |
   | Análise | Ranking dos Promotores | L | L |
   | Análise | Ficha do Promotor: nota, Cobertura, reincidência de 30 dias, termo pendente, app não instalado, envios pendentes; exportar os dados a pedido do Promotor | L, exporta | L, não exporta |
   | Análise | Calibração dos limites de Sinal | L | não vê |
   | Análise | Acessos aos mapas | L | não vê |
   | Cadastros | PDVs (Classe, coordenada, Clifor), com as listas "sem coordenada" e "referência longe do cadastro" | D | L |
   | Cadastros | Rotas: calendário, editor, Repetição, histórico, entradas suspensas | D | L |
   | Cadastros | Promotores, Regiões, Produtos, Checklist com Pilares e pesos | D | não vê |
   | Cadastros | Configurações da Empresa: Frequência por Classe e antecedência da Degustação | D | não vê |
   | Cadastros | Configurações da Empresa: termo de ciência (texto, versão, quem aceitou) e Almoço (ligado ou não) | L | não vê |

   Correção minha (08/12/2026, ao fechar o ticket): a Rodada 1 dava ao Admin a edição do termo e do Almoço, o que contraria os tickets 05 e 11 (só o dono do produto liga o Almoço e cadastra o texto do termo, pelo comando técnico). Corrigido nas duas linhas acima.

   - Os limites dos Sinais são constantes do sistema (ticket 10): o Admin só lê a Calibração; ajustar é pedir ao dono do produto, que muda numa versão.
   - Tudo entra na v2; a ordem de entrega fica para o `/to-tickets`.
2. **Até onde a Diretoria desce.** Vê as Empresas lado a lado e desce no máximo até a **Região**: nota média, Cobertura, Visitas completas, PDVs em atraso por Classe e as contagens de "a revisar", suspeitas e anuladas. Nunca vê Promotor por nome, Ranking de Promotores, Visita individual, Foto, mapa nem lista de PDVs. Pode ver um Ranking de **Regiões**. O Ranking por nome fica só com Admin e Supervisor: a Diretoria compara Regiões, não pessoas.
3. **Comparar a nota entre Empresas.** Cada Empresa mostra a própria nota, com o aviso "pesos próprios" e os pesos em vigor ao abrir. A comparação direta vale para a Cobertura e para os três Pilares do sistema (Disponibilidade, Validade, Preço), que têm a mesma fórmula em todas as Empresas. **Não existe "nota do grupo"**: o total do grupo só soma contagens (Visitas, PDVs em atraso) e a Cobertura.
4. **Pesos que mudaram dentro do período.** O relatório calcula a média das notas guardadas, sem recalcular com a configuração atual (ADR 0005). Quando o período cruza uma mudança de Pilares ou pesos, a tela mostra "pesos mudaram em dd/mm" e o gráfico por mês marca a data. Para comparar através da mudança vale o valor por Pilar, que não depende de peso. Pilar do Checklist que existiu só parte do período é a média só das Visitas que o tinham, com a contagem ao lado. Sem filtro por versão de configuração na fase 1.
5. **Filtros e atualização.**
   - Barra de filtros igual em todas as telas. Período: mês corrente (padrão), mês anterior, últimos 30 e 90 dias, ou intervalo livre de até 12 meses por consulta (foto e coordenada já somem aos 12 meses).
   - Filtros: Região, Promotor, Classe do PDV e "suspeita"; na Diretoria, Empresa e Região. "Suspeita" só filtra e marca; não tira a Visita da nota.
   - O dia é o dia local da Região (fuso dela). Os filtros ficam na URL, para repassar o link a quem tem o mesmo perfil.
   - Todo relatório mostra "Atualizado às hh:mm" e a contagem de Promotores com envios pendentes; o dado de ontem pode mudar quando o aparelho sincronizar, porque nota e Cobertura são recalculadas na consulta.
6. **Exportações.**
   - Formatos: Excel (`.xlsx`) e CSV em toda lista e relatório em tabela, com as mesmas colunas, filtros e escopo da tela. PDF só no dossiê da Visita; as demais telas não têm PDF.
   - Quem exporta: Admin (Empresa) e Supervisor (Regiões dele); a Diretoria exporta só as tabelas dela, já agregadas; o Promotor não exporta.
   - Como gerar: o navegador busca os dados paginados pela API e monta o arquivo; o Worker não gera planilha, então o limite de CPU não pesa (12 meses de uma Empresa são ~42 mil linhas).
   - Conteúdo proibido: nada de horas, saldo, atraso de entrada nem ranking por horário. Célula que começa com `=`, `+`, `-` ou `@` vai com prefixo para não virar fórmula.

### Rodada 2: Resumo, Degustação na Diretoria, dossiê, registro, soma dos bancos, tela e e-mail

Confirmada em 08/12/2026 pelo dono do produto ("sim" aos 7 itens).

7. **Resumo (tela inicial) e como Região e Empresa somam.** A tela abre com o que pede ação e depois mostra o período da barra de filtros (mês corrente por padrão).
   - **Admin.** Faixa "Precisa de ação", com contadores que abrem a lista: Visitas a revisar, Justificativas pendentes, Degustações pendentes (pedido de data vencida em destaque), Promotores sem Rota amanhã, Jornadas encerradas pelo sistema (últimos 7 dias) e Promotores com envios pendentes. Abaixo: Nota média, Cobertura, Visitas completas e PDVs em atraso (A, B e C), cada um com a variação contra o período anterior de mesmo tamanho (com o aviso de pesos do item 4), e uma tabela por Região.
   - **Supervisor.** A mesma tela nas Regiões dele, sem Jornadas encerradas e sem Aparelhos.
   - **Diretoria.** Uma linha por Empresa: Nota média (com "pesos próprios"), Cobertura, Visitas completas, PDVs em atraso e as contagens de a revisar, suspeitas e anuladas. Clicar na linha abre a Empresa por Região; há também o Ranking de Regiões (item 14).
   - **Soma.** A Cobertura de uma Região ou Empresa é a soma das entradas com Visita completa dividida pela soma das entradas encerradas, não a média das Coberturas dos Promotores. "PDVs em atraso" aparece como número e como % dos PDVs ativos.
8. **Degustação na Diretoria.** Só contagens por situação (pendente, aprovada, reprovada, cancelada) e pedidos pendentes com data vencida, por Empresa e por Região do PDV, no período filtrado pela data da Degustação. Sem lista, anexo, nome do Vendedor nem observação. Vira um cartão na linha da Empresa e entra na exportação da Diretoria.
9. **Dossiê da Visita.** Botão no detalhe da Visita, para Admin e Supervisor (Regiões dele).
   - Conteúdo: cabeçalho (Empresa, PDV, Promotor, Região, data), início e encerramento da Visita, Foto de fachada com a marca d'água, fotos do Checklist, posição lida e posição de referência do PDV, sinais com valor medido e limite, nota com Pilares e o que não pontuou, trilha de revisão e correções do Admin.
   - Formato: PDF gerado no navegador (salvar como PDF com folha de estilo própria), com rodapé "gerado por fulano em dd/mm/aaaa hh:mm". Não é documento assinado nem tem carimbo de tempo na fase 1.
   - Acesso: gerar o dossiê conta como abrir o mapa e entra no registro de acesso aos mapas (uma linha por pessoa, Visita e dia).
   - Depois de 12 meses sai com "foto e coordenada apagadas aos 12 meses". Visita anulada também gera dossiê, marcado "Anulada".
10. **Registro de exportação.** Toda exportação (planilha, CSV ou dossiê) grava uma linha: quem, perfil, tela ou relatório, filtros usados, número de linhas e instante; não guarda o conteúdo. Fica 12 meses, como o registro de acesso aos mapas. O Admin consulta o da Empresa dele (inclui o que o Supervisor exportou). O da Diretoria fica no banco de controle, sem tela na fase 1. Como o arquivo é montado no navegador, o registro mostra que a exportação foi pedida, não que o arquivo foi salvo.
11. **Como a Diretoria soma os bancos.** O Worker consulta o banco de cada Empresa em paralelo, com SQL de agregação (soma por Região), e junta no código; não há tabela pré-somada na fase 1. A Diretoria tem endpoints próprios, só de agregado, que não reaproveitam as consultas do Admin com filtro, para nunca devolver linha de Promotor ou de Visita; entram no teste de acesso entre Empresas. Se uma Empresa não responde, a tela mostra as outras e a linha "Empresa X sem resposta, tentar de novo". Sem cache na fase 1; revisar se passar de ~10 Empresas ou se a consulta demorar.
12. **Tamanho de tela e padrão de lista e detalhe.**
    - O painel é pensado para computador (a partir de 1024 px) e funciona em tablet (a partir de 768 px). No celular funcionam as telas de leitura e de decisão curta: Resumo, Visitas a revisar e o detalhe, Justificativas, Degustações e Ranking; o menu vira gaveta. O editor de Rotas, as planilhas, os cadastros e as configurações avisam "use um computador ou tablet".
    - Tabela com até 7 colunas visíveis; clicar na linha abre a página de detalhe com endereço próprio, sem janela sobre janela. Só "Visitas a revisar" tem linha expansível, para ver sinais e fotos sem sair da lista (resolve o risco do protótipo, em que a tabela de 8 colunas só cabia com o menu de 240 px).
13. **Relatório agendado por e-mail.** Fora da fase 1: a Diretoria abre o painel e exporta. O envio de resumo mensal por e-mail depende do canal de e-mail (Email Sending da Cloudflare em beta) e entra como insumo na névoa "Notificações".

### Rodada 3: Ranking de Regiões e Região pequena

Confirmada em 08/12/2026 pelo dono do produto ("pra todos" aos 2 itens e às suposições (a) e (b) abaixo; a (c) achei depois, ao conferir o ticket 11, e não foi perguntada).

14. **Ranking de Regiões.** É por Empresa, nunca misturando Empresas (pelo item 3, a nota de uma não se compara à de outra). A conta é a do Ranking dos Promotores, Nota média 50 e Cobertura 50: a Nota média da Região é a média das Visitas completas dela e a Cobertura é a soma do item 7. Região sem entrada de Rota encerrada no período fica sem posição, em vez de 0 ou 100 por acaso; sem mínimo de Visitas e sem ajuste por dificuldade de território, como no Promotor. Admin e Supervisor também o veem, o Supervisor só das Regiões dele.
15. **Região pequena na Diretoria.** Região com menos de 3 Promotores com Rota no período não aparece sozinha para a Diretoria: entra no total da Empresa e numa linha "Outras Regiões". Com um só Promotor, a linha da Região seria o resultado de uma pessoa e contornaria o item 2. Admin e Supervisor veem a Região normalmente. O 3 é um limite do sistema, a calibrar.

### O que não foi perguntado e eu preenchi (o dono do produto muda se discordar)

- **(a)** O seletor de Empresa do menu lateral só existe para a Diretoria; Admin e Supervisor pertencem a uma só Empresa (ticket 04). O padrão de menu do ticket 21 ("troca de Empresa") vale só para ela. Confirmada na Rodada 3.
- **(b)** A Justificativa do Admin em nome do Promotor fica dentro da tela "Justificativas"; a lista de confirmação ao trocar a Região ou desativar PDV fica nas telas de PDV e de Promotor, em "Cadastros". Confirmada na Rodada 3.
- **(c)** Antecedência mínima da Degustação: o ticket 14 pede "a tela de configuração por Empresa" no painel, então o Admin a edita junto com a Frequência. O ticket 14 também diz que "o dono do produto sobe o número por Empresa", o que deixa dúvida de quem digita. Se só o dono do produto deve mudar, a linha do item 1 passa a leitura para o Admin.

## Pendências e riscos registrados

- **Só duas telas têm protótipo** (Visitas a revisar e PDVs em atraso, no protótipo de identidade). O resto do mapa de telas está no papel; o desenho real de cada uma é da implementação, dentro do padrão do item 12 e de `design/`.
- **Exportação montada no navegador:** um arquivo muito grande pode travar a aba, sobretudo em tablet. 12 meses de uma Empresa (~42 mil linhas) devem caber; se uma Empresa crescer muito, a saída é uma tarefa em segundo plano que grava no R2 (Workflows). O registro de exportação mostra o pedido, não que o arquivo foi salvo (item 10).
- **Dossiê não assinado:** o PDF sai do navegador, sem carimbo de tempo nem hash. Se uma disputa trabalhista ou uma fraude exigir prova com integridade, vira melhoria; o jurídico dirá (ticket "Validar o enquadramento dos Promotores").
- **Cobertura somada não bate com a média da tabela de Promotores** (item 7: soma de entradas, não média de Coberturas). A tela precisa explicar isso numa dica, para não parecer erro.
- **Média que mistura configurações de peso** (item 4): continua sendo o custo aceito na ADR 0005; o aviso e o valor por Pilar são a mitigação, não a cura.
- **Ranking de Regiões ordena, na prática, os Supervisores** (cada Região tem no máximo um). Não mostra nome de Supervisor, mas quem lê sabe quem é. Se virar avaliação de pessoa, o dono do produto decide se o tira da Diretoria.
- **Limite de 3 Promotores por Região (item 15)** é chute inicial e constante do sistema.
- **Painel no celular só para leitura e decisão curta** (item 12): se o Supervisor em campo precisar de mais, o item reabre.
- **Atualização:** o número de ontem pode mudar depois que um aparelho sincronize (itens 5 e 7); o "Atualizado às hh:mm" e a contagem de envios pendentes são o aviso.
- **Soma dos bancos sem cache** (item 11): revisar com mais de ~10 Empresas.

## Consequências que outros tickets herdam

- **Backend, banco e hospedagem** (ticket 07): a Diretoria tem endpoints próprios só de agregado, com consultas de soma por Região em cada banco e junção no código; teste de acesso entre Empresas inclui "a Diretoria nunca recebe linha de Promotor nem de Visita" e "Região com menos de 3 Promotores sai agrupada". A API do painel pagina para o navegador montar a exportação, e o limite de requisições não pode barrar uma exportação de 12 meses. Dois registros novos com guarda de 12 meses: o de exportação (por Empresa, e um da Diretoria no banco de controle) e o já existente de acesso aos mapas, que o dossiê também alimenta.
- **Perfis e permissões** (ticket 05): ver o comentário de 08/12/2026 no ticket.
- **Jornada, localização e LGPD** (ticket 11): gerar o dossiê da Visita conta como abrir o mapa e entra no registro de acesso; o Almoço e o texto do termo aparecem em leitura para o Admin.
- **Antifraude** (ticket 10): a Calibração dos limites é leitura só do Admin; o ajuste dos limites é do dono do produto, por versão.
- **Notificações** (névoa): relatório mensal agendado por e-mail para a Diretoria, fora da fase 1.
- **Autenticação e sessão** (névoa): a Diretoria é a única sessão sem Empresa e lê todas; o registro de exportação liga cada arquivo a um usuário, então a identificação precisa ser individual (sem login compartilhado).
- **Qualidade e entrega** (névoa): testar o acesso da Diretoria, a exportação com 12 meses de dados e o prefixo contra fórmula nas planilhas.
- **Identidade visual** (ticket 21): lista com até 7 colunas, linha expansível só em "Visitas a revisar", gaveta no celular e aviso "use um computador ou tablet" nas telas de edição. O protótipo de 8 colunas fica como estava.

## Comments

- 08/12/2026: glossário atualizado: **Dossiê da Visita** criado e **Ranking** ajustado (existe também o de Regiões).
- Não ofereci ADR: o que se decidiu aqui (telas, filtros, exportação no navegador, endpoints de agregado da Diretoria, limite de Região pequena) é refeito sem perder dado, porque os relatórios são derivados das Visitas e nada se guarda à parte; o que seria difícil de reverter (nota por Visita com a configuração da época) já está na ADR 0005.
- Insumos deixados no ticket "Perfis e permissões" e nas névoas "Notificações" e "Autenticação e sessão" do mapa.
- Correção minha na Rodada 1: a linha "Configurações da Empresa" dava ao Admin a edição do Almoço e do termo; corrigida contra os tickets 05 e 11.
