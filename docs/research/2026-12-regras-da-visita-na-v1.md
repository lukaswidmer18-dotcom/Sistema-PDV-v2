# Regras da Visita na v1

Leitura do código da v1 (commit `0db25f9`, repositório SISTEMA-CONTROLE-DE-PDV), feita por subagente em 06/12/2026 para o ticket "Fluxo da Visita na v2". O sistema não foi executado. **Fato** = lido no código; **Inferência** = deduzido. Caminhos relativos ao repositório da v1; `VC` = `backend/src/controllers/visitController.ts`, `CK` = `checklistController.ts`, `RT` = `routeController.ts`, `RK` = `rankingController.ts`, `RA` = `ratingController.ts`, `SC` = `backend/prisma/schema.prisma`, `HOME` = `frontend/src/pages/promotor/PromotorHome.tsx`, `PP` = `PontoPage.tsx` (tela que executa a Visita), `OQ` = `frontend/src/services/offlineQueue.ts`.

## 1. Ciclo de vida

- Só existem os status `IN_PROGRESS` e `COMPLETED` (campo `String` livre, SC:115). Não existe cancelada, abandonada, pausada nem expirada.
- Modelo `Visit` (SC:111-142): promotor, PDV (`SetNull` ao apagar o PDV), status, `startedAt`, `completedAt`, `noProductsFound`, coordenadas de início e de fim, `boxesGenerated`. Não há duração, bateria, precisão do GPS nem cópia do Checklist por Visita.
- **Início e fim vêm do relógio do servidor**; o servidor ignora horário do cliente (VC:108-119, 622-626). Duração só existe calculada, para custo.
- GPS capturado no início, em cada foto e no fim; ping de posição a cada 25 s só com a tela da Visita aberta, sem histórico (uma linha por usuário). Bateria só no Ponto de almoço.
- **Início** (`POST /visits`, VC:65-122): exige PDV ativo; recusa se o Promotor já tem Visita em andamento (409) ou já concluiu uma no mesmo PDV "hoje" (409). Não valida: se o PDV está na Rota, distância ao PDV, almoço, nem se o usuário continua ativo. GPS inválido vira `null`, nunca bloqueia.
- **Fim** (`PATCH /visits/:id/finish`, VC:573-641), nesta ordem: dono e status; Caixas abertas inteiro >= 0; todos os itens ativos e obrigatórios do Checklist cobertos; ao menos uma Validade ou "Não encontrei produtos". Não valida Ruptura, Preço, GPS nem duração mínima.

## 2. Checklist

- **Global**: sem relação com PDV nem Empresa (SC:178-195); `User.company` é texto livre e não filtra nada. Sem versão: mudar tipo, ativar ou desativar item altera Visitas em andamento e a leitura do histórico; o servidor não bloqueia mudar o tipo de item com respostas gravadas.
- Item: rótulo, tipo (FOTO, TEXTO, SIM_NAO, MULTIPLA_ESCOLHA), ordem, `requiredCount`, obrigatório, opções, valores que exigem foto, ativo. Resposta é gravada por (Visita, item), sem apagar.
- **Foto condicionada**: SIM_NAO e MULTIPLA_ESCOLHA aceitam "valores que exigem foto"; o servidor só aceita foto nesses itens se a resposta estiver na lista, e o item só conta como coberto com ao menos uma foto nesse caso.
- **Ordem imposta dos dois lados**: o servidor recusa (422) foto ou resposta se algum item anterior obrigatório não está coberto; o app trava o item ("Aguardando item anterior"). Item opcional nunca trava ninguém. Na tela, o último item do Checklist aparece depois de Validade, Ruptura e Preço, mas o servidor não exige nada entre eles.
- `requiredCount` limita o **máximo** de fotos (acima, 422), mas parte da UI o soma como se fosse o **mínimo** (contradição).

## 3. Foto de fachada

- Não existe campo "fachada": é convenção, o primeiro item ativo por ordem. O primeiro item tem de ser FOTO e obrigatório (checado em ativar, apagar, reordenar e mudar tipo), mas `PUT /checklist/:id` aceita `active` e `order` sem a guarda (bypass); `order = count()` pode repetir ordem depois de apagar itens.
- Libera: o servidor devolve 422 em Validade, Ruptura e Preço sem a foto de fachada; os demais itens ficam presos pela regra de ordem.
- **Antifraude de presença: só a foto obrigatória.** Não há checagem de distância nem de raio: `PDV.radiusMeters` (padrão 150 m) existe e a tela mostra "Área configurada (150m)", mas nenhum endpoint de Visita o usa. Longe do PDV, nada acontece.
- Foto: servidor guarda lat/lng, filtra só extensão e 10 MB; "câmera" é `capture="environment"` no input; sem EXIF nem frescor. "Continuar sem GPS" manda 0,0 e coordenada digitada à mão é gravada como real.

## 4. Validade, Ruptura, Pesquisa de preço, Caixas abertas

- **Validade**: módulo separado, não item do Checklist; vários registros por Visita e produto. **Regra "ao menos uma Validade, ou marcar Não encontrei produtos"** vale no servidor e no app, mas a marca é aceita mesmo com Validades registradas. Exige a foto de fachada. O Promotor pode apagá-la enquanto a Visita está aberta. Sem validação no servidor: formato da data (`String`), quantidade (`parseInt` sem checar `NaN` ou negativo), nem se o produto é vinculado ao PDV (filtro só no app).
- **Ruptura** (gôndola, depósito, separado para troca) e **Pesquisa de preço** (preço próprio > 0; concorrente opcional, mas exige o nome): **nenhuma é obrigatória** no encerramento; o Promotor escolhe produtos vinculados ao PDV; um registro por (Visita, produto). Ruptura gera alerta: gôndola = 0 é crítico; gôndola + depósito <= parâmetro é atenção.
- **Campos extras** (`FormFieldConfig`): só os não-core são validados no servidor; "obrigatório" ou "oculto" de campo core vale só no app.
- **Caixas abertas**: obrigatório no encerramento, inteiro >= 0 (zero aceito), validado nos dois lados; usado só no custo por caixa. Há um segundo conceito parecido: a quantidade de Validade aparece rotulada como "Quantidade de Caixas Aberta" numa tela e como "un." em outra.

## 5. Refazer Visita no mesmo dia

- Regra: recusa (409) se o mesmo Promotor já concluiu Visita no mesmo PDV "hoje". É consulta do app, sem transação e sem restrição única no banco; "hoje" usa o dia local do **servidor**; só conta `COMPLETED`; dois Promotores diferentes podem visitar o mesmo PDV no mesmo dia.
- Visita esquecida em andamento **nunca expira** e bloqueia o Promotor (409 em qualquer início novo). A saída é encerrar (com todos os obrigatórios) ou o Admin apagar a Visita; apagada, o PDV pode ser refeito no dia (inferência).

## 6. Visita fora da rota

- Não é um tipo de Visita: o servidor aceita qualquer PDV ativo. Pelo app só se inicia a partir da Rota da semana inteira (qualquer dia da semana, não só hoje). O painel "Imprevisto na rota" parece código morto. A tela de Rotas afirma que só inicia PDV da Rota do dia, mas o servidor não impõe.
- Aparece só como selo "Fora da rota" na lista de Visitas do Admin. Cobertura e ranking só olham entradas de Rota, então não aumenta a cobertura; a nota e o custo contam.

## 7. Edição depois de encerrada

- Promotor: nada (todo add e delete exige Visita em andamento). Admin: não há editar nem reabrir. Só **avaliar** e **`DELETE /visits/:id`** (exclusão física de fotos, inclusive no armazenamento, validades, nota, ruptura e preço), apagar registro de ruptura ou preço sem checar status, e **remover PDV da Rota**, que apaga todas as Visitas daquele Promotor e PDV no dia, sem limite de data.
- **Bug provável nos dois deletes** (fato + inferência): não apagam as respostas do Checklist e a chave estrangeira é `RESTRICT`, então Visita com resposta não pode ser apagada; os arquivos já foram apagados antes da transação, e o Express 4 sem tratamento assíncrono pode deixar a requisição pendurada. Apagar o PDV só desvincula (`SetNull`) e o histórico perde o nome do PDV.

## 8. Avaliação (nota) da Visita

- Existe nota por Visita, **dada por pessoa**, só o Admin (os papéis da v1 são só ADMIN e PROMOTOR; Supervisor não existe): 0,5 a 5 em passos de 0,5, só em Visita encerrada, sobrescrevível, na tela "Avaliação da qualidade das fotos". Sem fórmula nem pesos. O Promotor recebe o valor na API, mas a tela dele não mostra.
- **Ranking**: média das notas (componente (média/5)×100, peso 50%), cobertura (visitadas ÷ entradas de Rota, peso 30%) e justificativa (peso 20%, calculada como 1 − justificadas ÷ entradas, ou seja, **justificar piora a nota**). Componente ausente sai e os pesos são renormalizados; acumulado desde o início, sem filtro de data; entradas de Rota futuras contam como não visitadas.

## 9. Justificativa de PDV não visitado

- Sem modelo próprio: duas colunas na entrada da Rota. Sem estados nem aprovação. O Promotor escreve (mínimo de 10 caracteres) e pode sobrescrever à vontade; o servidor não checa se a data já passou nem se já existe Visita. O Admin só lê. Efeito: só penaliza o ranking.

## 10. Duração e almoço

- Sem duração mínima ou máxima. Almoço (`SAIDA_ALMOCO`, `RETORNO_ALMOCO`) é global por usuário e não se relaciona à Visita: dá para almoçar com Visita aberta e iniciar Visita no almoço; a duração e o custo incluem o almoço quando há sobreposição (inferência).

## 11. Fila offline (linhas gerais)

- Grava localmente: espelho da Visita ativa, fila em IndexedDB (ponto, início, foto, resposta, validade, ruptura, preço, encerramento), cache de produtos e Checklist. Envia por ordem de criação, um por vez; para no primeiro erro de rede; erro que não é de rede **não sai da fila** e trava tudo atrás dele.
- Offline, os horários (início, fim, foto, ponto) viram o horário do **servidor no sync**: Visita feita offline fica com duração ~0 e pode cair no dia errado. Apagar Validade, Ruptura, Preço ou resposta enfileirados só remove do estado local, e o registro "apagado" ainda sincroniza.
- Se o início offline é rejeitado (409), as ações seguintes falham e a fila fica parada depois de todo o trabalho feito.

## 12. Outras contradições e estranhezas

- Encerrar pela Home ignora tipo e obrigatoriedade: conta só fotos de todos os itens, e pode bloquear o encerramento que o servidor aceitaria (inferência).
- Fusos misturados (inferência): dia local do servidor na trava do mesmo dia, dia UTC em rota, "fora da rota", cobertura e ranking; Visitas depois de ~21h no Brasil podem virar "fora da rota" ou "não visitada".
- Usuário desativado continua operando até o JWT de 12 h expirar. `getMyVisits` devolve só 30 Visitas e a Home calcula status por dia sobre elas.
- `noProductsFound = true` é aceito mesmo com Validades registradas, e a tela do Admin esconde as Validades quando a marca está ligada.
- Apagar Visita ou entrada de Rota não deixa trilha de auditoria.
