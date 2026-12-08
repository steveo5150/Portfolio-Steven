import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Caveat, MetricTile, Panel } from '../components/ui.tsx';
import { loadEdrRuns, type EdrRunData } from '../lib/csv.ts';
import {
  AXIS_PROPS,
  DIVERGING,
  GRID_PROPS,
  INK,
  LEGEND_STYLE,
  legendLabel,
  LINE_PROPS,
  SERIES,
  TOOLTIP_STYLE,
  axisLabel,
  fmtFixed,
  fmtLabel,
  fmtSci,
  tickFixed,
  tickSci,
} from '../lib/chartTheme.ts';

export default function EdrResultsExplorer() {
  const [data, setData] = useState<EdrRunData | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    loadEdrRuns()
      .then(setData)
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  /** Truth vs estimate for trial 0 of the main run, per density span. */
  const truthVsEst = useMemo(() => {
    if (!data) return [];
    return data.windowed.spans
      .filter((s) => s.orbitIdx === 0)
      .map((s) => ({
        tMin: s.tSec / 60,
        truth: s.truthRhoKgM3,
        est: s.estRhoKgM3,
      }));
  }, [data]);

  /** Signed percent error per span, trial 0 -- a diverging quantity. */
  const spanErrors = useMemo(() => {
    if (!data) return [];
    return data.windowed.spans
      .filter((s) => s.orbitIdx === 0)
      .map((s, i) => ({ span: i + 1, pctErr: s.pctErr }));
  }, [data]);

  /** Per-trial mean error, Gaussian vs pink, from the paired-seed experiment. */
  const paired = useMemo(() => {
    if (!data) return [];
    const byTrial = new Map<number, { trial: number; gaussian?: number; pink?: number }>();
    for (const t of data.comparison.summary.trials) {
      const row = byTrial.get(t.orbitIdx) ?? { trial: t.orbitIdx };
      if (t.noiseModel === 'gaussian') row.gaussian = t.meanPctErr;
      if (t.noiseModel === 'pink') row.pink = t.meanPctErr;
      byTrial.set(t.orbitIdx, row);
    }
    return [...byTrial.values()].sort((a, b) => a.trial - b.trial);
  }, [data]);

  const summary = data?.windowed.summary.header;
  const compSummary = data?.comparison.summary.header;

  if (err) {
    return (
      <Caveat title="Run data failed to load">
        <p className="font-mono text-xs">{err}</p>
      </Caveat>
    );
  }

  if (!data) {
    return (
      <Panel className="flex min-h-48 items-center justify-center">
        <p className="animate-pulse font-mono text-sm text-[var(--colorMutedText)]">loading run data…</p>
      </Panel>
    );
  }

  const noNoisePct = Number(summary?.noNoiseMeanPctErr ?? NaN);
  const noisyPct = Number(summary?.meanPctErr ?? NaN);
  const gaussPct = Number(compSummary?.gaussianMeanPctErr ?? NaN);
  const pinkPct = Number(compSummary?.pinkMeanPctErr ?? NaN);

  return (
    <div className="space-y-5">
      {/* ------------------------------------------------- headline numbers */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile
          label="Inversion accuracy"
          value={`${noNoisePct.toFixed(2)}%`}
          note="no-noise diagnostic, mean over 6 spans"
        />
        <MetricTile
          label="With GNSS noise"
          value={`${noisyPct.toFixed(1)}%`}
          note="10 Monte Carlo trials"
        />
        <MetricTile
          label="Propagation"
          value={`${(Number(summary?.durationSec ?? 0) / 3600).toFixed(0)} h`}
          note={`${summary?.sampleStepSec ?? '?'} s sample step`}
        />
        <MetricTile
          label="Density spans"
          value={String(summary?.noNoiseNSpans ?? '?')}
          note="perigee-to-perigee, per trial"
        />
      </div>

      <Caveat title="Read these two numbers together">
        <p>
          The inversion itself is accurate to about {Math.abs(noNoisePct).toFixed(1)}% when it is
          handed exact truth. Feed it realistically noisy GPS and the error rises to roughly{' '}
          {Math.abs(noisyPct).toFixed(0)}%. That gap is the entire remaining problem: the physics
          and the energy bookkeeping are sound, and essentially all the error is measurement noise
          propagating through the energy differencing. That is a far more useful thing to know than
          a single averaged figure would have been.
        </p>
      </Caveat>

      {/* --------------------------------------------- truth vs estimate */}
      <Panel>
        <h3 className="mb-1 font-semibold text-[var(--colorInk)]">Estimated vs true density</h3>
        <p className="mb-4 text-sm text-[var(--colorMutedText)]">
          One Monte Carlo trial, per density span, over a 6-hour arc. Truth is GMAT&rsquo;s own
          NRLMSISE-00 output; the estimate comes from inverting the drag energy loss. Note the
          vertical scale; these are densities around 10⁻¹² kg/m³, about a quadrillionth of sea
          level.
        </p>
        <div className="screen h-64 w-full p-2">
          <ResponsiveContainer>
            <LineChart data={truthVsEst} margin={{ top: 8, right: 12, bottom: 4, left: 8 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis
                dataKey="tMin"
                {...AXIS_PROPS}
                tickFormatter={tickFixed(0)}
                label={axisLabel('minutes', 'x')}
              />
              <YAxis {...AXIS_PROPS} width={74} tickFormatter={tickSci(1)} />
              <Tooltip
                {...TOOLTIP_STYLE}
                formatter={fmtSci(3, ' kg/m³')}
                labelFormatter={fmtLabel('t = ', 0, ' min')}
              />
              <Legend wrapperStyle={LEGEND_STYLE} formatter={legendLabel} />
              <ReferenceLine y={0} stroke={INK.axis} />
              <Line
                {...LINE_PROPS}
                name="Truth (GMAT NRLMSISE-00)"
                dataKey="truth"
                stroke={SERIES[0]}
                dot={{ r: 4, strokeWidth: 0 }}
                isAnimationActive={false}
              />
              <Line
                {...LINE_PROPS}
                name="EDR estimate"
                dataKey="est"
                stroke={SERIES[1]}
                dot={{ r: 4, strokeWidth: 0 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      {/* ------------------------------------------------- per-span error */}
      <Panel>
        <h3 className="mb-1 font-semibold text-[var(--colorInk)]">Signed error by span</h3>
        <p className="mb-4 text-sm text-[var(--colorMutedText)]">
          Same trial. Bars below the line are under-estimates, above are over-estimates. The error
          is roughly symmetric about zero rather than biased one way, which is what you want to
          see; it says the noise is scattering the estimate, not that the model is systematically
          wrong.
        </p>
        <div className="screen h-56 w-full p-2">
          <ResponsiveContainer>
            <BarChart data={spanErrors} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis
                dataKey="span"
                {...AXIS_PROPS}
                label={axisLabel('density span', 'x')}
              />
              <YAxis {...AXIS_PROPS} width={60} tickFormatter={tickFixed(0, '%')} />
              <Tooltip {...TOOLTIP_STYLE} formatter={fmtFixed(1, '%')} labelFormatter={fmtLabel('span ', 0)} />
              <ReferenceLine y={0} stroke={DIVERGING.midpoint} strokeWidth={2} />
              <Bar dataKey="pctErr" name="percent error" radius={[4, 4, 0, 0]}>
                {spanErrors.map((d, i) => (
                  <Cell
                    key={i}
                    fill={d.pctErr >= 0 ? DIVERGING.positive : DIVERGING.negative}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-3 text-xs text-[var(--colorMutedText)]">
          Blue = under-estimate, red = over-estimate. Colour encodes sign only; the bar length is
          the quantity.
        </p>
      </Panel>

      {/* ---------------------------------------- paired-seed comparison */}
      <Panel>
        <h3 className="mb-1 font-semibold text-[var(--colorInk)]">
          Which noise model you assume changes the answer
        </h3>
        <p className="mb-4 text-sm text-[var(--colorMutedText)]">
          Ten trials, each run <em>twice from the same seed</em>: once with simple isotropic
          Gaussian error, once with the realistic POD model (anisotropic, AR(1)-correlated, pink
          along-track). Because the seed is shared, the difference between the two bars in a pair is
          attributable to noise-model structure rather than luck of the draw. That paired design is
          the whole reason this experiment can say anything at all.
        </p>
        <div className="mb-4 grid grid-cols-2 gap-3">
          <MetricTile
            label="Isotropic Gaussian"
            value={`${gaussPct.toFixed(1)}%`}
            note="mean over 10 trials"
          />
          <MetricTile label="POD / pink" value={`${pinkPct.toFixed(1)}%`} note="mean over 10 trials" />
        </div>
        <div className="screen h-64 w-full p-2">
          <ResponsiveContainer>
            <BarChart data={paired} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="trial" {...AXIS_PROPS} label={axisLabel('trial', 'x')} />
              <YAxis {...AXIS_PROPS} width={60} tickFormatter={tickFixed(0, '%')} />
              <Tooltip {...TOOLTIP_STYLE} formatter={fmtFixed(1, '%')} labelFormatter={fmtLabel('trial ', 0)} />
              <Legend wrapperStyle={LEGEND_STYLE} formatter={legendLabel} />
              <ReferenceLine y={0} stroke={INK.axis} />
              <Bar dataKey="gaussian" name="Isotropic Gaussian" fill={SERIES[1]} radius={[0, 0, 4, 4]} />
              <Bar dataKey="pink" name="POD / pink" fill={SERIES[0]} radius={[0, 0, 4, 4]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <Caveat title="About this data">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            These are committed outputs from a local run of the full GMAT pipeline, not something
            computed in your browser: the truth propagation needs GMAT. The command, the exact
            config and the environment are recorded in{' '}
            <code className="font-mono text-xs">sims/gmat-edr/data/README.md</code>.
          </li>
          <li>
            Every figure here is reproducible: re-running{' '}
            <code className="font-mono text-xs">python3 driver.py --sim all --nOrbits 10</code>{' '}
            against the committed config regenerates these numbers exactly.
          </li>
          <li>
            Getting that guarantee required a fix. The pink-noise component was being drawn from
            numpy&rsquo;s global RNG instead of the seeded generator, so pink runs did not reproduce
            and the paired-seed control above was partly broken. The seeded generator is now
            threaded through.
          </li>
        </ul>
      </Caveat>
    </div>
  );
}
