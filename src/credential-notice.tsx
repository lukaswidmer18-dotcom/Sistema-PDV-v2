import { useEffect, useRef, useState } from "react";

export type CredentialNoticeData = { title: string; secret: string; note: string };

type Revealable = { scrollIntoView?: (options: ScrollIntoViewOptions) => void; focus: (options?: FocusOptions) => void };

/** Leva a pessoa até o aviso: a senha provisória só aparece uma vez e some da vista se ficar fora da área onde ela clicou. */
export function revealNotice(element: Revealable | null) {
  if (!element) return;
  element.scrollIntoView?.({ behavior: "smooth", block: "center" });
  element.focus({ preventScroll: true });
}

export function CredentialNotice({ notice, onClose }: { notice: CredentialNoticeData; onClose: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setCopied(false);
    revealNotice(boxRef.current);
  }, [notice]);
  function handleCopy() {
    navigator.clipboard?.writeText(notice.secret).then(() => setCopied(true), () => setCopied(false));
  }
  return <div className="credential-box" role="region" aria-label={notice.title} tabIndex={-1} ref={boxRef}>
    <strong>{notice.title}</strong>
    <code>{notice.secret}</code>
    <div className="credential-actions">
      <button className="ghost-button" type="button" onClick={handleCopy}>{copied ? "Copiado" : "Copiar"}</button>
      <button className="ghost-button" type="button" onClick={onClose}>Ocultar</button>
    </div>
    <small>{notice.note}</small>
  </div>;
}
