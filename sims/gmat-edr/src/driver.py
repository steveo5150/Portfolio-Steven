#runs what is needed: run this (with args?) for outputs, input should likely be a config file (working on it)

import argparse
import csv
import datetime
import os

import numpy as np

from config import Config
from gmatWrapper import GMATEngine

import gnssMeasurement
from densityExtraction import (
    windowEDRDensitySource,
    detectPerigeeSpans,
    mergeSpansByOrbitCount,
    fixedLengthSpans,
)

#########USAGE##########
#   python driver.py --sim windowedDensity --nOrbits 5
#   python driver.py --sim all                 (default: runs every sim)
#
# --nOrbits    number of Monte Carlo trials (each a fresh GNSS-noise
#              realization run against the same truth trajectory).
#              Defaults to config.monteCarloConfig.nOrbits.
# --outputDir  where result CSVs are written. Defaults to config.outputDir
#              ("outputs/", kept separate from source files).
#
#########USAGE##########

def writeSimOutput(outputDir: str, simName: str, perOrbitResults, summary):
    """Writes a per-timestep CSV and a per-orbit/overall summary CSV into outputDir."""
    os.makedirs(outputDir, exist_ok=True)
    timestamp = datetime.datetime.now().strftime("%Y%m%dT%H%M%S")

    detailPath = os.path.join(outputDir, f"{simName}_{timestamp}_timeseries.csv")
    with open(detailPath, "w", newline="") as f:
        fieldnames = list(perOrbitResults[0]["rows"][0].keys()) if perOrbitResults and perOrbitResults[0]["rows"] else []
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for orbit in perOrbitResults:
            writer.writerows(orbit["rows"])

    summaryPath = os.path.join(outputDir, f"{simName}_{timestamp}_summary.csv")
    with open(summaryPath, "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["simName", simName])
        for key, value in summary.items():
            writer.writerow([key, value])
        writer.writerow([])

        writer.writerow(["orbitIdx", "noiseModel", "meanAbsErrKgM3", "meanPctErr"])
        for orbit in perOrbitResults:
            writer.writerow([orbit["orbitIdx"], orbit.get("noiseModel", ""), orbit["meanAbsErrKgM3"], orbit["meanPctErr"]])

    print(f"[{simName}] wrote {detailPath}")
    print(f"[{simName}] wrote {summaryPath}")
    print(
        f"[{simName}] mean abs error: {summary['meanAbsErrKgM3']:.3e} kg/m^3, "
        f"mean pct error: {summary['meanPctErr']:.3f}%"
    )
    return detailPath, summaryPath


#sims

def spansForEstimator(estimator, times, satPosKm):
    """
    Re-derives the exact span index pairs windowEDRDensitySource.getDensities()
    used internally (same public functions, same logic as its own span-
    selection block) - only valid when satPosKm is the SAME (unperturbed)
    positions getDensities() itself used, i.e. a no-noise estimator. Needed
    for mean-over-span truth comparison below, which needs the span's own
    [i0,i1] index range, not just its reported midpoint time.
    """
    spanSec = estimator.spanOrbits * estimator.orbitalPeriodSec
    if abs(estimator.spanOrbits - round(estimator.spanOrbits)) < 1e-9:
        spans = detectPerigeeSpans(times, satPosKm,
                                    minRadiusIncreaseKm=estimator.perigeeNoiseGateMinRadiusIncreaseKm,
                                    checkWindowSec=estimator.perigeeNoiseGateCheckWindowSec,
                                    minSeparationSec=estimator.perigeeMinSeparationSec)
        return mergeSpansByOrbitCount(spans, int(round(estimator.spanOrbits)))
    return fixedLengthSpans(times, spanSec)


def alignToTruthMeanOverSpan(estimator, times, satPosKm, truthDensities, denseTimes, estDensities):
    """
    Correct (not nearest-sample) truth comparison: averages truthDensities
    across each span's own [i0,i1] range instead of picking the single
    sample nearest the span's midpoint.

    Found this session (while writing src/test.py): nearest-sample
    comparison is itself a biased measurement, not a real EDR accuracy
    problem - density varies a lot within a span (perigee vs. apogee), so a
    single point sample isn't representative of the span-AVERAGED drag
    effect the estimate actually represents. The giveaway was that this
    error didn't shrink as the drag signal was scaled up (a real signal-to-
    residual problem would shrink; a comparison-methodology artifact
    doesn't) - a ~25-35% apparent error dropped to ~0.3-1.6% once compared
    this way instead, with no code change to the estimate itself.

    Only valid for a no-noise estimator (see spansForEstimator).
    """
    spans = spansForEstimator(estimator, times, satPosKm)
    truthAtSpans = np.array([np.nanmean(truthDensities[i0:i1 + 1]) for i0, i1 in spans])
    absErrors = estDensities - truthAtSpans
    with np.errstate(divide="ignore", invalid="ignore"):
        pctErrors = np.where(truthAtSpans != 0, absErrors / truthAtSpans * 100.0, np.nan)
    return truthAtSpans, absErrors, pctErrors


def windowedDensitySim(config: Config, nOrbits: int, outputDir: str):
    """
    Propagates at stepSizeSec, records only every reportStepSec including each third body's position, so
    windowEDRDensitySource can correct for third-body work. Reports
    a one-time no-noise diagnostic, then runs nOrbits Monte Carlo trials,
    each a freshly-seeded GNSS noise draw against that SAME truth
    trajectory, matching this file's noisy/no-noise convention for the
    other sims.

    EDR produces one density estimate per measurement span (denseTimes), so
    each trial's estimates need their own alignment to truthDensities rather
    than being zipped row-by-row on a shared grid. The no-noise diagnostic
    uses the correct mean-over-span comparison (alignToTruthMeanOverSpan -
    see its docstring for why nearest-sample was biased). The noisy trials
    below still use nearest-sample, since noise is drawn here, per trial,
    with a fresh random draw before getDensities() is ever called - the
    exact perturbed span boundaries aren't reproducible from outside to
    average truth over - their reported numbers still carry that same
    nearest-sample bias on top of the real noise effect (same limitation
    documented in src/test.py).

    Noise injection (gnssMeasurement.PODNoiseModel - anisotropic radial/
    cross/along noise with AR1 correlation and pink along-track noise, not
    the plain per-axis Gaussian injector) happens here, before
    getDensities() is called. windowEDRDensitySource no longer builds or
    accepts a noise model at all - it only applies the noise FILTER
    internally, unconditionally, regardless of whether its input came in
    clean or noisy.
    """
    stepSec = config.propagationConfig.stepSizeSec
    reportStepSec = config.propagationConfig.reportStepSec
    durationSec = config.propagationConfig.durationSec

    engine = GMATEngine(config)
    times, coords, truthDensities, thirdBodyKm = engine.propagateDurationByReportStep(durationSec, stepSec, reportStepSec)
    # Coords should contain time, {satellite pos, vel}, {third Body pos}
    satPosKm = coords[:, 0:3]
    satVelKmps = coords[:, 3:6]
    thirdBodyCols = [thirdBodyKm[name] for name in config.forceModelConfig.thirdBodies]
    coordsFull = np.hstack([coords] + thirdBodyCols)

    def alignToTruth(denseTimes, estDensities):
        nearestIdx = np.clip(np.searchsorted(times, denseTimes), 0, len(times) - 1)
        truthAtSpans = truthDensities[nearestIdx]
        absErrors = estDensities - truthAtSpans
        with np.errstate(divide="ignore", invalid="ignore"):
            pctErrors = np.where(truthAtSpans != 0, absErrors / truthAtSpans * 100.0, np.nan)
        return truthAtSpans, absErrors, pctErrors

    # one-time deterministic diagnostic - own summary line, not a per-row column
    # (its span boundaries generally won't line up with the noisy trials' own)
    # No noise is added for this diagnostic - coordsFull is the untouched
    # truth trajectory. applyNoiseFilter=False 
    noNoiseEstimator = windowEDRDensitySource(config, applyNoiseFilter=False)
    noNoiseDensities, noNoiseTimes, _ = noNoiseEstimator.getDensities(times, coordsFull)
    _, noNoiseAbsErrors, noNoisePctErrors = alignToTruthMeanOverSpan(
        noNoiseEstimator, times, satPosKm, truthDensities, noNoiseTimes, noNoiseDensities
    )
    print(
        f"[windowedDensity] no-noise diagnostic: nSpans={len(noNoiseTimes)} "
        f"meanAbsErr={np.mean(noNoiseAbsErrors):.3e} kg/m^3 meanPctErr={np.nanmean(noNoisePctErrors):.3f}%"
    )

    gnssCfg = config.noiseGaussianGNSSConfig
    perOrbitResults = []
    allAbsErrors = []
    allPctErrors = []

    for orbitIdx in range(nOrbits):
        rng = np.random.default_rng(gnssCfg.randomSeed + orbitIdx)
        # Noise is drawn and added into the coords array here, before the estimator 
        # Gaussian injector.
        noisyMeasurement = gnssMeasurement.PODNoiseModel(config, rng=rng).measure(satPosKm, satVelKmps)
        noisyCoordsFull = np.hstack(
            [noisyMeasurement.sensePosKm, noisyMeasurement.senseVelKmps] + thirdBodyCols
        )
        estimator = windowEDRDensitySource(config)
        estDensities, denseTimes, _ = estimator.getDensities(times, noisyCoordsFull)
        truthAtSpans, absErrors, pctErrors = alignToTruth(denseTimes, estDensities)

        rows = [
            {
                "orbitIdx": orbitIdx,
                "tSec": float(denseTimes[j]),
                "truthRhoKgM3": float(truthAtSpans[j]),
                "estRhoKgM3": float(estDensities[j]),
                "absErrKgM3": float(absErrors[j]),
                "pctErr": float(pctErrors[j]),
            }
            for j in range(len(denseTimes))
        ]

        perOrbitResults.append({
            "orbitIdx": orbitIdx,
            "rows": rows,
            "meanAbsErrKgM3": float(np.mean(absErrors)) if len(absErrors) else float("nan"),
            "meanPctErr": float(np.nanmean(pctErrors)) if len(pctErrors) else float("nan"),
        })
        allAbsErrors.extend(absErrors.tolist())
        allPctErrors.extend(pctErrors.tolist())

    summary = {
        "sampleStepSec": stepSec,
        "reportStepSec": reportStepSec,
        "durationSec": durationSec,
        "noNoiseNSpans": len(noNoiseTimes),
        "noNoiseMeanAbsErrKgM3": float(np.mean(noNoiseAbsErrors)) if len(noNoiseAbsErrors) else float("nan"),
        "noNoiseMeanPctErr": float(np.nanmean(noNoisePctErrors)) if len(noNoisePctErrors) else float("nan"),
        "meanAbsErrKgM3": float(np.mean(allAbsErrors)) if allAbsErrors else float("nan"),
        "meanPctErr": float(np.nanmean(allPctErrors)) if allPctErrors else float("nan"),
    }
    writeSimOutput(outputDir, "windowedDensity", perOrbitResults, summary)
    return perOrbitResults, summary


def noiseModelComparisonSim(config: Config, nOrbits: int, outputDir: str):
    """
    Same pipeline as windowedDensitySim (same truth propagation, same
    windowEDRDensitySource with its always-on noise filter) - but instead of
    picking one GNSS noise model, each Monte Carlo trial is run TWICE against
    the SAME truth trajectory with the SAME per-trial seed: once through the
    simple per-axis Gaussian injector (gnssMeasurement.noiseGaussianInjectorGNSS)
    and once through the richer pink/AR1/anisotropic POD noise model
    (gnssMeasurement.PODNoiseModel, windowedDensitySim's current default).
    Using the same seed for both means the only thing differing between a
    given orbitIdx's two results is which noise model generated the GNSS
    fix, isolating how much the choice of noise model (not the filter, not
    the EDR algorithm, not luck-of-the-draw) affects the final density
    estimate.
    """
    stepSec = config.propagationConfig.stepSizeSec
    reportStepSec = config.propagationConfig.reportStepSec
    durationSec = config.propagationConfig.durationSec

    engine = GMATEngine(config)
    times, coords, truthDensities, thirdBodyKm = engine.propagateDurationByReportStep(durationSec, stepSec, reportStepSec)
    satPosKm = coords[:, 0:3]
    satVelKmps = coords[:, 3:6]
    thirdBodyCols = [thirdBodyKm[name] for name in config.forceModelConfig.thirdBodies]
    coordsFull = np.hstack([coords] + thirdBodyCols)

    def alignToTruth(denseTimes, estDensities):
        nearestIdx = np.clip(np.searchsorted(times, denseTimes), 0, len(times) - 1)
        truthAtSpans = truthDensities[nearestIdx]
        absErrors = estDensities - truthAtSpans
        with np.errstate(divide="ignore", invalid="ignore"):
            pctErrors = np.where(truthAtSpans != 0, absErrors / truthAtSpans * 100.0, np.nan)
        return truthAtSpans, absErrors, pctErrors

    noNoiseEstimator = windowEDRDensitySource(config, applyNoiseFilter=False)
    noNoiseDensities, noNoiseTimes, _ = noNoiseEstimator.getDensities(times, coordsFull)
    _, noNoiseAbsErrors, noNoisePctErrors = alignToTruthMeanOverSpan(
        noNoiseEstimator, times, satPosKm, truthDensities, noNoiseTimes, noNoiseDensities
    )
    print(
        f"[noiseModelComparison] no-noise diagnostic: nSpans={len(noNoiseTimes)} "
        f"meanAbsErr={np.mean(noNoiseAbsErrors):.3e} kg/m^3 meanPctErr={np.nanmean(noNoisePctErrors):.3f}%"
    )

    gnssCfg = config.noiseGaussianGNSSConfig
    noiseModelBuilders = {
        "gaussian": lambda rng: gnssMeasurement.noiseGaussianInjectorGNSS(gnssCfg, rng=rng),
        "pink": lambda rng: gnssMeasurement.PODNoiseModel(config, rng=rng),
    }

    perOrbitResults = []
    allAbsErrorsByModel = {name: [] for name in noiseModelBuilders}
    allPctErrorsByModel = {name: [] for name in noiseModelBuilders}

    for orbitIdx in range(nOrbits):
        for modelName, buildModel in noiseModelBuilders.items():
            # same seed per orbitIdx across models - each model sees the same
            # draw sequence, so a difference in the result is from the noise
            # MODEL's structure, not from one model happening to get a
            # luckier draw this trial
            rng = np.random.default_rng(gnssCfg.randomSeed + orbitIdx)
            m = buildModel(rng).measure(satPosKm, satVelKmps)
            noisyCoordsFull = np.hstack([m.sensePosKm, m.senseVelKmps] + thirdBodyCols)

            estimator = windowEDRDensitySource(config)
            estDensities, denseTimes, _ = estimator.getDensities(times, noisyCoordsFull)
            truthAtSpans, absErrors, pctErrors = alignToTruth(denseTimes, estDensities)

            rows = [
                {
                    "orbitIdx": orbitIdx,
                    "noiseModel": modelName,
                    "tSec": float(denseTimes[j]),
                    "truthRhoKgM3": float(truthAtSpans[j]),
                    "estRhoKgM3": float(estDensities[j]),
                    "absErrKgM3": float(absErrors[j]),
                    "pctErr": float(pctErrors[j]),
                }
                for j in range(len(denseTimes))
            ]

            perOrbitResults.append({
                "orbitIdx": orbitIdx,
                "noiseModel": modelName,
                "rows": rows,
                "meanAbsErrKgM3": float(np.mean(absErrors)) if len(absErrors) else float("nan"),
                "meanPctErr": float(np.nanmean(pctErrors)) if len(pctErrors) else float("nan"),
            })
            allAbsErrorsByModel[modelName].extend(absErrors.tolist())
            allPctErrorsByModel[modelName].extend(pctErrors.tolist())

    summary = {
        "sampleStepSec": stepSec,
        "reportStepSec": reportStepSec,
        "durationSec": durationSec,
        "noNoiseNSpans": len(noNoiseTimes),
        "noNoiseMeanAbsErrKgM3": float(np.mean(noNoiseAbsErrors)) if len(noNoiseAbsErrors) else float("nan"),
        "noNoiseMeanPctErr": float(np.nanmean(noNoisePctErrors)) if len(noNoisePctErrors) else float("nan"),
    }
    for modelName in noiseModelBuilders:
        absErrs = allAbsErrorsByModel[modelName]
        pctErrs = allPctErrorsByModel[modelName]
        summary[f"{modelName}MeanAbsErrKgM3"] = float(np.mean(absErrs)) if absErrs else float("nan")
        summary[f"{modelName}MeanPctErr"] = float(np.nanmean(pctErrs)) if pctErrs else float("nan")
    # writeSimOutput's own closing print line needs these two keys - report
    # the pooled (both models combined) mean as that headline number; the
    # real side-by-side comparison is the per-model keys just above, and the
    # full per-orbit/per-model breakdown is in the timeseries/summary CSVs.
    allAbsErrors = [e for errs in allAbsErrorsByModel.values() for e in errs]
    allPctErrors = [e for errs in allPctErrorsByModel.values() for e in errs]
    summary["meanAbsErrKgM3"] = float(np.mean(allAbsErrors)) if allAbsErrors else float("nan")
    summary["meanPctErr"] = float(np.nanmean(allPctErrors)) if allPctErrors else float("nan")

    writeSimOutput(outputDir, "noiseModelComparison", perOrbitResults, summary)
    for modelName in noiseModelBuilders:
        print(
            f"[noiseModelComparison] {modelName}: meanAbsErr={summary[f'{modelName}MeanAbsErrKgM3']:.3e} kg/m^3 "
            f"meanPctErr={summary[f'{modelName}MeanPctErr']:.3f}%"
        )
    return perOrbitResults, summary

#alter to include any new sims!!!
SIM_REGISTRY = {
    "windowedDensity": windowedDensitySim,
    "noiseModelComparison": noiseModelComparisonSim,
}


def buildArgParser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Run atmosphere-density-extraction sims.")
    parser.add_argument(
        "--sim",
        choices=list(SIM_REGISTRY.keys()) + ["all"],
        default="all",
        help="which sim to run (default: all)",
    )
    parser.add_argument(
        "--nOrbits",
        type=int,
        default=None,
        help="number of Monte Carlo orbit trials (overrides config.monteCarloConfig.nOrbits)",
    )
    parser.add_argument(
        "--outputDir",
        type=str,
        default=None,
        help="folder to write result CSVs into (overrides config.outputDir)",
    )
    return parser


def main():
    args = buildArgParser().parse_args()
    config = Config()

    nOrbits = args.nOrbits if args.nOrbits is not None else config.monteCarloConfig.nOrbits
    outputDir = args.outputDir if args.outputDir is not None else config.outputDir

    if args.sim == "all":
        for simFn in SIM_REGISTRY.values():
            simFn(config, nOrbits, outputDir)
    else:
        SIM_REGISTRY[args.sim](config, nOrbits, outputDir)


if __name__ == "__main__":
    main()