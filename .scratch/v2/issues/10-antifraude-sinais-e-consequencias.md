# Antifraude: sinais e consequências

Type: grilling
Status: resolved
Blocked by: 06, 09
Map: ../map.md

## Question

Quais sinais de fraude a v2 coleta (GPS falso, distância até o PDV, foto fora da câmera, horário do aparelho divergente, Visita curta demais) e o que cada um provoca: bloquear a ação, marcar a Visita como suspeita para o Supervisor, ou só registrar? Quem revisa e o que acontece depois da revisão?

Insumo do ticket resolvido "Perfis e permissões": o Supervisor da Região sinaliza Visita como suspeita ou a revisar, mas não altera nota nem apaga; o Admin pode anular a Visita com motivo (ela sai de notas e relatórios e fica guardada). Visita encerrada nunca é apagada. Decidir aqui o que cada sinal automático dispara e como a sinalização entra no fluxo.

Insumo do ticket resolvido "Stack do PWA do Promotor" (06/12/2026): o app é um PWA. O navegador não informa localização simulada nem integridade do aparelho; GPS falso só aparece por heurística no servidor e **só pode marcar a Visita como suspeita, nunca bloquear sozinho**. QR code no PDV como prova de presença está fora da fase 1. A foto entra só pela câmera aberta no PWA (sem galeria), com marca d'água nos pixels e metadados assinados pela chave do Aparelho; o servidor detecta foto repetida por hash. Troca de Aparelho é a chave não exportável mais a Liberação do Admin. Falta decidir aqui: a lista de sinais, o limite de cada um, o que cada sinal dispara (marcar como suspeita, pedir revisão ou só registrar) e o fluxo de revisão. Fatos nas seções 1.3 e 8 de `docs/research/2026-12-capacidades-do-pwa.md`.

Insumo do ticket resolvido "Backend, banco e hospedagem" (06/12/2026): cada Empresa tem seu banco D1, então a detecção de foto repetida por hash roda dentro do banco da Empresa e não atravessa Empresas (coerente com a ADR 0002). O Worker já calcula o checksum da foto ao recebê-la, para conferir a integridade.

Insumo do ticket resolvido "Fluxo da Visita na v2" (06/12/2026): a revisão humana é só comentário (o Promotor vê) e sinalização de suspeita ou a revisar (o Promotor não vê), feita pelo Supervisor da Região ou pelo Admin; não há nota manual por Visita. Já nascem sinalizadas, sem decisão deste ticket: a Visita fora da rota (para Supervisor e Admin) e a Visita incompleta sem Foto de fachada. Entram na lista de revisão do Admin as Visitas encerradas pelo sistema (esquecidas) e pelo Admin à força. A distância até o PDV não impede iniciar nem encerrar Visita (o raio de 150 m da v1 existia e nunca foi usado). Decidir aqui: a lista de sinais, o limite de cada um (distância, duração mínima, que a v1 não tinha), o que cada sinal dispara e o que acontece depois da revisão.

Insumo do ticket resolvido "Modelo de sincronização offline" (06/12/2026): o servidor nunca recusa por sinal, só grava e marca. Sinais que a sincronização já produz: (1) divergência entre o instante bruto do aparelho e o instante corrigido pelo relógio do servidor, e instante no futuro; (2) envio com muito atraso (chegada bem depois do instante do fato); (3) registro fora de ordem (anterior à Foto de fachada, ou sem fachada); (4) foto não recebida em 7 dias; (5) segunda Visita completa duplicada, recusada e guardada para o Admin. Decidir aqui o limite de cada um e o que dispara. O servidor guarda o instante bruto, o corrigido e o de recebimento, em UTC.

## Answer

Resolvido em conversa com o dono do produto, em três rodadas, todas em 07/12/2026 ("sim" a cada item). A v1 serve só de referência de regras. Nada aqui bloqueia o Promotor (tickets 06 e 08) nem muda nota, Cobertura ou Ranking (ticket 12): o sistema só grava e marca.

### Rodada 1: vocabulário, coordenada do PDV e inventário de sinais

### Rodada 1: vocabulário, coordenada do PDV e inventário de sinais

1. **Estados da sinalização.**
   - O sistema nunca acusa. Sinal automático marca a Visita **"a revisar"**, com a lista dos sinais que dispararam e os valores medidos (ex.: "fachada a 480 m do PDV, precisão 20 m").
   - **"Suspeita"** é veredito humano, do Supervisor da Região ou do Admin, depois de olhar a Visita. O sistema nunca a atribui.
   - A revisão tem três desfechos: **"sem problema"** (sai da lista; os sinais ficam guardados), **"suspeita"** e **anular**, que só o Admin faz (ticket 05).
   - Nada disso muda nota nem Cobertura (só a anulação muda, ticket 12) e o Promotor não vê a sinalização (ticket 09).
   - Ajusta o ticket 06, que dizia "marcada como suspeita": onde o sistema marca sozinho, leia "a revisar". Visita fora da rota, incompleta sem Foto de fachada e encerrada pelo sistema ou pelo Admin à força também entram "a revisar", cada uma com o seu motivo.
2. **Coordenada do PDV.** O Admin informa latitude e longitude no cadastro ou na planilha de importação. PDV sem coordenada não gera o sinal de distância (o dado só é registrado) e o painel lista os PDVs sem coordenada. Ao ver uma Visita, o Admin pode copiar a coordenada da Foto de fachada dela para o PDV, com um clique. Sem geocodificação por endereço em serviço externo na fase 1.
3. **Inventário de sinais da fase 1.**
   - **Disparam "a revisar" (nove):** (1) distância até o PDV, na Foto de fachada e no encerramento; (2) salto impossível entre a última posição registrada e a nova; (3) Visita curta demais, da Foto de fachada ao encerramento (a v1 não tinha); (4) foto repetida, mesmo checksum já visto na Empresa; (5) relógio: divergência entre instante bruto e corrigido, ou instante no futuro (ticket 08); (6) envio com muito atraso (ticket 08); (7) registro fora de ordem ou sem Foto de fachada (ticket 08); (8) foto não recebida em 7 dias (ticket 08); (9) segunda Visita completa duplicada (ticket 08): a primeira Visita ganha o sinal e a cópia da segunda continua com o Admin.
   - **Só registrar**, sem disparar nada, visível no detalhe da Visita: IP do envio versus posição (IP de celular em rede móvel cai em outra cidade, falso positivo demais); precisão ou velocidade perfeitas ou nulas; coordenada idêntica entre Visitas (pode ser cache de localização por rede).
   - **Fora da fase 1:** hash perceptual de foto (a fachada do mesmo PDV já é naturalmente parecida); QR code no PDV (ticket 06); detecção de câmera virtual ou root (o navegador não informa); assinatura inválida da chave do Aparelho (já é recusa definitiva por dado inválido, ticket 08, não é sinal).

### Rodada 2: limite e efeito de cada sinal

Em 07/12/2026, "sim" a todos os itens. A Q4 foi reaberta pelo dono do produto: na v1 houve muito problema com "Promotor no local e GPS em outro lugar" (a causa exata não foi dita). Daí o princípio: **falso positivo custa mais que falso negativo**, então os limites começam frouxos, o valor medido fica guardado e o sistema aprende uma referência por PDV, com portão humano.

4. **Distância até o PDV** (sinal 1).
   - Dispara quando **distância até a posição de referência − precisão > 1 km**, na Foto de fachada e no encerramento (sinais separados). Abaixo de 1 km só registra, e o valor aparece no detalhe.
   - **Leitura ruim nunca dispara:** precisão pior que 500 m, leitura mais velha que 2 min no instante da foto, ou sem posição (permissão negada). Só registra "leitura sem precisão". A repetição disso pelo mesmo Promotor é indicador, não sinal (rodada 3).
   - **Posição de referência aprendida.** Cada PDV tem a coordenada do Admin (cadastro, que o sistema nunca sobrescreve) e uma posição de referência, igual à coordenada no início. Com 3 ou mais Visitas de leitura boa (precisão até 100 m), a referência vira a **mediana** das posições de fachada das últimas 10 Visitas que ensinam. **Só ensina** Visita sem sinal de distância ou que um humano fechou como "sem problema". Visita longe que ninguém olhou não ensina, então a deriva automática fica presa a 1 km do cadastro e passar disso exige uma pessoa. O sinal guarda qual referência usou ("aprendida, 8 Visitas, a 220 m do cadastro"). O Admin vê no PDV "referência a 220 m do cadastro" e pode promovê-la a coordenada do cadastro com um clique, ou ignorar.
   - **Correção em lote:** na lista, os sinais de distância do mesmo PDV aparecem numa linha só ("3 Visitas longe da coordenada, no mesmo ponto"). O Admin vê o mapa, usa a posição das Fotos de fachada como a do PDV e todas fecham como "sem problema" (e ensinam a referência). Nada é escondido enquanto ele não age.
   - O detalhe da Visita mostra o **mapa**: pino do PDV, pino da leitura e círculo da precisão, ao lado da Foto de fachada.
   - **Pedido ao ticket 11:** o app colhe a leitura nova, sem cache, esperando até uns 20 s pela melhor precisão, sem nunca travar o Promotor.
5. **Salto impossível** (sinal 2). Compara posições do mesmo Promotor no mesmo dia local, em ordem de instante corrigido. Dispara com velocidade implícita acima de **200 km/h** e distância líquida (menos as precisões) de pelo menos **10 km**. Só entram leituras de precisão boa (até 500 m). Se o ticket 11 registrar posição no início e no fim da Jornada, elas entram na comparação.
6. **Visita curta** (sinal 3). Só Visita completa dispara, medida da Foto de fachada ao encerramento. A referência é a **mediana da duração** das últimas 10 Visitas completas do PDV que ensinam (mesma regra: sem sinal ou "sem problema"). Dispara abaixo de **30% da mediana**, com piso de **1 min**. PDV com menos de 5 Visitas de histórico usa o piso fixo de **3 min**. Incompleta nunca dispara. Não existe sinal de Visita longa demais.
7. **Foto repetida** (sinal 4). Vale para qualquer foto de qualquer Visita da Empresa, sem janela de tempo. O sinal vai na Visita **posterior** (instante corrigido); a anterior não ganha sinal, mas o detalhe das duas mostra "mesma foto da Visita X". Reenvio da mesma foto pelo mesmo registro (retry da fila, mesmo UUID) não conta.
8. **Relógio e atraso** (sinais 5 e 6). Divergência: |instante bruto − corrigido| acima de **5 min**. Futuro: instante corrigido mais de **2 min** depois do instante de recebimento. Atraso: recebimento mais de **48 h** depois do instante corrigido (casa com o pacote offline de 2 dias e o prazo de 2 dias da Justificativa). Fora de ordem, sem fachada, foto não recebida em 7 dias e duplicada não têm limite novo: valem as regras do ticket 08.
9. **Regras comuns dos limites.**
   - (a) Os limites globais são **constantes do sistema**, mudam por versão, sem tela de Admin na fase 1. Eles **nunca se autoajustam**: só a referência por PDV (itens 4 e 6) aprende.
   - (b) Cada sinal guarda tipo, **valor medido**, **limite da época** e a referência usada, então o histórico se lê com o que valia quando disparou (mesma lógica da ADR 0005).
   - (c) O servidor avalia **uma vez**, ao receber. Mudar limite ou corrigir a coordenada do PDV depois não recalcula sinais antigos.
   - (d) **Um sinal por tipo por Visita**, com o pior valor (dez registros com relógio errado dão um sinal).
   - (e) **Sem nível de gravidade** na fase 1: todo sinal manda a Visita para "a revisar". A ordem da fila é da rodada do fluxo de revisão.
   - (f) **Relatório de calibração** por Empresa: distribuição dos valores medidos de cada sinal e, por tipo, a parte que a revisão fechou como "sem problema". Tipo com quase tudo fechado como "sem problema" é limite apertado demais. Quem muda o limite é uma pessoa, por versão do sistema. Em quais painéis o relatório aparece é do ticket de Relatórios e painéis.

### Rodada 3: fluxo de revisão

Em 07/12/2026, "sim" a todos os itens.

10. **Lista e quem decide.**
    - Uma lista só, "a revisar", com filtro por motivo e por Região.
    - O **Supervisor** vê as Visitas das Regiões dele; o **Admin** vê todas da Empresa.
    - Motivos **só do Admin**: encerrada pelo sistema, encerrada à força, foto não recebida e duplicada. Todos os outros aparecem para os dois.
    - Quem fecha primeiro fecha. O **Admin reverte** o veredito do Supervisor, com motivo; o Supervisor não reverte o do Admin.
    - **Marcação à mão:** Supervisor e Admin podem pôr qualquer Visita em "a revisar" ou dar "suspeita" sem haver sinal, com nota (ticket 05).
    - Corrigir a coordenada do PDV é só do Admin (cadastro); o Supervisor só fecha a Visita. Anular continua só do Admin.
11. **Prazo, silêncio e reabertura.**
    - **Sem prazo**, e a Visita **nunca fecha sozinha**: silêncio não é "sem problema". A lista mostra a idade e destaca o que passou de **7 dias**.
    - A Visita "a revisar" **conta normal** nas notas, na Cobertura e no Ranking. Só a anulação tira.
    - **Sinal novo depois do veredito:** se a Visita estava em "sem problema" (ex.: a foto chegou tarde e repetia outra), ela **volta para "a revisar"** e o veredito antigo fica na trilha. Se estava em "suspeita", continua assim e o sinal é só acrescentado.
    - Aviso de fila parada ao Supervisor ou ao Admin fica na névoa de Notificações.
12. **Registro do veredito.**
    - "Sem problema": nota opcional.
    - "Suspeita": **nota interna obrigatória**, mínimo 10 caracteres, visível só a Supervisor e Admin.
    - O **comentário ao Promotor** continua separado e opcional (ticket 09); o formulário avisa "o Promotor lê este comentário" e a nota interna nunca vai para ele.
    - **Trilha:** quem, quando, veredito e nota. Mudar o veredito acrescenta linha, nunca apaga.
13. **Reincidência do Promotor.**
    - Um **indicador por Promotor** para o Supervisor (nas Regiões dele) e para o Admin: nos últimos 30 dias, Visitas com sinal por tipo, parte fechada como "sem problema", suspeitas e anuladas. Destaque quando passa de **3 suspeitas em 30 dias**.
    - **Nenhuma consequência automática:** nada para o Promotor, nada na nota, nenhuma restrição de acesso.
    - **Leitura ruim recorrente** (adiado do item 4): destaque "pode ser problema do aparelho" quando **metade ou mais das últimas 10 Visitas** do Promotor tiveram leitura sem precisão. Não é sinal de fraude; serve para o Admin orientar (localização aproximada, permissão negada).
14. **Depois da "suspeita".**
    - **Nada automático:** suspeita não muda nota, Cobertura, Ranking nem acesso.
    - O Admin tem as ações de sempre, **separadas e manuais**: anular a Visita com motivo (ticket 05), corrigir respostas (ticket 09), Liberação de Aparelho (ticket 06) e desativar o usuário (ticket 05).
    - **Não existe "fraude confirmada" no sistema.** Confirmar e agir sobre o Promotor é decisão de gestão, fora dele. O sistema entrega o dossiê da Visita (fotos, sinais com valor e referência usada, mapa e trilha de revisão); a exportação é do ticket 20.
    - "Suspeita" é filtro nos relatórios (ticket 20).
    - Sinais e trilha ficam enquanto a Visita ficar (Visita não se apaga). O prazo de retenção por LGPD é do ticket 11.

## Consequências que outros tickets herdam

- **Jornada, localização e LGPD** (ticket 11): como o app colhe a leitura (nova, sem cache, até uns 20 s pela melhor precisão, sem travar); se a permissão de localização é exigida para abrir Jornada ou Visita (este ticket supõe que nada bloqueia); posição de início e fim da Jornada entra no sinal de salto; retenção das coordenadas e do valor medido guardado em cada sinal.
- **Frequência e Rotas** (ticket 13) e **cadastros**: o PDV ganha latitude e longitude opcionais, no cadastro e na planilha de importação; o Admin promove a posição de referência a coordenada do cadastro. Sem coordenada não há sinal de distância.
- **Relatórios e painéis** (ticket 20): lista "a revisar", detalhe da Visita com mapa e trilha, indicador de reincidência, PDVs sem coordenada, relatório de calibração, filtro "suspeita" e exportação do dossiê (insumo gravado no ticket).
- **Notificações** (névoa): aviso ao Supervisor de Visita a revisar e ao Admin de fila parada há mais de 7 dias; "suspeita" nunca vai ao Promotor.
- **Integração com o sistema comercial** (névoa): latitude e longitude do PDV na importação.
- **Sincronização** (ticket 08): o servidor avalia os sinais ao receber cada registro, inclusive a foto que chega tarde (item 11); a avaliação é única (item 9c).
- **Nota de Execução Perfeita** (ticket 12): sem mudança. Sinal e "a revisar" não mexem na nota; só a anulação mexe.
- **Protótipo** (ticket 17): se medir `accuracy` real dentro de loja, os limites do item 4 (1 km, 500 m, 100 m) podem ser calibrados antes do piloto.

## Comments

- 07/12/2026: glossário atualizado com **Sinal**, **A revisar**, **Suspeita** e **Posição de referência** (seção nova "Antifraude").
- 07/12/2026: ADR gravada com o aceite do dono do produto: `docs/adr/0006-antifraude-marca-para-revisao-e-nunca-bloqueia.md`.
- 07/12/2026: a Q4 foi refeita porque o dono do produto lembrou que, na v1, "Promotor no local e GPS em outro lugar" deu muito problema. Perguntei a causa exata (coordenada do PDV errada, GPS impreciso dentro da loja ou o sistema punir o Promotor) e a resposta foi desenhar um sistema que aprende com o uso; a causa não foi dita, então o desenho cobre as três.
- 07/12/2026: ajusta os tickets 05, 06 e 09, que usavam "sinalizada" e "suspeita" para o que aqui é "a revisar" (comentário gravado em cada um).
- Todos os limites e valores iniciais (1 km, 500 m, 100 m, 200 km/h, 10 km, 3 min e 30%, 5 min, 2 min, 48 h, 7 dias, 3 suspeitas, 10 Visitas) são ponto de partida sem medição. O relatório de calibração (item 9f) existe para trocá-los com dado real.
- 07/12/2026 (ticket "Jornada, localização e LGPD"): responde ao insumo deixado a ele. Sem permissão de localização nada bloqueia a Jornada nem a Visita (a leitura fica "sem posição" e nunca dispara Sinal); as leituras de início e fim da Jornada entram na comparação do Sinal de salto; as coordenadas, inclusive a guardada em cada Sinal, são apagadas aos 12 meses, e o valor medido em metros e a velocidade ficam. O pedido de leitura nova, sem cache e com espera de até cerca de 20 s foi aplicado às quatro leituras, o que estende às de início e fim da Jornada algo que este ticket pediu só para a fachada e o encerramento.
- 07/12/2026 (ticket "Relatórios e painéis"): fecha onde cada relatório aparece. Área Revisão do painel (Admin age; Supervisor lê e marca): lista "a revisar" (a lista única de Visitas com filtro salvo), reincidência de 30 dias, PDVs sem coordenada e PDVs com referência longe do cadastro. O relatório de calibração dos limites é só do Admin da Empresa, na área Auditoria. O dossiê da Visita sai em PDF por impressão do navegador, para Admin e Supervisor (nas Regiões dele), e a exportação gera registro (quem, quando, filtros, sem conteúdo). O filtro "suspeita" existe em todas as listas.
- 08/12/2026 (ticket "Escolher o provedor do mapa"): onde este ticket diz que o detalhe da Visita mostra o **mapa** (a linha do detalhe da Visita e a da correção em lote na Rodada 2, e o dossiê da Rodada 3), leia **diagrama em SVG em escala** (pino do PDV, da leitura e da referência, e círculo da precisão, sem ruas) mais coordenadas, distância e precisão em texto e o botão "Abrir no mapa", que leva só ao openstreetmap.org. Nenhum terceiro vê posição de Promotor na fase 1. Na correção em lote, o Admin lê os diagramas e ajusta a coordenada do PDV no mapa do cadastro, que só mostra pinos de PDV.
- 09/12/2026 (ticket "Integração com o sistema comercial e carga inicial dos cadastros"): latitude e longitude entram na planilha de PDVs (fora de -90 a 90 e de -180 a 180 é erro; coordenada fora do Brasil é aviso). Quem só traz endereço é geocodificado depois de gravar, como diz o ticket "Escolher o provedor do mapa", e a lista "PDVs sem coordenada" do item 2 passa a mostrar também os que estão "aguardando coordenada" e os que a geocodificação "não achou".
- 09/12/2026 (ticket "Telas e navegação do app do Promotor", itens 10 e 15): o Promotor não vê a distância até o PDV nem Sinal algum; o app só avisa a sinalização por regra de negócio (fora da Rota, incompleta sem Foto de fachada), em texto neutro. O selo "No PDV" da tela de referência saiu.
