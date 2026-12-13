# Spec: Pendências, avisos e painéis

Status: ready-for-agent

Origem: tickets de decisão [Notificações](../v2/issues/25-notificacoes.md), [Relatórios e painéis](../v2/issues/20-relatorios-e-paineis.md), [Telas e navegação do app do Promotor](../v2/issues/29-telas-e-navegacao-do-app-do-promotor.md), [Escolher o provedor do mapa](../v2/issues/23-escolher-o-provedor-do-mapa.md) e [Perfis e permissões](../v2/issues/05-perfis-e-permissoes.md); ADR 0007. As decisões desses tickets valem; esta spec só as converte em trabalho de implementação.

## Problem Statement

O Admin abre o painel e não sabe o que pede ação dele: não existe a página Pendências, e o Resumo mostra só quatro números do dia. O Supervisor e a Diretoria abrem o Resumo e veem "em preparação". Ninguém é avisado de nada: uma Liberação de Aparelho pedida, uma Degustação a dois dias da data ou uma Justificativa parada só aparecem se a pessoa lembrar de procurar. A Diretoria não tem a visão agregada por Empresa e Região que lhe foi prometida, e ninguém compara Regiões entre si. O Admin e o Supervisor não conseguem tirar uma planilha do que veem, não há tela de Auditoria (registro de exportações e de acesso à posição), nenhuma visão "Hoje" mostra como está a Rota do dia, e o Supervisor em campo precisa de um computador para revisar uma Visita, porque o PWA só tem a versão do Promotor.

## Solution

O sistema ganha uma camada de acompanhamento em quatro partes que se apoiam:

1. **Pendências**: uma página por perfil (Admin e Supervisor) que lista, com contador por tipo, o que pede ação. É o registro. A bolinha com o total aparece no menu do painel e no app do Supervisor.
2. **Avisos**: lembretes por Web Push que apontam para a Pendências, com texto só de tipo e quantidade, ligados por um botão "Ativar avisos" e controlados por pessoa em "Minhas notificações". O aviso nunca é o registro: se ele se perder, a Pendências cobre.
3. **Painéis de leitura**: Resumo do Supervisor (Região), Resumo da Diretoria (agregado por Empresa e Região, sem dado individual), Ranking de Regiões, tela Auditoria e a visão "Hoje" da Rota com Lista e Mapa de PDVs.
4. **Saídas e superfícies novas**: exportações em Excel e CSV com registro, dossiê em PDF da Visita e o app do Supervisor no PWA, com quatro abas e só online.

## User Stories

1. Como Admin, quero abrir uma página Pendências com um contador por tipo, para saber de relance o que pede ação minha.
2. Como Admin, quero ver na Pendências os itens: Visitas a revisar, Justificativas pendentes de Região sem Supervisor, Jornadas encerradas pelo sistema, Liberação de Aparelho pedida, Degustações pendentes (com destaque para a data vencida), Promotores sem Rota amanhã, entradas suspensas da Repetição, termo de ciência pendente, fila parada há mais de 7 dias, recusas de sincronização e PDVs sem coordenada, para que nada dependa da minha memória.
3. Como Admin, quero clicar num contador e cair na lista correspondente já filtrada, para resolver o item sem procurar.
4. Como Supervisor, quero uma Pendências só com as Regiões que acompanho (Visitas a revisar, Justificativas pendentes e Liberação de Aparelho pedida), para não ver o que não é meu.
5. Como Admin ou Supervisor, quero uma bolinha com o total de pendências no menu do painel e no app do Supervisor, para notar que há trabalho sem abrir a página.
6. Como Diretoria, quero não ter Pendências nem aviso nenhum, para que o perfil continue só de leitura.
7. Como Admin ou Supervisor, quero um botão "Ativar avisos" explicado em tela, que nunca é pedido ao abrir o sistema, para decidir com consciência se o navegador me avisa.
8. Como usuário do iPhone, quero que o botão "Ativar avisos" seja o gesto que pede a permissão, para que o sistema funcione no iOS, que só pede por gesto.
9. Como usuário que recusou a permissão, quero que o sistema não pergunte de novo e mostre "avisos desligados" com a instrução de reativar pelo navegador, para não ser incomodado nem ficar sem saber como religar.
10. Como Admin, quero receber na hora o aviso de Liberação de Aparelho pedida, de Degustação nova e de conta bloqueada, porque há alguém esperando.
11. Como Admin, quero receber num resumo de manhã uma mensagem só ("5 pendências") com Degustação pendente a até 2 dias da data, Justificativa pendente de Região sem Supervisor, fila parada há mais de 7 dias e Promotor sem Rota para amanhã, para não ser interrompido o dia todo.
12. Como Admin, quero que o resumo diário saia às 08:00 no fuso da Empresa, para que "de manhã" tenha uma hora conhecida.
13. Como Supervisor, quero receber o aviso de Visita a revisar e o de Justificativa pendente das minhas Regiões, para agir sem abrir o painel o tempo todo.
14. Como Supervisor com Regiões em fusos diferentes, quero que o resumo diário siga um fuso único e documentado, para saber quando ele chega.
15. Como Promotor, quero receber os avisos de Liberação de Aparelho decidida, Justificativa decidida e Rota de hoje mudou, e cada um abrir a tela certa do app, para saber o que mudou na minha rotina.
16. Como Promotor, quero que nenhum aviso cite nota, ranking, "suspeita", horas ou atraso, para que o aviso na tela de bloqueio não me exponha.
17. Como Admin ou Supervisor, quero uma tela "Minhas notificações" para ligar e desligar cada tipo de aviso, com tudo ligado no começo, para ajustar o ruído ao meu trabalho.
18. Como dono do produto, quero que o servidor confira as preferências antes de enviar, para que o aparelho não decida sozinho o que recebe.
19. Como dono do produto, quero que assinaturas que o serviço de push recusa (404 ou 410) sejam removidas e as falhas temporárias tentadas de novo no máximo três vezes, para a lista de assinaturas não apodrecer.
20. Como responsável pela privacidade, quero que endereço e chaves da assinatura nunca apareçam em log e que o texto do aviso nunca leve nome, PDV, Região, coordenada nem nota, para cumprir o que foi decidido.
21. Como Supervisor, quero abrir um Resumo da minha Região com "Precisa de ação" e o topo do Desempenho (Nota média, Cobertura, Visitas completas, PDVs em atraso) e a variação contra o período anterior, para ter a visão do mês sem montar filtros.
22. Como Diretoria, quero um Resumo com uma linha por Empresa (Nota média com a etiqueta "pesos próprios", Cobertura, Visitas completas, PDVs em atraso e contagens de a revisar, suspeitas e anuladas), para comparar a saúde de cada Empresa sem ver pessoas.
23. Como Diretoria, quero abrir uma Empresa e ver o detalhe por Região, para localizar onde está o problema.
24. Como Diretoria, quero que a Região com menos de 3 Promotores com Rota no período apareça agrupada em "Outras Regiões", para que nenhuma linha seja o resultado de uma só pessoa.
25. Como Diretoria, quero ver as contagens de Degustação por situação e as pendentes de data vencida, por Empresa e por Região, sem lista, anexo, nome de Vendedor nem observação.
26. Como Diretoria, quero que, se uma Empresa não responder, a tela mostre as outras e a linha "Empresa X sem resposta, tentar de novo", para não perder o panorama inteiro por um banco lento.
27. Como Admin, quero o Ranking de Regiões da minha Empresa (Nota média 50, Cobertura 50), com a Região sem entrada de Rota encerrada marcada "Sem posição", para comparar territórios sem inventar 0 ou 100.
28. Como Supervisor, quero ver o Ranking só das Regiões que acompanho, e como Diretoria quero ler o Ranking de Regiões por Empresa, nunca misturando Empresas.
29. Como Admin, quero uma dica na tela que explique que a Cobertura de uma Região é a soma das entradas com Visita completa sobre a soma das entradas encerradas, e não a média dos Promotores, para entender por que o número não bate com a média.
30. Como Admin, quero uma tela Auditoria com o registro de acesso à posição individual e o registro de exportações de 12 meses, para saber quem viu e quem tirou o quê.
31. Como Admin, quero que o registro de exportações mostre quem, perfil, relatório, filtros, número de linhas e instante, sem o conteúdo do arquivo, para auditar sem criar outro lugar com dado pessoal.
32. Como Admin ou Supervisor, quero exportar em Excel ou CSV qualquer lista ou relatório em tabela com as mesmas colunas, filtros e escopo da tela, para trabalhar os dados fora do sistema.
33. Como Admin ou Supervisor, quero que o arquivo traga uma aba "Filtros" com período, filtros ativos, data e hora da geração e "dados até hh:mm", para que o arquivo seja entendido sem a tela.
34. Como responsável pela segurança, quero que células que começam com `=`, `+`, `-` ou `@` saiam com prefixo, para que a planilha nunca execute fórmula de dado do usuário.
35. Como Supervisor, quero exportar apenas as Regiões que acompanho, e como Diretoria apenas os agregados da minha visão; o Promotor nunca exporta.
36. Como Admin, quero que coordenada e posição individual nunca saiam em lista exportada, para que a exportação não vire rastro de Promotor.
37. Como Admin ou Supervisor, quero gerar o dossiê em PDF de uma Visita (cabeçalho, início e encerramento, Foto de fachada com marca d'água, fotos do Checklist, diagrama da posição, sinais, nota com Pilares, trilha), para anexar a uma conversa ou auditoria.
38. Como Admin, quero que gerar o dossiê entre no registro de acesso à posição (uma linha por pessoa, Visita e dia), porque ele mostra a posição individual.
39. Como Admin, quero que a Visita anulada também gere dossiê, marcada "Anulada", e que, depois de 12 meses, o dossiê saia com "foto e coordenada apagadas aos 12 meses".
40. Como Admin ou Supervisor, quero uma visão "Hoje" com a Rota de hoje por Promotor (entradas visitadas, em andamento e ainda sem Visita), a Jornada como fato aberta ou fechada, itens na fila e último contato, para acompanhar o dia sem perseguir ninguém.
41. Como Admin ou Supervisor, quero alternar "Hoje" entre Lista e Mapa, com pino de PDV por situação (visitado, em andamento, ainda sem Visita), para enxergar onde está o buraco do dia.
42. Como Admin, quero que "Hoje" nunca mostre horário de entrada, atraso nem rastro, para respeitar a decisão de que o sistema não controla horário.
43. Como Admin, quero que o mapa de "Hoje" seja sempre opcional, com a Lista disponível, para que um bloqueio do provedor de tiles não pare o trabalho.
44. Como Supervisor em campo, quero o mesmo PWA do Promotor com uma barra de quatro abas (Revisar, Justificativas, Região, Perfil), escolhida pelo meu perfil depois do login, para revisar Visitas do celular.
45. Como Supervisor, quero na aba Revisar a fila de Visitas a revisar, com o detalhe (fotos, respostas, nota e Pilares, motivos, posição em diagrama e texto), o veredito "sem problema" ou "suspeita" com nota interna e o campo "Comentário ao Promotor" separado, para decidir sem o painel.
46. Como Supervisor, quero aprovar ou reprovar Justificativas na aba Justificativas, e na aba Região ver os Promotores por posição com Nota média e Cobertura do mês.
47. Como Supervisor sem rede, quero ver "esta parte precisa de internet" nas três primeiras abas, sem fila offline, porque o app dele é só online.
48. Como Supervisor, quero fazer o mesmo primeiro acesso do Promotor (inclusive termo e "Ativar avisos"), mas sem Liberação de Aparelho, para entrar sem fricção extra.
49. Como Supervisor, quero que um aviso abra direto a tela certa (Visita a revisar abre Revisar; Justificativa pendente abre Justificativas), mesmo que a sessão tenha vencido e eu precise digitar a senha antes.
50. Como Supervisor, quero que o app nunca me deixe anular nem corrigir Visita, editar Rota, liberar Aparelho nem ver mapa, para que meu papel continue só de leitura e avaliação.

## Implementation Decisions

**Pendências (registro)**
- Cada tipo de pendência é uma consulta de contagem e de lista sobre dados que já existem ou que as outras specs criam; não há tabela própria de pendências como fonte da verdade. A página soma os tipos aplicáveis ao perfil. Tipos cujos dados ainda não existem (Justificativa, entradas suspensas da Repetição, termo pendente, recusas de sincronização) entram na página quando a spec dona do dado entregar; a página ignora, sem erro, o tipo ainda sem fonte.
- Escopo: o Admin vê a Empresa; o Supervisor, só as Regiões dele e só os três tipos dele; a Diretoria não tem a rota. A Empresa vem sempre da sessão.
- A bolinha do menu usa o mesmo endpoint de contagem, com cache curto no cliente.
- "Dados até hh:mm" e o número de Promotores com envio pendente aparecem na tela, porque o painel só enxerga o que já sincronizou.

**Web Push e avisos**
- Biblioteca WebCrypto com cifra `aes128gcm` (RFC 8291). Primeira escolha: `@block65/webcrypto-web-push`; reserva: `web-push-neo` ou implementação própria validada com o exemplo da RFC. Chaves VAPID como segredo do Worker, nunca no repositório.
- A assinatura é guardada por usuário e Aparelho, no mesmo banco do cadastro do usuário que a recebe (o banco da Empresa para Admin, Supervisor e Promotor); a spec decide isso porque o ticket 25 deixou aberto. Endereço e chaves não vão a log.
- Urgência alta e validade de 24 h para avisos na hora; urgência normal e validade de 12 h para o resumo diário. Cada tipo tem um tópico genérico que substitui o aviso pendente do mesmo tipo (o número sai certo), sem identificador de pessoa.
- O servidor confere as preferências de "Minhas notificações" antes de enviar. Resposta 404 ou 410 remove a assinatura; 429 e 5xx tentam de novo com espera, no máximo 3 vezes.
- Texto do aviso: só tipo e quantidade. Nunca nome, PDV, Região, coordenada, nota, ranking, horas, atraso nem a palavra "suspeita" (o aviso diz "Visita a revisar"). Cada aviso abre a tela do item.
- Seis avisos do Admin, dois do Supervisor e três do Promotor, com a divisão entre "na hora" e "resumo diário" do ticket 25. O resumo diário sai às 08:00; o fuso é o da Região para o Supervisor (com mais de uma Região em fusos diferentes, vale o fuso da primeira Região por ordem alfabética, documentado na tela) e o da Empresa para o Admin.
- O resumo diário e os avisos "na hora" são disparados por eventos do servidor e pela rotina agendada já existente (Cron), sem Durable Object.
- A tela "Minhas notificações" (Admin e Supervisor) guarda as preferências por tipo, tudo ligado no começo. O Promotor não tem a tela; controla pelo sistema do celular e vê "Avisos" no Perfil.
- A permissão nunca é pedida ao abrir. No app, vem depois do vínculo do Aparelho (e também aparece em "aguardando liberação"); no painel, no primeiro acesso depois do termo.

**Painéis**
- O Resumo do Admin existente (visitas de hoje, em andamento, Promotores ativos, Cobertura) ganha a faixa "Precisa de ação" com os contadores da Pendências e o topo do Desempenho com variação contra o período anterior de mesmo tamanho.
- O Resumo do Supervisor usa as mesmas consultas, restritas às Regiões dele, e uma tabela por Região.
- A Diretoria tem endpoints próprios, só de agregado, que não reaproveitam as consultas do Admin com filtro, para nunca devolver linha de Promotor ou de Visita. Eles consultam o banco de cada Empresa em paralelo, somam por Região no código e não usam cache na fase 1. Se uma Empresa não responde, as outras aparecem e a linha da que falhou oferece "tentar de novo". A soma entre bancos depende do isolamento por D1 por Empresa estar de pé; este trabalho só consome essa decisão.
- Região com menos de 3 Promotores com Rota no período entra agrupada em "Outras Regiões" para a Diretoria (limite do sistema, calibrável). Admin e Supervisor veem a Região normalmente.
- Cobertura de Região ou Empresa é soma de entradas com Visita completa sobre soma de entradas encerradas. "PDVs em atraso" aparece como número e como percentual dos PDVs ativos. Pilar do Checklist que existiu só parte do período é a média só das Visitas que o tinham, com a contagem ao lado.
- Nota média na linha da Empresa leva a etiqueta "pesos próprios" e não ordena Empresas.
- O Ranking de Regiões segue a conta do Ranking dos Promotores (Nota média 50, Cobertura 50), por Empresa e nunca misturando Empresas; Região sem entrada de Rota encerrada fica "Sem posição". Sem mínimo de Visitas e sem ajuste por dificuldade de território.
- A tela Auditoria é só do Admin e reúne o registro de acesso à posição (já existe a fonte e uma tabela no painel de GPS) e o registro de exportações; o relatório de calibração dos limites do antifraude é de outra spec e entra aqui quando existir. A tela deixa de mostrar "em preparação".
- "Hoje" é uma área nova: Rota do dia por Promotor, com Lista e Mapa. O mapa usa Leaflet com tiles públicos da OSM (URL trocável por Stadia ou MapTiler se a OSM bloquear), só no painel, com pino sempre na coordenada cadastrada do PDV e nunca na leitura do Promotor; PDV sem coordenada só aparece na Lista e entra como pendência.
- O Supervisor lê "Hoje" nas Regiões dele, só leitura.

**Exportações e dossiê**
- Excel (.xlsx) e CSV montados no navegador a partir dos dados paginados da API, com as mesmas colunas, filtros e escopo da tela e uma aba "Filtros". O limite de linhas por arquivo sai do teste de carga; se o navegador travar em arquivo grande, o plano B (arquivo gerado em segundo plano e gravado no R2) é decisão futura e não é feito aqui.
- Antes de cada arquivo o cliente chama o servidor, que grava o registro de exportação (quem, perfil, relatório, filtros, linhas, instante, sem conteúdo) e responde com as linhas autorizadas. O registro mostra que a exportação foi pedida, não que o arquivo foi salvo. Retenção de 12 meses; só o Admin lê o da Empresa dele, inclusive o que o Supervisor exportou. O da Diretoria fica no banco de controle, sem tela na fase 1.
- Coordenada e posição individual nunca saem em lista exportada. Admin (Empresa) e Supervisor (Regiões dele) exportam; a Diretoria só os agregados; o Promotor nunca.
- O dossiê da Visita sai por impressão do navegador, com folha de estilo própria. Nenhum PDF é gerado no servidor. Gerar o dossiê é ver a posição individual e grava o registro de acesso. Não é documento assinado nem tem carimbo de tempo na fase 1.

**App do Supervisor**
- Mesmo PWA do Promotor, barra escolhida pelo perfil; só online, sem fila; sessão própria do app. Faz o mesmo primeiro acesso do Promotor, inclusive o termo e "Ativar avisos", mas sem Liberação de Aparelho (o Supervisor não é vinculado a Aparelho; ver Further Notes).
- Revisar, Justificativas, Região e Perfil. Detalhe da Visita do Supervisor: a tela de resultado do Promotor mais um bloco "Revisão" com os motivos visíveis a ele (os motivos só do Admin ficam ocultos), as posições em diagrama e texto, o veredito e o campo "Comentário ao Promotor" separado. Não reverte veredito do Admin, não anula, não corrige, não edita Rota, não libera Aparelho, não vê mapa nem relatório.
- As três primeiras abas mostram "esta parte precisa de internet" sem rede.

## Testing Decisions

- Um bom teste exercita comportamento externo: dado um banco semeado e uma sessão de um perfil, a API devolve o contador, a lista, o aviso enviado ou a linha exportada certos. Não se testa a consulta SQL por dentro nem a estrutura dos componentes.
- Seam único: a API do Worker pelo `createAppHarness` com `app.request`, com os bancos de teste de controle e de Empresa. Prior art: os testes de API existentes de Desempenho, Ranking, Aparelhos, Degustação e Rotinas agendadas.
- Testes de contrato obrigatórios desta spec: Admin da Empresa A nunca vê pendência, contagem ou registro de exportação da Empresa B; o Supervisor só enxerga as Regiões dele na Pendências, no Resumo, em "Hoje" e na exportação; a Diretoria nunca recebe linha de Promotor ou de Visita; o Promotor nunca exporta nem abre Pendências; o texto de todo aviso, para todos os tipos, não leva nome, PDV, Região, coordenada, nota nem as palavras proibidas; o servidor não envia tipo desligado em "Minhas notificações".
- Push: o provedor de push é injetado como dublê. Testa-se a montagem da mensagem, a remoção da assinatura em 404 e 410, a nova tentativa limitada em 429 e 5xx e a ausência de endereço e chaves nos registros de log. Que o serviço real aceita a cifra só se prova em aparelho real (ticket 17).
- Lógica pura no cliente (sem navegador): montagem das linhas e das abas do arquivo exportado, prefixo contra fórmula, escolha da barra por perfil, estados "avisos desligados", "sem rede" e mensagem de pendência; prior art nos testes de lógica do app do Promotor.
- Para o Excel, ler de volta o arquivo gerado e conferir colunas, escopo e aba "Filtros"; prior art nos testes de leitura de planilha da importação.
- A Diretoria: testar a soma entre dois bancos de Empresa semeados, o agrupamento em "Outras Regiões" na fronteira de 2 e 3 Promotores e a resposta com uma Empresa que falha.

## Out of Scope

- Aviso por e-mail, WhatsApp ou SMS; resumo mensal por e-mail da Diretoria; aviso de nota que caiu; alerta técnico ao dono do produto (outro canal, decidido em Qualidade e entrega).
- Relatório agendado ou enviado por e-mail, ação em lote e visões personalizadas por usuário.
- Mapa embutido no detalhe da Visita e da Jornada, mapa ao vivo com rastro e traçado por ruas.
- Custo por Visita, duração média por Promotor e Visitas por hora por Promotor.
- Filtro por versão da configuração de pesos.
- Gerar PDF no servidor, documento assinado ou carimbo de tempo.
- Os dados de que as pendências dependem: Justificativa, Revisão da Rota e Repetição, antifraude, Termo e fila offline pertencem a outras specs.
- Cache de agregados da Diretoria.

## Further Notes

- **Push exige aparelho real.** A entrega no Android com economia de bateria de fabricante, no iPhone parado ou com Focus ligado e a aceitação da cifra pelos serviços de push (Google, Apple, Mozilla) não foram medidas. Só aparelho real resolve (ticket 17, em .scratch/v2/issues). Se o push chegar mal no Android, a decisão do canal reabre (ticket 25). Até lá, a Pendências é o registro e o push é conveniência.
- **Jurídico.** Se o serviço de push conta como transferência internacional de dado pessoal fica para o ticket 19 (decisões em .scratch/v2/issues). Os tiles da OSM também aguardam aval antes de exibir posição real; em "Hoje" o mapa só mostra PDV, nunca Promotor.
- **`navItems` já lista áreas que renderizam "em preparação".** Confirmado no código: Conteúdo e Auditoria (para o Admin) caem no texto "em preparação"; o Resumo de Supervisor e de Diretoria também. "Hoje" e "Pendências" ainda não existem no menu. Esta spec cobre Pendências, Hoje, Auditoria e os Resumos; a área Conteúdo (relatórios de Ruptura, Validade, Preço, Caixas abertas e busca de Fotos, ticket 20 item 6) não está em nenhum dos 11 tickets desta spec e precisa de spec própria.
- **Divergência: Resumo da Diretoria.** O ticket 20 pede a soma de todas as Empresas do grupo; o código atual tem um caminho `aggregate` que consulta uma Empresa por vez. A soma entre bancos depende do isolamento por D1 por Empresa (spec `infra-e-entrega`) e fica para depois dele, no ticket 05 desta spec.
- **Divergência: GPS do Admin.** O ticket 23 mandou "sem mapa embutido para posições", mas a tela GPS do Admin já tem mapa com Promotores (revisão de 12/12/2026, registrada no mapa). Esta spec não mexe nisso; "Hoje" segue o ticket 23 e só mostra PDV.
- **Divergência: Supervisor e Aparelho.** O ticket 29 pede que o Supervisor use o app com sessão separada do painel e diz que não há Liberação para ele; o código hoje não vincula Supervisor a Aparelho e usa o mesmo login do painel (decisão pendente 2 do roteiro de homologação). O ticket 11 desta spec só funciona de ponta a ponta se essa decisão for tomada.
- **Divergência: Supervisor lê pedidos de Liberação.** O ticket 05 diz que o Supervisor lê os pedidos de Liberação das Regiões dele, e o ticket 20 lista isso na Pendências dele; o ticket 29 deixou "nd" se aparece no app. Esta spec mantém a Liberação só na Pendências do painel e não no app.
- **Resumo diário e fuso.** O fuso do Supervisor com Regiões de fusos diferentes estava em aberto (ticket 29, item C14); esta spec fixa a regra acima. O dono do produto muda se discordar.
- **Ordem sugerida.** Os tickets 01 a 04 (Pendências e avisos) e 05 a 06 (painéis) são dois caminhos independentes; 07, 09 e 10 não têm bloqueios; 08 espera o ticket 05; 04 espera também `revisao-e-antifraude/08`; 11 espera `revisao-e-antifraude/04`, `revisao-e-antifraude/08` e o ticket 05 desta spec.
