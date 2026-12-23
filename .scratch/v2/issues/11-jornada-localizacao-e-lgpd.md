# Jornada, localização e LGPD

Type: grilling
Status: resolved
Blocked by: 02
Map: ../map.md

## Question

O que inicia e encerra a Jornada no app? Em quais momentos a localização é registrada durante a Jornada (já decidido: só momentos-chave, sem rastro contínuo; falta fechar a lista), por quanto tempo fica guardada, quem pode ver o trajeto, e como o Promotor dá ciência (termo no primeiro acesso)? O registro de almoço continua, à luz da pesquisa sobre o intervalo sem REP-P?

Insumos: `docs/research/2026-12-almoco-sem-rep-p.md` (ticket resolvido "Intervalo de almoço no app sem REP-P") e o ticket "Validar o enquadramento dos Promotores com jurídico e RH" (não bloqueia; o que depender dele fica registrado como pendência).

Insumo do ticket resolvido "Perfis e permissões": Supervisor (nas Regiões dele) e Admin (na Empresa) são os perfis que enxergam dados dos Promotores; a Diretoria é só de leitura em painéis e relatórios. Decidir aqui quem vê o trajeto de localização.

Insumo do ticket resolvido "Stack do PWA do Promotor" (06/12/2026): o app é um PWA e **não faz rastro contínuo em segundo plano** (a posição só chega com o app visível, nos dois sistemas). Ficou decidido que a localização é registrada só nos momentos-chave, com o app aberto: início e fim da Jornada, Foto de fachada e encerramento da Visita, com a precisão (`accuracy`) gravada junto; Wake Lock mantém a tela ligada durante a Visita. Falta fechar aqui: a lista exata de momentos (inclui saída e retorno do almoço?), por quanto tempo fica guardada, quem vê, o termo de ciência e o destino do registro de almoço. Fatos na seção 1 de `docs/research/2026-12-capacidades-do-pwa.md`.

Insumo do ticket resolvido "Backend, banco e hospedagem" (06/12/2026): os dados ficam no D1 e no R2, que não têm região no Brasil (decisão condicionada ao ticket "Validar com o jurídico o dado fora do Brasil"). Coordenadas ficam fora dos logs (que guardam só ids, rota, status e tempo, por 7 dias) e entram nas exportações semanais de backup, guardadas 90 dias. A retenção da localização decidida aqui precisa ser compatível com esses 90 dias de backup, ou o prazo do backup muda.

Insumo do ticket resolvido "Fluxo da Visita na v2" (06/12/2026): a Visita só começa com a Jornada aberta, e encerrar a Jornada exige encerrar antes a Visita em andamento (o Promotor encerra como completa ou incompleta). A Visita esquecida é encerrada pelo sistema na virada do dia, então a Jornada esquecida em aberto precisa de regra parecida, a decidir aqui. Na v1 era possível almoçar com Visita aberta e iniciar Visita durante o almoço, e a duração da Visita incluía o almoço; decidir aqui se isso continua. Os momentos de localização da Visita já definidos são o início, a Foto de fachada e o encerramento; falta decidir se a Visita incompleta encerrada pelo sistema ou pelo Admin grava localização (não deve, pois ninguém está com o app aberto).

Insumo do ticket resolvido "Modelo de sincronização offline" (06/12/2026): a Jornada pertence ao dia no fuso da Região (campo novo da Região, ticket 05). Encerrar a Jornada **não** exige fila vazia (offline em loja é comum); se houver pendência, o app avisa quantos itens e pede para abrir com internet. O instante de cada registro é o do aparelho corrigido pelo relógio do servidor, então início e fim da Jornada e localização seguem esse instante. A Visita esquecida é encerrada pelo sistema às 03:00 locais do dia seguinte; decidir aqui se a Jornada esquecida em aberto segue a mesma regra (seria coerente) e o que o Admin vê.

Insumo do ticket resolvido "Antifraude: sinais e consequências" (07/12/2026): (1) na v1 houve muito problema com "Promotor no local e GPS em outro lugar", então falso positivo pesa mais que fraude não detectada. Pedido ao ticket: o app colhe a leitura de localização da Foto de fachada e do encerramento nova, sem cache, esperando até cerca de 20 s pela melhor precisão, sem nunca travar o Promotor. (2) Leitura sem precisão (pior que 500 m, mais velha que 2 min no instante da foto, ou sem posição) só é registrada e nunca dispara sinal; decidir aqui se o app exige a permissão de localização para abrir a Jornada ou a Visita (o ticket 10 supõe que nada bloqueia, como no ticket 06). (3) Se a Jornada registrar posição no início e no fim, ela entra na comparação do sinal de salto impossível (acima de 200 km/h e 10 km líquidos). (4) Sinais e trilha de revisão ficam enquanto a Visita ficar; a retenção das coordenadas decidida aqui vale também para o valor medido guardado em cada sinal.

## Answer

Resolvido com o dono do produto em 07/12/2026, em duas rodadas. A retenção, o Almoço e o termo valem como **regra provisória** até o jurídico responder aos tickets "Validar o enquadramento dos Promotores com jurídico e RH" (16) e "Validar com o jurídico o dado fora do Brasil" (19); o que depende deles está em "Pendências para o jurídico".

### Rodada 1: ciclo da Jornada, almoço e momentos de localização

1. **Ciclo da Jornada.**
   - Abre só por ação do Promotor ("Iniciar Jornada"), nunca sozinha. Exige PWA instalado, Aparelho reconhecido, pacote do dia válido (tickets 06 e 08) e o termo de ciência vigente aceito (item 8). Grava o instante corrigido (ticket 08) e a leitura de localização com a precisão.
   - **Sem permissão de localização a Jornada abre mesmo assim**, com "sem posição"; a Visita e a Foto de fachada também. Nada bloqueia o Promotor (tickets 06 e 10), e a Foto de fachada continua sendo a prova de presença.
   - Fecha só por "Encerrar Jornada", e só sem Visita em andamento (ticket 09). Não exige fila vazia (ticket 08).
   - Há uma Jornada aberta por vez, mas pode haver mais de uma no mesmo dia, cada uma com início e fim. Encerrar por engano se resolve abrindo outra; o Admin não reabre nada.
2. **Jornada esquecida e correção.**
   - A Jornada aberta de um dia anterior é encerrada pelo sistema às 03:00 locais do dia seguinte (fuso da Região), a mesma regra da Visita esquecida (ticket 08), e fica marcada "encerrada pelo sistema".
   - O fim registrado é o instante do último registro do Promotor naquele dia (Visita, foto, sincronização), nunca as 03:00, para o sistema não inventar hora trabalhada. Sem leitura de localização, porque ninguém está com o app aberto. O Admin vê essas Jornadas numa lista (o painel é do ticket 20).
   - Ninguém edita início, fim nem localização da Jornada, como na Visita (ticket 09). Se algo estiver errado, o Admin acrescenta um comentário, com trilha. Edição de horário parece ajuste de ponto, e a pesquisa lista "edição silenciosa" entre as práticas que pioram a posição do Grupo.
3. **Almoço.**
   - É **opção por Empresa, desligada por padrão**. A v2 começa do zero, então desligar não custa migração. Quem liga é o dono do produto, pelo comando técnico (como a criação da Empresa), depois que o jurídico responder ao ticket 16; o Admin não liga nem desliga.
   - Ligado, registra **só o horário** de saída e de retorno (instante corrigido), **sem GPS e sem bateria**: a v1 coletava os dois, o intervalo não conta como trabalho (CLT, art. 71, § 2º) e a pesquisa vê esse GPS como o ponto mais frágil na LGPD.
   - Sem cálculo de horas, saldo ou hora extra. O nome na tela é "Almoço" ("ponto" fica fora dos nomes; a v1 usava `PontoPage`). Sem edição, como no item 2: só comentário do Admin, com trilha.
   - Não se almoça com Visita em andamento, e Visita nova só começa depois do retorno. Isso acaba a sobreposição da v1, em que a duração e o custo da Visita incluíam o almoço.
4. **Momentos de localização e fotos.**
   - **Quatro leituras**, cada uma com a precisão: início da Jornada, Foto de fachada, encerramento da Visita pelo Promotor (completa ou incompleta) e fim da Jornada. Cada leitura é nova, sem cache, com espera de até cerca de 20 s pela melhor precisão, sem nunca travar o Promotor (pedido do ticket 10).
   - **Sem leitura:** no início da Visita (a Foto de fachada é o início prático), nas outras fotos, no Almoço, nos encerramentos feitos pelo sistema ou pelo Admin e em segundo plano (o PWA não consegue).
   - **A coordenada vai na marca d'água só da Foto de fachada.** As outras fotos levam data, hora e loja. Coordenada queimada nos pixels não se apaga depois, então cada foto com GPS amarraria a retenção ao prazo da foto, e seria uma leitura a mais (30 a 40 por Visita no teste do ticket 17), com bateria, atraso e leitura ruim impressa como prova. Isso **ajusta o ticket 06 (item 3)**.
   - O pedido de Liberação de Aparelho (ticket 15) também grava posição; fica fora desta lista, que é a da Jornada, e segue as regras dos itens 6 e 8.

### Rodada 2: finalidade, retenção, acesso e termo

5. **Finalidade e horários da Jornada.**
   - A finalidade declarada da localização e dos registros é **comprovar a presença e a execução nas Visitas** e revisar os Sinais (ticket 10). Não é controle de horário.
   - Início e fim da Jornada aparecem ao Supervisor (nas Regiões dele) e ao Admin como **fatos do dia** ("iniciou às X, encerrou às Y"); o Promotor vê os próprios; a Diretoria não vê.
   - **Nenhuma tela, relatório ou alerta** calcula horas trabalhadas, saldo ou hora extra, nenhum compara com horário esperado (atraso de entrada, saída cedo) e nenhum ranking usa horário.
   - A definição de Jornada no glossário deixa de dizer "período de trabalho". O nome "Jornada" fica; se o jurídico (ticket 16) pedir outro, é troca de nome na tela.
6. **Retenção (provisória).**
   - As **coordenadas do Promotor** (leituras da Jornada, da Foto de fachada e do encerramento, a do pedido de Liberação de Aparelho e a guardada em cada Sinal) são **apagadas aos 12 meses**, o mesmo prazo da foto. A coordenada impressa na Foto de fachada some junto com a foto.
   - **Ficam** a Visita, a nota, a precisão, a distância medida em metros e a velocidade calculada: sozinhas não localizam a pessoa.
   - O **backup de 90 dias não muda**: a coordenada vencida sai dos backups em até 90 dias depois, então a vida máxima dela é 12 meses mais 90 dias. O termo diz isso.
   - Os **instantes** de Jornada e de Almoço (sem coordenada) ficam enquanto a Visita ficar. O prazo legal de guarda do registro de jornada é pendência do ticket 16.
   - A rotina de expiração registra só a quantidade apagada, nunca a coordenada.
7. **Quem vê o trajeto e o registro de acesso.**
   - **Supervisor** (nas Regiões dele) e **Admin** veem as posições individuais, no mapa do detalhe da Visita e da Jornada (ticket 10). **O Promotor vê as próprias.**
   - **A Diretoria não vê posição individual nem mapa**; lê só agregados (ticket 20).
   - **Registro de acesso:** cada abertura de mapa grava quem abriu, de qual Visita ou Jornada e quando, **uma linha por pessoa, Visita e dia**. Só o Admin consulta. Fica 12 meses e não contém coordenada.
   - O pedido do titular (o Promotor quer ver ou exportar o que há dele) é feito ao Admin, que exporta pelo painel (insumo do ticket 20).
8. **Termo de ciência.**
   - **Um termo por Empresa**, porque Bello, Levo e Pluma são controladoras diferentes. É **versionado** e cadastrado pelo dono do produto, com o texto do jurídico; o Admin não edita.
   - **Aparece antes** de qualquer leitura de localização e antes do pedido de permissão do navegador: no primeiro acesso, no pedido de Liberação de Aparelho e a cada versão nova. Registra usuário, versão, instante corrigido e Aparelho.
   - **Sem aceite da versão vigente**, o app não abre Jornada nem lê localização. O login e a leitura dos próprios dados continuam. O Admin vê "termo pendente" por Promotor.
   - Chama-se **ciência**, não consentimento: a base legal é decisão do jurídico (tickets 16 e 19), e consentimento de empregado é frágil.
   - O conteúdo mínimo que o sistema fornece ao texto: finalidade, os quatro momentos de leitura, a precisão, o prazo, quem vê, onde os dados ficam e como pedir acesso.

## Pendências para o jurídico

Gravadas como insumo nos tickets 16 e 19, que não bloqueiam este ticket:

- **Ticket 16 (enquadramento):** o jurídico aceita o Almoço como opção só de horário e com que cuidados (condição para o dono do produto ligá-lo); aceita início e fim da Jornada como fatos do dia, sem horas, como controle interno que não é ponto, e se o nome "Jornada" serve; prazo legal de guarda dos instantes de Jornada e de Almoço; base legal da localização, finalidade declarada e texto do termo, um por Empresa.
- **Ticket 19 (dado fora do Brasil):** os 12 meses (mais 90 dias de backup) servem para as coordenadas; os 12 meses do registro de acesso; o termo precisa dizer onde os dados ficam.

## Consequências que outros tickets herdam

- **Stack do PWA** (ticket 06): lista de momentos fechada; a marca d'água com GPS vale só na Foto de fachada (item 3 ajustado).
- **Fluxo da Visita** (ticket 09): sem leitura no início da Visita nem nos encerramentos do sistema ou do Admin; com o Almoço ligado, sem almoço com Visita em andamento.
- **Sincronização** (ticket 08): a Jornada esquecida segue a regra das 03:00 locais.
- **Antifraude** (ticket 10): a falta de permissão não bloqueia; as leituras de início e fim da Jornada entram no Sinal de salto; as coordenadas guardadas nos Sinais seguem os 12 meses.
- **Vínculo do Aparelho** (ticket 15): o pedido de Liberação lê posição só depois do aceite do termo e com a mesma retenção.
- **Perfis** (ticket 05): Diretoria sem posição individual; só o dono do produto liga o Almoço e cadastra o termo.
- **Protótipo** (ticket 17): teste 1 e marca d'água ajustados; sugestão de medir `accuracy` dentro de loja (insumo gravado).
- **Relatórios e painéis** (ticket 20): lista de Jornadas encerradas pelo sistema, mapa por perfil, registro de acesso, "termo pendente", exportação para o titular e proibição de mostrar horas (insumo gravado).
- **Autenticação e sessão** e **Notificações** (névoa): insumos gravados no mapa.

## Comments

- 07/12/2026: glossário atualizado: **Jornada** deixa de ser "período de trabalho" e ganha "não é registro de ponto" (_Avoid_ ganha "ponto"); novos **Almoço**, **Leitura de localização** e **Termo de ciência**.
- 07/12/2026: ADR gravada com o aceite do dono do produto: `docs/adr/0007-localizacao-comprova-a-visita-e-nao-controla-horario.md`.
- Pontos que a conversa não decidiu e que eu preenchi; troque se discordar: (a) a Jornada sem nenhum registro do Promotor, se esquecida, termina no mesmo instante em que começou; (b) o pedido de leitura nova de até cerca de 20 s foi estendido do ticket 10 (fachada e encerramento) às leituras de início e fim da Jornada; (c) o termo novo com a Jornada aberta vale a partir da próxima Jornada, sem interromper a atual; (d) o Almoço só existe com a Jornada aberta; (e) o termo vale para todo usuário cuja localização o app lê, o que inclui o Supervisor no pedido de Liberação de Aparelho.
- Todos os prazos (12 meses, 90 dias) e o uso do termo como "ciência" são ponto de partida: dependem da resposta do jurídico aos tickets 16 e 19.
- 07/12/2026 (ticket "Relatórios e painéis"): fecha onde cada leitura aparece. A lista de Jornadas (inclui as encerradas pelo sistema, com comentário) é aba da área Visitas; o mapa individual é só do Admin e do Supervisor (nas Regiões dele), com o provedor ainda a escolher (ticket de pesquisa "Provedor de mapa do painel"); o registro de acesso aos mapas fica na área Auditoria, só para o Admin; "termo pendente" e "app não instalado" são colunas da lista de Promotores e itens de Pendências; a exportação dos dados de um Promotor a pedido dele é do Admin (Auditoria); nenhuma tela nem exportação mostra horas trabalhadas, saldo, atraso de entrada nem ranking por horário.
- 08/12/2026 (ticket "Escolher o provedor do mapa"): "abertura" no registro de acesso é **ver a posição individual na tela**, seja no diagrama em SVG, nas coordenadas ou num mapa; clicar em "Abrir no mapa" não grava linha extra, e os mapas de PDV (cadastro, Rota, Hoje) não gravam linha porque nunca mostram a leitura de um Promotor. Onde este ticket diz "mapa do detalhe da Visita e da Jornada", leia diagrama mais texto. "O Promotor vê as próprias" posições: no app, só como diagrama e texto, sem tiles (inferência, a confirmar na spec).
- 09/12/2026 (ticket "Telas e navegação do app do Promotor", itens 15, 16 e 20): o Promotor vê as próprias posições como texto (momento, hora, coordenada e precisão, ou "sem posição"), sem mapa e sem distância ao PDV, e ver a própria posição não grava linha no registro de acesso; a aba Jornada nunca soma horas; o Supervisor faz o termo no primeiro acesso, como todo usuário do app.
- **Implementação de 12/12/2026 (homologação, migration 0030; guia em `docs/runbooks/rotinas-agendadas.md`).** Cron `7 * * * *` só na homologação (produção sem trigger até o jurídico validar os prazos): encerra Jornada e Visita esquecidas depois das 03:00 locais da Região, gravando como fim o instante do último registro e nunca uma hora inventada (`ended_by_system`, `end_reason='esquecida'`), e zera coordenadas e o registro de acesso com mais de 12 meses. Assumido: a Jornada com Visita em andamento de dia novo espera a Visita; a última posição ao vivo não conta como registro; Empresa suspensa não é percorrida (a retenção talvez deva continuar); o backup de 90 dias não é tocado. **Lacuna:** o encerramento feito offline antes do corte e sincronizado depois depende do ticket 08. O disparo manual é só do Master (`POST /api/master/scheduled/run`). Não verificado em execução real do Cron.
- 23/12/2026 (leitura pontual do GPS): início e fim da Jornada, encerramento da Visita e "Não consegui concluir" passam a escutar a posição por até 8 s e guardar a mais precisa, parando antes se uma leitura chegar a 20 m ou menos (`readBestPositionResult` em `src/geo-position.ts`). Antes era uma leitura única, e o primeiro fix do celular costuma vir com centenas de metros. O envio periódico (a cada 30 s) segue na leitura única, para não gastar bateria. Nada bloqueia: sem posição, o registro segue como antes; permissão negada falha na hora. Efeito: com sinal ruim (dentro da loja) o botão pode levar até 8 s a mais para responder.
