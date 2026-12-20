# 02: Envio FIFO idempotente, com recusa que não trava a fila

**What to build:** A fila do ticket 01 passa a se esvaziar sozinha, um registro por vez, em ordem de criação, dados leves antes das fotos. O servidor ganha um endpoint de lote que aceita registros por UUID de forma idempotente (reenviar o mesmo UUID devolve o resultado original, sem duplicar dado nem arquivo) e responde por registro: aceito, duplicado, recusado com código e motivo em português, ou tente depois. Recusa definitiva guarda cópia do que foi recusado, com o motivo, num registro de recusas da Empresa que o Admin lista; o app tira o item da fila, mostra o motivo ao Promotor e segue. Quem vê o efeito: o Promotor registra algo sem sinal, o sinal volta e o item vira "confirmado" sem toque; um item inválido aparece como "recusado: motivo" e os demais seguem.

**Blocked by:** 01 (Fila local única com UUID que sobrevive à reabertura)

**Status:** em andamento. Servidor do lote pronto neste PR (`POST /api/queue/batch`, recusas em `queue_refusals`, `GET /api/queue/refusals`); faltam o envio no app (FIFO, gatilhos, espera crescente, pausa, "com problema") e o registro de foto antes dos bytes.

- [ ] O endpoint de lote aceita registros dos tipos já existentes (formulário, resposta do Checklist, encerramento, incompleto, remoção de formulário feitos; registro de foto e remoção de foto faltam: voltam como "não suportado" e o app os mantém na fila) com a Empresa vinda da sessão e valida com as mesmas regras dos endpoints atuais, que continuam aceitos.
- [ ] Reenviar o mesmo UUID devolve o resultado original e não cria linha nem evento novo; vale para todos os tipos (feito para formulário, Checklist, encerramento, incompleto e remoção; falta foto, início de Jornada e de Visita).
- [x] A resposta traz o resultado por registro (aceito, duplicado, recusado com código e motivo em português, tente depois, não suportado); um registro recusado não impede os seguintes do mesmo lote.
- [ ] O app envia um registro por vez, em ordem de criação, dados leves antes das fotos, e as fotos uma por requisição; a foto confirmada sai do aparelho.
- [ ] Gatilhos: ao abrir o app, ao voltar a ficar visível, no evento `online`, ao encerrar cada Visita e a cada 60 segundos com o app aberto e rede; só um ciclo de envio por vez.
- [ ] Falha temporária (sem rede, 5xx, 429) repete com espera crescente e não pula a fila; sessão vencida ou Aparelho não reconhecido pausa a fila inteira sem apagar nada.
- [ ] Recusa definitiva (Visita já anulada ou encerrada à força, PDV desativado, duplicada, dado inválido) grava no servidor uma cópia do registro com o motivo (servidor feito); o app mostra o motivo em português e remove o item, e itens da mesma Visita que dependiam dele vão junto para recusa.
- [x] O Admin consegue listar as recusas da Empresa por API, com o motivo e o registro recusado (sem localização, 90 dias de retenção); um Admin de outra Empresa não vê nada. A tela do Admin fica na spec `pendencias-e-paineis`.
- [ ] Depois de 10 tentativas em mais de 24 horas com erro 500, o item vira "com problema", sai do caminho da fila e o erro vai ao log sem dado pessoal.
- [ ] O registro de foto é aceito pelo servidor antes dos bytes; os bytes sobem depois, o Worker confere o hash, e a Visita pode ficar "encerrada, com N fotos a chegar".
- [ ] Testes pela API (`createAppHarness`): idempotência por UUID, lote com um registro recusado no meio, recusa gravada com cópia, isolamento entre Empresas; testes de lógica pura: ordem de envio, classificação de falhas e espera crescente (reaproveitando o que já existe em `pending-sync` e `photo-upload`).
