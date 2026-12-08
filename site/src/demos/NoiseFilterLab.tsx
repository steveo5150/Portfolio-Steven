import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button, Caveat, MetricTile, Panel, Slider, Toggle } from '../components/ui.tsx';
import {
  DEFAULT_PARAMS,
  EdrEngine,
  PHASE_LABEL,
  type EngineInfo,
  type Phase,
  type SimParams,
  type SimResult,
} from '../lib/pyodideClient.ts';
import {
  AXIS_PROPS,
  GRID_PROPS,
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

type ModelKey = 'pod' | 'gaussian';

const MODEL_LABEL: Record<ModelKey, string> = {
  pod: 'POD (anisotropic + AR1 + pink)',
  gaussian: 'Isotropic Gaussian',
};

const MODEL_SHORT: Record<ModelKey, string> = { pod: 'POD', gaussian: 'Gaussian' };

/** POD gets slot 1, Gaussian slot 2: fixed assignment, never reordered. */
const MODEL_COLOR: Record<ModelKey, string> = {
  pod: SERIES[0],
  gaussian: SERIES[1],
};

export default function NoiseFilterLab() {
  const [params, setParams] = useState<SimParams>(DEFAULT_PARAMS);
  const [phase, setPhase] = useState<Phase>('idle');
  const [detail, setDetail] = useState<string>('');
  const [info, setInfo] = useState<EngineInfo | null>(null);
  const [result, setResult] = useState<SimResult | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const engineRef = useRef<EdrEngine | null>(null);

  useEffect(() => {
    const engine = new EdrEngine((p, d) => {
      setPhase(p);
      setDetail(d ?? '');
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const set = <K extends keyof SimParams>(key: K, value: SimParams[K]) =>
    setParams((p) => ({ ...p, [key]: value }));

  const busy =
    phase === 'loading-runtime' ||
    phase === 'loading-packages' ||
    phase === 'loading-engine' ||
    phase === 'starting-engine' ||
    phase === 'running';

  const handleRun = async () => {
    const engine = engineRef.current;
    if (!engine) return;
    setError(null);
    try {
      if (!info) {
        const i = await engine.warmUp();
        setInfo(i);
      }
      setPhase('running');
      const { result: r, elapsedMs } = await engine.run(params);
      setResult(r);
      setElapsed(elapsedMs);
      setPhase('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase('error');
    }
  };

  /** Merge each model's time series onto a shared time axis for one chart. */
  const timeSeries = useMemo(() => {
    if (!result) return [];
    const pod = result.runs.find((r) => r.model === 'pod');
    const gau = result.runs.find((r) => r.model === 'gaussian');
    const ref = pod ?? gau;
    if (!ref) return [];
    return ref.series.map((s, i) => ({
      tMin: s.tMin,
      podRaw: pod?.series[i]?.rawM,
      podFiltered: pod?.series[i]?.filteredM,
      gauRaw: gau?.series[i]?.rawM,
      gauFiltered: gau?.series[i]?.filteredM,
    }));
  }, [result]);

  /** Per-axis RIC RMS, raw vs filtered, for each model. */
  const ricBars = useMemo(() => {
    if (!result) return [];
    const axes = ['Radial', 'Cross-track', 'Along-track'];
    return axes.map((axis, i) => {
      const row: Record<string, string | number> = { axis };
      for (const r of result.runs) {
        row[`${r.model}Raw`] = r.rawRmsRicM[i] ?? 0;
        row[`${r.model}Filtered`] = r.filteredRmsRicM[i] ?? 0;
      }
      return row;
    });
  }, [result]);

  const spectrum = useMemo(() => {
    if (!result) return [];
    const pod = result.runs.find((r) => r.model === 'pod');
    const gau = result.runs.find((r) => r.model === 'gaussian');
    const ref = pod ?? gau;
    if (!ref) return [];
    return ref.spectrum.map((s, i) => ({
      freqHz: s.freqHz,
      pod: pod?.spectrum[i]?.ampM,
      gaussian: gau?.spectrum[i]?.ampM,
    }));
  }, [result]);

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-5">
        {/* ------------------------------------------------------- controls */}
        <Panel className="lg:col-span-2">
          <h3 className="mb-4 font-semibold text-[var(--colorInk)]">Simulation parameters</h3>

          <div className="space-y-4">
            <Slider
              label="Mean altitude"
              value={params.altitudeKm}
              min={200}
              max={1200}
              step={10}
              unit=" km"
              onChange={(v) => set('altitudeKm', v)}
              hint="Semi-major axis altitude; the run starts at perigee."
            />
            <Slider
              label="Inclination"
              value={params.incDeg}
              min={0}
              max={180}
              unit="°"
              onChange={(v) => set('incDeg', v)}
            />
            <Slider
              label="Duration"
              value={params.durationHours}
              min={0.5}
              max={12}
              step={0.5}
              unit=" h"
              onChange={(v) => set('durationHours', v)}
            />
            <Slider
              label="Sample step"
              value={params.stepSec}
              min={10}
              max={300}
              step={10}
              unit=" s"
              onChange={(v) => set('stepSec', v)}
            />

            <hr className="border-[var(--colorChromeShade)]" />
            <p className="font-mono text-xs uppercase tracking-widest text-[var(--colorInk)]">
              POD error model
            </p>
            <Slider
              label="σ radial"
              value={params.sigmaRadialM}
              min={0.01}
              max={2}
              step={0.01}
              unit=" m"
              onChange={(v) => set('sigmaRadialM', v)}
            />
            <Slider
              label="σ cross-track"
              value={params.sigmaCrossM}
              min={0.01}
              max={2}
              step={0.01}
              unit=" m"
              onChange={(v) => set('sigmaCrossM', v)}
            />
            <Slider
              label="σ along-track"
              value={params.sigmaAlongM}
              min={0.01}
              max={2}
              step={0.01}
              unit=" m"
              onChange={(v) => set('sigmaAlongM', v)}
            />
            <Slider
              label="AR(1) decay time"
              value={params.decayTimeSec}
              min={1}
              max={3000}
              step={10}
              unit=" s"
              onChange={(v) => set('decayTimeSec', v)}
              hint="How long an error stays correlated with itself."
            />
            <Toggle
              label="Anisotropic"
              checked={params.anisotropic}
              onChange={(v) => set('anisotropic', v)}
            />
            <Toggle
              label="Pink (1/f) along-track"
              checked={params.pinkNoise}
              onChange={(v) => set('pinkNoise', v)}
            />
            <Toggle
              label="AR(1) correlation"
              checked={params.ar1}
              onChange={(v) => set('ar1', v)}
            />

            <hr className="border-[var(--colorChromeShade)]" />
            <p className="font-mono text-xs uppercase tracking-widest text-[var(--colorInk)]">
              Filter tuning
            </p>
            <Slider
              label="Process accel. σ (×10⁻⁵)"
              value={params.processAccelSigma * 1e5}
              min={0.01}
              max={100}
              step={0.01}
              onChange={(v) => set('processAccelSigma', v / 1e5)}
              hint="Lower = the filter trusts its own dynamics more and smooths harder."
            />
            <Slider
              label="Gaussian σ (comparison)"
              value={params.gaussianSigmaM}
              min={0.01}
              max={5}
              step={0.01}
              unit=" m"
              onChange={(v) => set('gaussianSigmaM', v)}
            />
            <Slider
              label="Seed"
              value={params.seed}
              min={0}
              max={200}
              onChange={(v) => set('seed', Math.round(v))}
              hint="Runs are bit-reproducible for a given seed."
            />
          </div>

          <div className="mt-6 flex flex-col gap-2">
            <Button onClick={handleRun} disabled={busy}>
              {busy ? PHASE_LABEL[phase] : result ? 'Run again' : 'Run simulation'}
            </Button>
            {!info && !busy && !result && (
              <p className="text-xs leading-snug text-[var(--colorMutedText)]">
                First run downloads a Python runtime and NumPy (about 25 MB, then browser-cached).
                Expect 15–25 s once, then well under a second per run.
              </p>
            )}
            {busy && (
              <p className="animate-pulse font-mono text-xs text-[var(--colorRoyal)]">
                {PHASE_LABEL[phase]} {detail && `· ${detail}`}
              </p>
            )}
            {info && (
              <p className="font-mono text-xs text-[var(--colorMutedText)]">
                Python {info.pythonVersion} · NumPy {info.numpyVersion}
                {info.colorednoise ? '' : ' · colorednoise unavailable'}
                {elapsed != null && ` · ${(elapsed / 1000).toFixed(2)}s`}
              </p>
            )}
            <Button
              variant="ghost"
              onClick={() => setParams(DEFAULT_PARAMS)}
              disabled={busy}
            >
              Reset to defaults
            </Button>
          </div>
        </Panel>

        {/* -------------------------------------------------------- results */}
        <div className="space-y-5 lg:col-span-3">
          {error && (
            <Caveat title="The run failed">
              <p className="font-mono text-xs">{error}</p>
              <p>
                If this is a network error, the Pyodide CDN may be blocked. The write-up below does
                not depend on the demo.
              </p>
            </Caveat>
          )}

          {!result && !error && (
            <Panel className="flex min-h-80 items-center justify-center">
              <div className="max-w-md text-center">
                <p className="text-3xl" aria-hidden="true">
                  📡
                </p>
                <p className="mt-3 font-semibold text-[var(--colorBodyText)]">
                  This runs the project&rsquo;s real Python
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[var(--colorMutedText)]">
                  Not a reimplementation: the actual{' '}
                  <code className="font-mono text-xs text-[var(--colorBodyText)]">gnssMeasurement.py</code> and{' '}
                  <code className="font-mono text-xs text-[var(--colorBodyText)]">noiseFilter.py</code> from the
                  repository, executed under WebAssembly. Press run.
                </p>
              </div>
            </Panel>
          )}

          {result && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <MetricTile
                  label="Samples"
                  value={String(result.setup.samples)}
                  note={`${result.setup.durationHours.toFixed(1)} h @ ${result.setup.stepSec}s`}
                />
                <MetricTile
                  label="Perigee altitude"
                  value={`${result.setup.startAltitudeKm.toFixed(0)} km`}
                  note="run starts here"
                />
                <MetricTile
                  label="J2 (from JGM3 C20)"
                  value={result.setup.j2.toExponential(4)}
                  note="derived, not hardcoded"
                />
                <MetricTile
                  label="Runtime"
                  value={elapsed != null ? `${(elapsed / 1000).toFixed(2)} s` : '-'}
                  note="in-browser, per run"
                />
              </div>

              {/* --------------------------------- raw vs filtered over time */}
              <Panel>
                <h3 className="mb-1 font-semibold text-[var(--colorInk)]">Position error over time</h3>
                <p className="mb-4 text-sm text-[var(--colorMutedText)]">
                  Magnitude of the position error against truth, before and after the Kalman
                  filter. Solid is raw measurement, dashed is filtered.
                </p>
                <div className="screen h-64 w-full p-2">
                  <ResponsiveContainer>
                    <LineChart data={timeSeries} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
                      <CartesianGrid {...GRID_PROPS} />
                      <XAxis
                        dataKey="tMin"
                        {...AXIS_PROPS}
                        tickFormatter={tickFixed(0)}
                        label={axisLabel('minutes', 'x')}
                      />
                      <YAxis
                        {...AXIS_PROPS}
                        width={52}
                        label={axisLabel('error (m)', 'y')}
                      />
                      <Tooltip
                        {...TOOLTIP_STYLE}
                        formatter={fmtFixed(3, ' m')}
                        labelFormatter={fmtLabel('t = ', 1, ' min')}
                      />
                      <Legend wrapperStyle={LEGEND_STYLE} formatter={legendLabel} />
                      {result.runs.some((r) => r.model === 'pod') && (
                        <>
                          <Line
                            {...LINE_PROPS}
                            name="POD raw"
                            dataKey="podRaw"
                            stroke={MODEL_COLOR.pod}
                            isAnimationActive={false}
                          />
                          <Line
                            {...LINE_PROPS}
                            name="POD filtered"
                            dataKey="podFiltered"
                            stroke={MODEL_COLOR.pod}
                            strokeDasharray="4 3"
                            isAnimationActive={false}
                          />
                        </>
                      )}
                      {result.runs.some((r) => r.model === 'gaussian') && (
                        <>
                          <Line
                            {...LINE_PROPS}
                            name="Gaussian raw"
                            dataKey="gauRaw"
                            stroke={MODEL_COLOR.gaussian}
                            isAnimationActive={false}
                          />
                          <Line
                            {...LINE_PROPS}
                            name="Gaussian filtered"
                            dataKey="gauFiltered"
                            stroke={MODEL_COLOR.gaussian}
                            strokeDasharray="4 3"
                            isAnimationActive={false}
                          />
                        </>
                      )}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Panel>

              {/* ----------------------------------------- the headline finding */}
              <div className="grid gap-3 sm:grid-cols-2">
                {result.runs.map((r) => (
                  <Panel key={r.model}>
                    <p
                      className="mb-2 text-sm font-semibold"
                      style={{ color: MODEL_COLOR[r.model] }}
                    >
                      {MODEL_LABEL[r.model]}
                    </p>
                    <dl className="space-y-1 text-sm">
                      <div className="flex justify-between gap-3">
                        <dt className="text-[var(--colorMutedText)]">Raw RMS</dt>
                        <dd className="font-mono text-[var(--colorBodyText)]">{r.rawRmsM.toFixed(3)} m</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-[var(--colorMutedText)]">Filtered RMS</dt>
                        <dd className="font-mono text-[var(--colorBodyText)]">{r.filteredRmsM.toFixed(3)} m</dd>
                      </div>
                      <div className="flex justify-between gap-3 border-t border-[var(--colorChromeShade)] pt-1">
                        <dt className="text-[var(--colorBodyText)]">Improvement</dt>
                        <dd className="font-mono font-semibold text-[var(--colorInk)]">
                          {r.improvement == null ? '-' : `${r.improvement.toFixed(2)}×`}
                        </dd>
                      </div>
                    </dl>
                  </Panel>
                ))}
              </div>

              {result.runs.length === 2 && (
                <Caveat title="The result worth staring at">
                  <p>
                    The filter earns its keep against <strong>white</strong> noise and does almost
                    nothing against <strong>realistic</strong> noise. Tighten the process-noise
                    slider and the Gaussian improvement climbs past 3×, while the POD case barely
                    budges off 1.00×.
                  </p>
                  <p>
                    That is not a bug. This extended Kalman filter assumes measurement errors are
                    uncorrelated in time, and the POD model&rsquo;s along-track channel is the
                    opposite of that: AR(1)-correlated with a 700 s decay time and pink 1/f
                    shaping. Correlated error is indistinguishable from real spacecraft motion to a
                    filter built on a whiteness assumption, so it gets tracked rather than rejected.
                    Fixing it needs filter states that model the error process itself, which is the
                    next piece of work on this project.
                  </p>
                </Caveat>
              )}

              {/* --------------------------------------------- per-axis RMS */}
              <Panel>
                <h3 className="mb-1 font-semibold text-[var(--colorInk)]">Error by RIC axis</h3>
                <p className="mb-4 text-sm text-[var(--colorMutedText)]">
                  Decomposed into each sample&rsquo;s own radial / cross-track / along-track frame: the same frame the noise was injected in. The along-track asymmetry is the whole
                  point of modelling POD error anisotropically.
                </p>
                <div className="screen h-60 w-full p-2">
                  <ResponsiveContainer>
                    <BarChart data={ricBars} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
                      <CartesianGrid {...GRID_PROPS} />
                      <XAxis dataKey="axis" {...AXIS_PROPS} />
                      <YAxis
                        {...AXIS_PROPS}
                        width={52}
                        label={axisLabel('RMS (m)', 'y')}
                      />
                      <Tooltip
                        {...TOOLTIP_STYLE}
                        formatter={fmtFixed(3, ' m')}
                      />
                      <Legend wrapperStyle={LEGEND_STYLE} formatter={legendLabel} />
                      {result.runs.map((r) => (
                        <Bar
                          key={`${r.model}-raw`}
                          name={`${MODEL_SHORT[r.model]} raw`}
                          dataKey={`${r.model}Raw`}
                          fill={MODEL_COLOR[r.model]}
                          radius={[4, 4, 0, 0]}
                        />
                      ))}
                      {result.runs.map((r) => (
                        <Bar
                          key={`${r.model}-filt`}
                          name={`${MODEL_SHORT[r.model]} filtered`}
                          dataKey={`${r.model}Filtered`}
                          fill={MODEL_COLOR[r.model]}
                          fillOpacity={0.4}
                          radius={[4, 4, 0, 0]}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Panel>

              {/* -------------------------------------------------- spectrum */}
              {spectrum.length > 0 && (
                <Panel>
                  <h3 className="mb-1 font-semibold text-[var(--colorInk)]">
                    Along-track error spectrum
                  </h3>
                  <p className="mb-4 text-sm text-[var(--colorMutedText)]">
                    Log-log amplitude spectrum. This is the view where the two noise models stop
                    looking alike: white noise is flat, pink noise slopes down as 1/f, putting most
                    of its power at the low frequencies an orbit-scale energy measurement cares
                    about most.
                  </p>
                  <div className="screen h-56 w-full p-2">
                    <ResponsiveContainer>
                      <LineChart data={spectrum} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
                        <CartesianGrid {...GRID_PROPS} />
                        <XAxis
                          dataKey="freqHz"
                          scale="log"
                          domain={['dataMin', 'dataMax']}
                          type="number"
                          {...AXIS_PROPS}
                          tickFormatter={tickSci(0)}
                          label={axisLabel('frequency (Hz)', 'x')}
                        />
                        <YAxis
                          scale="log"
                          domain={['auto', 'auto']}
                          {...AXIS_PROPS}
                          width={62}
                          tickFormatter={tickSci(0)}
                        />
                        <Tooltip
                          {...TOOLTIP_STYLE}
                          formatter={fmtSci(2, ' m')}
                          labelFormatter={(label: unknown) =>
                            `${Number(label).toExponential(2)} Hz`
                          }
                        />
                        <Legend wrapperStyle={LEGEND_STYLE} formatter={legendLabel} />
                        {result.runs.some((r) => r.model === 'pod') && (
                          <Line
                            {...LINE_PROPS}
                            name="POD (pink)"
                            dataKey="pod"
                            stroke={MODEL_COLOR.pod}
                            isAnimationActive={false}
                          />
                        )}
                        {result.runs.some((r) => r.model === 'gaussian') && (
                          <Line
                            {...LINE_PROPS}
                            name="Gaussian (white)"
                            dataKey="gaussian"
                            stroke={MODEL_COLOR.gaussian}
                            isAnimationActive={false}
                          />
                        )}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </Panel>
              )}
            </>
          )}
        </div>
      </div>

      <Caveat title="What this demo does and does not measure">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Truth is propagated with the <em>same</em> point-mass + J2 dynamics the filter assumes,
            so this isolates noise rejection. It deliberately does not test the filter against
            dynamics mismodelling, which is a separate (and harder) question.
          </li>
          <li>
            The full pipeline: 20×20 JGM3 gravity, NRLMSISE-00 drag, and the energy-dissipation
            density inversion: needs GMAT, a 13&nbsp;MB native extension backed by about
            665&nbsp;MB of ephemerides. That cannot run in WebAssembly, so it is not here.
          </li>
          <li>
            A ~20-line shim supplies the three constants (μ, Earth radius, J2) that{' '}
            <code className="font-mono text-xs">noiseFilter.py</code> would otherwise read from
            GMAT. Everything else is the repository&rsquo;s code, byte for byte.
          </li>
          <li>
            The pink along-track noise component of the error model was contributed by a
            teammate. The rest of the simulation is mine.
          </li>
        </ul>
      </Caveat>
    </div>
  );
}
