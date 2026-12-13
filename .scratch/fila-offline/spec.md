# Especificação: Fila offline e sincronização do app do Promotor

Status: ready-for-agent

Origem: ticket 08 "Modelo de sincronização offline" (resolvido em 06/12/2026) e comentários dele, mais os tickets 06, 15, 24 e 29 e a especificação técnica "Visita completa". Esta spec converte a decisão em tarefas de código; não reabre nenhuma decisão.

## Problem Statement

O Promotor trabalha em loja, onde o sinal falha com frequência, e o app de hoje só tolera isso até certo ponto. Iniciar Jornada e iniciar Visita exigem rede. O que não chega ao servidor fica em duas caixas separadas e independentes: uma em `localStorage` (formulários e encerramento, limitada a cerca de 5 MB e que o navegador pode limpar) e outra em IndexedDB (só fotos). O reenvio é manual ou dispara a cada ação, sem gatilho periódico. Não há assinatura por registro, o relógio do aparelho não é corrigido, o servidor não separa recusa temporária de definitiva com cópia para o Admin, e a sessão fixa de 8 horas derruba o turno de campo. Se o Promotor perder sinal numa loja, ele corre risco de perder trabalho, de trabalhar às cegas sobre o que está pendente ou de ser travado por um erro que não é dele.

## Solution

O app do Promotor passa a guardar todo fato do dia como um registro numa fila única e durável no aparelho, e a enviá-la ao servidor de forma segura, ordenada e sem duplicar. O Promotor consegue abrir o app, iniciar e encerrar Jornada e Visita, registrar tudo e tirar fotos sem rede. Ao voltar o sinal, a fila esvazia sozinha, um registro por vez, dados antes das fotos. Cada registro é assinado pela chave do Aparelho, e o servidor julga pelo instante em que o fato ocorreu, não pelo da chegada. Recusas definitivas viram um aviso claro em português ao Promotor e uma cópia guardada para o Admin, sem travar o resto. A tela "Envios" mostra o estado de cada item. Atualizar o app, perder a sessão ou ficar sem espaço nunca descarta a fila.

## User Stories

1. Como Promotor, quero registrar Validade, Ruptura, Preço, Checklist e fotos de uma Visita sem sinal, para não perder o trabalho em loja com internet ruim.
2. Como Promotor, quero que tudo o que registrei continue no aparelho depois de fechar o app, recarregar a página ou reiniciar o celular, para não ter de refazer a Visita.
3. Como Promotor, quero iniciar a Jornada sem sinal quando a Rota de hoje já está no aparelho, para começar o dia mesmo em um estacionamento sem cobertura.
4. Como Promotor, quero iniciar e encerrar Visitas sem sinal, para que o PDV não dependa da rede de dados.
5. Como Promotor, quero que o app envie os registros sozinho quando o sinal voltar, para não ter de lembrar de reenviar.
6. Como Promotor, quero ver "N a enviar" no cabeçalho, para saber que ainda há trabalho no aparelho.
7. Como Promotor, quero abrir a tela "Envios" e ver o estado de cada item (salvo no aparelho, enviando, confirmado ou recusado), para saber o que já chegou.
8. Como Promotor, quero que a Visita só apareça como "enviada" quando tudo, inclusive as fotos, estiver confirmado, para não achar que terminou antes da hora.
9. Como Promotor, quero que uma foto confirmada pelo servidor saia do aparelho, para não encher o armazenamento do celular.
10. Como Promotor, quero que as fotos sejam reduzidas antes de guardar, para que a fila caiba no aparelho e suba mais rápido em rede fraca.
11. Como Promotor, quero encerrar a Jornada mesmo com itens pendentes, para não ficar preso à internet na saída da loja.
12. Como Promotor, quero que o app diga quantos itens ainda estão pendentes ao encerrar a Jornada, para eu abrir o app com internet depois.
13. Como Promotor, quero que o app avise e tente enviar a pendência do dia anterior antes de iniciar nova Jornada, sem me bloquear, para não perder trabalho antigo.
14. Como Promotor, quero que um item recusado pelo servidor apareça com o motivo em português e saia da fila, para que um erro não trave o resto dos meus envios.
15. Como Promotor, quero dispensar o aviso de recusa depois de lê-lo, para a tela não ficar poluída.
16. Como Promotor, quero que um erro de rede apenas repita o envio com espera crescente, para não gastar bateria nem perder a ordem.
17. Como Promotor, quero que, quando minha sessão vencer, o app continue registrando e peça minha senha só para enviar, para que a sessão do turno não me derrube.
18. Como Promotor, quero que "Sair" mostre quantos registros estão pendentes e nunca os descarte, para não apagar trabalho por engano.
19. Como Promotor, quero que atualizar o app nunca perca nada da fila, para aceitar versões novas sem medo.
20. Como Promotor, quero que o app novo só recarregue com a fila vazia ou com a minha confirmação, para não ser interrompido no meio de uma Visita.
21. Como Promotor, quero ser avisado quando o armazenamento da fila passar de 150 MB e impedido de iniciar nova Visita aos 300 MB, para não perder fotos por falta de espaço.
22. Como Promotor, quero ver a idade do meu pacote ("Rota de dd/mm às hh:mm"), para saber o quanto posso confiar na Rota que estou vendo.
23. Como Promotor, quero seguir com Jornada e Visita em andamento mesmo com o pacote vencido, para não ser interrompido no meio do trabalho.
24. Como Promotor, quero ser avisado, no iPhone, de que o envio só acontece com o app aberto, para eu abrir o app ao chegar em casa.
25. Como Promotor com Aparelho substituído, quero enviar os registros pendentes por até 7 dias, para não perder o que fiz antes da troca.
26. Como Promotor, quero que meu horário seja o do momento em que o fato aconteceu, mesmo que o celular esteja com o relógio errado, para a Visita não ser julgada pelo atraso do envio.
27. Como Promotor, quero que meu trabalho feito às 17h valha mesmo chegando às 19h, para não ser punido por falta de sinal.
28. Como Admin, quero que o servidor guarde uma cópia de tudo o que recusou, com o motivo, para investigar sem depender do aparelho do Promotor.
29. Como Admin, quero ver o último contato e as pendências de cada Promotor, para perceber quem está há dias sem sincronizar.
30. Como Admin, quero que um registro adulterado ou sem assinatura válida seja recusado com motivo registrado, para a trilha ser confiável.
31. Como Admin, quero que o envio do Aparelho substituído ou de usuário desativado valha só pelo que aconteceu antes da Liberação ou da desativação, para a regra do ticket 15 ser cumprida.
32. Como Supervisor, quero que registros fora de ordem sejam aceitos e marcados, e não perdidos, para o dado honesto não sumir por um defeito do app.
33. Como Supervisor, quero que a segunda Visita completa do mesmo Promotor, PDV e dia seja recusada como duplicada, mantendo a primeira por instante de encerramento, para a Cobertura não ser inflada.
34. Como dono do produto, quero que o servidor aceite o formato antigo dos registros por 30 dias depois de uma mudança, para que ninguém perca a fila em uma atualização.
35. Como dono do produto, quero que o app abaixo da versão mínima não inicie Visita nova mas continue enviando a fila, para forçar a atualização sem perder dados.
36. Como dono do produto, quero que o erro persistente de programa saia do caminho da fila após 10 tentativas em mais de 24 horas e vá ao log sem dado pessoal, para um bug nosso não travar o Promotor.
37. Como desenvolvedor, quero que reenviar o mesmo UUID nunca duplique dados nem arquivos, para a fila poder repetir com segurança.
38. Como desenvolvedor, quero um teste de contrato de que a fila nunca descarta (atualização, sessão vencida, recusa), para ele bloquear PR e promoção (ticket 26).

## Implementation Decisions

Decisões já tomadas no ticket 08 valem como estão; os números (dias, KB, MB, segundos, tentativas) são iniciais e ajustáveis depois do protótipo em aparelhos reais (ticket 17).

### Registro e fila no aparelho
- **Um registro por fato**, com UUID gerado no aparelho: início de Jornada, fim de Jornada, início de Visita, resposta de Checklist, Validade, Ruptura, Pesquisa de preço, registro de foto, encerramento (completo), encerramento incompleto, remoção e Justificativa (a Justificativa entra como tipo, mas seu fluxo é da spec `pendencias-e-paineis`). Cada registro leva: UUID da Visita (ou da Jornada), número de sequência dentro da Visita, instante corrigido, instante bruto, versão do formato, conteúdo e assinatura.
- **Fila única em IndexedDB**, por usuário e por Aparelho, substituindo a caixa de `localStorage` (formulários e encerramento) e a caixa de fotos em IndexedDB. Rascunhos de formulário não digitados até o fim continuam separados da fila.
- **Fotos:** os bytes ficam num armazenamento próprio ligado ao registro da foto; o registro (metadados e hash) vai com os dados e os bytes sobem depois. Foto confirmada pelo servidor sai do aparelho.
- **Migração da fila atual:** o primeiro uso da nova fila converte o que existir nas duas caixas antigas, sem perder nada, e só apaga o original depois de conferir a leitura do novo (o Safari 27 corrigiu bugs de IndexedDB, então toda gravação é conferida por leitura).
- **Apagar e refazer:** se o registro ainda está na fila, o item sai antes de enviar; se já foi enviado, vai um registro de remoção.
- **Estados por item:** salvo no aparelho, enviando, confirmado, recusado. Itens "com problema" (falha persistente de programa) são um quinto estado interno que sai do caminho da fila.

### Envio
- **Ordem e concorrência:** fila única em ordem de criação, um envio por vez. Dados leves antes das fotos; fotos em ordem de criação, uma por requisição.
- **Gatilhos:** ao abrir o app, ao voltar a ficar visível, no evento `online`, ao encerrar cada Visita e a cada 60 segundos com o app aberto e rede. No Android, o Background Sync entra como bônus, sem depender dele. No iPhone a fila só esvazia com o app aberto, e o app avisa isso.
- **Servidor:** endpoint de lote de registros (o ticket de especificação da Visita o chama de `visit-events/batch`), com a Empresa vinda da sessão (ou da assinatura do Aparelho, ver abaixo), escrita idempotente por UUID em `batch()` do D1, resposta por registro (aceito, duplicado, recusado com código e motivo em português, tente depois). Reenviar o mesmo UUID devolve o resultado original. Os endpoints atuais por tipo (registro de formulário, encerramento, incompleto, foto) seguem aceitos durante a transição e compartilham as mesmas regras de validação.
- **Classes de falha:** temporária (sem rede, 5xx, limite de pedidos): repete com espera crescente, sem pular a fila. Sessão vencida ou Aparelho não reconhecido: pausa a fila inteira, pede login ou Liberação, não apaga nada. Recusa definitiva (Visita já anulada ou encerrada à força, PDV desativado, duplicada, dado inválido): o servidor guarda cópia com o motivo num registro de recusas da Empresa; o app tira o item da fila, mostra o motivo em português e segue; itens dependentes da mesma Visita vão junto. Falha persistente de programa: após 10 tentativas em mais de 24 horas, vira "com problema" e o erro vai ao log sem dado pessoal.
- **Foto:** o servidor valida o encerramento da Visita pelos registros (inclusive o das fotos), não pelos bytes. A Visita pode ficar "encerrada, com N fotos a chegar". Foto que não chega em 7 dias vira "foto não recebida" (o Sinal em si é da spec `revisao-e-antifraude`). Tamanho: lado maior de 1600 px, JPEG qualidade 0,75, alvo de 250 a 500 KB; o servidor recusa acima de 1,5 MB. A marca d'água é queimada nos pixels e o Worker confere o hash.

### Assinatura do Aparelho
- Na instalação o app gera um par de chaves WebCrypto não exportável, guardado no IndexedDB, e a chave pública é registrada no vínculo do Aparelho. Hoje o vínculo usa só um UUID em `localStorage`; a chave e a assinatura são novas.
- Cada registro é assinado sobre uma forma canônica de seus campos. O servidor recusa registro sem assinatura ou com assinatura inválida, com motivo registrado, sem apagar o que já foi aceito.
- O envio do Aparelho substituído (ticket 15) ou de usuário desativado, por até 7 dias, vale só pela assinatura, sem sessão. O servidor aceita o que aconteceu antes da Liberação ou da desativação (pelo instante do fato) e recusa o resto, com o motivo "usuário desativado" no segundo caso.
- Perder a chave (limpar dados, reinstalar, trocar de navegador) vira "Aparelho não reconhecido" e exige Liberação.

### Tempo e julgamento
- O registro leva o instante do aparelho **corrigido** pela diferença medida contra o relógio do servidor a cada contato, e também o instante bruto. O servidor grava em UTC o corrigido, o bruto e o de recebimento. Divergência grande ou instante no futuro é marcada (Sinal do ticket 10) e **nunca recusa**.
- O fuso é o da Região (padrão America/Sao_Paulo). A Visita pertence ao dia em que começou. O sistema encerra Jornada e Visita esquecidas às 03:00 locais do dia seguinte, sem inventar horário; um encerramento feito offline antes disso vale com o horário original, mesmo chegando dias depois.
- O servidor **julga pelo instante do fato**: um registro feito antes de um encerramento forçado pelo Admin vale mesmo chegando depois; um registro feito depois é recusado com cópia guardada. Prazos de negócio (como os 2 dias da Justificativa) também contam pelo instante do fato.
- **Fora de ordem** (instante anterior à Foto de fachada, ou sem fachada): aceito, gravado e a Visita marcada "fora de ordem". Envio com muito atraso ou instante no futuro: aceito e sinalizado.
- **Duplicada:** a segunda Visita completa do mesmo Promotor, PDV e dia é recusada; o servidor mantém a primeira por instante de encerramento e guarda cópia para o Admin.

### Pacote e Jornada offline
- O pacote do dia já tem Rotas de 2 dias atrás até amanhã, PDVs da Região, Produtos vinculados, Checklist vigente, Visitas dos últimos 7 dias e validade de 2 dias; falta registrar a versão do pacote entregue (para a Visita gravá-la e o servidor julgar "fora da rota" por ela), listas de motivos, o estado "dia sem Rota", e a idade visível.
- Iniciar Jornada sem rede só vale se o pacote tem a Rota de hoje (ou "dia sem Rota") e foi baixado há no máximo 2 dias; senão exige conexão. Jornada e Visita em andamento seguem com o pacote vencido; só iniciar outra Jornada exige conexão.
- A Visita grava a versão do pacote que o app tinha e a lista de Produtos vinculados ao PDV quando começou (universo da nota). O pacote nunca traz o preço sugerido.

### Armazenamento e versão
- Ao instalar, o app pede armazenamento persistente. Toda gravação é conferida por leitura.
- Aviso aos 150 MB a enviar e bloqueio de **nova Visita** aos 300 MB.
- Atualizar o app nunca descarta a fila. Os registros têm versão do formato; o servidor aceita formato antigo por 30 dias; o app novo migra a fila local antes de usar e só recarrega com a fila vazia ou com confirmação do Promotor.
- Versão mínima: o servidor devolve em toda resposta; app abaixo da mínima não inicia Visita nova, mas continua enviando a fila.

### Interface
- Cabeçalho: chip "N a enviar" (já existe) abre a tela "Envios" (já existe em forma simples), com ícone por item (relógio, nuvem, check, alerta), último envio às hh:mm, motivo da recusa em português, "Enviar agora" e dispensar aviso. A Visita só aparece como enviada com tudo confirmado, e mostra "nota ao sincronizar" enquanto estiver na fila (conteúdo da nota é da spec `rotas-nota-e-importacao`).

## Testing Decisions

- **Seam único:** a API do Worker pela `createAppHarness` com `app.request`, com os bancos SQLite de teste (controle mais D1 da Empresa). O que roda no aparelho (fila, ordem de envio, classificação de falhas, relógio corrigido, limites de armazenamento) é testado como lógica pura, sem navegador, injetando armazenamento e requisição como já se faz hoje.
- **Um bom teste** observa só comportamento externo: o que o servidor aceita, recusa e devolve para uma sequência de registros, e o estado final da fila e do banco. Não verifica nomes de função, ordem interna de SQL nem estrutura dos objetos.
- **Contrato que bloqueia PR e promoção** (ticket 26): a fila nunca descarta registro em atualização do app, sessão vencida ou recusa do servidor; reenviar o mesmo UUID não duplica linha nem arquivo; Empresa A não escreve em Empresa B pela assinatura ou pela sessão.
- **Prior art no repositório:** `pending-sync.test.ts` (reenvio em ordem, parada em falha de rede, recusa), `promoter-drafts.test.ts` (leitura e escrita da fila de `localStorage`), `photo-upload.test.ts` (classificação de falhas de foto), `photo-storage.test.ts` e `photo-routes.test.ts` (idempotência por `clientId`), `offline-session.test.ts` e `offline-shell.test.ts` (abrir sem rede), `device-api.test.ts` e `device-binding.test.ts` (vínculo, `sync_only`), `scheduled-closing.test.ts` (encerramento das 03:00), `form-record-storage.test.ts`.
- **Navegador real:** a fila durável em IndexedDB só se prova em navegador. O E2E em Chromium e WebKit pertence à spec `infra-e-entrega`; o teste em aparelho real é o ticket 17 (decisões em .scratch/v2/issues).

## Out of Scope

- Conteúdo da nota ("nota ao sincronizar") e Sinais do antifraude: esta spec só entrega marcadores e a fila; as regras estão em `rotas-nota-e-importacao` e `revisao-e-antifraude`.
- Fluxo da Justificativa (pedir e aprovar): `pendencias-e-paineis` ou a spec que a abrigar; aqui só existe o tipo de registro.
- Background Sync garantido, push silencioso e envio com o app fechado no iPhone (não existem, ticket 06).
- Tela do Admin com pendências por Promotor e lista de recusas: a API entra aqui, a tela é de `pendencias-e-paineis`.
- Sessão deslizante de 30 dias, TOTP, Turnstile e o primeiro acesso em etapas: `acesso-e-termo`.
- R2 para as fotos (hoje na D1, ADR 0009): `infra-e-entrega`; a fila funciona com os dois destinos.
- Workbox no lugar do service worker manual: decisão do ticket 06 ainda não implementada; só entra aqui o mínimo para atualizar o app sem perder a fila.
- Mudança de visual ou de navegação do app.

## Further Notes

- **Estado do código, confirmado:** a fila do texto está em `localStorage` (cerca de 5 MB, pode ser limpa) e a das fotos em IndexedDB, em separado; o envio é manual ou a cada ação, sem ciclo de 60 s; só o registro de formulário e a foto aceitam identificador do cliente e são idempotentes; iniciar Jornada e Visita exigem rede e não são idempotentes; não há relógio corrigido, versão mínima, versão do formato, chave do Aparelho nem assinatura de registro; o pacote traz Rotas, PDVs, Produtos, Checklist e Visitas e vale 2 dias, mas não traz versão, motivos nem "dia sem Rota".
- **Divergência ticket × código (chave do Aparelho):** os tickets 06 e 15 dizem "chave não exportável", mas o código vincula o Aparelho por um UUID em `localStorage`, e o roteiro de homologação diz que isso "não prova criptográfica". O ticket 03 desta spec fecha essa lacuna. Se a chave não exportável falhar em iPhone no ticket 17, a decisão reabre.
- **Divergência ticket × código (sessão):** o ticket 24 prevê sessão do app de 30 dias com renovação; o código tem sessão fixa de 8 horas. A renovação é da spec `acesso-e-termo`; esta spec faz a fila sobreviver a qualquer sessão que vença.
- **Divergência ticket × código (hash de senha):** o ticket 24 diz `scrypt`; o código e os testes usam PBKDF2. Não afeta esta spec; registrada para `acesso-e-termo`.
- **Divergência ticket × código (envio por assinatura):** o ticket 24 diz que o Aparelho substituído envia "só pela assinatura"; o código hoje o admite por uma sessão restrita (`sync_only`) de até 7 dias. O ticket 03 migra para a assinatura sem quebrar essa sessão restrita enquanto não houver chave.
- **Sequência por Visita:** hoje o servidor calcula o próximo número de sequência de `visit_events`; o ticket de especificação prevê sequência vinda do cliente. Decisão da spec: o cliente numera, o servidor guarda esse número e continua dono da ordem de gravação.
- **Valores a medir no ticket 17:** 2 dias de pacote, 150 e 300 MB, 4 MB por Visita (estimativa sem medição), 250 a 500 KB por foto, 60 s, 7 dias, 10 tentativas, 30 dias de formato antigo e o tempo até o PWA instalado no iPhone pegar uma versão nova.
- **Risco aceito:** relógio corrigido não resiste a adulteração depois do último contato; só aparece pela divergência, que é Sinal e não bloqueio. Fotos e registros pendentes se perdem se o armazenamento for despejado; o Admin percebe pelo último contato.
