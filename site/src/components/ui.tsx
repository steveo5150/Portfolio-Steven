import type { ReactNode } from 'react';

/*
  Shared primitives, styled as desktop windows per the retroPortfolio.css
  style guide (not tracked here; see src/index.css for the ported tokens).

  Everything on the site routes through these, so the window chrome is defined
  once here rather than repeated across pages. Structure is unchanged from the
  previous theme: same props, same nesting, same call sites.
*/

/** Decorative minimise / maximise / close squares. Never announced. */
function TitleControls() {
  return (
    <span className="titleControls" aria-hidden="true">
      <span className="titleControl">_</span>
      <span className="titleControl">□</span>
      <span className="titleControl">×</span>
    </span>
  );
}

/**
 * A window. With `title` it gets a title bar; `sunken` puts the body on the
 * white reading surface, which is the default for prose.
 */
export function Panel({
  children,
  className = '',
  title,
  sunken = true,
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  title?: string;
  sunken?: boolean;
  as?: 'div' | 'section' | 'article' | 'aside';
}) {
  return (
    <Tag className={`retroWindow ${className}`}>
      {title && (
        <div className="titleBar">
          <span className="titleBarText">{title}</span>
          <TitleControls />
        </div>
      )}
      <div className={`${sunken ? 'sunken' : ''} ${title ? 'mt-[3px]' : ''} p-4 sm:p-5`}>
        {children}
      </div>
    </Tag>
  );
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="tag">{children}</span>;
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
        <p className="mb-1 text-sm font-bold uppercase tracking-widest text-[var(--colorInk)]">
          {kicker}
        </p>
      )}
      <h2 id={id} className="sectionHeading text-pretty text-2xl sm:text-3xl">
        {children}
      </h2>
    </div>
  );
}

/** A single headline number, shown as a small sunken readout. */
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
    <div className="retroWindow">
      <div className="sunken p-3">
        <p className="text-xs font-bold uppercase tracking-wide text-[var(--colorMutedText)]">
          {label}
        </p>
        <p className="termFont mt-1 text-xl font-bold text-[var(--colorInk)] sm:text-2xl">
          {value}
        </p>
        {note && (
          <p className="mt-1 text-xs leading-snug text-[var(--colorMutedText)]">{note}</p>
        )}
      </div>
    </div>
  );
}

/**
 * A plainly-worded caveat, shown as a system dialog. These exist because a
 * reviewer trusts a project more when it is honest about its edges.
 */
export function Caveat({
  title = 'Worth knowing',
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className="retroWindow">
      <div className="titleBar">
        <span className="titleBarText">{title}</span>
        <TitleControls />
      </div>
      <div className="sunken mt-[3px] flex gap-3 p-4">
        <span aria-hidden="true" className="shrink-0 text-2xl leading-none">
          ⚠
        </span>
        <div className="space-y-2 text-sm leading-relaxed text-[var(--colorBodyText)]">
          {children}
        </div>
      </div>
    </div>
  );
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-bold text-[var(--colorRoyal)] underline underline-offset-2 hover:text-[var(--colorPlum)]"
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
        <label htmlFor={id} className="text-sm font-bold text-[var(--colorBodyText)]">
          {label}
        </label>
        <span className="termFont text-sm font-bold text-[var(--colorRoyal)]">
          {Number.isInteger(step) ? value : value.toFixed(step < 0.01 ? 3 : 2)}
          {unit && <span className="ml-0.5 text-[var(--colorMutedText)]">{unit}</span>}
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
      {hint && (
        <p className="-mt-1 text-xs leading-snug text-[var(--colorMutedText)]">{hint}</p>
      )}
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
          className="size-4"
        />
        <label htmlFor={id} className="text-sm font-bold text-[var(--colorBodyText)]">
          {label}
        </label>
      </div>
      {hint && (
        <p className="mt-0.5 pl-7 text-xs leading-snug text-[var(--colorMutedText)]">{hint}</p>
      )}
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
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="retroButton"
      data-variant={variant}
    >
      {children}
    </button>
  );
}
