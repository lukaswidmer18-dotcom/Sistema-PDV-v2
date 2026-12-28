import { lazy, useState } from "react";
import { Eye, EyeOff, LayoutDashboard, LockKeyhole, type LucideIcon, Sparkles } from "lucide-react";
import { AuthScene } from "./auth-scene";

export const VisitScorePanel = lazy(() => import("./visit-score-panel").then((module) => ({ default: module.VisitScorePanel })));

export function ScreenSkeleton() {
  return (
    <section className="screen-skeleton" aria-label="Carregando conteúdo">
      <span className="skeleton-line title" />
      <div className="screen-skeleton-metrics">
        {Array.from({ length: 4 }, (_, index) => (
          <span className="skeleton-block" key={index} />
        ))}
      </div>
      <span className="skeleton-block large" />
      <span className="skeleton-block large" />
    </section>
  );
}

/** Símbolo do Primor desenhado inline: a tecla (contorno, vermelho e P) bate sobre a própria sombra enquanto carrega; a sombra fica parada. Mesmas formas de design/marca/primor-tecla.svg. */
function KeyLoader() {
  return (
    <svg className="key-loader" viewBox="0 0 96 96" aria-hidden="true">
      <rect x="11" y="11" width="78" height="78" rx="14" fill="#151515" />
      <g className="key-loader-cap">
        <rect x="5" y="5" width="78" height="78" rx="14" fill="#C8102E" stroke="#151515" strokeWidth="5" />
        <path d="M30.5 65.5V22.5h13a14 14 0 0 1 0 28h-13" fill="none" stroke="#F5F5F2" strokeWidth="10.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function LoadingScreen() {
  return (
    <main className="auth-shell">
      <AuthScene />
      <div className="loading-card" role="status" aria-live="polite">
        <KeyLoader />
        <p>Carregando Primor...</p>
        <ScreenSkeleton />
      </div>
    </main>
  );
}

export function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  required = true,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <label>
      {label}
      <span className="password-field auth-input-wrap">
        <LockKeyhole size={18} aria-hidden="true" />
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required={required}
        />
        <button
          className="password-toggle"
          type="button"
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </span>
    </label>
  );
}

export function PanelHeading({
  eyebrow,
  title,
  action,
  icon: Icon = LayoutDashboard,
}: {
  eyebrow?: string;
  title: string;
  action?: React.ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="panel-heading">
      <div className="panel-title">
        <span className="page-icon">
          <Icon size={18} />
        </span>
        <div>
          {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
          <h2>{title}</h2>
        </div>
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Sparkles size={22} aria-hidden="true" />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

export function ErrorNotice({ error }: { error: string }) {
  return error ? (
    <p className="form-error" role="alert">
      {error}
    </p>
  ) : null;
}
