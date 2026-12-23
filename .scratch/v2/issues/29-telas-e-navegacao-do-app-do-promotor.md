# Telas e navegação do app do Promotor

Type: grilling
Status: resolved
Map: ../map.md

## Question

Quais telas o app do Promotor (PWA) tem, como o Promotor navega entre elas e em que ordem aparecem na primeira abertura, no dia a dia e nos estados de exceção? As regras de negócio já estão decididas nos tickets da Visita, da Jornada, do Vínculo do Aparelho, da nota, da sincronização, das notificações e da autenticação; o que falta é o desenho da estrutura: o mapa de telas, a barra de navegação, o fluxo da Visita tela a tela, onde o Promotor vê a fila de envio, a nota e a Justificativa, e como o app se comporta sem rede, sem permissão e com o Aparelho sem Liberação.

Entra aqui também o que o Supervisor vê no app (só online, ticket "Relatórios e painéis"), porque divide a navegação com o Promotor.

Não entra: identidade visual, cores, tipografia e componentes (já em `design/`, ticket "Identidade visual e padrões de tela"); o painel do Admin; regras de negócio já decididas (esta conversa não as reabre, só as organiza em telas).

O que limita as respostas:
- A identidade visual e os componentes vêm de `design/` (a barra inferior Rota, Jornada e Perfil, o cartão "Agora", a Visita em andamento com itens em sequência). A pasta mostra duas telas do app como referência, não o app inteiro.
- A v1 tinha três áreas: Início, Jornada (ponto) e Histórico (com o detalhe da Visita). As regras novas estão nos tickets da Visita, da Jornada e da nota (o Promotor vê a nota e o que não pontuou) e a Ruptura agora é lista de Produtos mais observação.
- Insumo do ticket "Notificações" (08/12/2026): o app do Promotor ganha a tela "Ativar avisos" (depois do vínculo do Aparelho; recusar não bloqueia), o estado "avisos desligados" com a instrução de reativar no Perfil e os três avisos do Promotor (Liberação de Aparelho decidida, Justificativa decidida, Rota de hoje mudou), que abrem a tela correspondente; o Supervisor ganha "Minhas notificações" no app.
- **Contradição a resolver:** a tela de referência "Rota de hoje" em `design/` tem um botão "Ver mapa", mas o ticket "Escolher o provedor do mapa" (item 4) decidiu que o app do Promotor e o do Supervisor não têm mapa.

## Levantamento: o que os tickets já decididos exigem de tela

Feito em 09/12/2026 por um agente que leu os tickets 05, 06, 08 a 15, 20, 23 a 25 e `design/`. É insumo, não decisão: conferi por amostragem (barra do ticket 21 item 9, item 17 do ticket 12, item 8 do ticket 25, leitura de Liberação pelo Supervisor no ticket 20) e o resto segue o texto do agente. Notação: "08 i7" = ticket 08, item 7; "nd" = não decidido.

**Promotor: telas e estados que a regra exige**
- Instalação (06 i5; 08 i8): fora do modo instalado só aparece o passo a passo e a Jornada não inicia; `persist()` pedido ao instalar.
- Primeiro acesso (24 i1, i3, i4, i7, i8; 15; 25 i8): usuário, senha provisória (sessão restrita), criar senha (mín. 8), termo de ciência, vínculo do Aparelho, "Ativar avisos". Sem TOTP. Primeiro login e Liberação exigem conexão.
- Termo (11 i6, i8): antes de qualquer leitura de localização; sem aceite da versão vigente não abre Jornada nem lê posição; texto diz "ciência", nunca "consentimento".
- Aparelho sem Liberação (15 i3 a i7): "aguardando liberação"; reinstalar, limpar dados ou trocar de navegador é Aparelho novo; a fila pausa e nada se apaga.
- "Ativar avisos" (25 i4, i6, i8): tela que explica os três avisos; nunca pede ao abrir; recusar não bloqueia; o Perfil mostra "avisos desligados" e como reativar.
- Rota de hoje (08 i1, i7; 12 i17; 13 i7, i11): idade do pacote, "N itens a enviar, último envio às hh:mm", Nota média, Cobertura e a própria posição ("12º de 40", sem colegas; sem posição diz o motivo), PDVs não visitados e estado das Justificativas.
- Jornada (11 i1, i2, i3, i5; 09 i1): iniciar exige PWA instalado, Aparelho reconhecido, pacote válido e termo vigente; sem permissão abre "sem posição"; encerrar só sem Visita em andamento e sem exigir fila vazia; Almoço só se a Empresa ligou. **Proibido em qualquer tela:** horas trabalhadas, saldo, hora extra, atraso.
- Visita (09 i2 a i4, i9; 23 i6; 12 i7): Foto de fachada primeiro; Validade (ao menos uma ou "Não encontrei produtos"), Caixas abertas (inteiro ≥ 0), Ruptura (lista de Produtos vinculados mais uma observação opcional, com "Todos disponíveis"), Preço opcional, Checklist em quatro tipos; encerrar como incompleta a qualquer momento, com motivo.
- Justificativa (09 i8; 12 i10; 13 i4): só PDV da Rota de hoje ou passada sem Visita completa, até 2 dias, 10 caracteres ou mais; nasce pendente; aprovada ou reprovada não muda; o app oferece criá-la ao encerrar incompleta.
- Fila de envio (08 i2, i3, i6, i7, i8): quatro estados com ícone, recusa definitiva com motivo, "com N fotos a chegar", aviso aos 150 MB e bloqueio de nova Visita aos 300 MB; "Sair" mostra quantos pendentes e nunca descarta.
- Resultado da Visita (12 i16, i18; 09 i7): nota, valor por Pilar e o que não pontuou em fatos contáveis; incompleta é "Sem nota" com motivo; anulada e corrigida aparecem como tal; o comentário do Supervisor aparece como retorno.
- Histórico (05 i3; 08 i1): o pacote traz as Visitas dos últimos 7 dias, com comentários e Justificativas; além disso, nd.
- **Nunca aparece no app do Promotor:** "a revisar", Sinais, "suspeita", nota interna, trilha (09 i7; 10 i1); Degustação (14); "PDVs em atraso" e Frequência (13); nome e nota de colegas (05 i3); mapa (23 i4); exportação (20 i12); nota calculada no aparelho (12 i16).

**Supervisor no app** (20 i4, i5; 10 i10; 25 i6): mesmo PWA, mesmo login do painel, sessões separadas; só online, sem fila; Visitas a revisar (veredito "sem problema" ou "suspeita" com nota interna, mais comentário ao Promotor), Justificativas pendentes, nota e Pilares da Visita, notas médias, Ranking da Região com nomes, "Minhas notificações". Não anula, não corrige, não edita Rota, não libera Aparelho, não vê mapa nem relatório. Não tem Rota, Jornada nem Visita (05 i2). O Supervisor lê os pedidos de Liberação (20 Comments), mas o ticket 20 item 4 não os lista entre as funções do app: nd.

**Comportamentos transversais**
- Offline (08 i1, i7): registra tudo; só exige conexão para primeiro login, Liberação, pacote vencido e versão mínima. Envia ao abrir, ao voltar a ficar visível, no evento `online`, ao encerrar cada Visita e a cada 60 s; no iPhone a fila só esvazia com o app aberto.
- Sessão vencida ou Aparelho não reconhecido pausa a fila e pede senha ou Liberação, sem apagar (08 i6; 24 i16). Sessão de 30 dias com renovação (24 i2).
- Pacote com mais de 2 dias: sem rede não inicia Jornada (08 i1). Pacote vencido com a Jornada já aberta: nd.
- Localização negada nunca bloqueia (11 i1; 10 i4). Câmera negada: nd.
- Atualização nunca descarta a fila; abaixo da versão mínima não inicia Visita nova, mas continua enviando (08 i8).
- Tela ligada durante a Visita (06 i1); foto só pela câmera ao vivo, sem galeria (06 i3); tema segue o aparelho, escolha manual nd; alvo de toque de 48 px, 58 px na ação principal; estado nunca só por cor (design/).

**Contradições e lacunas achadas**
- C1. "Ver mapa" na tela de referência × 23 i4 (o app não tem mapa). Verificado.
- C2. Distâncias "1,2 km, 3,8 km, 5,1 km" nos cartões "Próximos" exigem posição fora dos quatro momentos (11 i4) e coordenada do PDV, que é opcional.
- C3. "data, hora e GPS gravados na foto" em item de Checklist × 11 i4 (só a Foto de fachada leva coordenada).
- C4. A Visita de referência soma Foto de fachada, Validade, Ruptura e Preço em "Checklist 4 de 9", mas pelo ticket 09 a fachada e os três registros ficam fora do Checklist, e Ruptura e Preço são opcionais. Caixas abertas e "Não encontrei produtos" não aparecem.
- C5. Só existe "ENCERRAR VISITA" desabilitado; falta a saída "encerrar como incompleta" (09 i9).
- C6. O selo "No PDV" não tem origem decidida e pode contradizer 10 i1 (o Promotor não vê sinal de distância).
- C7. "Desde 10:42 · 18 min" × ticket 20 item 3 (duração só no detalhe da Visita e na calibração).
- C8. Barra inferior: `design/` traz Rota, Jornada e Perfil; o ticket 21 item 9 diz "até 4 itens (Rota, Visita, Envios, Conta no protótipo)". Nenhuma versão dá lugar a Justificativas, Histórico, Ranking e fila; a navegação do Supervisor é nd. Verificado.
- C9. O ticket 12 item 17 manda Nota média, Cobertura e posição na tela inicial; o design mostra só a Nota média e "3/8". O chip "2 a enviar" não traz "último envio às hh:mm" nem a idade do pacote. Verificado.
- C10. Jornada offline só com a Rota de hoje no pacote (08 i1) × dia sem Rota e Promotor sem Repetição (13 i11, i12): offline em dia sem Rota é nd.
- C11. O estado "sem rede" do Supervisor é nd (ele é só online).
- C12. O estado "com problema" da fila (08 i6) não está entre os quatro ícones (08 i7).
- C13. "Ativar avisos" só vem depois do vínculo (25 i8), mas o aviso "Liberação decidida" é para quem espera a Liberação: onde o Promotor liga os avisos nessa espera é nd. Verificado o texto de 25 i8.
- C14. Resumo diário do Supervisor "no fuso da Região" (25 i5) × Supervisor com Regiões de fusos diferentes: nd.
- C15. Câmera negada: sem ela a Foto de fachada não sai e nada abre (09 i2); só resta encerrar como incompleta. nd.
- C16. Segunda Visita completa no mesmo PDV e dia: o banco recusa (09 i1), mas como a Rota mostra o PDV já visitado hoje é nd.
- C17. Pedidos de Liberação do Supervisor no app: ver acima, nd.
- C18. Termo de ciência do Supervisor: 11 i8 vale para quem tem posição lida; 24 i7 põe o termo no primeiro acesso de todo usuário. Ambíguo. **Decidido em 22/12/2026:** texto por Empresa, aceite por Promotor; por ora só o Promotor aceita (ver Comments).
- C19. Histórico além de 7 dias, filtro de período do Ranking e foto expirada (12 meses) no app: nd. Preço sugerido visível durante a Pesquisa de preço: nd.
- C20. (painel, fora do app) "Mapa ao vivo" no menu e os chips "Em trânsito", "Visita suspeita" e "GPS simulado detectado" na referência do painel contradizem 20 i3 e i8, 10 i1 e 06 i2; vai para o ticket do painel, não aqui.

## Answer

Resolvido em 09/12/2026 com o dono do produto, em três rodadas (22 itens, todos aceitos com "sim para todos"). **Em uma frase:** o app do Promotor tem quatro abas (Rota, Jornada, Histórico, Perfil), a Visita é uma central de etapas com a Foto de fachada primeiro e a saída "Não consegui concluir", a fila de envio é uma tela aberta pelo chip do cabeçalho, o primeiro acesso é uma sequência linear, o Supervisor usa o mesmo PWA com outra barra (Revisar, Justificativas, Região, Perfil), e as telas de referência de `design/` foram corrigidas para bater com as decisões (sem mapa, sem distância, posição só na Foto de fachada). Isto desenha a estrutura; o desenho tela a tela fica para a spec ou para um protótipo de telas.

### Rodada 1 (09/12/2026, aceita com "sim para todos")

1. **Barra inferior do Promotor com quatro abas.**
   - **Rota** (inicial): cartão "Seu mês" (Nota média, Cobertura, posição), "Agora" e "Próximos".
   - **Jornada:** abrir e encerrar; Almoço só se a Empresa ligou.
   - **Histórico:** "Para justificar" no topo, Visitas dos últimos 7 dias (nota, Pilares, comentário) e Justificativas com estado.
   - **Perfil:** avisos, tema, versão do app, Sair com a contagem de pendências.
   - A fila de envio não é aba: o chip "N a enviar" no cabeçalho de toda aba abre a tela "Envios".
   - A Visita em andamento ocupa a tela cheia, sem barra, com seta de voltar.
2. **A Visita é uma central de etapas, não um passo a passo.**
   - A tela "Visita" lista as etapas com estado: Foto de fachada primeiro (as outras ficam bloqueadas até ela), depois Validade, Caixas abertas, Ruptura, Preço e os itens do Checklist na ordem do Admin.
   - Cada etapa abre em tela própria e volta à central.
   - Motivo: Validade, Ruptura e Preço são livres (ticket 09 item 2) e o Promotor pode apagar e refazer.
   - O teste 2 do protótipo (ticket 17) confirma se várias telas de foto incomodam no iPhone.
3. **Ajustes na tela de referência de `design/` (feitos ao resolver o ticket, em `referencia.html` e `DESIGN.md`):**
   - (a) sai o botão "Ver mapa";
   - (b) saem as distâncias dos cartões "Próximos";
   - (c) o texto da foto vira "só pela câmera, com data e hora", e a posição só vai na Foto de fachada;
   - (d) sai o selo "No PDV";
   - (e) "Desde 10:42" fica e "18 min" sai;
   - (f) o contador conta só as etapas obrigatórias (fachada, Validade, Caixas abertas, Checklist obrigatório) e Ruptura e Preço aparecem como "opcional".
4. **Primeiro acesso em sequência linear, tela cheia, sem barra inferior,** com "Passo n de 5": Entrar, Criar senha, Termo de ciência, Aparelho ("aguardando liberação"), Ativar avisos, Rota. **Muda o ticket 25 item 8:** "Ativar avisos" também aparece na tela "aguardando liberação", porque o aviso "Liberação decidida" só chega a quem ligou antes.
5. **Bloqueio de tela e faixa de aviso.**
   - **Tela cheia:** app não instalado; termo da versão vigente sem aceite; "aguardando liberação"; pacote vencido sem rede ao iniciar a Jornada.
   - **Câmera negada:** tela "Câmera bloqueada" só na etapa que precisa de foto, com o passo a passo para reativar; a saída é tentar de novo ou encerrar como incompleta, nunca galeria.
   - **Faixa fina** sob o cabeçalho, uma por vez, a mais grave primeiro: sessão vencida ou fila parada ("entre de novo"); versão abaixo da mínima (não inicia Visita nova, continua enviando); sem rede; avisos desligados.
   - A idade do pacote ("Rota de dd/mm às hh:mm") fica no cartão da Rota, não na faixa.
6. **Supervisor no app: mesmo PWA, outra barra,** escolhida pelo perfil depois do login.
   - **Revisar** (Visitas a revisar, com foto, veredito e comentário), **Justificativas** (aprovar e reprovar), **Região** (Nota média e Ranking completo) e **Perfil** (Minhas notificações, Aparelho, Sair).
   - Sem Rota, Jornada nem Visita.
   - Sem rede: "esta parte precisa de internet", sem fila (ticket 20 item 4).
   - Os pedidos de Liberação, que ele só lê, ficam só no painel; o app dele não os lista.

### Rodada 2 (09/12/2026, aceita com "sim para todos")

7. **Cartão do PDV na Rota, cinco estados.**
   - **A visitar:** botão "Iniciar Visita".
   - **Em andamento:** vira o cartão "Agora".
   - **Concluída:** mostra a nota ou "nota ao sincronizar" (ticket 12 item 16) e **não oferece "Iniciar"**: o banco só aceita uma Visita completa por Promotor, PDV e dia, e o Admin anula para liberar (fecha a lacuna C16).
   - **Incompleta:** botão "Tentar de novo".
   - **Justificada:** pendente, aprovada ou reprovada.
   - PDV de hoje sem Visita completa também tem "Justificar" como ação secundária (ticket 09 item 8). A ordem dos cartões é só sugestão, sem sinal nem efeito.
8. **Dia sem Rota e Visita fora da Rota.**
   - O botão "Visita fora da Rota" fica no fim de "Próximos". Abre a busca de PDVs da Região do Promotor (a lista vem do pacote, funciona offline) e pede o motivo curto obrigatório (ticket 09 item 5).
   - Em dia sem Rota o cartão diz "Sem Rota hoje" e esse botão é a única ação.
   - **Fecha a lacuna C10:** o pacote traz "dia sem Rota" como estado da Rota de hoje, então a Jornada abre offline nesse dia. **O ticket 08 item 1 ganha essa nota.**
9. **Encerrar a Visita e "Não consegui concluir".** No fim da central de etapas:
   - **ENCERRAR VISITA** fica desabilitado até cobrir as etapas obrigatórias; abaixo dele o texto lista o que falta ("falta: Caixas abertas"), nunca só por cor.
   - **Não consegui concluir** fica sempre visível: pede o motivo (lista curta mais texto, ticket 09 item 9), guarda o que já foi registrado, encerra como incompleta e oferece "Criar Justificativa" com o motivo preenchido.
   - Os dois leem a posição (momento 4 do ticket 11).
10. **O app avisa o Promotor quando uma regra sinaliza a Visita, mas nunca mostra Sinal antifraude.** Só dois casos têm sinalização por regra de negócio: **Visita fora da Rota** e **incompleta sem Foto de fachada** (ticket 09 itens 5 e 9). Neles o app diz em texto neutro "o Supervisor e o Admin veem esta Visita" antes de confirmar. Os nove Sinais do ticket 10, "a revisar" e "suspeita" nunca aparecem (ticket 10 item 1).
11. **Justificativa.**
    - No topo do Histórico, a lista "Para justificar" traz os PDVs de Rotas passadas sem Visita completa, com o prazo ("até 11/12") e o mais urgente primeiro; a aba Histórico ganha um número quando há item.
    - O formulário tem PDV e data já preenchidos, campo de texto com contador (mínimo de 10 caracteres, sem foto) e "Enviar", e funciona offline.
    - Depois de enviada aparece com o estado (pendente, aprovada, reprovada) e não se edita (ticket 09 item 8).
12. **Histórico só com os últimos 7 dias, e o detalhe da Visita.**
    - O app mostra só o que o pacote traz (Visitas dos últimos 7 dias, offline); mais antigo só no painel do Admin.
    - O detalhe mostra nota, valor por Pilar e o que não pontuou em fatos contáveis; o comentário do Supervisor ou do Admin como retorno; "Sem nota" mais o motivo na incompleta; "Anulada" mais o motivo escrito pelo Admin; "corrigida pelo Admin em dd/mm" sem o valor anterior (ticket 12 item 18).
    - Não mostra trilha nem Sinais. **A pergunta dizia também "nem posição", o que contradiz o ticket 11 item 7 (o Promotor vê as próprias posições): corrigido na Rodada 3.**
13. **Tela "Envios".**
    - Lista tudo o que está na fila, do mais recente ao mais antigo, com o tipo (Visita, foto, Justificativa, Jornada) e o PDV ou a hora. No topo: "último envio às hh:mm" e "Enviar agora".
    - Quatro estados, quatro ícones (ticket 08 item 7): relógio (a enviar), nuvem (enviando), check (enviado) e alerta.
    - **O alerta cobre "recusado" e "com problema"** (fecha a lacuna C12): o texto diz o motivo em português; "recusado" tem "Dispensar" depois de lido e "com problema" não some sozinho.
    - A Visita com fotos pendentes diz "encerrada, com N fotos a chegar". O aviso aos 150 MB e o bloqueio de nova Visita aos 300 MB aparecem aqui e na faixa.
14. **Perfil do Promotor.** Nome, Empresa e Região; "Avisos" (ligado, ou "desligados" com o passo a passo para reativar pelo navegador); **Tema** Automático, Claro ou Escuro (padrão: segue o aparelho; a escolha manual nasce aqui); "Termo de ciência" para reler a versão aceita (o pedido do titular vai ao Admin, ticket 11 item 7); versão do app, com "Atualizar" só com a fila vazia ou o Promotor confirmando (ticket 08 item 8); "Sair", que mostra quantos registros estão pendentes e nunca descarta a fila.

### Rodada 3 (09/12/2026, aceita com "sim para todos")

15. **O Promotor vê as próprias posições, como texto e sem distância ao PDV** (corrige o "nem posição" do item 12). No detalhe da Jornada e da Visita (Histórico), cada leitura aparece como momento, hora, coordenada e precisão ("Foto de fachada, 10:42, ±18 m") ou "sem posição". Não há mapa nem diagrama no app (ticket 23 item 4) e a distância até o PDV não aparece, para o Promotor não ler ali o sinal de distância do ticket 10. Ver a própria posição não grava linha no registro de acesso, que é só para terceiros (ticket 11 item 7).
16. **Aba Jornada.**
    - **Sem Jornada aberta:** "Iniciar Jornada". Se algo impede (não instalado, termo sem aceite, pacote vencido sem rede), o botão fica desabilitado com o motivo escrito embaixo. Se sobrou fila do dia anterior, avisa e tenta enviar, sem bloquear (ticket 11 item 1).
    - **Com Jornada aberta:** hora de início; "Encerrar Jornada" (diz "encerre a Visita em andamento" se houver uma); se a Empresa ligou, "Saí para o almoço" e "Voltei", só com horário e sem posição. Encerrar com fila pendente diz quantos itens faltam e pede para abrir o app com internet.
    - **Lista do dia:** cada Jornada com início e fim e a leitura ou "sem posição". A Jornada "encerrada pelo sistema" aparece com esse rótulo (o fim é o último registro do Promotor, ticket 11 item 2).
    - **Nunca** soma horas, saldo, hora extra nem atraso (ticket 11 item 5).
17. **Pacote desatualizado e download inicial.** Jornada ou Visita em andamento nunca param porque o pacote passou de 2 dias: o app segue com o que tem e mostra, no cartão da Rota, "Rota de dd/mm, desatualizada: conecte para atualizar". Só **iniciar** outra Jornada com o pacote vencido exige conexão (ticket 08 item 1). No primeiro acesso, depois do último passo, aparece "Baixando sua Rota", com "Tentar de novo" se falhar, porque o primeiro pacote exige conexão.
18. **A Pesquisa de preço não mostra o preço sugerido.** A etapa pede só o preço observado (e o concorrente, opcional). O valor sugerido não vai ao pacote do aparelho, para o Promotor não digitar o número esperado em vez do que viu na gôndola (ticket 12 item 7, ±5%). Na tela de resultado o "não pontuou" diz só "2 Produtos com preço fora da faixa", sem o valor.
19. **Detalhe da Visita do Supervisor no app:** a tela do Promotor (fotos, respostas, nota, Pilares) mais um bloco "Revisão" com os motivos de "a revisar" (os só do Admin ficam ocultos, ticket 10 item 12), as posições em diagrama e texto (ticket 23), o veredito ("sem problema", com nota opcional, ou "suspeita", com nota interna de 10 caracteres ou mais) e o campo "Comentário ao Promotor", separado, com o aviso "o Promotor lê este comentário". Não reverte veredito do Admin, não anula nem corrige. A aba **Região** lista os Promotores por posição, com Nota média e Cobertura do mês.
20. **O Supervisor faz o mesmo primeiro acesso, inclusive o termo.** A sequência do item 4 vale para todo usuário do app. Fecha a ambiguidade entre o ticket 11 item 8 (termo antes de qualquer leitura de posição, e o pedido de Liberação lê) e o ticket 24 item 7 (termo no primeiro acesso).
21. **Cada aviso abre a tela certa.** Promotor: "Liberação decidida" abre a Rota (ou "aguardando liberação" se ainda não saiu), "Justificativa decidida" abre o item no Histórico, "Rota de hoje mudou" abre a Rota com o pacote atualizado. Supervisor: "Visita a revisar" abre Revisar, "Justificativa pendente" abre Justificativas. Com a sessão vencida, o app pede a senha e depois abre a tela do aviso. O texto do aviso continua só com tipo e quantidade (ticket 25 item 1).
22. **Tela de instalação.** O app detecta a plataforma. No iPhone: "Compartilhar, Adicionar à Tela de Início", com figuras e o aviso para deixar "Abrir como app" ligado. No Android: botão "Instalar" quando o navegador oferece, senão o passo a passo. Diz por que instalar (câmera, avisos, funcionar sem rede) e termina com "Abra pelo ícone". Sem login, sem dado e sem botão de seguir sem instalar (ticket 06 item 5).

### O que foi feito em `design/`

Conforme o item 3, ajustei `referencia.html` e `DESIGN.md`: sem "Ver mapa", sem distância nos "Próximos", texto da foto "só pela câmera, com data e hora", sem o selo "No PDV", "Desde 10:42" sem a duração, contador "Obrigatórias 3 de 8" (a Visita de referência ganha "Caixas abertas" e o Preço vira "opcional" na linha "Depois"), "Encerrar visita" com o que falta escrito e "Não consegui concluir", cartão "Seu mês" na Rota e a barra com quatro abas. Conferi a página renderizada no Edge, no tema escuro; o tema claro não foi visto (as cores vêm dos mesmos tokens). O painel de referência e a galeria de chips seguem com "Mapa ao vivo", "Em trânsito", "No PDV", "Visita suspeita" e "GPS simulado detectado", que contradizem os tickets 06, 10 e 20: isso fica para o desenho do painel e está anotado no `DESIGN.md`.

### Pendências e riscos registrados

- **O teste 2 do protótipo pode reabrir o item 2.** Se o iPhone pedir a câmera de novo a cada etapa de foto da central, a Visita passa a um fluxo de fotos em uma tela só (ticket 17).
- **Só a estrutura está decidida.** Há duas telas de referência (Rota e Visita). As demais (Jornada, Histórico, Envios, Perfil, onboarding, instalação, Revisar, Região) não foram desenhadas; vão para a spec ou para um protótipo de telas.
- **O Supervisor com Regiões de fusos diferentes** e o resumo diário "no fuso da Região" (ticket 25 item 5) seguem não decididos (C14); não é questão de tela, vai para a spec das notificações.
- **Filtro de período do Ranking** (C19): o app mostra só o mês corrente; outro período fica no painel.
- **O primeiro pacote exige conexão** (item 17): um aparelho sem rede no primeiro acesso não passa do "Baixando sua Rota".
- O levantamento por agente foi conferido por amostragem; os itens não conferidos seguem o texto do agente e podem ter erro de leitura.

### O que não foi perguntado e este registro assumiu

O dono do produto muda se discordar.

- **O cartão "Seu mês" abre o Histórico** (onde estão "Para justificar" e os estados das Justificativas, que cobrem "PDVs que contam como não visitados" do ticket 12 item 17). Sem posição, o cartão diz o motivo em vez de mostrar 0.
- **A aba Histórico ganha um número** só quando há item em "Para justificar".
- **Os textos de botão e título desta conversa** ("Não consegui concluir", "Envios", "Seu mês", "Baixando sua Rota") são provisórios; a spec ou a revisão de texto os fixa.
- **O Supervisor sem rede** vê "esta parte precisa de internet" também na aba Região e em Justificativas, não só em Revisar.
- **A seta de voltar do sistema (Android) na Visita** volta à central de etapas e nunca sai do app com Visita aberta; deep link do aviso respeita isso.

### Consequências que outros tickets herdam

- **Ticket "Modelo de sincronização offline" (item 1):** o pacote traz "dia sem Rota" como estado da Rota de hoje; não traz o preço sugerido dos Produtos; o primeiro pacote é baixado no primeiro acesso; Visita ou Jornada em andamento seguem com pacote vencido.
- **Ticket "Notificações" (item 8):** "Ativar avisos" também aparece na tela "aguardando liberação"; cada aviso abre a tela do item 21.
- **Ticket "Jornada, localização e LGPD":** o Promotor vê as próprias posições como texto, sem distância; o Supervisor faz o termo no primeiro acesso.
- **Ticket "Nota de Execução Perfeita":** o preço sugerido não aparece ao Promotor; o resultado diz só a contagem de Produtos fora da faixa.
- **Ticket "Relatórios e painéis":** o Supervisor no app tem Revisar, Justificativas, Região e Perfil; Liberação só no painel.
- **Ticket "Identidade visual e padrões de tela":** a barra do app tem quatro abas e `design/` foi ajustado.
- **Ticket "Autenticação e sessão":** o primeiro acesso vira a sequência "Passo n de 5" para todo usuário do app.
- **Ticket "Fluxo da Visita":** a Visita é uma central de etapas, com "Não consegui concluir" e o aviso de sinalização nos dois casos do item 10.
- **Ticket "Antifraude":** o Promotor não vê distância nem Sinal; o app só avisa a sinalização por regra (fora da Rota, incompleta sem fachada).
- **Ticket "Stack do PWA":** tela de instalação por plataforma.
- **Ticket "Protótipo do PWA":** a câmera do protótipo segue a central de etapas (cada foto em tela própria); o teste 2 confirma.

## Comments

- 09/12/2026: a névoa "Telas e navegação do app do Promotor" do mapa graduou para este ticket. Antes de perguntar, um levantamento dos tickets já decididos lista o que cada um exige de tela.
- 09/12/2026: o dono do produto respondeu "sim para todos" à Rodada 1 (Q1 a Q6). Registrada acima.
- 09/12/2026: o dono do produto respondeu "sim para todos" à Rodada 2 (Q7 a Q14). Registrada acima. Ao registrar, vi que o item 12 (Histórico) foi perguntado com "nem posição", contra o ticket 11 item 7; a correção vai na Rodada 3.
- 09/12/2026: o dono do produto respondeu "sim para todos" à Rodada 3 (Q15 a Q22). Resolvido: a frontier ficou vazia. Ajustei `design/` (referencia.html e DESIGN.md) como combinado no item 3 e anotei as consequências nos tickets 06, 08, 09, 10, 11, 12, 17, 20, 21, 24 e 25.
- 22/12/2026 (C18): o dono do produto decidiu que o **texto do termo é por Empresa** e o **aceite é por Promotor** (usuário, versão, instante e Aparelho); não há texto por Promotor, Região ou Cliente. Por enquanto só o Promotor aceita; Admin e Supervisor poderão aceitar depois, e isso não bloqueia as Rotas. Já é assim no código desde `acesso-e-termo/01`, e a Central Master publica o texto (seção "Termo de ciência"). Ampliar o aceite é ajuste de configuração ("papéis cuja posição o app lê"), a fazer quando ele pedir.
- 23/12/2026: na aba Rota do Promotor entrou a seção "Atrasadas": paradas das Rotas dos 2 dias anteriores sem Visita completa (a janela que o pacote já traz, ticket 08 item 1), a mais antiga primeiro, só leitura, com a etiqueta "Atrasado". Não substitui a lista "Para justificar" do Histórico (item 11), que segue pendente junto com a Justificativa; iniciar Visita continua só para a Rota de hoje.
- 23/12/2026 (Justificativa, item 11): o botão "Justificar" ficou na aba Rota, não no topo do Histórico: na parada de hoje ainda sem Visita ("Não vou conseguir visitar? Justificar") e nas paradas "Atrasadas", com o prazo ("Justifique até 25/12") e o estado depois de enviada (pendente, aprovada, reprovada com o retorno de quem decidiu). Formulário com PDV e data já preenchidos, contador e mínimo de 10 caracteres, sem foto. Funciona offline: sem rede o botão vira "Guardar Justificativa", a parada mostra "Justificativa guardada, será enviada" e o envio segue pela fila (aparece em Envios). A lista "Para justificar" do Histórico e o número na aba seguem pendentes. No painel, Admin e Supervisor ganharam a tela "Justificativas".
