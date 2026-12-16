# Copiar Rota

O Admin copia as **entradas e a ordem** da Rota de **um dia ou de uma semana** de um Promotor para **outras datas** e/ou **outro Promotor**, numa operação só no servidor. Substitui o antigo "Replicar semana", que rodava no navegador, criava uma Rota por chamada e parava na primeira falha, deixando a cópia pela metade. Spec `rotas-nota-e-importacao`, seção "Copiar Rota"; ticket `rotas-nota-e-importacao/04`.

Código: `src/route-copy-domain.ts` (pedido e datas), `src/route-copy.ts` (a cópia), `src/route-copy-routes.ts` (API), `src/route-copy-panel.tsx` (tela). Sem migration.

## O pedido

`POST /api/routes/copy` (só Admin):

| Campo | O que é |
|---|---|
| `promoterId` | Promotor de origem |
| `startDate`, `endDate` | um dia (`endDate` omitido) ou uma semana: no máximo 7 dias seguidos |
| `targetPromoterId` | Promotor de destino (omitido = o mesmo) |
| `targetStartDates` | de 1 a 12 datas; cada uma é onde o primeiro dia da origem cai, e os outros dias mantêm a distância |

Assim "um dia para várias datas" e "uma semana para várias semanas" são o mesmo pedido. Uma cópia cria no máximo 7 × 12 = 84 Rotas.

## O que a cópia faz

- Copia só a lista de PDVs e a ordem. A Rota de origem não muda. A origem pode ser de um dia passado.
- Cada Rota criada nasce com a **revisão de origem `copy`** ("Cópia de Rota"), com a nota "Copiada da Rota de {Promotor} de {data}", e entra na trilha da Revisão da Rota.
- Cada Rota é uma `batch()` própria: uma falha no meio não desfaz as anteriores, mas o resumo diz quais foram criadas e quais não.
- Rota de destino que já existia **sem entradas** (apagada ou esvaziada) volta pela mesma linha, e a trilha de revisões continua.
- A Rota copiada é **exceção** da Repetição: `copy` conta como intenção do Admin, então salvar a grade ou a rotina diária não a sobrescrevem. "Voltar à repetição" a devolve à grade.

## O que fica de fora (sempre dito no resumo)

| Código | Situação |
|---|---|
| `source_empty` | o dia da origem não tem Rota com PDVs (dito uma vez por dia, não por destino) |
| `route_day_closed` | data de destino antes de hoje, no dia local da Região do Promotor de destino |
| `too_far_ahead` | mais de um ano à frente |
| `day_off` | o Promotor de destino está em Dia sem Rota nessa data |
| `destination_busy` | o destino já tem entradas ativas (de PDV ativo): **nunca é sobrescrito**. A Rota é relida logo antes de gravar, então uma Rota montada por outra aba no meio também é respeitada |
| `duplicate_target` | duas datas do mesmo pedido caem no mesmo dia: a primeira a tentar a data a ocupa (criou ou não), a outra é pulada |
| `no_valid_pdv` | nenhum PDV da origem vale para o destino: a Rota não é criada |
| `failed` | erro ou disputa ao gravar essa Rota (fica no log do servidor, só a mensagem) |

**Avisos** (a Rota é criada): `pdv_inactive` (PDV desativado fica de fora), `pdv_other_region` (PDV que não é da Região do Promotor de destino fica de fora), `pdv_in_other_route` (o mesmo PDV está na Rota de outro Promotor no mesmo dia: permitido, só avisa), `pdv_over_limit` (a Rota aceita no máximo 300 PDVs; o excedente fica de fora). Aviso de PDV só aparece para Rota criada (ou para a que não nasceu por falta de PDV válido).

## Quem pode

Só o Admin (Supervisor, Promotor e Diretoria recebem 403; sem sessão, 401). Promotor de origem ou de destino de outra Empresa é "não encontrado" (404). Promotor de destino sem Região ativa devolve 409 `promoter_without_region`.

## Tela

Em **Rotas de Visita**, o botão **Copiar Rota** (no lugar de "Replicar semana"): "Uma semana" (semana que começa em uma data, copiada para as próximas 1 a 8 semanas) ou "Um dia" (até 12 datas de destino), Promotor de origem e de destino. Depois de **Copiar**, a tela mostra o resumo: Rotas criadas (com a data de origem), puladas e avisos.

## Limites e decisões

- Até 7 dias de origem, 12 datas de destino e um ano à frente. Datas fora de 2000 a 2100 são recusadas no pedido (400).
- Dia sem Rota do destino é pulado (a cópia em massa não deve cair numa folga sem querer; o Admin ainda pode montar a Rota à mão).
- Não há pré-visualização: a cópia nunca sobrescreve, então o resumo depois basta. Se isso mudar, é um ticket novo.

## Verificar na homologação

1. Em Rotas, **Copiar Rota** → "Uma semana" de um Promotor com Rotas → próximas 2 semanas: conferir o resumo e as Rotas criadas no calendário.
2. Repetir o mesmo pedido: todas devem vir como `destination_busy` e nada muda.
3. Copiar para um Promotor de outra Região: só PDVs da Região dele entram; o resto aparece como aviso.
4. Abrir o Histórico de uma Rota criada: revisão 1 "Cópia de Rota", com a nota.
