# Pipeline notes (`src/`)

Scope: this document describes `src/` as it currently stands (12/3/2026). It walks the pipeline stage by stage — propagation, EDR density extraction, noise, and the truth comparison — 
and says exactly what physics/terms each stage includes and what the final reported error actually means.

---

## Diagrams

**Top-level overview** — what happens, conceptually, no file/function names:

![top-level overview](overview.png)

**File interactions** — who imports/calls whom:

![src/ file interactions](file_interactions.png)

**Step flow** — what `windowedDensitySim`/`noiseModelComparisonSim` actually do, in order,
including the no-noise-vs-noisy branch:

![pipeline step flow](pipeline_flow.png)

All three are generated from their matching `.dot` source (Graphviz) - edit the `.dot` file
and re-run `dot -Tpng -Gdpi=150 <name>.dot -o <name>.png` (and `-Tsvg ... -o <name>.svg` for
the SVG copy) rather than hand-editing the images.

---

## 1. Propagation — `gmatWrapper.GMATEngine` + `driver.windowedDensitySim`

`GMATEngine.__init__` (`src/gmatWrapper.py:49-63`) builds one GMAT spacecraft/force-model/
propagator. No other file touches the GMAT API directly.

- **Spacecraft**: Keplerian elements from `config.py` (SMA 6878.137 km ≈ 500 km altitude,
  e=0.001, inc=51.6° ISS-like, RAAN/AOP/TA=0), epoch `01 Jan 2024 00:00:00 UTC`, plus
  physical props (mass, Cd, drag area, Cr, SRP area) used by GMAT's own drag/SRP force
  objects.
- **Force model** (`startForceModel`):
  - Earth gravity as a 20×20 spherical-harmonic field (`JGM3.cof`) via GMAT's
    `GravityField`.
  - Drag via GMAT's native `DragForce` + `NRLMSISE00` atmosphere plugin — this atmosphere
    object is also kept handle-side (`self.atmosphereModelObj`) so the engine can later
    *probe* density directly, independent of the force it applies.
  - Solar radiation pressure (`SolarRadiationPressure`), cannonball model.
  - Third bodies Sun and Moon as point-mass perturbers; their positions are separately
    cached each step (`getSunMoon`) for later use.
- **Integrator**: GMAT's `RungeKutta89` (8th/9th order adaptive), `stepSizeSec=60s`,
  accuracy 1e-12.
- **Stepping** (`propagateDurationByReportStep`, `src/gmatWrapper.py:232-270`): advances
  GMAT's internal propagator one `stepSizeSec` at a time via `gator.Step()`, but only
  *records* state every `reportStepSec` (here equal to stepSizeSec). At each recorded step
  it stores: ECI position/velocity, the **true** density NRLMSISE-00 actually used
  (`getDensity`), and each third body's ECI position (`getSunMoon`).

This produces the "truth" trajectory (`times`, `coords`, `truthDensities`, `thirdBodyKm`)
that both the EDR estimator and the final comparison are checked against —
`truthDensities` is GMAT's own atmosphere-model output, not something recomputed
independently.

## 2. EDR density extraction — `densityExtraction.windowEDRDensitySource`

`getDensities()` (`src/densityExtraction.py:304-380`) takes whatever position/velocity
`driver.py` hands it — clean truth or already noise-perturbed GNSS fixes, noise injection
is driver.py's job now, not this class's (see §3). Unless the estimator was built with
`applyNoiseFilter=False`, the very first thing `getDensities()` does is run that
position/velocity through the noise filter (§3); everything below operates on the
filtered (or, for a no-noise-diagnostic estimator, untouched) state:

1. **Per-sample energy/wind terms**, for every recorded time:
   - *Relative-to-atmosphere velocity* (`atmosphereRelativeVelocityTrueAxisKmps`):
     subtracts `ω × r`, where `ω` is Earth's rotation rate about its **true instantaneous
     pole** (pulled from GMAT's own precession/nutation/polar-motion model via
     `truePoleUnitVectorEci`), not the naive ECI z-axis.
   - *Specific orbital energy* (`specificOrbitalEnergyJPerKg`) in the Earth-fixed rotating
     ("Jacobi") frame: `v_rel²/2 − centrifugal − μ/r − U_harmonics`, where the harmonics
     term is a hand-rolled normalized-Legendre expansion up to the same degree/order as the
     truth gravity field (GMAT doesn't expose a scalar potential API, so this reconstructs
     it from the same Cnm/Snm coefficients GMAT itself loaded).
   - *Non-drag specific power*: third-body (Sun+Moon) acceleration · v_rel, plus SRP
     acceleration (cannonball model with an eclipse/shadow fraction) · v_rel if SRP is
     enabled.
2. **Span selection**: either real perigee-to-perigee orbit spans (local radius minima
   with a noise-gate + merge-by-orbit-count, when `spanOrbits` is a whole number) or
   fixed-length time chunks (fractional `spanOrbits`).
3. **Per span, invert for density**:
   - Denominator = ∫ Cd·A·v_rel³ dt over the span.
   - Total energy change over the span, minus the integrated non-drag power (SRP+third-body
     work) = drag-only energy loss.
   - `rho_eff = -2·m·ΔεDrag / ∫Cd·A·v_rel³dt` — one density value per span, timestamped at
     the span midpoint.

## 3. Noise — `driver.py`, `gnssMeasurement.py`, and `noiseFilter.py`

- **Injection now happens in `driver.py`, not inside `getDensities()`.** For each Monte
  Carlo trial, `windowedDensitySim` draws a fresh noise realization and bakes it into the
  coords array *before* calling `getDensities()` — `windowEDRDensitySource` no longer
  builds or accepts a noise model at all. The primary/default model is
  `gnssMeasurement.PODNoiseModel`: anisotropic radial/cross/along noise, AR(1) temporal
  correlation, and pink (1/f) noise on the along-track component (`config.
  noiseGaussianGNSSConfig`, `pink_noise=True` by default). The simpler per-axis Gaussian
  injector (`gnssMeasurement.noiseGaussianInjectorGNSS`) still exists and is used as the
  second arm of `noiseModelComparisonSim` (§5), just no longer as the pipeline's default.
- **The noise filter is wired in, inside `getDensities()`.** `windowEDRDensitySource.
  getDensities` (`src/densityExtraction.py:312-319`) calls `self.noiseFilter.filter(
  satPosKm, satVelKmps, times)` as a single, unconditional step before any energy/EDR math
  runs — `noiseFilter.extendedKalmanFilter`: point-mass+J2 dynamics (`SimpleOrbitalDynamics`,
  J2 derived from the same loaded gravity file's C20), propagated via RK4 with a 6×6
  sensitivity/state-transition matrix, standard predict/update EKF with Joseph-form
  covariance, forward-pass only (no RTS smoothing).
- **Exception: the no-noise diagnostic opts out.** `windowEDRDensitySource(config,
  applyNoiseFilter=False)` sets `self.noiseFilter = None`, so `getDensities()` skips the
  filter call entirely. This matters because the filter assumes GNSS-level measurement
  uncertainty (`config.noiseGaussianGNSSConfig`'s sigmas) regardless of whether its input
  is actually noisy — fed exact truth, it would still blend that truth toward its own
  lower-fidelity point-mass+J2 prediction and inject a large, spurious bias (measured at
  ~43% mean density error with the filter forced on, vs. ~1-2% with it correctly skipped).
  So the no-noise diagnostic stays a clean measure of EDR algorithm/physics error, while
  every noisy estimator (default `applyNoiseFilter=True`) always runs the filter.

## 4. Comparison & what the error means — `driver.windowedDensitySim`

Truth densities come straight from GMAT's NRLMSISE-00 (§1); two comparisons are made
against them:

- **No-noise diagnostic** (`windowEDRDensitySource(config, applyNoiseFilter=False)`, no
  noise injected, filter skipped): compared via `alignToTruthMeanOverSpan`
  (`src/driver.py:88-111`), which averages the truth density over each span's *own*
  `[i0,i1]` sample range rather than picking the nearest single truth sample — density
  swings a lot within a span (perigee vs. apogee), so a single-point comparison would be a
  biased measurement, not a real accuracy signal. This isolates how accurate the EDR
  physics/inversion itself is, given perfect state knowledge and no filter in the loop.
- **Noisy Monte Carlo trials** (`windowEDRDensitySource(config)`, filter on by default,
  `nOrbits` independent noise draws): compared via nearest-sample alignment
  (`alignToTruth`, defined inline in each sim function), because each trial's noise
  randomly shifts span boundaries, so there's no reproducible span range to average truth
  over from outside.

For both, the reported numbers are:

- **Absolute error** = estimated ρ − truth ρ (kg/m³) per span.
- **Percent error** = absolute error / truth ρ × 100.
- Summarized as mean (and per-orbit) absolute/percent error, written to CSV by
  `writeSimOutput`.

**What the error represents:** how far the EDR algorithm's energy-dissipation-based
density estimate — built either from the idealized true state with no filter in the loop
(no-noise case, isolating algorithm/physics-model error) or from noisy GNSS fixes that
*do* pass through the EKF filter (Monte Carlo case, which folds in both the real noise
effect and the filter's own dynamics-mismatch bias) — deviates from the actual
NRLMSISE-00 density GMAT used at that same time and place during propagation. It is not a
position/velocity error metric; it's purely a density-estimate accuracy metric, expressed
both in kg/m³ and as a percentage of the true density.

## 5. Sims — `driver.SIM_REGISTRY`

- **`windowedDensity`**: the pipeline described above end to end — one no-noise
  diagnostic, then `nOrbits` Monte Carlo trials all using `PODNoiseModel` (pink noise).
- **`noiseModelComparison`**: identical setup and no-noise diagnostic, but each
  `orbitIdx` is run *twice* against the same truth trajectory with the *same* RNG seed —
  once through `noiseGaussianInjectorGNSS` (simple per-axis Gaussian) and once through
  `PODNoiseModel` (pink/AR1/anisotropic) — so the two result sets isolate how much the
  choice of noise model itself (not the filter, not the EDR algorithm, not random luck)
  changes the final density estimate. Both are written to one `noiseModelComparison_*`
  CSV pair, tagged by a `noiseModel` column.
