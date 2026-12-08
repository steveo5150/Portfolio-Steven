# Thermospheric density estimation from GNSS tracking (EDR)

Estimates upper-atmosphere density at low-Earth-orbit altitudes from a
satellite's own GNSS tracking data, using the **energy dissipation rate (EDR)**
method.

Thermospheric density is the single largest uncertainty in LEO conjunction
prediction and re-entry forecasting. The usual way to get at it from tracking
data is to differentiate noisy positions to recover drag acceleration — which
amplifies measurement noise by 1/Δt. EDR sidesteps that: it differences the
*specific orbital energy* across a whole orbit, so the drag signal
(~80 J/kg/orbit) is comparable to the endpoint noise rather than buried under it.

![pipeline overview](docs/overview.svg)

## The pipeline

1. **Truth propagation** — GMAT flies a 500 km ISS-like orbit with 20×20 JGM3
   gravity harmonics, NRLMSISE-00 drag, cannonball SRP, and Sun + Moon point
   masses. GMAT's own NRLMSISE-00 density at each step is recorded as ground
   truth.
2. **Measurement simulation** — GNSS fixes are corrupted with a realistic
   precise-orbit-determination error model: anisotropic radial / cross-track /
   along-track sigmas, AR(1) time correlation, and pink (1/f) noise on the
   along-track channel.
3. **Noise filtering** — an extended Kalman filter with point-mass + J2
   dynamics, RK4 propagation of the state *and* its 6×6 state-transition matrix,
   and a Joseph-form covariance update.
4. **EDR inversion** — compute Jacobi (rotating-frame specific orbital) energy at
   every sample, pick perigee-to-perigee spans, subtract the SRP and third-body
   *work integrals*, attribute the residual energy loss to drag, and invert:

   ```
   rho_eff = -2 * m * delta_eps_drag / integral( Cd * A * v_rel^3 dt )
   ```

5. **Scoring** — compare the estimate against GMAT's truth density; report
   absolute (kg/m³) and percent error.

Architecture and per-file call graph: [`docs/file_interactions.svg`](docs/file_interactions.svg).
Step-by-step execution flow: [`docs/pipeline_flow.svg`](docs/pipeline_flow.svg).
Working notes: [`docs/PIPELINE_NOTES.md`](docs/PIPELINE_NOTES.md).
Those diagrams are generated from the checked-in Graphviz sources
(`docs/*.dot`) via `dot -Tsvg -Gdpi=150 overview.dot -o overview.svg`.

## Running it

Requires a local GMAT R2026a install (not vendored — it is ~665 MB).

```bash
pip install -r requirements.txt
# copy or symlink a GMAT R2026a install to ./GMAT/R2026a
cd src
python3 driver.py --sim windowedDensity --nOrbits 5
python3 driver.py --sim all                # default: every registered sim
```

Imports are flat and sibling-relative (`from config import Config`), so you must
`cd src` first — this is not an installable package.

Everything tunable lives in [`src/config.py`](src/config.py), across six nested
config classes: spacecraft and orbit, force model, propagation, Monte Carlo,
GNSS noise, and EDR span detection. Three CLI flags (`--sim`, `--nOrbits`,
`--outputDir`) override it. Runtime is tens of seconds for `windowedDensity`,
roughly 1–3 minutes for `--sim all` at defaults; it scales linearly in
`nOrbits` and `durationSec` and quadratically in `gravityDegree`.

Output is CSV: a `*_timeseries.csv` with one row per density span per trial, and
a `*_summary.csv` with a key/value header block plus a per-trial table. Raw runs
go to `outputs/` (gitignored); curated runs used by the portfolio site live in
[`data/`](data/).

## Running the GMAT-free subset in a browser

Three modules have no GMAT dependency at all — `gnssMeasurement.py`,
`srpModel.py`, and `config.py` — and `noiseFilter.py` has exactly one import of
it (`from gmatWrapper import getGravityModel`), used for just three scalars: μ,
Earth's equatorial radius, and J2 derived from the loaded C20 coefficient.

[`browser/gravityShim.py`](browser/gravityShim.py) supplies those three as
published JGM3 literals and registers itself under the name `gmatWrapper`, which
lets the **unmodified** `noiseFilter.py` run under Pyodide. That is what powers
the interactive noise-and-filter demo on the portfolio site.

What does *not* port: `densityExtraction.py` calls GMAT's `CoordinateConverter`
once per sample for the true-pole vector and the ECI→body-fixed rotation, and
needs the full Cnm/Snm tensor for its 20×20 harmonic potential. The EDR inversion
itself stays local.

## Status and roadmap

Working: truth propagation, both GNSS noise models, the EKF, the EDR inversion,
and the scoring harness. Two registered sims — `windowedDensity` (the full
pipeline: one deterministic no-noise diagnostic plus N noisy Monte Carlo trials)
and `noiseModelComparison` (each trial run twice from the *same* seed, once per
noise model, isolating the effect of the noise model itself).

Known limitations are documented rather than hidden, in
[`docs/PIPELINE_NOTES.md`](docs/PIPELINE_NOTES.md): GMAT has no Earth-albedo
model (at least consistent between truth and estimator, so not a one-sided
bias); `ecc = 0.001` plus J2's short-period term produces two radius minima per
orbit, so perigee spans come out near 0.59T/0.41T/0.99T rather than 1.0T; and
EGM2008@120 is not in this GMAT build, though JGM3@20×20 is arguably the correct
choice regardless since it must match the truth propagator for the harmonics term
to cancel.

Next up: Earth albedo, attitude/tumbling model per timestep, GNSS network
measurements against real satellite databases, and a visualization layer.

## Authorship

Written by Steven G. Lewis as part of a University of Maryland team research
project, with one exception: the **pink (1/f) along-track noise component** in
`gnssMeasurement.py` was contributed by a teammate. The project's git server is
hosted by another team member (infrastructure; no code contribution).

This directory is a vendored snapshot — it is not the upstream repository, and
its history was intentionally not carried over. See
[`../../ATTRIBUTIONS.md`](../../ATTRIBUTIONS.md).

GMAT itself is NASA Goddard Space Flight Center, Apache License 2.0 —
<https://gmat.gsfc.nasa.gov/>.
