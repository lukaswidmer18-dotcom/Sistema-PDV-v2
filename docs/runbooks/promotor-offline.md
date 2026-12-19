# Promotor sem sinal: o que existe e o que falta

Rede de segurança de baixo custo para o app do Promotor. Não substitui o modelo do ticket 08 (`.scratch/v2/issues/08-modelo-de-sincronizacao-offline.md`); cobre o pior da perda de dados enquanto ele não existe.

## O que já funciona

- **Casca do app offline.** `public/sw.js` guarda `/`, o manifest, os ícones e os bundles de `/assets/*` (cache-first). Nunca intercepta nem guarda `/api/*`. Registrado só em produção (`src/offline-shell.ts`). `public/_headers` mantém `sw.js` e o manifest com `no-cache`, para o aparelho pegar versão nova ao abrir.
- **Abrir sem rede.** Se `/api/me` falha por rede, `App` usa o último Promotor lembrado (`src/offline-session.ts`, chave `primor:last-promoter:v1`) e o pacote do dia guardado em IndexedDB (`src/field-package.ts`). O botão Sair apaga os dois.
- **Rascunhos.** Formulário de registros (Validade, Ruptura, Preço) e a justificativa de encerramento ficam em `localStorage`, por usuário e por Visita (`primor:drafts:v1:<usuário>`). Sobrevivem a recarregar a página ou perder a sessão.
- **Fila única no aparelho** (spec `fila-offline`, tarefa 01). Todo fato que o Promotor cria e não chegou ao servidor (registro de Validade, Ruptura e Preço, resposta de item do Checklist, encerramento, encerramento incompleto, foto, remoção) é um registro numa fila em IndexedDB (`primor-queue`, `src/offline-queue-idb.ts`), por usuário. Cada registro leva UUID gerado no aparelho, UUID da Visita, número de sequência dentro da Visita, ordem de criação, instante bruto e instante corrigido (`src/server-clock.ts`), versão do formato (`QUEUE_FORMAT_VERSION`), conteúdo e estado (salvo no aparelho, enviando, confirmado, recusado). A lógica está em `src/offline-queue.ts` (pura) e `src/offline-queue-store.ts` (gravação e leitura); `src/use-outbox.ts` é o gancho da tela. O UUID é o identificador do envio (`clientId`): o servidor o usa para não duplicar se o mesmo envio chegar duas vezes. Responder de novo o mesmo item do Checklist antes de enviar troca a resposta guardada; encerrar e "não consegui concluir" são exclusivos por Visita; apagar o que ainda não foi enviado tira o item da fila, e apagar o que já foi enviado cria um registro de remoção (o envio dele é da tarefa 02). O chip "N a enviar" conta tudo o que o servidor ainda não confirmou, fotos incluídas.
- **Gravação conferida.** Toda gravação é lida de volta e comparada. Se o aparelho não confirma (sem espaço, erro do navegador), o app avisa "Não foi possível guardar neste aparelho..." e não finge que guardou. Item corrompido no disco é ignorado, reportado no aviso da janela de Envios e os outros ficam.
- **Fotos.** O registro da foto (metadados e hash) é um item da fila; os bytes ficam numa loja própria ligada ao mesmo UUID (`src/photo-outbox.ts`, `QueueOutboxStore`). Foto confirmada pelo servidor sai do aparelho.
- **Conversão das caixas antigas.** Na primeira abertura depois da atualização, `src/offline-queue-migration.ts` converte a caixa de texto (`localStorage`, `primor:outbox:v1:<usuário>`) e a de fotos (IndexedDB `primor-photo-outbox`) para a fila nova, preservando o instante original e a ordem. O original de cada item só é apagado depois de a leitura da fila nova conferir; o que não passou (sem espaço, item ilegível) continua na caixa antiga e aparece no aviso. Pode rodar de novo sem duplicar: encerramentos e respostas antigas sem UUID recebem um UUID derivado do usuário e do identificador antigo, o mesmo em toda conversão. Item antigo que sobrou na caixa e que um mais novo da fila já substituiu (mesma pergunta do Checklist, mesmo encerramento da Visita) é descartado em vez de desfazer o que a pessoa fez depois; data de criação que o navegador não entende vira o momento da conversão. As fotos são listadas só pelos metadados e lidas uma por vez; foto sem bytes fica na caixa antiga e é reportada, sem travar as outras. As fotos antigas não guardam o usuário e passam a ser de quem abriu o app depois da atualização (o Aparelho tem um só Promotor). Sem armazenamento durável (aparelho sem IndexedDB) os itens entram na fila para aparecer na tela, mas as caixas antigas não são apagadas: a fila nova some ao fechar a aba. A partida da fila tem prazo de 20 s; passado isso a tela segue e a conversão continua sozinha.
- **Armazenamento persistente.** Ao abrir o app, ele pede ao navegador `navigator.storage.persist()` (`src/persistent-storage.ts`) e o Perfil mostra se foi concedido, negado ou não suportado. Sem IndexedDB, a fila só vive com a aba aberta e a janela de Envios avisa. Com duas abas abertas, as mudanças na fila passam por `navigator.locks` (uma de cada vez) quando o navegador tem.
- **"Sair" não apaga a fila.** Só a sessão e o pacote salvo saem; a fila e os rascunhos continuam no aparelho.
- **Reenvio.** O chip "N a enviar" abre a lista com "Reenviar" (`src/pending-sync.ts`; as fotos da fila seguem depois dos dados). A ordem é a de criação, os registros de formulário e as respostas do Checklist vão antes do encerramento, e o envio para no primeiro erro de rede. Recusa definitiva (422/409/404) fica na lista com o motivo e o Promotor decide descartar.
- **Sessão vencida (401).** O app volta ao login com a mensagem "Sua sessão expirou. Entre de novo; seus dados digitados foram guardados." e não apaga rascunhos nem fila.

## Limites conhecidos desta rede de segurança

- O reenvio é manual (botão Reenviar) ou a cada ação com rede; não há gatilho periódico em segundo plano.
- Iniciar Jornada e iniciar Visita continuam exigindo rede (o `POST /visits` não é idempotente: repetir devolve 409).
- Sem fotos, Justificativas atrasadas nem Checklist offline.
- A fila em IndexedDB só se prova em navegador real (E2E do ticket 10 e teste em aparelho do ticket 17): os testes de lógica usam armazenamento em memória. Limites de 150 MB e 300 MB ainda não existem (tarefa 05).
- O fim da sessão é fixo em 8 h no servidor, sem renovação por uso.

## O que falta para o ticket 08

1. ~~**Fila única em IndexedDB**~~ (feito na tarefa 01 para registro de formulário, Checklist, foto, encerramento e remoção; início de Jornada e de Visita e Justificativa entram como tipo de registro nas tarefas 02 e 06).
2. **Servidor idempotente por UUID em todos os endpoints** (`batch()`), inclusive `POST /visits` e `POST /journeys`. Hoje `form-records` e `checklist-answers` aceitam `clientId`.
3. **Gatilhos de sincronização:** a cada 60 s com a fila não vazia, ao voltar a ficar visível, ao evento `online` e ao iniciar a Jornada. Um envio por vez; dados leves antes das fotos.
4. **Iniciar Jornada e Visita sem rede**, quando o pacote tem a Rota de hoje e foi baixado há no máximo 2 dias; senão exigir conexão. Mostrar a idade do pacote ("Rota de dd/mm às hh:mm").
5. **Pacote do dia completo:** Rotas de 2 dias atrás até amanhã, todos os PDVs da Região, Produtos, Checklist, e a versão do pacote gravada em cada Visita ("fora da rota" decidido por essa versão).
6. **Fotos:** registro primeiro, bytes depois; lado maior de 1600 px, JPEG 0,75; alvo de 250 a 500 KB; hash conferido pelo Worker; foto confirmada sai do aparelho. Limites de armazenamento de 150 MB (aviso) e 300 MB (bloqueio).
7. **Relógio corrigido:** a fila já guarda o instante bruto e o corrigido (diferença medida a cada resposta do servidor, cabeçalho `Date`). Falta o julgamento no servidor pelo instante do fato e o fuso da Região.
8. **Estados e ícones da fila** (aguardando, enviando, enviado, recusado) por item, com espera crescente em erro temporário e pausa total em sessão vencida ou Aparelho não reconhecido.
9. **Registro de recusas da Empresa** visível ao Admin, com a cópia do que o servidor recusou.
10. **Aparelho vinculado e versão mínima do app** (Liberação), e regras de pacote vencido.
11. **Service worker pelo Workbox**, com atualização controlada do app (hoje `sw.js` é manual e conservador) e, no iPhone, aviso de que não há sincronização em segundo plano.
12. **Sessão deslizante no servidor**, para o turno inteiro de campo não depender do login de 8 h.

## Como validar no celular

1. Instalar o app (Adicionar à tela inicial), abrir uma vez com sinal e entrar.
2. Ligar o modo avião e abrir o app: a Rota do dia aparece com o aviso de pacote guardado.
3. Com uma Visita em andamento, registrar uma Validade em modo avião: aparece como "A enviar" e o chip "1 a enviar".
4. Desligar o modo avião e tocar em Reenviar: o registro vira normal e o chip some.
