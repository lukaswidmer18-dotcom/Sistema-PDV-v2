# Spec: Conteúdo do painel (relatórios do que o Promotor registra)

Status: ready-for-agent

Origem: ticket de decisão [Relatórios e painéis do Admin, do Supervisor e da Diretoria](../v2/issues/20-relatorios-e-paineis.md), itens 6, 7, 8, 9 e 11; tickets [Fluxo da Visita na v2](../v2/issues/09-fluxo-da-visita-na-v2.md), [Nota de Execução Perfeita](../v2/issues/12-nota-de-execucao-perfeita.md), [Escolher o provedor do mapa](../v2/issues/23-escolher-o-provedor-do-mapa.md) (item 6, Ruptura), [Telas e navegação do app do Promotor](../v2/issues/29-telas-e-navegacao-do-app-do-promotor.md) e [Perfis e permissões](../v2/issues/05-perfis-e-permissoes.md); ADR 0007 e ADR 0009. As decisões desses tickets valem; esta spec só as converte em trabalho de implementação. A spec [pendencias-e-paineis](../pendencias-e-paineis/spec.md) cobre as outras áreas do painel; esta cobre a área Conteúdo, que ficou de fora dela.

## Problem Statement

O Promotor registra, em toda Visita, Validade, Ruptura, Pesquisa de preço e Caixas abertas, e tira fotos do Checklist. Esses registros existem no banco e aparecem um a um no detalhe de cada Visita, mas ninguém consegue responder as perguntas que a gestão faz com eles: quais Produtos estão vencidos ou vencem em 30 dias, em quais PDVs; quais Produtos mais faltam na gôndola e em que Regiões; onde o preço do PDV está fora do preço sugerido pela Empresa ou acima do concorrente; quantas caixas cada Promotor abriu; e onde está a foto da gôndola daquele PDV no mês passado. Hoje o Admin teria que abrir Visita por Visita. A área "Conteúdo" já existe no menu do painel, mas mostra "em preparação", e o Supervisor nem a vê no menu.

## Solution

A área Conteúdo vira um conjunto de cinco telas de leitura para Admin e Supervisor (Supervisor só nas Regiões dele; Diretoria não tem acesso), todas com os mesmos filtros, paginação, escopo e aviso "dados até hh:mm":

1. **Caixas abertas**: contagem por Promotor, por PDV e por período, sem média nem ranking.
2. **Validade**: o que está vencido e o que vence em até 30 dias, por Produto e por PDV.
3. **Ruptura**: Produtos mais listados em ruptura, por PDV e por Região, e a proporção de Visitas com ruptura, com a marca "Todos disponíveis" contada à parte.
4. **Preço**: o preço pesquisado contra o preço sugerido (faixa de ±5%) e contra o concorrente. É a única tela que mostra o preço sugerido, e só a Admin e Supervisor.
5. **Fotos**: busca das fotos do Checklist por PDV, Região, Promotor, pergunta e período, abertas pelo Worker, sem link público.

Cada tela tem uma visão agregada e uma lista dos registros que a formaram, e cada registro leva ao detalhe da Visita. Quando existir a exportação do painel, cada relatório em tabela ganha o botão "Exportar".

## User Stories

1. Como Admin, quero abrir a área Conteúdo e escolher entre Caixas abertas, Validade, Ruptura, Preço e Fotos, para encontrar o que o Promotor registrou sem abrir Visita por Visita.
2. Como Supervisor, quero ver a área Conteúdo no meu menu, com os mesmos relatórios limitados às minhas Regiões, para acompanhar o que meus Promotores registram.
3. Como Diretoria, quero não ter a área Conteúdo, para que meu perfil continue sem acesso a Visita, foto nem lista de PDVs.
4. Como Admin ou Supervisor, quero que o período padrão seja o mês corrente, com atalhos de hoje, ontem, 7 dias, mês corrente, mês anterior e intervalo livre de até 12 meses, para olhar tanto o dia quanto o histórico.
5. Como Admin ou Supervisor, quero filtrar por Região, Promotor, PDV (por nome ou Clifor) e Produto, para chegar ao recorte que me interessa.
6. Como Supervisor, quero que a lista de Regiões e de Promotores do filtro já venha restrita às minhas Regiões e que pedir outra Região por endereço não devolva nada, para não ver o que não é meu.
7. Como Admin ou Supervisor, quero que os filtros fiquem no endereço da tela, para copiar o link de um recorte e mandar a um colega do mesmo perfil.
8. Como Admin ou Supervisor, quero listas paginadas de 50 linhas e ordenáveis por coluna, para a tela abrir rápido mesmo com o histórico de um ano.
9. Como Admin ou Supervisor, quero ver em cada tela "dados até hh:mm", para lembrar que o painel só enxerga o que já sincronizou e que Visita na fila do celular ainda não conta.
10. Como Admin ou Supervisor, quero que a Visita anulada nunca entre em nenhuma soma ou lista dos relatórios, para os números não carregarem um registro que a Empresa descartou.
11. Como Admin ou Supervisor, quero escolher se o relatório conta só Visitas completas ou também as incompletas (que preservam o que o Promotor já registrou), para decidir se o registro de uma Visita interrompida me serve.
12. Como Admin ou Supervisor, quero clicar numa linha agregada e cair na lista dos registros que a formaram, para ver de onde veio o número.
13. Como Admin ou Supervisor, quero abrir, a partir de qualquer registro, o detalhe da Visita, para ver o contexto completo (fotos, nota, trilha).
14. Como Admin, quero ver, em Caixas abertas, o total de caixas abertas por Promotor, por PDV e no período, para conferir o abastecimento.
15. Como responsável pelo respeito ao ADR 0007, quero que Caixas abertas seja só contagem, sem média por hora, por Visita por hora nem comparação de produtividade entre Promotores, para o relatório não virar controle de horário.
16. Como Admin ou Supervisor, quero ver, em Validade, cada Produto com data de vencimento já passada (vencido) e o que vence em até 30 dias, por PDV e por Produto, com as quantidades, para agir antes da perda.
17. Como Admin ou Supervisor, quero filtrar Validade por situação (vencido, vence em até 30 dias, vence depois), para tratar primeiro o mais urgente.
18. Como Admin ou Supervisor, quero que a situação de vencimento seja calculada contra o dia de hoje no fuso da Região do PDV, para o "vencido" mudar sozinho à meia-noite local sem reprocessar nada.
19. Como Admin ou Supervisor, quero que Validade mostre a data da Visita em que o Promotor viu o Produto, para eu saber há quanto tempo aquela informação foi colhida.
20. Como Admin ou Supervisor, quero ver, em Ruptura, os Produtos mais listados em ruptura, por PDV e por Região, para saber o que mais falta e onde.
21. Como Admin ou Supervisor, quero ver em Ruptura a proporção de Visitas completas com ao menos uma Ruptura, com as Visitas marcadas "Todos disponíveis" e as sem registro contadas à parte, para não confundir "sem ruptura" com "não registrou".
22. Como Admin ou Supervisor, quero ler a observação de texto da Ruptura na lista de registros, para entender o contexto que o Promotor deixou.
23. Como Admin ou Supervisor, quero ver, em Preço, o preço pesquisado ao lado do preço sugerido, a diferença percentual e se está dentro da faixa de ±5%, para achar os PDVs fora do preço esperado.
24. Como Admin ou Supervisor, quero ver, em Preço, o nome e o preço do concorrente e a diferença para o preço pesquisado, quando o Promotor registrou o concorrente, para comparar com o mercado.
25. Como Admin ou Supervisor, quero que Produto sem preço sugerido apareça como "sem preço sugerido" e fora da conta da faixa, para o relatório combinar com a Nota (que só pontua quem tem preço sugerido).
26. Como responsável pela privacidade comercial, quero que o preço sugerido apareça só nesta tela e nos detalhes de Admin e Supervisor, e nunca para o Promotor nem para a Diretoria, para cumprir a regra de que o Promotor nunca vê o preço sugerido.
27. Como Admin ou Supervisor, quero buscar as fotos do Checklist por PDV, Região, Promotor, pergunta do Checklist e período, para achar a foto da gôndola de uma loja sem abrir Visita por Visita.
28. Como Admin ou Supervisor, quero ver a foto com data, PDV, Promotor, pergunta e um link para a Visita, para entender de onde ela veio.
29. Como Admin ou Supervisor, quero que a foto expirada (mais de 12 meses) apareça como "foto apagada aos 12 meses", sem quebrar a página, para entender por que ela não abre.
30. Como Admin ou Supervisor, quero que a busca de fotos nunca entregue foto removida pelo Promotor, rejeitada ou ainda sem os bytes recebidos, para eu ver só prova válida.
31. Como responsável pela segurança, quero que toda foto seja aberta pelo Worker com sessão válida, sem link público nem cache compartilhado, para a foto continuar privada.
32. Como responsável pela privacidade, quero que a busca padrão não traga a Foto de fachada e que, quando eu a pedir explicitamente, o sistema registre a consulta no registro de acesso à posição, porque a coordenada vem impressa na foto, para ver só com rastro quem olhou a posição de um Promotor.
33. Como Admin, quero que cada relatório em tabela possa ser exportado em Excel e CSV com as mesmas colunas, filtros e escopo da tela, para trabalhar fora do sistema, quando o mecanismo de exportação do painel existir.
34. Como responsável pela privacidade, quero que nenhum relatório mostre ou exporte coordenada ou posição de Promotor, para a área Conteúdo nunca virar rastro.
35. Como Admin da Empresa A, quero nunca ver registro, foto ou contagem da Empresa B, para o isolamento entre Empresas valer também nos relatórios.
36. Como Promotor, quero nunca conseguir abrir nenhum relatório de Conteúdo nem a busca de fotos de outros Promotores, para a leitura gerencial continuar fora do meu perfil.
37. Como Admin ou Supervisor, quero uma mensagem clara quando o recorte não tem registro ("nenhuma Validade no período"), para não confundir vazio com erro.
38. Como Admin ou Supervisor, quero que um período de mais de 12 meses seja recusado com uma explicação, porque fotos e coordenadas expiram aos 12 meses, para não pedir o que já foi apagado.

## Implementation Decisions

**Escopo, perfis e segurança (valem para as cinco telas)**
- Perfis: Admin (Empresa inteira) e Supervisor (só as Regiões dele). Diretoria e Promotor recebem recusa (403) em todos os endpoints de Conteúdo. A Empresa vem sempre da sessão, nunca do corpo nem da query. Pedir Região, Promotor, PDV ou Produto de outra Empresa devolve "não encontrado", como nas demais rotas.
- O escopo do Supervisor reutiliza o mesmo critério já usado nas listas de Visitas e Revisão: a Região da Jornada da Visita (ou, na falta, a Região do Promotor). Visita sem Região visível só ao Admin.
- Visita anulada nunca entra em soma nem em lista. Visita em andamento fica fora (ainda não há fato encerrado). O padrão conta Visitas completas e incompletas, e um filtro de situação permite contar só as completas.
- Coordenada e posição individual nunca saem em nenhuma lista, resposta ou exportação desta área.
- O preço sugerido é devolvido apenas pela tela de Preço, e só a Admin e Supervisor. Nenhuma outra resposta da área o inclui. O Promotor continua sem recebê-lo no pacote de campo.

**Filtros, paginação e contrato comum**
- Um único modelo de filtros e de paginação para as cinco telas: período (padrão mês corrente; máximo 12 meses; datas reais; dia local pelo fuso da Região da Visita), Região, Promotor, PDV (nome ou Clifor), Produto (onde se aplica) e situação da Visita. Os filtros viajam no endereço da tela.
- Listas de 50 linhas por página, ordenáveis por coluna, com a convenção de paginação que o painel já usa (página, tamanho de página e indicação de "há mais"). A galeria de Fotos usa página menor, por causa do peso das imagens.
- Toda resposta traz o instante da consulta para a tela escrever "dados até hh:mm", e o número de Promotores com envio pendente quando essa informação existir.
- Cada visão agregada devolve também o necessário para a lista de registros do mesmo recorte; clicar numa linha agregada abre a lista com o filtro aplicado. Cada registro carrega o identificador da Visita para abrir o detalhe existente.
- As consultas leem direto das tabelas da Visita, sem tabela de resumo como fonte da verdade (ticket 20, item 7). Se ficar lento, cria-se cache reconstruível sem mudar o significado do número. Índices novos só se a medida em volume de homologação pedir.
- Os relatórios são montados no banco da Empresa da sessão. Esta área não soma bancos de Empresas diferentes (Diretoria não tem acesso).

**Caixas abertas**
- A fonte é a quantidade de caixas abertas gravada na Visita. Mostra total por Promotor, por PDV e geral no período, e a lista de Visitas com a quantidade. Visita sem o campo preenchido fica fora da soma e da contagem.
- Só contagem: sem média por hora, por Visita por hora nem ordenação "melhores e piores" (ticket 20, item 3; ADR 0007). A tela não mostra duração da Visita.

**Validade**
- Cada registro é o par Produto e PDV com a data de vencimento e a quantidade vistas na Visita. A situação de cada registro é calculada contra o dia de hoje no fuso da Região do PDV: vencido (data anterior a hoje), vence em até 30 dias (a mesma constante da janela de aviso da Nota) e vence depois. O recorte de período filtra a data da Visita em que o registro foi colhido, não a data de vencimento.
- Visões: por Produto (quantidade vencida e a vencer, número de PDVs afetados), por PDV e lista de registros com a data da Visita. Filtro de situação de vencimento.
- Os campos extras configurados pela Empresa em "Campos dos Formulários" aparecem na lista de registros como colunas adicionais, quando existirem.

**Ruptura**
- Cada registro é um Produto listado como em ruptura num PDV numa Visita. Visões: por Produto (número de Visitas e de PDVs em que apareceu), por PDV e por Região, e a lista de registros com a observação de texto.
- Proporção de Visitas: entre as Visitas completas do recorte, a parcela com ao menos uma Ruptura, a parcela marcada "Todos disponíveis" e a parcela sem nenhum dos dois ("sem registro", que a Nota trata como zero de Disponibilidade). As três somam 100% das Visitas completas.
- Sem quantidades (decisão do ticket 23): "em ruptura" é o Produto que o Promotor listou.

**Preço**
- Cada registro é o preço observado de um Produto num PDV, com o preço sugerido atual do Produto, a diferença percentual e a situação: dentro da faixa, acima, abaixo ou "sem preço sugerido". A faixa é a mesma regra da Nota (±5%, comparada em centavos), reaproveitando a função existente em vez de repetir a conta.
- Quando o Promotor registrou o concorrente, a lista mostra o nome, o preço e a diferença contra o preço observado. A visão agregada resume por Produto (quantidade de PDVs dentro e fora da faixa) e por PDV.
- O preço sugerido mostrado é o cadastrado hoje no Produto; o relatório não reconstrói preço sugerido histórico. A coluna da situação é do momento da consulta. Isto é informativo e não altera a nota gravada (ADR 0005).

**Fotos**
- A busca lê os metadados das fotos recebidas e válidas do Checklist (nunca removidas, rejeitadas ou ainda aguardando bytes) e mostra uma galeria paginada, da mais recente para a mais antiga. Filtros: PDV, Região, Promotor, pergunta do Checklist e período. A pergunta é escolhida pelo texto do item, agrupando as versões do Checklist que tenham o mesmo texto, porque o item não tem identificador estável entre versões.
- Os bytes saem pela rota autenticada de leitura de foto que já existe, com a mesma autorização (Admin da Empresa, Supervisor da Região) e os mesmos cabeçalhos privados e sem cache. A busca só devolve os identificadores e a legenda; o navegador carrega cada imagem sob demanda. Não há link público nem miniatura própria nesta spec.
- A foto expirada (mais de 12 meses) aparece com a legenda e um aviso "foto apagada aos 12 meses". Nenhuma ação sobre a foto é oferecida: nada de baixar em lote, apagar ou substituir (foto é prova imutável).
- A Foto de fachada fica fora do padrão da busca. Quando pedida explicitamente, a tela avisa que a coordenada vem impressa na marca d'água e cada consulta grava uma linha no registro de acesso à posição existente (uma por pessoa, Promotor e dia), antes de devolver a imagem. Se a gravação falhar, a imagem não é devolvida.
- A busca funciona com o armazenamento de fotos que existir (hoje a D1 do piloto) porque lê pelo mesmo contrato de armazenamento; ela não bloqueia nem é bloqueada pela migração das fotos para o R2.

**Integrações com outras specs**
- Exportação: cada relatório em tabela expõe os mesmos dados paginados e as mesmas colunas que a tela, para o mecanismo de exportação em Excel e CSV do painel (spec pendencias-e-paineis, ticket 08) consumir quando existir, com a aba "Filtros" e o registro de exportação. Esta spec não constrói a exportação nem depende dela. A galeria de Fotos não é exportável.
- Menu: a área Conteúdo deixa de mostrar "em preparação" e passa a aparecer também para o Supervisor. A Diretoria continua sem ela.
- Detalhe da Visita: continua o existente; os relatórios apenas apontam para ele.

## Testing Decisions

- Um bom teste exercita comportamento externo: dado um banco semeado com Visitas e registros e a sessão de um perfil, a API devolve as linhas, os totais, o escopo e as recusas certos. Não se testa o SQL por dentro nem a estrutura dos componentes.
- Seam único: a API do Worker pelo `createAppHarness` com `app.request`, com os bancos de teste de controle e de Empresa e semeando Visitas, Validades, Rupturas, Pesquisas de preço, Caixas abertas e fotos. Prior art: os testes de API de Desempenho, Ranking, Aparelhos e Degustação, e os de acesso a fotos (que já cobrem Supervisor de outra Região, Promotor, outra Empresa, Diretoria e anônimo).
- Testes de contrato obrigatórios desta spec, em todas as cinco telas: a Empresa A nunca vê dado da Empresa B; o Supervisor só enxerga as Regiões dele e recebe "não encontrado" ou vazio ao pedir outra; Diretoria e Promotor recebem 403 e anônimo 401; Visita anulada nunca aparece nem soma; nenhuma resposta traz coordenada; o preço sugerido só aparece na tela de Preço.
- Casos de fronteira de cada relatório: Validade no dia exato do vencimento, em 30 e em 31 dias, e com o fuso da Região mudando o dia de hoje; Ruptura com Visitas "Todos disponíveis", com ruptura e sem registro somando 100%; Preço no limite de 5%, com preço sugerido ausente e com concorrente sem preço; Caixas abertas com campo vazio; período de 12 meses aceito e de 12 meses e um dia recusado; paginação na página 2 e ordenação.
- Fotos: foto removida, rejeitada e aguardando bytes fora da busca; foto expirada com aviso; filtro de pergunta agrupando versões; a Foto de fachada fora do padrão e, quando pedida, gravando o registro de acesso e não devolvendo a imagem se a gravação falhar. Prior art: o teste de acesso a fotos e os de registro de acesso à posição do GPS.
- Lógica pura (sem banco): classificação da situação de vencimento por dia e fuso, a faixa de ±5% em centavos, a composição das três parcelas de Ruptura e a validação do período; prior art nos testes de domínio de Desempenho e da Nota.

## Out of Scope

- Os dados e as telas de outras áreas do painel (Pendências, Resumo, Hoje, Auditoria, Desempenho): são da spec pendencias-e-paineis.
- O mecanismo de exportação em Excel e CSV, a aba "Filtros" e o registro de exportações (pendencias-e-paineis, ticket 08). Esta spec só garante que os dados estão prontos para ele.
- Alerta automático a partir dos relatórios (por exemplo aviso de Validade a vencer). Os relatórios são só leitura, sem alerta (ticket 20, item 6).
- Relatório agendado ou enviado por e-mail, ação em lote e visões personalizadas por usuário.
- Preço sugerido histórico, tendência de preço no tempo e mudança de regra da faixa de ±5%.
- Miniatura de foto, download em lote de fotos, reconhecimento de imagem e comparação de fotos entre Visitas (a v2 só padroniza as fotos).
- A visão da Diretoria sobre Conteúdo: ela não tem a área. Agregados da Diretoria são de outra spec.
- Custo por Visita, duração média da Visita e produtividade por hora por Promotor (ADR 0007; ticket 20, item 3).
- Corrigir ou anular Visita a partir de um relatório.

## Further Notes

- **A área Conteúdo é uma lacuna de spec, não de decisão.** O ticket 20 (item 6 e a matriz de áreas) já decidiu o que cada perfil lê; nenhuma das outras seis specs o cobriu. Esta spec fecha isso.
- **Divergência: o código não tem nenhum relatório de Conteúdo.** O menu tem o item "Conteúdo" no grupo Configuração, e a tela cai no texto "em preparação". Os registros existem apenas por Visita (rota de leitura dos registros de formulário de uma Visita e a rota de fotos de uma Visita). Não há endpoint de relatório, de busca de fotos nem de listagem de Visitas com os filtros comuns do ticket 20 (a lista de Visitas atual só filtra por perfil e pagina).
- **Divergência: o menu do Supervisor não inclui Conteúdo**, embora o ticket 20 o marque como disponível ao Supervisor nas Regiões dele. O ticket 01 corrige.
- **Divergência: período.** O endpoint de Desempenho aceita no máximo 31 dias, e o ticket 20 manda aceitar até 12 meses. Os relatórios de Conteúdo seguem os 12 meses do ticket 20, sem alterar o limite do Desempenho.
- **Divergência: Caixas abertas** vive na coluna `boxes_generated` da Visita (nome herdado), e o Desempenho já soma caixas por Promotor, por Região e por dia. O relatório de Conteúdo é uma leitura detalhada dessa mesma fonte e não deve reinterpretar o número: os totais de Caixas abertas em Conteúdo precisam bater com os do Desempenho para o mesmo recorte de Visitas completas.
- **Divergência: Supervisor com mais de uma Região.** O ticket 05 diz que um Supervisor cobre uma ou mais Regiões; o código guarda uma só Região por usuário. Esta spec usa o critério de escopo que o código já usa nas listas existentes e não resolve essa lacuna.
- **Divergência: observação da Ruptura.** O ticket 23 decidiu uma única observação para a etapa toda; o banco guarda a observação em cada linha de Ruptura. O relatório mostra a observação por registro; se vier repetida, a tela a mostra uma vez por Visita. O ticket 23 também manda apagar a observação aos 12 meses junto das fotos, e a rotina de retenção atual não a apaga. Fora desta spec; vale registrar para quem mexer na retenção.
- **Pergunta do Checklist sem identificador estável.** Os itens do Checklist são versionados e cada versão tem ids próprios; por isso o filtro de pergunta agrupa pelo texto. Se o Admin renomear uma pergunta, as fotos antigas ficam sob o texto antigo.
- **Decisão assumida (a confirmar com o dono do produto): Foto de fachada na busca.** O ticket 20 pede busca "por PDV, pergunta do Checklist e período", e a Foto de fachada não é uma pergunta do Checklist. Como a coordenada fica impressa nos pixels da fachada (ticket 11), a spec a deixa fora do padrão e só a entrega com registro de acesso. Observação relacionada: a rota atual de fotos de uma Visita serve a fachada ao Admin e ao Supervisor sem gravar registro de acesso; isso é um comportamento existente que esta spec não altera, mas o dono do produto pode querer alinhar.
- **Decisão assumida: situação de vencimento.** O ticket 20 diz "vencidos e a vencer em 30 dias por PDV e Produto" sem dizer contra qual dia. A spec usa o dia de hoje no fuso da Região do PDV e a janela de 30 dias da Nota. O dono do produto muda se preferir contra a data da Visita.
- **Decisão assumida: Visitas incompletas entram por padrão** nos relatórios (elas preservam o que o Promotor registrou), com filtro para contar só as completas. A Ruptura é a exceção: a proporção usa só as Visitas completas, porque só nelas a Disponibilidade é definida.
- **Fotos na D1 (ADR 0009).** A busca depende só do contrato de armazenamento de fotos, então funciona agora com a D1 do piloto e continua a funcionar quando as fotos forem para o R2 (infra-e-entrega, ticket 06). Uma galeria com imagens de 250 a 500 KB cada na D1 do piloto pode ser lenta; a página de 24 fotos e o carregamento sob demanda são a mitigação. Miniaturas ficam como evolução se a medida pedir.
- **Jurídico.** A retenção de 12 meses das fotos e das observações segue provisória até os tickets 16 e 19 (decisões em .scratch/v2/issues). A busca de fotos só deve ser usada com Promotores reais depois dessa validação.
- **Ordem sugerida.** O ticket 01 cria a estrutura comum e entrega Caixas abertas de ponta a ponta; os tickets 02 a 05 são independentes entre si e dependem só dele.
