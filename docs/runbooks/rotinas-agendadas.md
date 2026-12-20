# Rotinas agendadas do Worker (Cron Trigger)

O Worker tem um handler `scheduled` que, uma vez por hora, percorre as Empresas ativas e roda seis rotinas em cada uma. Código: `src/scheduled-handler.ts` (orquestração), `src/scheduled-jobs.ts` (rotinas), `src/scheduled-time.ts` (fuso e corte das 03:00), `src/scheduled-routes.ts` (disparo manual do Master). Migration: `db/migrations/0030_scheduled_runs.sql`.

## Onde está ligado

- **Homologação:** `cloudflare.config.ts` declara `triggers.scheduled({ schedule: "7 * * * *" })` só quando `mode === "staging"`. Roda no minuto 7 de cada hora (UTC).
- **Produção: sem trigger.** O handler existe no código de produção, mas nada o chama sozinho. Só o Master consegue rodar à mão (ver "Teste manual"). Ligar em produção é decisão do dono do produto e depende do jurídico (retenção é provisória, tickets 16 e 19).

## O que roda, nesta ordem, em cada Empresa

Entram só Empresa e cliente com `status='active'` e `d1_provisioned=1`, em ordem de id, uma de cada vez. Falha numa etapa ou numa Empresa vira um código no resultado; as demais etapas e Empresas seguem.

| Etapa | O que faz | Regra de origem |
|---|---|---|
| `visits` | Visita em andamento cujo dia local passou das 03:00 do dia seguinte (fuso da Região) vira incompleta, motivo "Esquecida: encerrada pelo sistema", e entra na revisão só do Admin (`closed_by_system`). O fim gravado é o instante do último registro da Visita (início, evento ou foto), nunca as 03:00. Sem leitura de localização. | tickets 08, 09 (item 10), 10 |
| `journeys` | Jornada aberta cujo dia local passou das 03:00 do dia seguinte: `ended_by_system=1`, `end_reason='esquecida'`. O fim é o instante do último registro do Promotor naquela Jornada (Visitas, eventos, fotos); sem nenhum registro, igual ao início. Nenhuma edição de início, fim ou coordenada; sem leitura de localização; apaga a última posição ao vivo. | ticket 11 (item 2), ADR 0007 |
| `locations` | Zera coordenadas e precisão de Jornadas e Visitas com mais de 12 meses e apaga linhas do registro de acesso com mais de 12 meses (`purgeExpiredLocationData`). A Jornada, a Visita, a nota e a distância ficam. | ticket 11 (item 6), ADR 0007 |
| `degustation` | Descarta as partes do PDF das Degustações **já decididas** (aprovadas ou reprovadas) cuja data do evento passou de 12 meses (`purgeDegustationPdf`). **Pendente nunca é tocada.** Pedido e decisão ficam (`pdf_purged_at`). | ticket 14 (item 5) |
| `photos` | Fotos da Visita `RECEIVED` com mais de 12 meses (`captured_at`, horário do servidor) viram `EXPIRED` e os bytes saem de `visit_photo_blobs`. O registro (tipo, hash, tamanho, instante) fica. Libera o teto de espaço da Empresa. | ticket 07 (item 10), ADR 0009 |
| `repetition` | Confere a Repetição de Rotas dos Promotores ativos: cria as Rotas que faltam de amanhã até 14 dias à frente e refaz as da Repetição que mudaram. **No Cron, cada execução cuida de uma fatia** (`rowid % 24 = hora UTC`): cada Promotor é conferido uma vez por dia. O disparo manual confere todos (até 100 por Empresa; `more` avisa). Contadores: `promoters`, `created`, `updated`, `exceptions`, `failed`, `more`. Rota de hoje nunca é tocada; exceção não é sobrescrita. | ticket 02 (`rotas-nota-e-importacao`), `docs/runbooks/repeticao-de-rotas.md` |

### Fuso e horário de verão

O corte é calculado por Jornada ou Visita: o dia local gravado (`local_date`) mais um dia, às 03:00 no fuso gravado (`time_zone`), convertido em instante UTC com o horário de verão daquela data. Em São Paulo (sem horário de verão) 03:00 local é 06:00 UTC. A rotina roda de hora em hora, então o encerramento acontece até 1 hora depois do corte.

### Limites por execução e idempotência

| Limite | Valor | Onde |
|---|---|---|
| Jornadas ou Visitas encerradas por Empresa | 100 (lê até 500 abertas, as mais antigas primeiro) | `SCHEDULED_LIMITS.closeBatch`, `closeScan` |
| Anexos PDF descartados por Empresa | 20 | `pdfBatch` |
| Fotos expiradas por Empresa | 25 | `photoBatch` |
| Cópias de recusas da fila apagadas por Empresa (mais de 90 dias) | 500 | `refusalBatch`, `REFUSAL_RETENTION_DAYS` |
| Linhas de coordenada e registro de acesso por tabela | 200 | `RETENTION_PURGE_BATCH` |

Cada etapa devolve contadores: `closed`, `remaining` (vencidas que ficaram para a próxima), `skipped`; ou `purged`, `failed`, `more` (há mais para apagar). Todas as escritas têm guarda (`ended_at IS NULL`, `status='IN_PROGRESS'`, `upload_state='RECEIVED'`, `pdf_purged_at IS NULL`), então duas execuções seguidas, ou simultâneas, não duplicam nem desfazem nada. Um atraso grande de retenção (mais vencidos que o lote) se recupera nas horas seguintes.

## Como conferir

- **Resultado das últimas execuções (Master):** `GET /api/master/scheduled/runs`. Uma linha por Empresa e execução: `trigger` (`cron` ou `manual`), `status` (`ok`, `partial` ou `failed`), `counters` por etapa e `errors` (códigos como `degustation:Error`; só a etapa e o tipo do erro, nunca mensagem, nome ou coordenada). Os dados estão na tabela `scheduled_runs` do banco de controle e são apagados depois de 30 dias.
- **Painel da Cloudflare:** Workers, o Worker da homologação, Triggers, Cron Triggers (próxima execução) e Observability (invocação do tipo cron com falha, quando o banco de controle não pôde ser lido).
- **Sinais de que está funcionando:** Jornada antiga com `ended_by_system=1` e `end_reason='esquecida'`; Visita esquecida em "Visita incompleta" com motivo "Esquecida: encerrada pelo sistema" e uma pendência `closed_by_system` na revisão do Admin.
- **Alerta de cron perdido** ainda não existe (depende da rota `/saude` e do monitor externo previstos no ticket 26). Enquanto isso, olhe `scheduled_runs` depois de um dia sem execução.

## Como desligar

1. Remova (ou comente) a linha `...(isStaging ? { triggers: [stagingScheduledJobs] } : {})` em `cloudflare.config.ts` e publique a homologação pelo fluxo normal; **ou**, sem publicar, apague o Cron Trigger no painel (Workers, Triggers).
2. Nada precisa ser desfeito: o que as rotinas já fizeram é definitivo (coordenadas, anexos e bytes de foto vencidos não voltam; Jornadas encerradas pelo sistema continuam marcadas).
3. Para pausar só uma etapa, é preciso mexer no código (`STEPS` em `src/scheduled-handler.ts`). Não há chave de ligar e desligar por etapa.

## Teste manual na homologação

Rota exclusiva do Master autenticado (cookie `__Host-master-session` em HTTPS). Nunca é pública: sem sessão de Master (inclusive Admin e Promotor) devolve 401. Cada disparo fica na auditoria do Master (`scheduled.run.manual`).

```
POST /api/master/scheduled/run
Content-Type: application/json

{}                                   # todas as Empresas ativas
{ "companyId": "<id da Empresa>" }   # só uma Empresa
```

O corpo precisa ser um objeto JSON (use `{}`). A resposta traz `run.companies[].steps[]` com os contadores. Roteiro:

1. Crie na homologação uma Jornada de teste aberta e deixe passar das 03:00 do dia seguinte (ou use uma Empresa de teste com Jornada antiga). Rode `POST` com o `companyId` da Empresa de teste e confira em `journeys` que `closed` subiu e que a Jornada ficou com `ended_by_system=1`, fim igual ao último registro e sem coordenadas de fim.
2. Rode de novo: `closed` volta 0 (idempotência).
3. Para a retenção, só há o que apagar com dado de mais de 12 meses; em homologação isso exige semear linhas antigas direto no banco da Empresa de teste. Nunca faça isso em dado real.
4. Confira `GET /api/master/scheduled/runs`.

O teste de cron local do `cf dev` (equivalente ao `--test-scheduled` do Wrangler) **não foi verificado** aqui; os testes automáticos chamam `runScheduledJobs` e `handleScheduled` direto, com banco SQLite em memória.

## Decisões e lacunas (o dono do produto confirma)

- **Fim da Visita esquecida.** O ticket 09 não diz que instante gravar. Segui o princípio do ticket 11: último registro da Visita, nunca as 03:00 nem hora inventada.
- **Jornada com Visita em andamento.** A Jornada só encerra sem Visita em andamento. Se o Promotor começou uma Visita nova depois da meia-noite (dia local novo) dentro da Jornada do dia anterior, a Jornada espera a Visita (que vence 24 horas depois) e fica contada em `skipped`. Alternativa: encerrar a Visita junto, o que mataria Visita legítima de quem trabalha de madrugada.
- **Última posição ao vivo não conta como "último registro".** `live_locations` é leitura de GPS, não registro de trabalho, e entrar no cálculo inflaria o fim.
- **Registro tardio.** Evento ou foto que o aparelho sincroniza depois do encerramento não muda o fim já gravado (instantes não se editam). A Visita encerrada pelo sistema também recusa novo envio do Promotor (a Visita não está mais em andamento). Como tratar o encerramento feito offline antes do corte e sincronizado depois é do ticket 08 e **ainda não está implementado**.
- **Empresa ou cliente suspensos não são percorridos.** A retenção de dado pessoal é obrigação legal e talvez deva continuar para Empresa suspensa; ficou assim por seguir "Empresas ativas".
- **Nome do Vendedor da Degustação não é apagado.** O ticket 14 manda apagar o nome do Vendedor junto com o anexo aos 12 meses, mas a coluna `seller` é `NOT NULL` e este trabalho não usa migration para isso. Fica pendente.
- **"Foto expirada" na tela da Visita.** A foto passa a `EXPIRED` e some da lista (a leitura só devolve `WAITING` e `RECEIVED`), mas a tela ainda não mostra o aviso "foto expirada" do ticket 07.
- **Fotos:** a validade conta do horário do servidor ao receber (`captured_at`). Quando o R2 for habilitado (ADR 0009), a expiração vira regra de ciclo de vida do bucket e esta etapa deixa de ter o que fazer.
- **Backup de 90 dias** (ticket 11, item 6): a coordenada apagada aqui sai dos backups em até 90 dias depois. A rotina não toca nos backups.
- **Subrequisições.** Cada execução gasta cerca de 10 a 40 consultas D1 por Empresa (o descarte de PDF gasta 1 por anexo). Cabe no plano pago do Workers; no plano gratuito (50 por invocação) não cabe com várias Empresas.
- **Índices.** A migration 0030 cria três índices parciais (Visita em andamento, foto recebida, PDF não descartado) para a rotina horária não varrer as tabelas inteiras. A tabela `scheduled_runs` vive no banco de controle; os bancos das Empresas recebem a mesma migration, mas não a usam.
