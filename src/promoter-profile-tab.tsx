import { roleLabels } from "./app-types";
import type { PromoterView } from "./use-promoter-app";

export function ProfileTab({ view }: { view: PromoterView }) {
  const { user, outbox, setPendingNotice, setShowPending, persistentStorage, requestPersistentStorage } = view;
  return (
    <section className="panel profile-panel">
      <h2>{user.username}</h2>
      <p>
        {roleLabels[user.role]} · {user.companyName}
      </p>
      <p className="form-note">
        A Rota salva pode ser consultada sem conexão. Registros e encerramentos feitos sem conexão ficam guardados e são enviados depois.
      </p>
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
