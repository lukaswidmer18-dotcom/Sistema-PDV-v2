import { roleLabels } from "./app-types";
import { formatDate } from "./app-helpers";
import type { PromoterView } from "./use-promoter-app";

export function ProfileTab({ view }: { view: PromoterView }) {
  const { user, outbox, setPendingNotice, setShowPending, persistentStorage, requestPersistentStorage, consent, openConsent } = view;
  return (
    <section className="panel profile-panel">
      <h2>{user.username}</h2>
      <p>
        {roleLabels[user.role]} · {user.companyName}
      </p>
      <p className="form-note">
        A Rota salva pode ser consultada sem conexão. Registros e encerramentos feitos sem conexão ficam guardados e são enviados depois.
      </p>
      {consent && consent.status !== "missing" ? (
        <p className="form-note" role="status">
          {consent.status === "accepted"
            ? `Termo de ciência: versão ${consent.term.versionNumber} aceita em ${formatDate(consent.acceptedAt)}. `
            : `Termo de ciência: versão ${consent.term.versionNumber} pendente de aceite. `}
          <button className="link-button inline" type="button" onClick={openConsent}>
            {consent.status === "accepted" ? "Reler o termo" : "Ler o termo"}
          </button>
        </p>
      ) : null}
      {outbox.count > 0 ? (
        <p className="form-note" role="status">
          {outbox.count} a enviar.{" "}
          <button
            className="link-button inline"
            type="button"
            onClick={() => {
              setPendingNotice("");
              setShowPending(true);
            }}
          >
            Ver envios
          </button>
        </p>
      ) : null}
      <p className="form-note" role="status">
        {persistentStorage === null
          ? "Verificando armazenamento do navegador..."
          : persistentStorage
            ? "Armazenamento persistente ativado."
            : "Armazenamento persistente não confirmado."}
      </p>
      <button className="primary-button" type="button" onClick={requestPersistentStorage}>
        Pedir armazenamento persistente
      </button>
    </section>
  );
}
