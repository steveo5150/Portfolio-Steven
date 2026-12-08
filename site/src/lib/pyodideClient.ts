/**
 * Typed main-thread bridge to public/pyodide-worker.js.
 *
 * Two jobs:
 *   1. Lazy start. The worker is not created until the first run() call, so a
 *      visitor who never presses the button never downloads ~25 MB of Pyodide.
 *   2. Input clamping. Every numeric field is range-checked here BEFORE it is
 *      posted. bridge.py clamps again on the Python side -- this layer is for
 *      UI correctness, that one is the actual security boundary, since a
 *      hand-crafted postMessage would bypass this entirely.
 */

export interface SimParams {
  altitudeKm: number;
  ecc: number;
  incDeg: number;
  durationHours: number;
  stepSec: number;
  sigmaRadialM: number;
  sigmaCrossM: number;
  sigmaAlongM: number;
  decayTimeSec: number;
  gaussianSigmaM: number;
  velocitySigmaMps: number;
  processAccelSigma: number;
  seed: number;
  anisotropic: boolean;
  pinkNoise: boolean;
  ar1: boolean;
  alongTrackBias: boolean;
  model: 'pod' | 'gaussian' | 'both';
}

/** Mirrors _LIMITS in bridge.py. Keep the two in step. */
export const LIMITS: Record<string, { min: number; max: number; default: number }> = {
  altitudeKm: { min: 200, max: 1200, default: 500 },
  ecc: { min: 0, max: 0.02, default: 0.001 },
  incDeg: { min: 0, max: 180, default: 51.6 },
  durationHours: { min: 0.5, max: 12, default: 3 },
  stepSec: { min: 10, max: 300, default: 60 },
  sigmaRadialM: { min: 0.01, max: 10, default: 0.1 },
  sigmaCrossM: { min: 0.01, max: 10, default: 0.2 },
  sigmaAlongM: { min: 0.01, max: 10, default: 0.4 },
  decayTimeSec: { min: 1, max: 5000, default: 700 },
  gaussianSigmaM: { min: 0.01, max: 20, default: 1.2 },
  velocitySigmaMps: { min: 0.001, max: 1, default: 0.03 },
  processAccelSigma: { min: 1e-7, max: 1e-2, default: 3.0e-4 },
  seed: { min: 0, max: 1e6, default: 42 },
};

export const DEFAULT_PARAMS: SimParams = {
  altitudeKm: 500,
  ecc: 0.001,
  incDeg: 51.6,
  durationHours: 3,
  stepSec: 60,
  sigmaRadialM: 0.1,
  sigmaCrossM: 0.2,
  sigmaAlongM: 0.4,
  decayTimeSec: 700,
  gaussianSigmaM: 1.2,
  velocitySigmaMps: 0.03,
  processAccelSigma: 3.0e-4,
  seed: 42,
  anisotropic: true,
  pinkNoise: true,
  ar1: true,
  alongTrackBias: false,
  model: 'both',
};

export interface RunResult {
  model: 'pod' | 'gaussian';
  assumedSigmaM: number;
  rawRmsM: number;
  filteredRmsM: number;
  improvement: number | null;
  rawRmsRicM: [number, number, number];
  filteredRmsRicM: [number, number, number];
  series: { tMin: number; rawM: number; filteredM: number }[];
  spectrum: { freqHz: number; ampM: number }[];
}

export interface SimResult {
  ok: boolean;
  setup: {
    samples: number;
    durationHours: number;
    stepSec: number;
    startAltitudeKm: number;
    muM3S2: number;
    j2: number;
    reM: number;
  };
  runs: RunResult[];
}

export type Phase =
  | 'idle'
  | 'loading-runtime'
  | 'loading-packages'
  | 'loading-engine'
  | 'starting-engine'
  | 'ready'
  | 'running'
  | 'error';

export interface EngineInfo {
  pythonVersion: string;
  numpyVersion: string;
  colorednoise: boolean;
}

/** Clamp and coerce every field. Never trust the caller, including our own UI. */
export function sanitize(p: SimParams): SimParams {
  const num = (key: keyof typeof LIMITS, v: number): number => {
    const lim = LIMITS[key]!;
    if (!Number.isFinite(v)) return lim.default;
    return Math.min(lim.max, Math.max(lim.min, v));
  };

  return {
    altitudeKm: num('altitudeKm', p.altitudeKm),
    ecc: num('ecc', p.ecc),
    incDeg: num('incDeg', p.incDeg),
    durationHours: num('durationHours', p.durationHours),
    stepSec: num('stepSec', p.stepSec),
    sigmaRadialM: num('sigmaRadialM', p.sigmaRadialM),
    sigmaCrossM: num('sigmaCrossM', p.sigmaCrossM),
    sigmaAlongM: num('sigmaAlongM', p.sigmaAlongM),
    decayTimeSec: num('decayTimeSec', p.decayTimeSec),
    gaussianSigmaM: num('gaussianSigmaM', p.gaussianSigmaM),
    velocitySigmaMps: num('velocitySigmaMps', p.velocitySigmaMps),
    processAccelSigma: num('processAccelSigma', p.processAccelSigma),
    seed: Math.round(num('seed', p.seed)),
    anisotropic: Boolean(p.anisotropic),
    pinkNoise: Boolean(p.pinkNoise),
    ar1: Boolean(p.ar1),
    alongTrackBias: Boolean(p.alongTrackBias),
    model: p.model === 'pod' || p.model === 'gaussian' ? p.model : 'both',
  };
}

type StatusCb = (phase: Phase, detail?: string) => void;

export class EdrEngine {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (r: { result: SimResult; elapsedMs: number }) => void; reject: (e: Error) => void }
  >();
  private readyWaiters: { resolve: (i: EngineInfo) => void; reject: (e: Error) => void }[] = [];
  private info: EngineInfo | null = null;
  private onStatus: StatusCb;

  constructor(onStatus: StatusCb) {
    this.onStatus = onStatus;
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    const url = `${import.meta.env.BASE_URL}pyodide-worker.js`;
    const w = new Worker(url, { type: 'module' });

    w.onmessage = (ev: MessageEvent) => {
      const m = ev.data ?? {};
      switch (m.type) {
        case 'status':
          this.onStatus(m.phase as Phase, m.detail);
          break;
        case 'ready':
          this.info = {
            pythonVersion: m.pythonVersion,
            numpyVersion: m.numpyVersion,
            colorednoise: m.colorednoise,
          };
          this.onStatus('ready');
          this.readyWaiters.forEach((x) => x.resolve(this.info!));
          this.readyWaiters = [];
          break;
        case 'result': {
          const p = this.pending.get(m.id);
          this.pending.delete(m.id);
          p?.resolve({ result: m.payload as SimResult, elapsedMs: m.elapsedMs });
          break;
        }
        case 'error': {
          const err = new Error(m.message ?? 'worker error');
          if (m.id != null && this.pending.has(m.id)) {
            this.pending.get(m.id)!.reject(err);
            this.pending.delete(m.id);
          } else {
            this.readyWaiters.forEach((x) => x.reject(err));
            this.readyWaiters = [];
            this.onStatus('error', err.message);
          }
          break;
        }
      }
    };

    w.onerror = (ev) => {
      const err = new Error(ev.message || 'worker failed to load');
      this.onStatus('error', err.message);
      this.pending.forEach((p) => p.reject(err));
      this.pending.clear();
      this.readyWaiters.forEach((x) => x.reject(err));
      this.readyWaiters = [];
    };

    this.worker = w;
    return w;
  }

  /** Begin downloading Pyodide. Safe to call repeatedly. */
  warmUp(): Promise<EngineInfo> {
    if (this.info) return Promise.resolve(this.info);
    const w = this.ensureWorker();
    const p = new Promise<EngineInfo>((resolve, reject) => {
      this.readyWaiters.push({ resolve, reject });
    });
    w.postMessage({ type: 'init' });
    return p;
  }

  run(params: SimParams): Promise<{ result: SimResult; elapsedMs: number }> {
    const w = this.ensureWorker();
    const id = this.nextId++;
    const p = new Promise<{ result: SimResult; elapsedMs: number }>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
    w.postMessage({ type: 'run', id, config: sanitize(params) });
    return p;
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.info = null;
    this.pending.clear();
    this.readyWaiters = [];
  }
}

export const PHASE_LABEL: Record<Phase, string> = {
  idle: 'Not started',
  'loading-runtime': 'Downloading Python runtime…',
  'loading-packages': 'Loading NumPy…',
  'loading-engine': 'Fetching simulation source…',
  'starting-engine': 'Starting interpreter…',
  ready: 'Engine ready',
  running: 'Running simulation…',
  error: 'Failed',
};
