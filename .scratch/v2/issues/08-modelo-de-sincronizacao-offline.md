# Modelo de sincronização offline

Type: grilling
Status: resolved
Blocked by: 06
Map: ../map.md

## Question

Como o app trabalha sem internet? O que é baixado para o aparelho antes da Jornada (Rota, PDVs, produtos, Checklist), por quanto tempo vale, como cada registro é enviado (fila por item, chave contra duplicidade, horário do aparelho), o que acontece quando o servidor recusa um registro, como o Promotor vê o estado de cada item e quando o app exige sincronizar.

Insumo do ticket resolvido "Stack do PWA do Promotor" (06/12/2026): o app é um PWA instalado (obrigatório nos dois sistemas) com fila offline em IndexedDB e service worker pelo Workbox. No iPhone não há sincronização com o app fechado (nem Background Sync, nem push silencioso); no Android o Background Sync do Chromium ajuda mas não tem garantia de tempo. O armazenamento local pode ser despejado pelo sistema (tudo ou nada por origem; regra de 7 dias do Safari fora da Tela de Início), e perder a chave do Aparelho exige Liberação do Admin. Cabe decidir aqui: o que acontece com fotos pendentes, se "Encerrar Jornada" espera ou exige a fila vazia, tamanho das fotos (reduzir antes de guardar), pedir `persist()` e reenvio ao abrir ou ao voltar a rede. Fatos nas seções 3 e 4 de `docs/research/2026-12-capacidades-do-pwa.md`. O ticket "Protótipo do PWA em aparelhos reais" mede despejo de 7 dias e envio com o app fechado.

Insumo do ticket resolvido "Backend, banco e hospedagem" (06/12/2026): o servidor é um Worker (Hono) sobre D1, um banco por Empresa, com fotos no R2. Consequências para a sincronização: (1) o D1 serializa as escritas de cada banco e não tem transação aberta entre chamadas, então a escrita de um registro deve ser idempotente por UUID gerado no aparelho e agrupada em `batch()`; (2) a foto sobe por uma requisição própria, pelo Worker, que confere tamanho, tipo e checksum antes de gravar no R2; (3) a Empresa vem da sessão, nunca do corpo do pedido; (4) o prazo de 12 meses da foto no R2 faz a Visita antiga mostrar "foto expirada". Decidir aqui, entre outros: a convenção de horário (o aparelho manda o instante; guardar em UTC e exibir em qual fuso, já que o Brasil tem mais de um) e o limite de tamanho por foto. A latência do Brasil até D1 e R2 é medida no teste 7 do protótipo.

Insumo do ticket resolvido "Fluxo da Visita na v2" (06/12/2026): (1) o app impõe a ordem da Foto de fachada e do Checklist, então cabe decidir aqui o que o servidor faz ao receber registro fora de ordem (recusar, aceitar e marcar, ou aceitar); (2) a Visita completa é única por Promotor, PDV e dia e o banco recusa a segunda: definir o dia (dia local do PDV, qual fuso) e como o app trata essa recusa sem travar a fila; (3) a Visita esquecida é encerrada pelo sistema na virada do dia local do PDV, mas o encerramento feito offline antes da virada vale com o horário original: decidir como o servidor aceita um encerramento que chega depois da virada, com o horário do aparelho; (4) a Visita guarda a versão do Checklist, então o aparelho precisa baixar a versão vigente antes de iniciar e a Visita offline segue com ela; (5) apagar e refazer registro de Visita em andamento (item de Checklist, Validade, Ruptura, Preço) precisa sincronizar como remoção de fato, e não só no estado local (era falha da fila da v1).

## Answer

Decidido em 06/12/2026 com o dono do produto, em uma rodada de 8 itens, todos aceitos como recomendados. Os números (dias, KB, MB, segundos, tentativas) são valores iniciais, ajustáveis depois do protótipo (ticket 17).

### Pacote do dia

1. **O que o aparelho baixa e por quanto tempo vale.**
   - O app baixa: as Rotas de 2 dias atrás até amanhã (as passadas servem à Justificativa, prazo de 2 dias); todos os PDVs da Região do Promotor (a Visita fora da rota escolhe entre eles); os Produtos vinculados a esses PDVs; a versão vigente do Checklist; as listas de motivos (Visita incompleta e Visita fora da rota); e as Visitas do Promotor dos últimos 7 dias, com comentários e estado das Justificativas.
   - Atualiza ao abrir o app com rede e ao iniciar a Jornada. Rota mudada pelo Admin chega no próximo contato.
   - Iniciar Jornada sem rede só vale se o pacote tem a Rota de hoje e foi baixado há no máximo 2 dias; senão exige conexão. O app mostra a idade do pacote ("Rota de dd/mm às hh:mm").
   - A Visita grava a versão do pacote que o app tinha. "Fora da rota" é decidido por essa versão, no app e no servidor: se o Admin mexer na Rota depois do download, o Promotor não vira "fora da rota" sem saber.

### Registros e envio

2. **Registro e ordem de envio.**
   - Todo fato é um registro com UUID gerado no aparelho: início da Visita, resposta de Checklist, Validade, Ruptura, Preço, foto, encerramento, Justificativa e remoção. Cada registro leva também o UUID da Visita, o número de sequência dentro dela, o instante, a versão do formato e a assinatura da chave do Aparelho.
   - O servidor grava de forma idempotente: reenviar o mesmo UUID nunca duplica (ticket 07, `batch()`).
   - Fila única, em ordem de criação, **um envio por vez**. Dados leves vão antes das fotos; as fotos seguem em ordem de criação, uma por requisição.
   - Apagar e refazer (ticket 09, item 6) de registro ainda na fila elimina o item antes de enviar; se já foi enviado, vai um registro de remoção. Na v1 o "apagado" ainda sincronizava.
3. **Foto: registro primeiro, bytes depois.**
   - A foto é um registro (UUID, item, metadados assinados, hash) enviado junto dos dados. Os bytes sobem depois, e o Worker confere o hash.
   - O servidor valida o encerramento da Visita pelos **registros** (inclusive o das fotos), não pelos bytes. A Visita pode ficar "encerrada, com N fotos a chegar". Foto que não chega em 7 dias vira "foto não recebida", e a Visita entra na lista de revisão do Admin.
   - Tamanho: lado maior de 1600 px, JPEG com qualidade 0,75, alvo de 250 a 500 KB. O servidor recusa acima de 1,5 MB, pois o app nunca gera isso. A marca d'água é queimada nos pixels já na resolução final. A miniatura nasce no app (ADR 0004).
   - Foto confirmada pelo servidor (hash conferido) sai do aparelho.

### Tempo e julgamento

4. **Horário, fuso e dia.**
   - O registro leva o instante do aparelho **corrigido**: a cada contato o app mede a diferença entre o relógio do aparelho e o do servidor e a soma ao instante. Guarda também o instante bruto. O servidor grava em UTC o corrigido, o bruto e o de recebimento. Divergência grande entre eles, ou instante no futuro, vira sinal para o ticket 10, **nunca recusa**.
   - O **fuso é atributo da Região** (padrão America/Sao_Paulo). Todo PDV e todo Promotor pertencem a uma Região, então o "dia local do PDV" do ticket 09 é o dia no fuso da Região. Vale para a Rota, a Jornada, a trava de uma Visita completa por dia e o prazo da Justificativa. A tela mostra tudo nesse fuso. Isto acrescenta um campo à Região (ticket 05).
   - A Visita pertence ao dia em que **começou**. O sistema encerra as esquecidas (ticket 09, item 10) às **03:00 locais** do dia seguinte, em vez de à meia-noite, para não cortar quem passa de 00:00. Isto refina "virada do dia" do item 10 do ticket 09.
5. **O servidor julga pelo instante do fato.**
   - A validade de um registro depende do instante em que o fato ocorreu, não da chegada. Exemplo: o Admin encerra à força uma Visita às 18h; registro feito às 17h que chega às 19h vale; registro feito depois das 18h é recusado, com cópia guardada. O encerramento offline antes da virada vale mesmo chegando dias depois. Prazos de negócio, como os 2 dias da Justificativa, também contam pelo instante do fato.
   - **Fora de ordem:** registro com instante anterior à Foto de fachada, ou sem fachada, é **aceito e gravado**, e a Visita fica marcada como fora de ordem. O ticket 10 decide o peso. O app já impede isso, então só chega assim por falha ou adulteração, e nenhum dado honesto se perde por bug.
   - Envio com muito atraso ou instante no futuro: aceito e sinalizado, nunca recusado por atraso.
   - Segunda Visita **completa** do mesmo Promotor, PDV e dia (possível só com Aparelho antigo sincronizando depois da Liberação): o servidor mantém a primeira por instante de encerramento e recusa a segunda como duplicada, com cópia para o Admin.

### Recusa, estado e gatilhos

6. **Quando o servidor recusa.** Na v1 um erro que não era de rede travava a fila inteira. Na v2, por classe:
   - **Temporária** (sem rede, erro 5xx, limite de pedidos): repete com espera crescente, sem pular a fila.
   - **Sessão vencida ou Aparelho não reconhecido:** pausa a fila inteira, pede login ou Liberação e não apaga nada.
   - **Recusa definitiva** (Visita já anulada ou encerrada à força, PDV desativado, duplicada, dado inválido): o servidor guarda cópia do que recusou, com motivo, num registro de recusas da Empresa visível ao Admin. O app tira o item da fila, mostra ao Promotor "recusado: motivo em português" e segue com o resto. Itens dependentes da mesma Visita vão junto para recusa. O Promotor dispensa o aviso depois de ler; a cópia continua com o Admin.
   - **Falha persistente de programa** (erro 500 repetido): depois de 10 tentativas em mais de 24 h, o item vira "com problema", sai do caminho da fila e o erro vai ao log sem dado pessoal.
7. **Estado visível e quando sincroniza.**
   - Cada registro tem 4 estados: salvo no aparelho, enviando, confirmado, recusado. A tela mostra um ícone por item (relógio, nuvem, check, alerta). A Home mostra "N itens a enviar, último envio às hh:mm". A Visita só aparece como "enviada" quando tudo, inclusive fotos, estiver confirmado.
   - Envia ao abrir o app, ao voltar a ficar visível, no evento `online`, ao encerrar cada Visita e a cada 60 s com o app aberto e rede. No Android, o Background Sync entra como bônus. O app nunca exige fila vazia para trabalhar.
   - **Encerrar a Jornada não exige fila vazia** (offline em loja é comum). Havendo pendência, o app diz quantos itens e pede para abrir com internet. Iniciar nova Jornada com pendência do dia anterior avisa e tenta enviar primeiro, sem bloquear. O Admin vê pendências e último contato por Promotor (o painel é do ticket de relatórios).
   - Só exige conexão: primeiro login e Liberação, pacote vencido (item 1) e versão mínima (item 8).

### Armazenamento e versão

8. **Armazenamento local e versão do app.**
   - Ao instalar, o app pede `persist()`. Toda gravação é conferida por leitura depois de escrever (o Safari 27 ainda corrigiu bugs de IndexedDB).
   - Limite da fila: aviso aos 150 MB a enviar e bloqueio de **nova Visita** aos 300 MB (estimativa de ~4 MB por Visita, perto de uma semana offline).
   - Atualizar o app nunca descarta a fila. Os registros têm versão do formato, o servidor aceita formato antigo por 30 dias e o app novo migra a fila local antes de usar. O app novo só recarrega com a fila vazia ou com o Promotor confirmando.
   - Versão mínima: o servidor devolve em toda resposta. App abaixo da mínima não inicia Visita nova até atualizar, mas continua enviando a fila.

### O que já estava decidido e não foi perguntado

- Fila em IndexedDB, Workbox e PWA instalado obrigatório (ticket 06). No iPhone a fila só esvazia com o app aberto; no Android o Background Sync ajuda, sem garantia.
- Despejo do armazenamento vira "Aparelho não reconhecido" e exige Liberação (ticket 06); o Aparelho antigo sincroniza pendências por 7 dias (ticket 15).
- Escrita idempotente por UUID em `batch()`, foto por requisição própria pelo Worker, Empresa vinda da sessão e foto expirada aos 12 meses (ticket 07).

## Pendências e riscos registrados

- **Valores a medir:** 2 dias de validade do pacote, 150 e 300 MB de fila, ~4 MB por Visita (estimativa minha, sem medição), 250 a 500 KB e 1,5 MB por foto, 60 s de ciclo de envio, 7 dias para "foto não recebida", 10 tentativas em 24 h, 30 dias de formato antigo. O protótipo (ticket 17) mede despejo de 7 dias (teste 3), envio com o app fechado (teste 4) e latência (teste 7).
- **Relógio corrigido não é à prova de adulteração:** a diferença medida no último contato persiste; quem muda o relógio depois dele só aparece pela divergência, que é sinal (ticket 10), não bloqueio.
- **Rota desatualizada até 2 dias:** o Promotor pode trabalhar com Rota que o Admin já mudou. Aceito: o servidor julga pela versão do pacote, então o Promotor não é punido por mudança que não chegou a ele.
- **Perda por despejo:** fotos e registros ainda no aparelho se perdem se o armazenamento for despejado ou o Promotor limpar os dados; o Admin só vê o "último contato" para perceber.

## Consequências que outros tickets herdam

- **Perfis e Região** (ticket 05): a Região ganha um fuso horário (padrão America/Sao_Paulo); quando o Admin cobre outra Região, o Promotor passa a seguir o fuso da Região nova.
- **Antifraude** (ticket 10): sinais novos vindos da sincronização: divergência entre instante bruto e corrigido, instante no futuro, envio com muito atraso, registro fora de ordem, foto não recebida em 7 dias; todos são sinais, nunca recusa.
- **Jornada e localização** (ticket 11): a Jornada pertence ao dia no fuso da Região; encerrar a Jornada não exige fila vazia; a Jornada esquecida precisa de regra parecida com a da Visita esquecida (03:00 locais do dia seguinte seria coerente); registro de localização segue o instante corrigido.
- **Frequência e Rotas** (ticket 13): a Rota tem versão (a Visita grava a versão que o app tinha); o pacote traz as Rotas de 2 dias atrás até amanhã.
- **Protótipo** (ticket 17): medir os valores iniciais acima; o teste 3 decide se 7 dias de IndexedDB sobrevivem; o teste 4 decide o quanto o Background Sync ajuda no Android.
- **Relatórios** (mapa): o Admin precisa de uma visão de pendências por Promotor, último contato e registro de recusas.
- **Qualidade e entrega** (resolvido em 09/12/2026): o teste de que a fila nunca descarta (atualizar o app, sessão vencida, recusa do servidor) é de contrato e bloqueia o PR e a promoção; a migração "contrair" do banco espera os mesmos 30 dias em que o servidor aceita o formato antigo da fila (item 8); o tempo até o PWA instalado no iPhone pegar a versão nova segue sem medida e entra no protótipo (ticket 17, teste 9).

## Comments

- 06/12/2026: o dono do produto respondeu "pode gravar" logo depois da rodada 1, sem resumo intermediário; interpretei como aceite das 8 recomendações.
- A rodada refina dois pontos do ticket 09: o encerramento das esquecidas passa para as 03:00 locais do dia seguinte e o "dia local do PDV" passa a ser o dia no fuso da Região.
- 07/12/2026 (ticket "Nota de Execução Perfeita"): a lista de Produtos vinculados ao PDV quando a Visita começa é gravada com a Visita (é o universo da Disponibilidade, da Validade e do Preço, e a correção do Admin recalcula com ela); o app mostra "nota ao sincronizar" enquanto a Visita está na fila, pois a nota é calculada só no servidor; e o dia da Rota fecha às 03:00 locais do dia seguinte para a Cobertura.
- 07/12/2026 (ticket "Jornada, localização e LGPD"): a Jornada esquecida segue a regra da Visita esquecida: o sistema a encerra às 03:00 locais do dia seguinte, com o fim igual ao instante do último registro do Promotor naquele dia (nunca as 03:00) e sem leitura de localização.
- 07/12/2026 (ticket "Frequência de visita e montagem de Rotas"): o servidor registra, a cada pacote entregue, a revisão de cada Rota que o Aparelho recebeu, porque a Cobertura do dia usa a última revisão entregue ao Aparelho até o fechamento do dia da Rota (03:00 locais do dia seguinte), ou a vigente às 00:00 se nenhuma chegou. O pacote continua levando as Rotas só de 2 dias atrás até amanhã, mesmo com a Repetição criando Rotas 14 dias à frente. A Rota de hoje só muda por ação do Admin ou por retirada de PDV (troca de Região, desativação), nunca pela Repetição. Na troca de Região, "hoje" da retirada é o dia local da Região nova.
- 08/12/2026 (ticket "Autenticação e sessão"): com a sessão do app vencida e sem sinal, o app continua registrando; no envio, o 401 faz o app pedir a senha, e a fila nunca é descartada nem guarda token. O envio de registros do Aparelho antigo (ticket 15) e de usuário desativado, por até 7 dias, vale só pela assinatura da chave do Aparelho em cada registro, sem sessão; o servidor aceita o que aconteceu antes da Liberação ou da desativação (pelo instante do fato) e recusa o resto, com o motivo "usuário desativado" no segundo caso. "Sair" no app mostra quantos registros estão pendentes e não descarta a fila.
- 09/12/2026 (ticket "Telas e navegação do app do Promotor", itens 8 e 17): (1) o pacote traz "dia sem Rota" como estado da Rota de hoje, então a Jornada abre offline nesse dia (completa o item 1); (2) o pacote não traz o preço sugerido dos Produtos; (3) o primeiro pacote é baixado no primeiro acesso, com conexão, numa tela "Baixando sua Rota" com "Tentar de novo"; (4) Jornada e Visita em andamento seguem com o pacote vencido, e só iniciar outra Jornada exige conexão.
- 23/12/2026 (Justificativa de PDV não visitado): a fila ganhou o tipo `stop-justification`. Como no início da Jornada, `visitId` é o UUID do fato (aqui, o da própria Justificativa, que não pertence a Visita), o servidor o usa como identificador e o reenvio devolve a original, mesmo depois de decidida. O prazo de 2 dias do ticket 09 item 8 é julgado pelo instante do fato (corrigido, ou bruto sem medida do relógio), não pela chegada; fora do prazo quando aconteceu, ou PDV já com Visita completa, é recusa definitiva com o motivo.
