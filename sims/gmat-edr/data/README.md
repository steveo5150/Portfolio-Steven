# Curated run data

Four CSVs from two simulation runs, committed so the portfolio site's results
explorer has real output to chart without a visitor needing GMAT.

| File | Contents |
|---|---|
| `windowedDensity_timeseries.csv` | One row per density span per trial: `orbitIdx, tSec, truthRhoKgM3, estRhoKgM3, absErrKgM3, pctErr` |
| `windowedDensity_summary.csv` | Key/value header block, then a per-trial error table |
| `noiseModelComparison_timeseries.csv` | Same, plus a `noiseModel` column (`gaussian` \| `pink`) |
| `noiseModelComparison_summary.csv` | Same, with per-noise-model aggregates |

## Provenance

Generated 2026-12-07 by `cd ../src && python3 driver.py --sim all --nOrbits 10`
against the committed `src/config.py`, with GMAT R2026a and Python 3.12.3. The
parameters in `config.py` are the ones that produced these numbers, so the
config and the data are consistent with each other.

Defaults in effect: 500 km semi-major-axis ISS-like orbit (`orbKm = 6878.137`,
`ecc = 0.001`, `incDeg = 51.6`), 6-hour propagation at a 60 s step, 20×20 JGM3
gravity, NRLMSISE-00 drag, SRP on, Sun + Moon point masses, 10 Monte Carlo
trials, `randomSeed = 69` (trial seeds are `randomSeed + trialIdx`, so every
run here is exactly reproducible).

A reproducibility bug was fixed before these were generated: `apply_pink_noise`
in `src/gnssMeasurement.py` was calling `colorednoise.powerlaw_psd_gaussian`
without a `random_state`, so the pink component was drawn from numpy's *global*
RNG rather than the seeded generator. Pink runs therefore did not reproduce
under a fixed seed, and the paired-seed control in `noiseModelComparison` — whose
entire purpose is that both arms see the same draw — was compromised for the
pink arm. The seeded generator is now threaded through, and re-running the
command above reproduces the numbers below exactly.

## Headline numbers from these runs

| Case | Mean % error |
|---|---|
| No-noise diagnostic (filter correctly skipped) | **−1.43%** |
| Noisy, POD/pink noise model | −44.1% |
| Noisy, isotropic Gaussian model | −54.1% |

The gap between the no-noise and noisy cases is the real story: the EDR inversion
itself is accurate to about 1.4% on this orbit, and essentially all remaining
error is GNSS measurement noise propagating through the energy differencing.

The Gaussian-vs-pink comparison is a paired-seed experiment — each trial runs
twice from the *same* seed, once per noise model — so the difference between
those two rows is attributable to noise-model structure rather than to luck of
the draw.
