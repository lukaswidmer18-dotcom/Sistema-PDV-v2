import { type FormEvent, useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { ScanFace, Trash2, X } from "lucide-react";
import { PasswordField } from "./app-shared";
import { listOwnPasskeys, passkeyErrorMessage, passkeySupported, registerPasskey, removeOwnPasskey, type PasskeyBase, type PasskeyItem } from "./passkey-client";
import { formatDbDateTime } from "./security-log-model";
import "./passkey-dialog.css";

/** Botão "Rosto ou digital" ao lado do Sair, e a janela em que a pessoa cadastra ou remove os aparelhos dela. */
export function PasskeyButton({ base = "/api/passkeys", className = "logout-button", label = "Rosto ou digital" }: { base?: PasskeyBase; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  if (!passkeySupported()) return null;
  return (
    <>
      <button className={`${className} passkey-open`} type="button" onClick={() => setOpen(true)}>
        <ScanFace size={16} aria-hidden="true" />
        {label}
      </button>
      {open ? <PasskeyDialog base={base} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function PasskeyDialog({ base, onClose }: { base: PasskeyBase; onClose: () => void }) {
  const [items, setItems] = useState<PasskeyItem[] | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const titleId = useId();

  useEffect(() => {
    listOwnPasskeys(base).then(setItems).catch((cause) => setError(passkeyErrorMessage(cause)));
  }, [base]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  async function run(action: () => Promise<void>, done: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setItems(await listOwnPasskeys(base));
      setNotice(done);
    } catch (cause) {
      setError(passkeyErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      await registerPasskey(base, password);
      setPassword("");
    }, "Aparelho cadastrado. No próximo acesso, toque em “Entrar com rosto ou digital”.");
  }

  // Direto no body: os cabeçalhos com desfoque prenderiam o fundo fixo da janela dentro deles.
  return createPortal(
    <div className="modal-backdrop passkey-backdrop">
      <section className="modal-card passkey-card" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <button className="modal-close" type="button" aria-label="Fechar" onClick={onClose} disabled={busy}><X size={18} /></button>
        <p className="eyebrow">Primor · seu acesso</p>
        <h2 id={titleId}>Rosto ou digital</h2>
        <p>Entre sem digitar nada. Quem confere o rosto é o próprio aparelho; o Primor não recebe nem guarda sua imagem. A senha continua valendo.</p>
        {items && items.length > 0 ? (
          <ul className="passkey-list">
            {items.map((item) => (
              <li key={item.id}>
                <span>
                  <strong>{item.label}</strong>
                  <small>Cadastrado em {formatDbDateTime(item.createdAt)}{item.lastUsedAt ? ` · último uso ${formatDbDateTime(item.lastUsedAt)}` : ""}</small>
                </span>
                <button className="ghost-button" type="button" disabled={busy} onClick={() => void run(() => removeOwnPasskey(base, item.id), "Aparelho removido.")}>
                  <Trash2 size={16} aria-hidden="true" />
                  Remover
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <form onSubmit={add}>
          <PasswordField label="Sua senha, para confirmar" value={password} onChange={setPassword} autoComplete="current-password" />
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          {notice ? <p className="passkey-notice" role="status">{notice}</p> : null}
          <button className="primary-button full-width" disabled={busy || !password}>
            <ScanFace size={20} aria-hidden="true" />
            {busy ? "Aguarde..." : "Cadastrar este aparelho"}
          </button>
        </form>
      </section>
    </div>,
    document.body,
  );
}
