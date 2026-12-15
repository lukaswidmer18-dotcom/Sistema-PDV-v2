# Promotor sem sinal: o que existe e o que falta

Rede de segurança de baixo custo para o app do Promotor. Não substitui o modelo do ticket 08 (`.scratch/v2/issues/08-modelo-de-sincronizacao-offline.md`); cobre o pior da perda de dados enquanto ele não existe.

## O que já funciona

- **Casca do app offline.** `public/sw.js` guarda `/`, o manifest, os ícones e os bundles de `/assets/*` (cache-first). Nunca intercepta nem guarda `/api/*`. Registrado só em produção (`src/offline-shell.ts`). `public/_headers` mantém `sw.js` e o manifest com `no-cache`, para o aparelho pegar versão nova ao abrir.
- **Abrir sem rede.** Se `/api/me` falha por rede, `App` usa o último Promotor lembrado (`src/offline-session.ts`, chave `primor:last-promoter:v1`) e o pacote do dia guardado em IndexedDB (`src/field-package.ts`). O botão Sair apaga os dois.
- **Rascunhos.** Formulário de registros (Validade, Ruptura, Preço) e a justificativa de encerramento ficam em `localStorage`, por usuário e por Visita (`primor:drafts:v1:<usuário>`). Sobrevivem a recarregar a página ou perder a sessão.
- **Fila de saída.** Registro de formulário, resposta de item do Checklist (Sim/Não e Texto curto), encerramento e encerramento incompleto que falharem por rede ou sessão vencida entram em `primor:outbox:v1:<usuário>` (`src/promoter-drafts.ts`). Cada registro leva um `clientId`; o servidor responde `duplicate: true` ao reenvio do mesmo `clientId`, então reenviar não duplica. A resposta do Checklist guarda uma só por item e Visita (responder de novo antes de enviar troca a guardada) e vai para `POST /api/visits/:id/checklist-answers`; o app a envia antes do encerramento. O que o Promotor digita num item de Texto curto fica também como rascunho no aparelho (`primor:checklist-text:v1:<visita>:<item>`, `src/checklist-text-draft.ts`) até a resposta ser enviada ou entrar na fila; se a tela fechar antes, o texto volta ao reabrir a Visita.
- **Reenvio.** O chip "N a enviar" abre a lista com "Reenviar" (`src/pending-sync.ts`). A ordem é a de criação, os registros de formulário e as respostas do Checklist vão antes do encerramento, e o envio para no primeiro erro de rede. Recusa definitiva (422/409/404) fica na lista com o motivo e o Promotor decide descartar.
- **Sessão vencida (401).** O app volta ao login com a mensagem "Sua sessão expirou. Entre de novo; seus dados digitados foram guardados." e não apaga rascunhos nem fila.

## Limites conhecidos desta rede de segurança

- O reenvio é manual (botão Reenviar) ou a cada ação com rede; não há gatilho periódico em segundo plano.
- Iniciar Jornada e iniciar Visita continuam exigindo rede (o `POST /visits` não é idempotente: repetir devolve 409).
- Sem fotos, Justificativas atrasadas nem Checklist offline.
- `localStorage` limita a cerca de 5 MB e o navegador pode limpá-lo; é boa para texto, não para fotos.
- O fim da sessão é fixo em 8 h no servidor, sem renovação por uso.

## O que falta para o ticket 08

1. **Fila única em IndexedDB**, com um registro por fato (início de Visita, Checklist, Validade, Ruptura, Preço, foto, encerramento, Justificativa, remoção), UUID gerado no aparelho e UUID da Visita em todos. Substitui `primor:outbox`.
2. **Servidor idempotente por UUID em todos os endpoints** (`batch()`), inclusive `POST /visits` e `POST /journeys`. Hoje `form-records` e `checklist-answers` aceitam `clientId`.
3. **Gatilhos de sincronização:** a cada 60 s com a fila não vazia, ao voltar a ficar visível, ao evento `online` e ao iniciar a Jornada. Um envio por vez; dados leves antes das fotos.
4. **Iniciar Jornada e Visita sem rede**, quando o pacote tem a Rota de hoje e foi baixado há no máximo 2 dias; senão exigir conexão. Mostrar a idade do pacote ("Rota de dd/mm às hh:mm").
5. **Pacote do dia completo:** Rotas de 2 dias atrás até amanhã, todos os PDVs da Região, Produtos, Checklist, e a versão do pacote gravada em cada Visita ("fora da rota" decidido por essa versão).
6. **Fotos:** registro primeiro, bytes depois; lado maior de 1600 px, JPEG 0,75; alvo de 250 a 500 KB; hash conferido pelo Worker; foto confirmada sai do aparelho. Limites de armazenamento de 150 MB (aviso) e 300 MB (bloqueio).
7. **Relógio corrigido:** instante do aparelho mais a diferença medida contra o servidor, guardando também o instante bruto. Fuso da Região.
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
