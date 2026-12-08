/**
 * Minimal CSV reader for the committed simulation output.
 *
 * Deliberately not a general CSV parser: these files are produced by
 * driver.py's own csv writer, contain no quoting, no embedded commas and no
 * escapes, so a split on ',' is correct and a dependency would be overkill.
 *
 * Everything read here is treated as DATA. No field is ever interpreted as
 * markup or code -- values go through Number() or stay strings rendered by
 * React, which escapes them.
 */

export interface SpanRow {
  orbitIdx: number;
  noiseModel: string;
  tSec: number;
  truthRhoKgM3: number;
  estRhoKgM3: number;
  absErrKgM3: number;
  pctErr: number;
}

export interface TrialRow {
  orbitIdx: number;
  noiseModel: string;
  meanAbsErrKgM3: number;
  meanPctErr: number;
}

export interface SummaryFile {
  /** The key/value header block above the blank line. */
  header: Record<string, string>;
  /** The per-trial table below it. */
  trials: TrialRow[];
}

const num = (v: string | undefined): number => {
  const n = Number((v ?? '').trim());
  return Number.isFinite(n) ? n : Number.NaN;
};

function splitLines(text: string): string[] {
  return text.replace(/\r\n/g, '\n').split('\n');
}

/** Parse a `*_timeseries.csv`: a single header row then one row per span. */
export function parseTimeseries(text: string): SpanRow[] {
  const lines = splitLines(text).filter((l) => l.trim().length > 0);
  const head = (lines[0] ?? '').split(',').map((h) => h.trim());
  const col = (name: string) => head.indexOf(name);

  const iOrbit = col('orbitIdx');
  const iModel = col('noiseModel'); // -1 in windowedDensity, present in the comparison
  const iT = col('tSec');
  const iTruth = col('truthRhoKgM3');
  const iEst = col('estRhoKgM3');
  const iAbs = col('absErrKgM3');
  const iPct = col('pctErr');

  const out: SpanRow[] = [];
  for (let r = 1; r < lines.length; r++) {
    const f = lines[r]!.split(',');
    out.push({
      orbitIdx: num(f[iOrbit]),
      noiseModel: iModel >= 0 ? (f[iModel] ?? '').trim() : '',
      tSec: num(f[iT]),
      truthRhoKgM3: num(f[iTruth]),
      estRhoKgM3: num(f[iEst]),
      absErrKgM3: num(f[iAbs]),
      pctErr: num(f[iPct]),
    });
  }
  return out;
}

/**
 * Parse a `*_summary.csv`: a key/value block, a blank line, then a table.
 * driver.py writes it that way, so the blank line is the delimiter.
 */
export function parseSummary(text: string): SummaryFile {
  const lines = splitLines(text);
  const header: Record<string, string> = {};
  let i = 0;

  for (; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.trim().length === 0) break;
    const comma = line.indexOf(',');
    if (comma < 0) continue;
    header[line.slice(0, comma).trim()] = line.slice(comma + 1).trim();
  }

  // Skip blank lines to reach the table header.
  while (i < lines.length && lines[i]!.trim().length === 0) i++;

  const trials: TrialRow[] = [];
  const head = (lines[i] ?? '').split(',').map((h) => h.trim());
  const iOrbit = head.indexOf('orbitIdx');
  const iModel = head.indexOf('noiseModel');
  const iAbs = head.indexOf('meanAbsErrKgM3');
  const iPct = head.indexOf('meanPctErr');

  for (let r = i + 1; r < lines.length; r++) {
    const line = lines[r]!;
    if (line.trim().length === 0) continue;
    const f = line.split(',');
    trials.push({
      orbitIdx: num(f[iOrbit]),
      noiseModel: iModel >= 0 ? (f[iModel] ?? '').trim() : '',
      meanAbsErrKgM3: num(f[iAbs]),
      meanPctErr: num(f[iPct]),
    });
  }

  return { header, trials };
}

const cache = new Map<string, Promise<string>>();

/** Fetch a text asset from public/, memoised. */
export function fetchText(path: string): Promise<string> {
  let p = cache.get(path);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}${path}`).then((r) => {
      if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
      return r.text();
    });
    cache.set(path, p);
  }
  return p;
}

export interface EdrRunData {
  windowed: { spans: SpanRow[]; summary: SummaryFile };
  comparison: { spans: SpanRow[]; summary: SummaryFile };
}

export async function loadEdrRuns(): Promise<EdrRunData> {
  const dir = 'data/edr-runs/';
  const [wT, wS, cT, cS] = await Promise.all([
    fetchText(`${dir}windowedDensity_timeseries.csv`),
    fetchText(`${dir}windowedDensity_summary.csv`),
    fetchText(`${dir}noiseModelComparison_timeseries.csv`),
    fetchText(`${dir}noiseModelComparison_summary.csv`),
  ]);
  return {
    windowed: { spans: parseTimeseries(wT), summary: parseSummary(wS) },
    comparison: { spans: parseTimeseries(cT), summary: parseSummary(cS) },
  };
}
