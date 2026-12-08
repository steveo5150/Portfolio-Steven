"""
JSON boundary between the browser and the simulation code.

Exposes exactly one entry point, `run(config_json) -> result_json`. The worker
never evaluates caller-supplied Python; it passes a JSON string in and gets a
JSON string out. That keeps the only code path from the page into the
interpreter a parsed, range-checked dict.

What runs here is the project's real code, unmodified:
    gnssMeasurement.PODNoiseModel / noiseGaussianInjectorGNSS
    noiseFilter.SimpleOrbitalDynamics / extendedKalmanFilter

gravityShim stands in for gmatWrapper so noiseFilter's single GMAT import
resolves without gmatpy. See gravityShim.py for why that is sound.

HONEST FRAMING: truth here is generated with the same point-mass + J2 dynamics
the filter assumes, so this measures the filter against *measurement noise*
only -- not against dynamics mismodelling. That is the right experiment for
comparing noise models, and it is stated on the page rather than buried.
"""

import json

import numpy as np

# Must happen before noiseFilter is imported.
import gravityShim

gravityShim.installAsGmatWrapper()

from config import Config  # noqa: E402
from gnssMeasurement import PODNoiseModel, noiseGaussianInjectorGNSS  # noqa: E402
from noiseFilter import SimpleOrbitalDynamics, extendedKalmanFilter  # noqa: E402

RE_KM = 6378.1363


# --- input validation ---------------------------------------------------------
# Every field is clamped server-side as well as in the UI. The UI cannot be
# trusted: a hand-crafted postMessage could carry anything.
_LIMITS = {
    "altitudeKm": (200.0, 1200.0, 500.0),
    "ecc": (0.0, 0.02, 0.001),
    "incDeg": (0.0, 180.0, 51.6),
    "durationHours": (0.5, 12.0, 3.0),
    "stepSec": (10.0, 300.0, 60.0),
    "sigmaRadialM": (0.01, 10.0, 0.1),
    "sigmaCrossM": (0.01, 10.0, 0.2),
    "sigmaAlongM": (0.01, 10.0, 0.4),
    "decayTimeSec": (1.0, 5000.0, 700.0),
    "gaussianSigmaM": (0.01, 20.0, 1.2),
    "velocitySigmaMps": (0.001, 1.0, 0.03),
    "processAccelSigma": (1e-7, 1e-2, 3.0e-4),
    "seed": (0.0, 1e6, 42.0),
}

_FLAGS = {
    "anisotropic": True,
    "pinkNoise": True,
    "ar1": True,
    "alongTrackBias": False,
}

_MODELS = ("pod", "gaussian", "both")

# Hard ceiling on sample count. Guards against a request that would pin the
# worker thread for minutes -- the EKF is O(N) but with a heavy per-step cost.
_MAX_SAMPLES = 2000


def _clean(raw):
    out = {}
    for key, (lo, hi, default) in _LIMITS.items():
        v = raw.get(key, default)
        try:
            v = float(v)
        except (TypeError, ValueError):
            v = default
        if not np.isfinite(v):
            v = default
        out[key] = min(hi, max(lo, v))
    for key, default in _FLAGS.items():
        out[key] = bool(raw.get(key, default))
    model = raw.get("model", "both")
    out["model"] = model if model in _MODELS else "both"
    return out


# --- RIC frame ----------------------------------------------------------------
def _ricBasis(posKm, velKmps):
    """Radial / in-track / cross-track unit vectors, same convention the noise
    model uses, so the decomposition below matches how the noise was injected."""
    radial = posKm / np.linalg.norm(posKm)
    h = np.cross(posKm, velKmps)
    cross = h / np.linalg.norm(h)
    along = np.cross(cross, radial)
    return radial, cross, along


def _toRic(errEciKm, posKm, velKmps):
    """Project per-sample ECI errors onto each sample's own RIC frame."""
    n = errEciKm.shape[0]
    out = np.empty((n, 3))
    for i in range(n):
        r, c, a = _ricBasis(posKm[i], velKmps[i])
        e = errEciKm[i]
        out[i, 0] = np.dot(e, r)
        out[i, 1] = np.dot(e, c)
        out[i, 2] = np.dot(e, a)
    return out


def _rmsM(errKm):
    """Per-axis RMS in metres."""
    return (np.sqrt(np.mean(errKm**2, axis=0)) * 1000.0).tolist()


def _spectrum(seriesM, dtSec, maxBins=48):
    """One-sided amplitude spectrum, log-binned.

    Included because it is the only view in which pink noise visibly differs
    from white: a 1/f slope on a log-log plot versus a flat floor.
    """
    n = len(seriesM)
    if n < 16:
        return []
    x = seriesM - np.mean(seriesM)
    amp = np.abs(np.fft.rfft(x)) / n
    freq = np.fft.rfftfreq(n, d=dtSec)

    keep = freq > 0
    freq, amp = freq[keep], amp[keep]
    if freq.size == 0:
        return []

    # Log-spaced bins so the low-frequency decade is not crushed.
    edges = np.logspace(np.log10(freq[0]), np.log10(freq[-1]), maxBins + 1)
    out = []
    for i in range(maxBins):
        m = (freq >= edges[i]) & (freq < edges[i + 1])
        if not np.any(m):
            continue
        out.append(
            {
                "freqHz": float(np.sqrt(edges[i] * edges[i + 1])),
                "ampM": float(np.mean(amp[m])),
            }
        )
    return out


# --- truth trajectory ---------------------------------------------------------
def _truth(cfg, p):
    """Propagate a truth orbit with the filter's own point-mass + J2 dynamics."""
    dyn = SimpleOrbitalDynamics(cfg)
    mu = dyn.muM3S2

    aM = (RE_KM + p["altitudeKm"]) * 1000.0
    ecc = p["ecc"]
    inc = np.radians(p["incDeg"])

    # Start at perigee, velocity purely transverse, then tilt by inclination.
    rPerigee = aM * (1.0 - ecc)
    vPerigee = np.sqrt(mu * (1.0 + ecc) / (aM * (1.0 - ecc)))

    x = np.array(
        [
            rPerigee, 0.0, 0.0,
            0.0, vPerigee * np.cos(inc), vPerigee * np.sin(inc),
        ]
    )

    dt = p["stepSec"]
    n = int(min(_MAX_SAMPLES, max(16, round(p["durationHours"] * 3600.0 / dt))))

    states = np.empty((n, 6))
    S = np.eye(6)
    for i in range(n):
        states[i] = x
        x, S = dyn.propagate(x, S, dt, 4)

    posKm = states[:, 0:3] / 1000.0
    velKmps = states[:, 3:6] / 1000.0
    times = np.arange(n) * dt
    return posKm, velKmps, times, dyn


# --- one noise model, end to end ---------------------------------------------
def _runOne(cfg, p, modelKey, posKm, velKmps, times):
    seed = int(p["seed"])
    rng = np.random.default_rng(seed)

    if modelKey == "pod":
        meas = PODNoiseModel(cfg, rng=rng).measure(posKm, velKmps)
        assumedSigmaM = float(
            np.sqrt(np.mean(np.square([p["sigmaRadialM"], p["sigmaCrossM"], p["sigmaAlongM"]])))
        )
    else:
        meas = noiseGaussianInjectorGNSS(cfg.noiseGaussianGNSSConfig, rng=rng).measure(
            posKm, velKmps
        )
        assumedSigmaM = p["gaussianSigmaM"]

    ekf = extendedKalmanFilter(
        cfg,
        sigmaPosM=assumedSigmaM,
        sigmaVelMps=p["velocitySigmaMps"],
        processAccelSigmaMps2=p["processAccelSigma"],
    )
    filtered = ekf.filter(meas.sensePosKm, meas.senseVelKmps, times)
    filtPosKm = filtered[:, 0:3]

    rawErr = meas.sensePosKm - posKm
    filtErr = filtPosKm - posKm

    rawRic = _toRic(rawErr, posKm, velKmps)
    filtRic = _toRic(filtErr, posKm, velKmps)

    rawMagM = np.linalg.norm(rawErr, axis=1) * 1000.0
    filtMagM = np.linalg.norm(filtErr, axis=1) * 1000.0

    rawRmsM = float(np.sqrt(np.mean(rawMagM**2)))
    filtRmsM = float(np.sqrt(np.mean(filtMagM**2)))

    # Downsample the time series for transport/plotting; stats stay full-rate.
    stride = max(1, len(times) // 400)

    return {
        "model": modelKey,
        "assumedSigmaM": assumedSigmaM,
        "rawRmsM": rawRmsM,
        "filteredRmsM": filtRmsM,
        "improvement": (rawRmsM / filtRmsM) if filtRmsM > 0 else None,
        "rawRmsRicM": _rmsM(rawRic),
        "filteredRmsRicM": _rmsM(filtRic),
        "series": [
            {
                "tMin": float(times[i] / 60.0),
                "rawM": float(rawMagM[i]),
                "filteredM": float(filtMagM[i]),
            }
            for i in range(0, len(times), stride)
        ],
        "spectrum": _spectrum(rawRic[:, 2] * 1000.0, p["stepSec"]),
    }


# --- entry point --------------------------------------------------------------
def run(config_json):
    """The only function the worker calls. JSON string in, JSON string out."""
    try:
        raw = json.loads(config_json) if config_json else {}
        if not isinstance(raw, dict):
            raw = {}
    except (ValueError, TypeError):
        raw = {}

    p = _clean(raw)

    cfg = Config()
    sc = cfg.spacecraftConfig
    sc.orbKm = RE_KM + p["altitudeKm"]
    sc.ecc = p["ecc"]
    sc.incDeg = p["incDeg"]

    g = cfg.noiseGaussianGNSSConfig
    g.sigma_R = p["sigmaRadialM"]
    g.sigma_C = p["sigmaCrossM"]
    g.sigma_T = p["sigmaAlongM"]
    g.decay_time = p["decayTimeSec"]
    g.dt = p["stepSec"]
    g.GNSSProductSigmaM = p["gaussianSigmaM"]
    g.velocitySigmaMps = p["velocitySigmaMps"]
    g.anisotropic_noise = p["anisotropic"]
    g.pink_noise = p["pinkNoise"]
    g.ar1_correlation = p["ar1"]
    g.along_track_bias = p["alongTrackBias"]
    g.randomSeed = int(p["seed"])

    posKm, velKmps, times, dyn = _truth(cfg, p)

    keys = ("pod", "gaussian") if p["model"] == "both" else (p["model"],)
    runs = [_runOne(cfg, p, k, posKm, velKmps, times) for k in keys]

    altKm = float(np.linalg.norm(posKm[0]) - RE_KM)

    return json.dumps(
        {
            "ok": True,
            "params": p,
            "setup": {
                "samples": int(len(times)),
                "durationHours": float(times[-1] / 3600.0),
                "stepSec": p["stepSec"],
                "startAltitudeKm": altKm,
                "muM3S2": dyn.muM3S2,
                "j2": dyn.j2,
                "reM": dyn.reM,
            },
            "runs": runs,
        }
    )
