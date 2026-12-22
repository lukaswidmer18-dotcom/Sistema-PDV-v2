-- Instante do fato dos registros da fila (spec fila-offline, tarefa 06).
-- O servidor julga pelo momento em que o fato aconteceu: `started_at`, `ended_at` e `completed_at` passam a guardar o instante do aparelho corrigido pelo
-- relógio do servidor (como antes guardavam o da chegada, quando o pedido vinha direto). Ao lado ficam o instante bruto do aparelho e o de recebimento,
-- todos em UTC ("AAAA-MM-DD HH:MM:SS"), e as marcas do relógio (lista em JSON: "future", "divergent", "late"). Marca não recusa nada; o peso dela é do antifraude.
-- Colunas opcionais: Jornadas e Visitas anteriores e as feitas por pedido direto ficam com NULL (o fato é a própria chegada).
ALTER TABLE journeys ADD COLUMN started_raw_at TEXT;
ALTER TABLE journeys ADD COLUMN started_received_at TEXT;
ALTER TABLE journeys ADD COLUMN start_clock_marks TEXT;
ALTER TABLE journeys ADD COLUMN ended_raw_at TEXT;
ALTER TABLE journeys ADD COLUMN ended_received_at TEXT;
ALTER TABLE journeys ADD COLUMN end_clock_marks TEXT;
-- UUID do registro da fila que encerrou a Jornada: o mesmo UUID de novo é reconhecido como repetição (como `visits.closing_record_id`).
ALTER TABLE journeys ADD COLUMN ended_record_id TEXT;

ALTER TABLE visits ADD COLUMN started_raw_at TEXT;
ALTER TABLE visits ADD COLUMN started_received_at TEXT;
ALTER TABLE visits ADD COLUMN start_clock_marks TEXT;
ALTER TABLE visits ADD COLUMN completed_raw_at TEXT;
ALTER TABLE visits ADD COLUMN completed_received_at TEXT;
ALTER TABLE visits ADD COLUMN end_clock_marks TEXT;

ALTER TABLE visit_events ADD COLUMN raw_at TEXT;
ALTER TABLE visit_events ADD COLUMN received_at TEXT;
