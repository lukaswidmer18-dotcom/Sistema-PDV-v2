import { useState } from "react";
import { CloudUpload, LogOut } from "lucide-react";
import type { User } from "./app-types";
import { formatSyncDeadline } from "./device-binding";
import { groupDeviceCode, WAITING_RELEASE_TEXT } from "./first-access-flow";
import { StepShell, NoticesPanel } from "./first-access-screens";
import { describeResend } from "./queue-sender";
import { useOutbox } from "./use-outbox";

/**
 * Tela cheia "aguardando liberação": o Aparelho entrou com a senha certa mas não é o vinculado. Mostra o código do pedido,
 * explica o que conta como Aparelho novo, que a fila pausa e nada se apaga, e deixa tentar de novo sem pedir a senha outra vez.
 */
export function WaitingReleaseScreen({ deviceCode, retrying, notice, error, onRetry, onBack }: { deviceCode: string | null; retrying: boolean; notice: string; error: string; onRetry: () => void; onBack: () => void }) {
  return (
    <StepShell eyebrow="Entrar no Primor" title={WAITING_RELEASE_TEXT.title}>
      <p>{WAITING_RELEASE_TEXT.intro}</p>
      {deviceCode ? (
        <>
          <code className="device-code" aria-label={`Código do pedido: ${deviceCode.split("").join(" ")}`}>{groupDeviceCode(deviceCode)}</code>
          <p className="form-note">{WAITING_RELEASE_TEXT.codeHelp}</p>
        </>
      ) : null}
      <ul className="step-facts">
        <li>{WAITING_RELEASE_TEXT.newDevice}</li>
        <li>{WAITING_RELEASE_TEXT.queue}</li>
      </ul>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {notice ? <p className="step-status" role="status">{notice}</p> : null}
      <NoticesPanel skippable={false} />
      <div className="step-actions">
        <button className="primary-button full-width" type="button" onClick={onRetry} disabled={retrying}>{retrying ? "Conferindo..." : "Tentar de novo"}</button>
        <button className="ghost-button full-width" type="button" onClick={onBack}>Voltar ao início</button>
      </div>
    </StepShell>
  );
}

/**
 * Tela "só envio": este Aparelho foi substituído e, até o prazo, só envia o que ficou pendente. Nada novo nasce aqui;
 * depois do prazo o login mostra o bloqueio ("aguardando liberação").
 */
export function SyncOnlyScreen({ user, until, onLogout }: { user: User; until: string; onLogout: () => void }) {
  const outbox = useOutbox(user.id);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function send() {
    setBusy(true);
    setMessage("");
    try {
      // O ciclo de envio já sobe as fotos de todas as Visitas que estão na fila.
      const pending = outbox.count;
      const summary = await outbox.resend();
      // `null` também vale quando só sobraram itens recusados, parados ou de tipo que o servidor ainda não aceita: eles continuam guardados.
      setMessage((summary && describeResend(summary)) || (pending > 0
        ? `Nada pôde ser enviado agora. ${pending === 1 ? "1 registro continua guardado" : `${pending} registros continuam guardados`} neste aparelho.`
        : "Não havia nada pendente para enviar."));
    } catch {
      setMessage("Não foi possível enviar agora. O que ficou pendente continua guardado neste aparelho.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <StepShell eyebrow={user.companyName} title="Este Aparelho só envia">
      <p>Este Aparelho foi substituído por outro. Até <strong>{formatSyncDeadline(until)}</strong> ele só envia os registros que ficaram pendentes; não dá para iniciar Visitas nem abrir a Jornada aqui.</p>
      <p className="step-status" role="status">
        <CloudUpload size={18} aria-hidden="true" /> {!outbox.ready ? "Conferindo o que está pendente..." : outbox.count === 0 ? "Nenhum registro pendente." : outbox.count === 1 ? "1 registro pendente de envio." : `${outbox.count} registros pendentes de envio.`}
      </p>
      {message ? <p className="form-note" role="status">{message}</p> : null}
      <div className="step-actions">
        <button className="primary-button full-width" type="button" onClick={() => void send()} disabled={busy}>{busy ? "Enviando..." : "Enviar pendências"}</button>
        <button className="ghost-button full-width" type="button" onClick={onLogout}><LogOut size={16} aria-hidden="true" /> Sair</button>
      </div>
    </StepShell>
  );
}

