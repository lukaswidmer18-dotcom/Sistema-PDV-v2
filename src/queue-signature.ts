/**
 * O que o servidor faz com a assinatura e com o instante de cada registro da fila (spec fila-offline, tarefa 03). Lógica pura: quem lê o
 * vínculo do Aparelho no banco monta o `DeviceView`, e `judgeRecord` diz se o registro segue para a rota que o trata ou é recusado.
 *
 * Três regras, nesta ordem:
 *  0. Formato. O formato anterior (1) vale por 30 dias; depois o servidor manda esperar (`format_too_old`), sem recusar em definitivo.
 *  1. Assinatura. Aparelho com chave: o registro precisa vir assinado por ela e a assinatura precisa conferir. O formato antigo (sem
 *     assinatura) vale só até `UNSIGNED_ACCEPTED_UNTIL`, o período de transição declarado. Aparelho sem chave: o servidor não tem com o que
 *     conferir e aceita como antes, até o app registrar a chave. O envio sem sessão exige assinatura em tudo.
 *  2. Instante do fato. Aparelho substituído ou usuário desativado só enviam o que aconteceu antes da Liberação ou da desativação.
 *     A assinatura é conferida antes, para um registro adulterado nunca passar por "anterior à Liberação".
 */
import { verifyRecord } from "./device-signature";
import type { BatchOutcome, BatchRecord } from "./queue-batch";

/** Do formato 2 em diante todo registro vem assinado. O 1 é o formato anterior à chave do Aparelho. */
export const SIGNED_FORMAT_VERSION = 2;
/**
 * Fim do período em que o formato anterior (1) ainda é aceito (30 dias depois da implantação prevista). Depois dele o servidor manda o
 * formato 1 esperar (`retry_later` com `format_too_old`); o app novo converte a fila local antes de enviar, então nada guardado chega a esse ponto.
 */
export const PREVIOUS_FORMAT_ACCEPTED_UNTIL = "2027-02-01T00:00:00.000Z";
/** No mesmo prazo, o formato 1 sem assinatura ainda é aceito de um Aparelho com chave. */
export const UNSIGNED_ACCEPTED_UNTIL = PREVIOUS_FORMAT_ACCEPTED_UNTIL;

export const SIGNATURE_MESSAGES = {
  invalid: "A assinatura deste registro não confere com a chave do Aparelho. Ele foi guardado para o escritório conferir.",
  missing: "Este registro chegou sem a assinatura do Aparelho. Atualize o aplicativo e entre de novo.",
  deviceReplaced: "Este Aparelho foi substituído antes de este registro ser feito, e só o que veio antes da troca ainda é aceito.",
  userDeactivated: "Usuário desativado: só o que foi registrado antes da desativação é aceito.",
  formatTooOld: "Este registro foi feito por uma versão antiga do aplicativo que o servidor não aceita mais. Atualize o aplicativo e entre de novo; ele converte o que ficou guardado.",
} as const;

export type DeviceView = {
  /** Identificador da chave do vínculo; `null` quando o Aparelho ainda não registrou chave. */
  keyId: string | null;
  key: CryptoKey | null;
  /** Instante (ISO, UTC) em que o Aparelho foi substituído ou desvinculado; `null` para o Aparelho vigente. */
  retiredAt: string | null;
  /** Instante (ISO, UTC) em que o usuário foi desativado; `null` para usuário ativo. */
  deactivatedAt: string | null;
  /** Envio sem sessão: a assinatura é a única prova de quem enviou, então vale para todo registro, de qualquer formato. */
  requireSignature: boolean;
};

/** O instante do D1 ("AAAA-MM-DD HH:MM:SS", UTC, sem fuso) em ISO; `null` se ausente ou ilegível. */
export function retiredCutoffIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = Date.parse(`${value.replace(" ", "T")}Z`);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

const refuse = (record: BatchRecord, code: string, message: string): BatchOutcome => ({ id: record.id, outcome: "refused", code, message });
const waitForUpdate = (record: BatchRecord, code: string, message: string): BatchOutcome => ({ id: record.id, outcome: "retry_later", code, message });

async function judgeSignature(record: BatchRecord, view: DeviceView, now: Date): Promise<BatchOutcome | null> {
  if (!view.key || !view.keyId) {
    // Sem chave não há como conferir; só o envio sem sessão (que sempre tem chave) exige assinatura.
    return view.requireSignature ? refuse(record, "signature_missing", SIGNATURE_MESSAGES.missing) : null;
  }
  if (record.signature === undefined) {
    const inTransition = record.formatVersion < SIGNED_FORMAT_VERSION && now.getTime() < Date.parse(UNSIGNED_ACCEPTED_UNTIL) && !view.requireSignature;
    return inTransition ? null : refuse(record, "signature_missing", SIGNATURE_MESSAGES.missing);
  }
  const valid = await verifyRecord(view.key, view.keyId, { ...record, sequence: record.sequence ?? 0 }, record.signature);
  return valid ? null : refuse(record, "signature_invalid", SIGNATURE_MESSAGES.invalid);
}

/** O instante em que o fato aconteceu: o corrigido pelo relógio do servidor, ou o bruto quando o aparelho ainda não tinha contato. */
const factInstant = (record: BatchRecord): number => Date.parse(record.correctedAt ?? record.rawAt);

function judgeInstant(record: BatchRecord, view: DeviceView): BatchOutcome | null {
  const at = factInstant(record);
  if (view.deactivatedAt && at >= Date.parse(view.deactivatedAt)) return refuse(record, "user_deactivated", SIGNATURE_MESSAGES.userDeactivated);
  if (view.retiredAt && at >= Date.parse(view.retiredAt)) return refuse(record, "device_replaced", SIGNATURE_MESSAGES.deviceReplaced);
  return null;
}

/**
 * O formato anterior vale só até o fim da janela; o atual (e qualquer um mais novo) nunca é barrado por idade. Passada a janela o servidor
 * não recusa em definitivo, e sim manda esperar ("tente depois", sem guardar cópia de recusa): o conteúdo do registro é bom, só o app que o
 * enviou é antigo, e o app novo converte a fila e reenvia o mesmo UUID. Recusar em definitivo guardaria o resultado por UUID e o reenvio
 * depois de atualizar receberia a mesma recusa. A fila espera, nada se perde, e a mensagem diz o que fazer.
 */
function judgeFormat(record: BatchRecord, now: Date): BatchOutcome | null {
  if (record.formatVersion >= SIGNED_FORMAT_VERSION) return null;
  return now.getTime() < Date.parse(PREVIOUS_FORMAT_ACCEPTED_UNTIL) ? null : waitForUpdate(record, "format_too_old", SIGNATURE_MESSAGES.formatTooOld);
}

/** `null` quando o registro pode seguir para a rota que o trata; uma recusa (com código e motivo em português) quando não. */
export async function judgeRecord(record: BatchRecord, view: DeviceView, now: Date): Promise<BatchOutcome | null> {
  return judgeFormat(record, now) ?? (await judgeSignature(record, view, now)) ?? judgeInstant(record, view);
}
