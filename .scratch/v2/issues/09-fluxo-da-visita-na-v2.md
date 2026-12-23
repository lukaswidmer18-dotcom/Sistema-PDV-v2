# Fluxo da Visita na v2

Type: grilling
Status: resolved
Map: ../map.md

## Question

Quais regras da Visita da v1 continuam, mudam ou saem? Ordem obrigatória do Checklist, Foto de fachada liberando o resto, exigência de ao menos uma Validade, Caixas abertas obrigatório no encerramento, proibição de refazer Visita no mesmo dia, Visita fora da rota, edição depois de encerrada, avaliação (nota) da Visita por quem.

Insumo: `docs/research/2026-12-regras-da-visita-na-v1.md` (regras da v1 lidas no código).

## Answer

Decidido em 06/12/2026 com o dono do produto, em duas rodadas (10 itens, todos confirmados). A v1 serve só de referência de regras; nada é migrado.

### Estados da Visita

- **Em andamento:** aberta, o Promotor registra.
- **Completa:** encerrada cumprindo tudo o que a Empresa exige (item 4).
- **Incompleta:** encerrada sem cumprir o exigido, por um de três caminhos: o Promotor com motivo (item 9), o sistema porque foi esquecida (item 10) ou o Admin à força (item 1).
- **Anulada:** Visita encerrada que o Admin tirou das notas e relatórios, com motivo (já no glossário).
- Nenhuma Visita encerrada é apagada.

### Regras

1. **Ciclo.**
   - A Visita só começa com a Jornada aberta (o que abre a Jornada é do ticket 11).
   - Há no máximo uma Visita em andamento por Promotor.
   - Há no máximo uma Visita **completa** por Promotor, PDV e dia, garantida pelo banco. Incompleta e anulada não contam, então o Promotor pode tentar de novo no mesmo dia, ou o Admin anula e libera. O dia é o dia local do PDV (fuso no ticket 08).
   - Dois Promotores podem visitar o mesmo PDV no mesmo dia.
   - A distância até o PDV não impede iniciar (GPS só sinaliza, ticket 06).
   - O Promotor não cancela Visita: ou a conclui, ou a encerra como incompleta (item 9). Encerrar a Jornada exige encerrar antes a Visita em andamento.
   - O Admin pode encerrar à força, com motivo, uma Visita em andamento; ela fica incompleta e pode ser anulada depois.
2. **Foto de fachada e ordem.**
   - A Foto de fachada é um item fixo do sistema, sempre o primeiro, fora do Checklist que o Admin configura. Sem ela nada abre: Validade, Ruptura, Preço, itens do Checklist e encerramento.
   - Depois dela, os itens obrigatórios do Checklist seguem a ordem que o Admin definiu e item opcional nunca trava. Validade, Ruptura e Preço ficam livres, em qualquer ordem.
   - O app impõe a ordem (offline não há servidor para recusar). O que o servidor faz ao receber registro fora de ordem é do ticket 08.
3. **Checklist.**
   - A Visita guarda a versão do Checklist que usou. Editar o Checklist vale só para Visitas que começam depois, e o histórico se lê com o Checklist da época.
   - Quatro tipos de item: foto, texto, Sim/Não e múltipla escolha; a resposta pode exigir foto.
   - Item de foto tem mínimo e máximo de fotos explícitos.
   - Não há "campos extras" configuráveis: pergunta nova vira item de Checklist, e Validade, Ruptura e Preço têm campos fixos.
4. **O que se exige para encerrar como completa.**
   - Validade: ao menos uma, **ou** "Não encontrei produtos", mutuamente exclusivos.
   - Caixas abertas: obrigatório, inteiro maior ou igual a zero. A quantidade da Validade é outra coisa e não leva esse nome.
   - Todo o Checklist obrigatório coberto.
   - Ruptura e Pesquisa de preço continuam opcionais, escolhidas entre os Produtos vinculados ao PDV. Falta de registro não vale "sem ruptura"; como a ausência entra na nota é do ticket 12.
   - O servidor valida também: data de vencimento real, quantidade inteira positiva e Produto vinculado ao PDV.
5. **Visita fora da rota.**
   - O Promotor escolhe um PDV da própria Região que não está na Rota de hoje. PDV da Rota de outro dia também é fora da rota hoje.
   - Sem aprovação prévia, com motivo curto obrigatório.
   - Sinalizada automaticamente para o Supervisor e o Admin.
   - Não aumenta a cobertura; conta na nota e no custo, como na v1.
6. **Edição durante e depois.**
   - Em andamento, o Promotor apaga e refaz o que registrou (foto só por câmera ao vivo).
   - Encerrada, a Visita fica travada para Promotor e Supervisor.
   - O Admin anula com motivo e corrige respostas do Checklist e quantidades e datas (Validade, Ruptura, Preço, Caixas abertas). Nunca troca foto, horário nem localização, que são prova, e nunca reabre Visita.
   - A trilha guarda valor anterior, valor novo, quem, quando e motivo.
   - PDV com Visita só se desativa, nunca se apaga. Tirar PDV da Rota nunca apaga Visita (regras da Rota no ticket 13).
7. **Avaliação humana.**
   - Não há nota manual por Visita (a v1 tinha uma nota do Admin de 0,5 a 5, que o Promotor nunca via).
   - A revisão humana é comentário e sinalização (suspeita ou a revisar), pelo Supervisor da Região ou pelo Admin.
   - O comentário aparece para o Promotor, como retorno. A sinalização de suspeita não aparece para o Promotor. O fluxo da sinalização é do ticket 10.
   - Se o ticket 12 quiser um Pilar avaliado por pessoa (qualidade da foto, por exemplo), decide lá.
8. **Justificativa de PDV não visitado.**
   - Só para PDV da Rota de hoje ou de dias passados **sem Visita completa**. Nunca data futura.
   - Prazo de 2 dias depois da data da Rota; depois disso o PDV fica sem Justificativa.
   - Texto de no mínimo 10 caracteres, sem foto na fase 1.
   - Uma por PDV da Rota. Depois de aprovada ou reprovada ela não muda; o Promotor não reescreve.
   - Se uma Visita completa no PDV vier depois, a Justificativa fica sem efeito.
   - O fluxo (nasce pendente, Supervisor ou Admin decide) é do ticket 05; o efeito na nota é do ticket 12.
9. **Visita que não dá para concluir (loja fechada, sem acesso).**
   - O Promotor pode encerrar como **incompleta**, a qualquer momento, com motivo obrigatório (lista curta mais texto). O que já registrou fica guardado, inclusive a Foto de fachada. Não precisa cobrir Checklist, Validade nem Caixas abertas.
   - Incompleta não conta como visitada e não entra na cobertura. O efeito na nota é do ticket 12.
   - Incompleta sem Foto de fachada fica sinalizada para o Supervisor e o Admin, pois não prova presença.
10. **Visita esquecida em andamento.**
    - A Visita aberta de um dia anterior é encerrada pelo sistema na virada do dia local do PDV, como incompleta com motivo "esquecida". O Promotor nunca fica travado de um dia para o outro (na v1 ele ficava para sempre).
    - Encerramento feito offline antes da virada vale, com o horário original. Como o servidor trata isso é do ticket 08.
    - Visita encerrada pelo sistema ou pelo Admin entra na lista de revisão do Admin.
    - *Refinado em 06/12/2026 (ticket "Modelo de sincronização offline"):* a Visita pertence ao dia em que começou; o sistema encerra as esquecidas às 03:00 locais do dia seguinte, não à meia-noite; e o "dia local do PDV" é o dia no fuso da Região.

### O que já estava decidido e não foi perguntado

- Visita encerrada nunca se apaga; o Admin anula (ticket 05). Os dois deletes da v1 (Visita e PDV da Rota) saem.
- Erro assíncrono tratado no servidor, com teste obrigatório (ticket 07).
- GPS só marca Visita como suspeita e nunca bloqueia (ticket 06); raio do PDV sem uso na v1 e sinais de fraude são do ticket 10.
- Horário do aparelho, fuso e fila offline: ticket 08.

## Consequências que outros tickets herdam

- **Sincronização offline** (ticket 08): o que o servidor faz com registro fora de ordem (item 2); a regra de dia e fuso da trava de uma Visita completa por dia (item 1); encerramento offline que chega depois da virada do dia, com o horário original (item 10); o servidor deve recusar a segunda Visita completa do mesmo Promotor, PDV e dia, e o app tratar essa recusa sem travar a fila; edição offline dos registros de uma Visita em andamento (item 6).
- **Antifraude** (ticket 10): fluxo da sinalização de suspeita e do "a revisar"; Visita fora da rota nasce sinalizada (item 5); incompleta sem Foto de fachada nasce sinalizada (item 9); lista de revisão do Admin recebe as encerradas pelo sistema e pelo Admin (item 10); duração mínima como possível sinal (a v1 não tinha).
- **Jornada e localização** (ticket 11): Jornada aberta para iniciar Visita e Visita encerrada antes de encerrar a Jornada (item 1); a v1 permitia almoçar com Visita aberta, decidir aqui; momentos de localização da Visita (fachada e encerramento) já vêm do ticket 06.
- **Nota de Execução Perfeita** (ticket 12): efeito da Visita incompleta (itens 1, 9 e 10), da falta de Ruptura e Preço (item 4), da Justificativa aprovada, reprovada e pendente (item 8), da Visita fora da rota (item 5) e da correção feita pelo Admin (item 6, recalcular); possível Pilar avaliado por pessoa (item 7); na v1 justificar piorava a nota do ranking, o que o ticket precisa tratar de propósito.
- **Frequência e Rotas** (ticket 13): PDV com Visita só se desativa; tirar PDV da Rota nunca apaga Visita (item 6); Visita fora da rota só com PDV da Região do Promotor e fora da Rota de hoje (item 5).

## Comments

- 06/12/2026: a rodada 2 nasceu de uma lacuna da rodada 1 (com "o Promotor não cancela", loja fechada só tinha saída pelo Admin, e a Visita esquecida travava o Promotor). Os itens 9 e 10 ajustam os itens 1 e 8.
- Glossário atualizado: nova **Visita incompleta**; **Foto de fachada** deixa de ser "primeiro item do Checklist"; **Checklist** e **Justificativa** ajustados.
- 07/12/2026 (ticket "Nota de Execução Perfeita"): refina o item 4 e o item 9. Com "Não encontrei produtos" ligado o app não aceita "Todos disponíveis" nem Preço (a Validade já era exclusiva). Ao encerrar como incompleta o app oferece criar a Justificativa já com o motivo preenchido; a Justificativa continua só para PDV da Rota sem Visita completa, com prazo de 2 dias. A Visita incompleta não tem nota e conta como não visitada na Cobertura, e a anulada também.
- 07/12/2026 (ticket "Antifraude: sinais e consequências"): "sinalizada" passa a ser "a revisar". Fora da rota, incompleta sem Foto de fachada e encerrada pelo sistema ou pelo Admin à força nascem "a revisar"; as duas últimas só aparecem para o Admin, as demais para Supervisor e Admin. A duração mínima virou sinal: Visita completa abaixo de 30% da mediana do PDV, com piso de 1 min (3 min enquanto o PDV tem menos de 5 Visitas). A distância continua sem impedir iniciar nem encerrar Visita.
- 07/12/2026 (ticket "Jornada, localização e LGPD"): a Visita não lê localização ao iniciar (a Foto de fachada é o início prático) nem quando o sistema ou o Admin a encerra; só a Foto de fachada e o encerramento pelo Promotor leem. Com o Almoço ligado na Empresa, não se almoça com Visita em andamento e Visita nova só começa depois do retorno (acaba a sobreposição da v1, em que a duração da Visita incluía o almoço).
- 07/12/2026 (ticket "Frequência de visita e montagem de Rotas"): a retirada de um PDV da Rota feita pelo sistema (troca de Região, desativação) ou pelo Admin nunca apaga Visita, e a Visita que já começou naquela entrada continua "na rota", porque é julgada pela revisão que o app tinha ao iniciá-la. O dia sem Rota (folga, férias, feriado) não impede iniciar Visita: ela nasce "fora da rota" e "a revisar". O prazo de 2 dias da Justificativa vale para o Promotor; o Admin pode registrar a Justificativa em nome do Promotor sem prazo, para corrigir Rota de dia fechado, e ela nasce aprovada.
- 07/12/2026 (ticket "Relatórios e painéis"): a v2 não tem custo por Visita (a v1 dividia o salário por 220h; exigiria salário e horas, e o ADR 0007 proíbe horas). Onde este ticket diz que a Visita fora da rota "conta na nota e no custo, como na v1", leia só "conta na nota".
- 08/12/2026 (ticket "Escolher o provedor do mapa"): a Ruptura deixa de ter quantidades (gôndola, depósito e troca). O Promotor escolhe, numa lista suspensa com busca, os Produtos vinculados ao PDV que estão em ruptura e pode escrever uma única observação para a etapa (opcional, até 500 caracteres, sem peso na nota e sem Sinal). No item 6, o Admin passa a corrigir a **lista** de Ruptura (inclui ou tira Produto) em vez de quantidade. Os campos fixos do item 3 ficam confirmados: "Campos dos Formulários" da v1 não existe na fase 1.
- 09/12/2026 (ticket "Telas e navegação do app do Promotor", itens 2, 9 e 10): a Visita é uma central de etapas (Foto de fachada primeiro e as outras travadas até ela; as demais etapas livres), com "ENCERRAR VISITA" desabilitado e o que falta escrito embaixo, e "Não consegui concluir" sempre visível (pede o motivo, encerra como incompleta e oferece a Justificativa); o app diz em texto neutro "o Supervisor e o Admin veem esta Visita" nos dois casos de sinalização por regra (fora da Rota e incompleta sem Foto de fachada).
- 23/12/2026 (implementação do item 8, migration 0052): o Promotor justifica PDV da Rota de hoje ou dos 2 dias anteriores sem Visita completa (texto de 10 a 500 caracteres, uma por PDV e dia, nasce pendente; Supervisor da Região ou Admin aprova ou reprova uma vez, e a tabela recusa mudar depois). Segue pela fila offline (ticket 08): sem rede o app guarda a Justificativa no aparelho, com o UUID do envio, e o lote a entrega depois; o reenvio devolve a original e o prazo de 2 dias vale pelo dia em que o Promotor justificou, não pelo da chegada. Não feito: oferecer "Criar Justificativa" ao encerrar incompleta, Justificativa do Admin em nome do Promotor (ticket 13 item 4), aviso em Pendências e Notificações.
