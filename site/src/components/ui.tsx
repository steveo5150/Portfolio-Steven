import type { ReactNode } from 'react';

export function Panel({
  children,
  className = '',
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'article' | 'aside';
}) {
  return (
    <Tag
      className={`rounded-xl border border-line/80 bg-surface/70 p-5 shadow-lg shadow-black/20 sm:p-6 ${className}`}
    >
      {children}
    </Tag>
  );
}

export function Badge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full border border-line bg-surface-2/80 px-2.5 py-1 font-mono text-xs text-slate-300">
      {children}
    </span>
  );
}

export function SectionHeading({
  children,
  kicker,
  id,
}: {
  children: ReactNode;
  kicker?: string;
  id?: string;
}) {
  return (
    <div className="mb-5">
      {kicker && (
        <p className="mb-1.5 font-mono text-xs uppercase tracking-widest text-accent-dim">
          {kicker}
        </p>
      )}
      <h2 id={id} className="text-pretty text-2xl font-semibold tracking-tight text-white sm:text-3xl">
        {children}
      </h2>
    </div>
  );
}

/** A single headline number. Label above, value large, optional footnote. */
export function MetricTile({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className="rounded-lg border border-line/70 bg-surface-2/50 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-1 font-mono text-xl font-semibold text-white sm:text-2xl">{value}</p>
      {note && <p className="mt-1 text-xs leading-snug text-slate-400">{note}</p>}
    </div>
  );
}

/**
 * A plainly-worded caveat box. Used for "what this demo does not do" and for
 * each project's limitations. These exist because a reviewer trusts a project
 * more when it is honest about its edges, not less.
 */
export function Caveat({
  title = 'Worth knowing',
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-warm/30 bg-warm/5 p-4">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-warm">
        <span aria-hidden="true">⚠</span>
        {title}
      </p>
      <div className="space-y-1.5 text-sm leading-relaxed text-slate-300">{children}</div>
    </div>
  );
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent"
    >
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** Labelled numeric slider used throughout the demos. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
  hint,
  disabled = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
  hint?: string;
  disabled?: boolean;
}) {
  const id = `slider-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
  return (
    <div className={disabled ? 'opacity-50' : undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-slate-200">
          {label}
        </label>
        <span className="font-mono text-sm text-accent">
          {Number.isInteger(step) ? value : value.toFixed(step < 0.01 ? 3 : 2)}
          {unit && <span className="ml-0.5 text-slate-400">{unit}</span>}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
      />
      {hint && <p className="-mt-1 text-xs leading-snug text-slate-500">{hint}</p>}
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
}) {
  const id = `toggle-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
  return (
    <div>
      <div className="flex items-center gap-2.5">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.currentTarget.checked)}
          className="size-4 rounded border-line bg-surface-2 accent-accent"
        />
        <label htmlFor={id} className="text-sm font-medium text-slate-200">
          {label}
        </label>
      </div>
      {hint && <p className="mt-0.5 pl-7 text-xs leading-snug text-slate-500">{hint}</p>}
    </div>
  );
}

export function Button({
  children,
  onClick,
  disabled = false,
  variant = 'primary',
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'ghost';
  type?: 'button' | 'submit';
}) {
  const styles =
    variant === 'primary'
      ? 'bg-accent text-ink hover:bg-white disabled:bg-surface-3 disabled:text-slate-500'
      : 'border border-line bg-surface-2/60 text-slate-200 hover:bg-surface-3 disabled:text-slate-500';
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${styles}`}
    >
      {children}
    </button>
  );
}
