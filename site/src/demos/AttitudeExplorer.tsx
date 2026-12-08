import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import CubeSatViewer from './CubeSatViewer.tsx';
import { Button, Caveat, MetricTile, Panel, Slider, Toggle } from '../components/ui.tsx';
import { flowInBodyFrame, projectedArea } from '../lib/fmf/geometry.ts';
import { cubeSatProperties, makeCubeSat } from '../lib/fmf/cubesat.ts';
import { ballisticCoefficient, dragAcceleration, mixtureCd } from '../lib/fmf/sentman.ts';
import {
  circularOrbitSpeedMps,
  loadAtmosphere,
  sampleAtmosphere,
  type AtmosphereTable,
} from '../lib/fmf/atmosphere.ts';
import {
  AXIS_PROPS,
  CONTEXT,
  GRID_PROPS,
  LEGEND_STYLE,
  legendLabel,
  LINE_PROPS,
  SERIES,
  TOOLTIP_STYLE,
  axisLabel,
  fmtFixed,
  fmtLabel,
  tickFixed,
} from '../lib/chartTheme.ts';

/** Deterministic PRNG so a given seed always reproduces the same study. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface McPoint {
  i: number;
  mean: number;
  lo: number;
  hi: number;
  band: [number, number];
  trial0: number;
  trial1: number;
  trial2: number;
}

export default function AttitudeExplorer() {
  const [units, setUnits] = useState(3);
  // Panels off by default: a bare bus gives the textbook-sensible opening
  // number (~40% error vs an equal-volume sphere), and toggling panels on makes
  // the jump to ~230% the thing the visitor discovers rather than the thing
  // they are confusingly shown first.
  const [deployables, setDeployables] = useState(false);
  const [pitch, setPitch] = useState(25);
  const [yaw, setYaw] = useState(40);
  const [sideslip, setSideslip] = useState(10);
  const [altitude, setAltitude] = useState(500);
  const [accommodation, setAccommodation] = useState(0.93);

  const [atmos, setAtmos] = useState<AtmosphereTable | null>(null);
  const [atmosError, setAtmosError] = useState<string | null>(null);

  const [mc, setMc] = useState<McPoint[] | null>(null);
  const [mcSummary, setMcSummary] = useState<{ mean: number; sem: number } | null>(null);
  const [mcRunning, setMcRunning] = useState(false);

  useEffect(() => {
    loadAtmosphere()
      .then(setAtmos)
      .catch((e: unknown) => setAtmosError(e instanceof Error ? e.message : String(e)));
  }, []);

  // --- geometry (regenerated only when the body changes) --------------------
  const mesh = useMemo(() => makeCubeSat({ units, deployables }), [units, deployables]);
  const props = useMemo(() => cubeSatProperties({ units, deployables }), [units, deployables]);

  const flow = useMemo(() => flowInBodyFrame(pitch, yaw, sideslip), [pitch, yaw, sideslip]);

  // --- live aerodynamics ----------------------------------------------------
  const live = useMemo(() => {
    const area = projectedArea(mesh, flow);
    const speed = circularOrbitSpeedMps(altitude);
    if (!atmos) return { area, speed, cd: 0, rho: 0, temp: 0, bc: Number.NaN, accel: 0 };

    const s = sampleAtmosphere(atmos, altitude);
    // Wall temperature: 300 K is the value the upstream solver uses as a
    // nominal spacecraft surface temperature.
    const { cd } = mixtureCd(s.densities, speed, s.temperatureK, accommodation, 300);
    return {
      area,
      speed,
      cd,
      rho: s.massDensityKgM3,
      temp: s.temperatureK,
      bc: ballisticCoefficient(props.massKg, cd, area),
      accel: dragAcceleration(s.massDensityKgM3, cd, area, speed, props.massKg),
    };
  }, [mesh, flow, altitude, accommodation, atmos, props.massKg]);

  /** Projected area of the equal-volume sphere -- the Monte Carlo baseline. */
  const sphereArea = props.equivalentSphereAreaM2;

  // --- yaw sweep at the current pitch/sideslip ------------------------------
  const sweep = useMemo(() => {
    const out: { yaw: number; area: number }[] = [];
    for (let y = 0; y <= 360; y += 3) {
      out.push({ yaw: y, area: projectedArea(mesh, flowInBodyFrame(pitch, y, sideslip)) });
    }
    return out;
  }, [mesh, pitch, sideslip]);

  // --- the Monte Carlo study, reproducing MonteCarlo.m ---------------------
  const runMonteCarlo = () => {
    setMcRunning(true);
    // Defer so the button's disabled state paints before the synchronous work.
    setTimeout(() => {
      const TRIALS = 3;
      const ITERS = 150;
      const running: number[][] = [];

      for (let t = 0; t < TRIALS; t++) {
        // Seeded per trial, exactly as the MATLAB version seeds rng(0) once and
        // draws independently across all three rotational axes.
        const rand = mulberry32(1000 + t);
        let totalErr = 0;
        const series: number[] = [];
        for (let i = 0; i < ITERS; i++) {
          const f = flowInBodyFrame(rand() * 360, rand() * 360, rand() * 360);
          const a = projectedArea(mesh, f);
          totalErr += Math.abs(a - sphereArea);
          // Running mean absolute percent error vs the spherical baseline.
          series.push(((totalErr / (i + 1)) / sphereArea) * 100);
        }
        running.push(series);
      }

      const points: McPoint[] = [];
      for (let i = 0; i < ITERS; i++) {
        const vals = running.map((r) => r[i]!);
        const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
        const variance =
          vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / Math.max(1, vals.length - 1);
        const sd = Math.sqrt(variance);
        points.push({
          i: i + 1,
          mean,
          lo: mean - sd,
          hi: mean + sd,
          band: [mean - sd, mean + sd],
          trial0: running[0]![i]!,
          trial1: running[1]![i]!,
          trial2: running[2]![i]!,
        });
      }

      const last = points[points.length - 1]!;
      const finals = running.map((r) => r[ITERS - 1]!);
      const fMean = finals.reduce((a, b) => a + b, 0) / finals.length;
      const fSd = Math.sqrt(
        finals.reduce((acc, v) => acc + (v - fMean) ** 2, 0) / Math.max(1, finals.length - 1),
      );

      setMc(points);
      setMcSummary({ mean: last.mean, sem: fSd / Math.sqrt(finals.length) });
      setMcRunning(false);
    }, 0);
  };

  return (
    <div className="space-y-5">
      {/* --------------------------------------------- viewer + live readouts */}
      <div className="grid gap-5 lg:grid-cols-5">
        <Panel className="lg:col-span-3">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h3 className="font-semibold text-[var(--colorInk)]">Generated body</h3>
            <p className="font-mono text-xs text-[var(--colorMutedText)]">{mesh.triCount} triangles</p>
          </div>
          <div className="screen overflow-hidden p-1">
            <CubeSatViewer mesh={mesh} flow={flow} className="h-72 sm:h-80" />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[var(--colorMutedText)]">
            <span
              aria-hidden="true"
              className="mr-1 inline-block size-3 translate-y-px border border-[var(--colorChromeShade)]"
              style={{ background: SERIES[0] }}
            />
            <span className="font-semibold text-[var(--colorBodyText)]">Blue faces</span>{' '}
            are windward: exactly the triangles the projected-area sum counts.{' '}
            <span className="font-semibold text-[var(--colorBodyText)]">Grey faces</span> are leeward and
            skipped. The arrow is the oncoming flow. Drag to orbit the camera; scroll to zoom.
          </p>
        </Panel>

        <Panel className="lg:col-span-2">
          <h3 className="mb-4 font-semibold text-[var(--colorInk)]">Attitude</h3>
          <div className="space-y-4">
            <Slider label="Pitch" value={pitch} min={0} max={360} unit="°" onChange={setPitch} />
            <Slider label="Yaw" value={yaw} min={0} max={360} unit="°" onChange={setYaw} />
            <Slider
              label="Sideslip"
              value={sideslip}
              min={0}
              max={360}
              unit="°"
              onChange={setSideslip}
            />
            <hr className="border-[var(--colorChromeShade)]" />
            <Slider
              label="Altitude"
              value={altitude}
              min={200}
              max={800}
              step={10}
              unit=" km"
              onChange={setAltitude}
              hint="Sets species densities, temperature and orbital speed."
            />
            <Slider
              label="Accommodation α"
              value={accommodation}
              min={0}
              max={1}
              step={0.01}
              onChange={setAccommodation}
              hint="1 = gas re-emitted at wall temperature; 0 = retains incident energy."
            />
            <hr className="border-[var(--colorChromeShade)]" />
            <Slider
              label="Body size"
              value={units}
              min={1}
              max={6}
              unit="U"
              onChange={(v) => setUnits(Math.round(v))}
            />
            <Toggle
              label="Deployable panels"
              checked={deployables}
              onChange={setDeployables}
              hint="Panels are what make drag strongly attitude-dependent."
            />
          </div>
        </Panel>
      </div>

      {/* ------------------------------------------------------- live metrics */}
      {atmosError ? (
        <Caveat title="Atmosphere data failed to load">
          <p className="font-mono text-xs">{atmosError}</p>
          <p>Geometry still works; the aerodynamic figures below need the species table.</p>
        </Caveat>
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricTile
            label="Projected area"
            value={`${live.area.toFixed(4)} m²`}
            note={`sphere baseline ${sphereArea.toFixed(4)} m²`}
          />
          <MetricTile
            label="Drag coefficient"
            value={atmos ? live.cd.toFixed(3) : '…'}
            note="Sentman, density-weighted over 5 species"
          />
          <MetricTile
            label="Ballistic coeff."
            value={atmos ? `${live.bc.toFixed(1)}` : '…'}
            note="kg/m²: m / (Cd·A)"
          />
          <MetricTile
            label="Drag accel."
            value={atmos ? `${live.accel.toExponential(2)}` : '…'}
            note={`m/s² at ρ = ${live.rho.toExponential(2)} kg/m³`}
          />
        </div>
      )}

      {/* -------------------------------------------------------- yaw sweep */}
      <Panel>
        <h3 className="mb-1 font-semibold text-[var(--colorInk)]">Projected area across a yaw sweep</h3>
        <p className="mb-4 text-sm text-[var(--colorMutedText)]">
          At the current pitch and sideslip. The flat line is the equal-volume sphere, whose
          projected area is the same from every direction, which is exactly why a sphere is the
          convenient baseline, and why a box is not.
        </p>
        <div className="screen h-56 w-full p-2">
          <ResponsiveContainer>
            <ComposedChart data={sweep} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis
                dataKey="yaw"
                {...AXIS_PROPS}
                ticks={[0, 90, 180, 270, 360]}
                tickFormatter={tickFixed(0, '°')}
              />
              <YAxis
                {...AXIS_PROPS}
                width={62}
                tickFormatter={tickFixed(3)}
                label={axisLabel('area (m²)', 'y')}
              />
              <Tooltip
                {...TOOLTIP_STYLE}
                formatter={fmtFixed(5, ' m²')}
                labelFormatter={fmtLabel('yaw ', 0, '°')}
              />
              <Legend wrapperStyle={LEGEND_STYLE} formatter={legendLabel} />
              <Line
                {...LINE_PROPS}
                name="CubeSat"
                dataKey="area"
                stroke={SERIES[0]}
                isAnimationActive={false}
              />
              <Line
                {...LINE_PROPS}
                name="Equal-volume sphere"
                dataKey={() => sphereArea}
                stroke={SERIES[1]}
                strokeDasharray="4 4"
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      {/* ----------------------------------------------------- Monte Carlo */}
      <Panel>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold text-[var(--colorInk)]">
            The actual research question, computed live
          </h3>
          <Button onClick={runMonteCarlo} disabled={mcRunning}>
            {mcRunning ? 'Running…' : mc ? 'Re-run study' : 'Run Monte Carlo study'}
          </Button>
        </div>
        <p className="mb-4 max-w-3xl text-sm leading-relaxed text-[var(--colorMutedText)]">
          How much error do you incur by approximating this CubeSat as a sphere? Three trials of 150
          random attitudes each, drawn independently across all three rotational axes, tracking the
          running mean absolute percent error against the equal-volume sphere. Same methodology as{' '}
          <code className="font-mono text-xs text-[var(--colorBodyText)]">MonteCarlo.m</code>, seeded so it is
          reproducible.
        </p>

        {mc && mcSummary ? (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <MetricTile
                label="Mean error vs sphere"
                value={`${mcSummary.mean.toFixed(1)}%`}
                note="converged running mean"
              />
              <MetricTile
                label="Std. error of mean"
                value={`±${mcSummary.sem.toFixed(2)}%`}
                note="across 3 trials"
              />
              <MetricTile
                label="Configuration"
                value={`${units}U${deployables ? ' + panels' : ''}`}
                note={deployables ? 'panels dominate the variation' : 'bare bus'}
              />
            </div>
            <div className="screen h-64 w-full p-2">
              <ResponsiveContainer>
                <ComposedChart data={mc} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
                  <CartesianGrid {...GRID_PROPS} />
                  <XAxis
                    dataKey="i"
                    {...AXIS_PROPS}
                    label={axisLabel('random attitudes drawn', 'x')}
                  />
                  <YAxis
                    {...AXIS_PROPS}
                    width={52}
                    tickFormatter={tickFixed(0, '%')}
                  />
                  <Tooltip
                    {...TOOLTIP_STYLE}
                    formatter={fmtFixed(2, '%')}
                    labelFormatter={fmtLabel('after ', 0, ' draws')}
                  />
                  <Legend wrapperStyle={LEGEND_STYLE} formatter={legendLabel} />
                  {/* Band first so the mean draws on top of it. */}
                  <Area
                    name="mean ± 1σ"
                    dataKey="band"
                    stroke="none"
                    fill={SERIES[0]}
                    fillOpacity={0.16}
                    isAnimationActive={false}
                  />
                  {/* Individual trials are context, not the point: recessive gray. */}
                  <Line
                    {...LINE_PROPS}
                    name="individual trials"
                    dataKey="trial0"
                    stroke={CONTEXT}
                    strokeWidth={1}
                    isAnimationActive={false}
                  />
                  <Line
                    {...LINE_PROPS}
                    legendType="none"
                    dataKey="trial1"
                    stroke={CONTEXT}
                    strokeWidth={1}
                    isAnimationActive={false}
                  />
                  <Line
                    {...LINE_PROPS}
                    legendType="none"
                    dataKey="trial2"
                    stroke={CONTEXT}
                    strokeWidth={1}
                    isAnimationActive={false}
                  />
                  <Line
                    {...LINE_PROPS}
                    name="mean of trials"
                    dataKey="mean"
                    stroke={SERIES[0]}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : (
          <div className="flex h-48 items-center justify-center border border-dashed border-[var(--colorChromeShade)] bg-white">
            <p className="text-sm text-[var(--colorMutedText)]">
              {mcRunning ? 'Drawing attitudes…' : 'Press run; it takes about a second.'}
            </p>
          </div>
        )}
      </Panel>

      <Caveat title="What this demo is and is not">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            The geometry is generated in your browser to the published CubeSat standard. It is{' '}
            <strong>not</strong> my research team&rsquo;s flight geometry, and no team result data
            is used.
          </li>
          <li>
            The projection and rotation math is my own C++ MEX code ported to TypeScript. The
            drag coefficient uses the published Sentman closed form, implemented independently: the upstream LASP solver is not reproduced here.
          </li>
          <li>
            The port is checked against Cauchy&rsquo;s surface-area theorem, which says the mean
            projected area of any convex body over random orientations is exactly a quarter of its
            surface area. For a bare 1U cube that is 0.0150&nbsp;m²; this code averages
            0.0148&nbsp;m² over 4,000 random attitudes. That agreement is the evidence the
            projection is correct, not just plausible.
          </li>
          <li>
            The generated body is a few dozen triangles because a parametric box needs no more.
            The research meshes it stands in for are around 4,900 triangles each: the algorithm
            is identical, the geometry is simpler.
          </li>
          <li>
            Free-molecular flow assumes no shadowing between surfaces. Exact for a convex body,
            approximate once panels are deployed.
          </li>
          <li>
            Atmospheric data is NRLMSISE-00 at fixed moderate solar conditions (F10.7 = 150,
            Ap = 4, equinox, equatorial noon). Real thermospheric density swings over an order of
            magnitude across a solar cycle.
          </li>
        </ul>
      </Caveat>
    </div>
  );
}
