import { createElement } from 'react';

/**
 * Chart color and mark tokens. Single source of truth for every chart on the
 * site, so the demos read as one system.
 *
 * These are NOT the site's UI accent colors. The UI accent (#4cc9f0 cyan) was
 * validated against the chart surface and failed: it sits at OKLCH L 0.78, well
 * outside the 0.48-0.67 band a dark surface needs, and cyan/green/orange
 * together scored a worst-pair CVD Delta E of 6.5 (deuteranopia) -- inside the
 * 6-8 band that is only legal with secondary encoding.
 *
 * So series colors come from the validated dark-mode categorical palette
 * instead, re-validated against this site's own navy surface (#131b35):
 *
 *   slots 1-3 all-pairs : lightness PASS, chroma PASS,
 *                         CVD worst 9.4 (aqua<->orange, deutan) PASS,
 *                         normal-vision worst 20.9 PASS, contrast PASS
 *   diverging blue/red  : CVD worst 19.2 PASS, normal-vision 29.0 PASS
 *
 * Re-run before changing any value:
 *   node scripts/validate_palette.js "#3987e5,#d95926,#199e70" \
 *        --mode dark --surface "#131b35" --pairs all
 */

/** Chart plotting surface. Matches --color-surface-2 in index.css. */
export const SURFACE = '#131b35';

/**
 * Categorical series colors, assigned in fixed order and never cycled.
 * Three slots is the cap here; a fourth would put yellow beside orange.
 *
 * Typed as a fixed-length tuple so indexing stays `string` rather than
 * `string | undefined` under noUncheckedIndexedAccess.
 */
export const SERIES: readonly [string, string, string] = ['#3987e5', '#d95926', '#199e70'];

/** Diverging pair for signed quantities, with a neutral (not hued) midpoint. */
export const DIVERGING = {
  negative: '#3987e5',
  positive: '#e66767',
  midpoint: '#383835',
} as const;

/**
 * De-emphasis gray for context marks -- the individual Monte Carlo trial
 * traces, where the mean is the point and the trials are backdrop. This is the
 * "emphasis" form: one series in an accent hue, the rest recessive.
 */
export const CONTEXT = '#4a5578';

/** Text and chrome. Text never wears a series color. */
export const INK = {
  primary: '#f1f5f9',
  secondary: '#cbd5e1',
  muted: '#94a3b8',
  grid: '#27325c',
  axis: '#3b4877',
} as const;

/** Shared Recharts props so every chart gets the same recessive chrome. */
export const AXIS_PROPS = {
  stroke: INK.axis,
  tick: { fill: INK.muted, fontSize: 11 },
  tickLine: false,
} as const;

export const GRID_PROPS = {
  stroke: INK.grid,
  strokeDasharray: '2 4',
  vertical: false,
} as const;

export const TOOLTIP_STYLE = {
  contentStyle: {
    background: '#0b1020',
    border: '1px solid #27325c',
    borderRadius: '0.5rem',
    fontSize: '0.8125rem',
    color: INK.primary,
  },
  labelStyle: { color: INK.muted, marginBottom: '0.25rem' },
  itemStyle: { color: INK.secondary },
} as const;

/** 2px lines, >=8px markers -- thin marks, per the mark spec. */
export const LINE_PROPS = {
  strokeWidth: 2,
  dot: false,
  activeDot: { r: 4, strokeWidth: 0 },
} as const;

/** Format a small number in scientific notation for axis ticks and tooltips. */
export const sci = (v: number, digits = 2): string =>
  v === 0 ? '0' : v.toExponential(digits);

export const pct = (v: number, digits = 1): string => `${v.toFixed(digits)}%`;

/*
  Recharts' Formatter types accept `ValueType | undefined`, which does not match
  a `(v: number) => ...` callback under strict settings. These helpers take
  `unknown` -- which every ValueType is assignable to -- and coerce internally,
  so they satisfy the library's signature without an `any` cast and without
  crashing on a missing datum.
*/
const asNumber = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Tooltip value formatter: fixed decimals plus a unit suffix. */
export const fmtFixed =
  (digits: number, unit = '') =>
  (value: unknown, name: unknown): [string, string] => {
    const n = asNumber(value);
    return [n === null ? '-' : `${n.toFixed(digits)}${unit}`, String(name ?? '')];
  };

/** Tooltip value formatter: scientific notation plus a unit suffix. */
export const fmtSci =
  (digits = 2, unit = '') =>
  (value: unknown, name: unknown): [string, string] => {
    const n = asNumber(value);
    return [n === null ? '-' : `${n.toExponential(digits)}${unit}`, String(name ?? '')];
  };

/** Tooltip label formatter, e.g. `t = 42.0 min`. */
export const fmtLabel =
  (prefix: string, digits = 1, unit = '') =>
  (label: unknown): string => {
    const n = asNumber(label);
    return n === null ? prefix : `${prefix}${n.toFixed(digits)}${unit}`;
  };

/** Axis tick formatter: scientific notation. */
export const tickSci =
  (digits = 0) =>
  (value: unknown): string => {
    const n = asNumber(value);
    return n === null ? '' : n.toExponential(digits);
  };

/** Axis tick formatter: fixed decimals plus a unit suffix. */
export const tickFixed =
  (digits: number, unit = '') =>
  (value: unknown): string => {
    const n = asNumber(value);
    return n === null ? '' : `${n.toFixed(digits)}${unit}`;
  };

/** Axis label config, so every chart's axis title looks the same. */
export const axisLabel = (value: string, axis: 'x' | 'y') =>
  axis === 'y'
    ? ({
        value,
        angle: -90,
        position: 'insideLeft',
        style: { fill: INK.muted, fontSize: 11 },
      } as const)
    : ({
        value,
        position: 'insideBottom',
        offset: -2,
        style: { fill: INK.muted, fontSize: 11 },
      } as const);

export const LEGEND_STYLE = { fontSize: 12, color: INK.secondary } as const;

/*
  Recharts paints each legend label in that series' own colour by default. On
  the dark screen the orange slot lands at 4.38:1 against #131b35, just under
  the 4.5:1 floor for small text -- and colour-as-text is the wrong encoding
  anyway: the swatch beside the label already carries identity, so the text
  should wear a text token. Pass this as the Legend's `formatter`.

  This file is .ts, not .tsx, so the element is built with createElement
  rather than JSX.
*/
export const legendLabel = (value: unknown) =>
  createElement('span', { style: { color: INK.secondary } }, String(value ?? ''));
