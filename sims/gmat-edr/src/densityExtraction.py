#Helpers to extract density from measurements, and put density into drag/ vice-versa
# ===================================================================
# DRAG FORCE EQUATION       :   F_D = 0.5 * rho * v^2 * C_D * A
# DRAG ACCELERATION EQUATION:   a_D = 0.5 * rho * v^2 * C_D * A / m
# DENSITY EQUATION          :   rho = (a_d * m * 2) / v^2 * C_D * A   
# ===================================================================
# F_D = Drag force (Newtons, N)
# a_D = Drag acceleration (m/s^2)
# m   = Mass (kg)
# rho = Fluid density (kg/m^3)
# v   = Velocity of object relative to fluid (m/s)
# C_D = Drag coefficient (dimensionless)
# A   = Frontal/Reference area (m^2)
# ===================================================================

from config import Config
from abc import ABC, abstractmethod
import datetime
from gmatWrapper import gmatEpochToDatetime, GravityModel, eciPositionToBodyFixedKm
from gmatWrapper import getGravityModel, getThirdBodyMu, truePoleUnitVectorEci
from srpModel import srpAccelerationMps2
from noiseFilter import extendedKalmanFilter
import numpy as np

EARTH_ROTATION_RATE_RAD_S = 7.2921159e-5  # mean sidereal rotation rate



def thirdBodyAccelerationMps2(rSatKm: np.ndarray, rThirdBodyKm: np.ndarray,
                               muThirdBodyKm3S2: float) -> np.ndarray:
    """Direct + indirect third-body force."""
    # standard direct+indirect third-body term:
    #   a = mu_tb * [ (r_tb - r_sat)/|r_tb - r_sat|^3 - r_tb/|r_tb|^3 ]
    # direct term pulls the satellite toward the third body; indirect term
    # subtracts Earth's own acceleration toward that same body, which would
    # otherwise double-count as a force in this Earth-centered frame.
    # km in, m/s^2 out (same convention as the other acceleration helpers here).
    rSatKm = np.asarray(rSatKm, dtype=float)
    rTbKm = np.asarray(rThirdBodyKm, dtype=float)
    rRelKm = rTbKm - rSatKm
    aKmps2 = muThirdBodyKm3S2 * (rRelKm / np.linalg.norm(rRelKm) ** 3 - rTbKm / np.linalg.norm(rTbKm) ** 3)
    return aKmps2 * 1000.0  # km/s^2 -> m/s^2



def atmosphereRelativeVelocityTrueAxisKmps(rKm: np.ndarray, vKmps: np.ndarray,
                                            epochDt: datetime.datetime) -> np.ndarray:
    """
    Velocity relative to the co-rotating atmosphere: vInertial - omega x r,
    rotating about Earth's TRUE pole (gmatWrapper.truePoleUnitVectorEci(epochDt))
    instead of the fixed ECI z-axis. Needed for specificOrbitalEnergyJPerKg's Jacobi energy to actually be conserved:
    that function's gravity/harmonics term already uses the TRUE pole, which is off slightly from Z axis
    """
    omega = EARTH_ROTATION_RATE_RAD_S * truePoleUnitVectorEci(epochDt)
    vAtmKmps = np.cross(omega, rKm)
    return vKmps - vAtmKmps

class CoordStoredDensitySource(ABC):
    """
    Calculates density from stored positions, velocities, times
    Must implement method that takes in a list of coords and times and outputs list of densiities
    Some may add noise, others will not
    """
    @abstractmethod
    def getDensities(self, times: np.ndarray, coords: np.ndarray, thirdBodyCoords: np.ndarray) -> np.ndarray:
        ...


#######################################################################################
##################################EDR & EDR helpers####################################
#######################################################################################


def specificOrbitalEnergyJPerKg(rEciKm: np.ndarray, vRelKmps: np.ndarray, epochDt: datetime.datetime,
                                 gravityModel: GravityModel, maxOrder: int) -> float:
    """
    Specific (per unit mass) orbital energy in the Earth-fixed rotating
    frame (the "Jacobi" energy)
    rEciKm: ECI position (km).
    vRelKmps: co-rotating relative velocity (km/s).
    mu/Re come from gravityModel itself (not a separately-hardcoded
    constant) so the monopole and harmonics terms stay consistent
    Returns J/kg (m^2/s^2).



    """
    #magnitudes of rEciKm and vel
    rM = float(np.linalg.norm(rEciKm)) * 1000.0
    vRelMps = float(np.linalg.norm(vRelKmps)) * 1000.0

    # centrifugal term: |omega x r|^2 / 2, using Earth's TRUE pole instead of the fixed ECI z-axis
    # - omega^2*(x^2+y^2)/2
    # is just this formula's special case for an untilted z-axis omega.
    omegaVecRadS = EARTH_ROTATION_RATE_RAD_S * truePoleUnitVectorEci(epochDt)
    omegaCrossRMps = np.cross(omegaVecRadS, np.asarray(rEciKm, dtype=float) * 1000.0)
    centrifugalJPerKg = float(np.dot(omegaCrossRMps, omegaCrossRMps)) / 2.0

    #gravitational parameter
    muM3S2 = gravityModel.muKm3S2 * 1.0e9
    #gravity models eq radius
    reM = gravityModel.reKm * 1000.0

    # GMAT doesn't expose the scalar gravitational potential anywhere (only
    # Cnm/Snm coefficients and acceleration), but the body-fixed lat/lon from
    # GMAT's own Earth-orientation model
    # backtrack values from gmatWrapper function opposed to writing more code.
    xBfM, yBfM, zBfM = eciPositionToBodyFixedKm(rEciKm, epochDt) * 1000.0
    sinLat = zBfM / rM
    lon = np.arctan2(yBfM, xBfM)

    # Normalized (4-pi) associated Legendre functions Pbar_nm(sinLat)
    # -- raw legendre runs into over/underflow
    maxDegree = gravityModel.maxDegree
    cosLat = np.sqrt(max(0.0, 1.0 - sinLat * sinLat))
    P = np.zeros((maxDegree + 1, maxDegree + 1))
    P[0, 0] = 1.0
    if maxDegree >= 1:
        P[1, 0] = np.sqrt(3.0) * sinLat
        P[1, 1] = np.sqrt(3.0) * cosLat
    for n in range(2, maxDegree + 1):
        P[n, n] = np.sqrt((2.0 * n + 1.0) / (2.0 * n)) * cosLat * P[n - 1, n - 1]
        P[n, n - 1] = np.sqrt(2.0 * n + 1.0) * sinLat * P[n - 1, n - 1]
        for m in range(0, n - 1):
            coeffA = np.sqrt(((2.0 * n - 1.0) * (2.0 * n + 1.0)) / ((n - m) * (n + m)))
            coeffB = np.sqrt(((2.0 * n + 1.0) * (n + m - 1.0) * (n - m - 1.0)) / ((2.0 * n - 3.0) * (n - m) * (n + m)))
            P[n, m] = coeffA * sinLat * P[n - 1, m] - coeffB * P[n - 2, m]
    # apply cnm and snm
    # U_nsph = (mu/r) * sum_{n=2}^{N} sum_{m=0}^{min(n,maxOrder)} (Re/r)^n
    #          * Pbar_nm * (Cnm*cos(m*lon) + Snm*sin(m*lon))

    reOverR = reM / rM
    reOverRn = reOverR * reOverR  # start at n=2
    total = 0.0
    for n in range(2, maxDegree + 1):
        mMax = min(n, maxOrder)
        for m in range(0, mMax + 1):
            c = gravityModel.cCoeffs[n, m]
            s = gravityModel.sCoeffs[n, m]
            if c == 0.0 and s == 0.0:
                continue
            total += reOverRn * P[n, m] * (c * np.cos(m * lon) + s * np.sin(m * lon))
        reOverRn *= reOverR
    uNsphJPerKg = (muM3S2 / rM) * total

    return (vRelMps ** 2) / 2.0 - centrifugalJPerKg - (muM3S2 / rM) - uNsphJPerKg

#detect perigee
def detectPerigeeSpans(times: np.ndarray, posKm: np.ndarray,
                        minRadiusIncreaseKm: float = 0.002, checkWindowSec: float = 60.0,
                        minSeparationSec: float = 1000.0):
    """
    Locates perigee-bounded orbit spans: local minima of
    r(t) = |position| 
    
    Returns a list of (t0Idx, t1Idx) index pairs, one per consecutive
    accepted-perigee-to-accepted-perigee span (i.e. one span per orbit).
    """

    r = np.linalg.norm(posKm[:, :3], axis=1)  
    n = len(r)
    candidates = [i for i in range(1, n - 1) if r[i] < r[i - 1] and r[i] <= r[i + 1]]

    accepted = []
    for i in candidates:
        j = np.searchsorted(times, times[i] + checkWindowSec, side="left")
        j = min(j, n - 1)
        if r[j] - r[i] >= minRadiusIncreaseKm:
            accepted.append(i)

    merged = []
    cluster = []
    for i in accepted:
        if cluster and times[i] - times[cluster[-1]] > minSeparationSec:
            merged.append(min(cluster, key=lambda k: r[k]))
            cluster = []
        cluster.append(i)
    if cluster:
        merged.append(min(cluster, key=lambda k: r[k]))

    return [(merged[k], merged[k + 1]) for k in range(len(merged) - 1)]
    
def mergeSpansByOrbitCount(spans, nOrbits: int):
    """
    Groups consecutive perigee-to-perigee spans (each one orbit) into chunks of exactly nOrbits spans each
    Any trailing incomplete chunk is folded into the previous full chunk instead of being reported as its
    own shorter-than-intended, more noise-sensitive estimate.
    """
    if not spans:
        return []
    nOrbits = max(1, nOrbits)
    merged = [
        (spans[k][0], spans[min(k + nOrbits, len(spans)) - 1][1])
        for k in range(0, len(spans), nOrbits)
    ]
    if len(merged) > 1:
        lastCount = len(spans) - nOrbits * (len(merged) - 1)
        if lastCount < nOrbits:
            prevStart, _ = merged[-2]
            _, lastEnd = merged[-1]
            merged[-2] = (prevStart, lastEnd)
            merged.pop()
    return merged

def orbitalPeriodSec(smaKm: float, muKm3S2: float) -> float:
    """Keplerian orbital period (s): T = 2*pi*sqrt(a^3/mu). smaKm is
    spacecraftConfig.orbKm (the SMA, not an altitude - see
    gmatWrapper.py's sat.SetField("SMA", spaceConf.orbKm))."""
    return 2.0 * np.pi * np.sqrt(smaKm ** 3 / muKm3S2)
def fixedLengthSpans(times: np.ndarray, spanSec: float):
    """
    Chops the series into consecutive, non-overlapping windows of ~spanSec seconds each, purely by elapsed
    time from the start of the data. The trailing remainder is folded into the last full span rather than dropped
    """
    n = len(times)
    if n < 2:
        return []
    spans = []
    startIdx = 0
    while True:
        endIdx = int(np.searchsorted(times, times[startIdx] + spanSec, side="left"))
        if endIdx >= n:
            break
        if endIdx == startIdx:
            endIdx += 1  # degenerate guard: spanSec shorter than one sample
        spans.append((startIdx, endIdx))
        startIdx = endIdx
    if not spans:
        return [(0, n - 1)]  # not even one full span fits - best-effort single span over everything
    if startIdx < n - 1:
        lastStart, _ = spans[-1]
        spans[-1] = (lastStart, n - 1)
    return spans

class windowEDRDensitySource(CoordStoredDensitySource):
    """
    Energy-Dissipation-Rate density inversion:
    Computes specific orbital energy (in the Earth-fixed rotating frame)
    at every sample, picks measurement spans, and attributes each span's energy loss
    This happens after the following:
    Subtracting SRP and third-body (Sun/Moon) work, since those
    aren't captured by the epsilon state function - to drag:

      rho_eff = -2*m*[(eps(t1)-eps(t0)) - deltaEpsNonDrag] / integral(Cd*A*Vrel^3 dt)

    where deltaEpsNonDrag is the SRP + third-body
    specific power over the span. 

    coords: 
    shape (N, 6 + 3*len(config.forceModelConfig.thirdBodies)).
    Columns 0:6 are [x,y,z,vx,vy,vz] km,km/s (ECI/EarthMJ2000Eq). 
    Columns 6+3*i:6+3*i+3 are
    the i-th body in config.forceModelConfig.thirdBodies' [x,y,z] km
    position (ECI), in that same list's order: sourced from
    gmatWrapper.GMATEngine.getSunMoon() via propagateDurationByReportStep's
    4th return value, concatenated by the caller.

    config.densityConfig.spanOrbits sets how long each measurement span
    is, in units of orbital periods, and switches HOW spans are found:
      - a whole number: spans are real perigee-to-perigee
      - anything else (0.5, 0.25, 1.5, ...): perigee detection is skipped
        entirely, spans are fixed-length chunks of spanOrbits orbital
        periods.

    coords is whatever the caller supplies - clean truth or already
    noise-perturbed GNSS fixes; noise injection lives in driver.py now, not
    here. Unless applyNoiseFilter=False, every call runs coords' satellite
    position/velocity (NOT the third-body columns) through
    noiseFilter.extendedKalmanFilter before anything else is computed from
    it. applyNoiseFilter defaults to True (the filter is always-on for a
    normal/noisy estimator); driver.py's no-noise diagnostic passes
    applyNoiseFilter=False so that comparison stays a measure of pure EDR
    algorithm error, uncontaminated by the filter's own dynamics-mismatch
    bias (the filter still assumes GNSS-level measurement uncertainty even
    when the input happens to be exact truth, so it would otherwise pull a
    perfectly good state estimate toward its own lower-fidelity point-mass+J2
    dynamics model for no reason).
    """

    def __init__(self, config: Config, applyNoiseFilter: bool = True):
        self.cd = config.spacecraftConfig.cdNominal
        self.areaM2 = config.spacecraftConfig.dragAreaM2
        self.massKg = config.spacecraftConfig.dryMassKg
        self.crNominal = config.spacecraftConfig.crNominal
        self.srpAreaM2 = config.spacecraftConfig.srpAreaM2
        self.useSrp = config.forceModelConfig.useSrp
        self.thirdBodies = config.forceModelConfig.thirdBodies  # ordered list - must match coords' column layout
        self.startDatetime = gmatEpochToDatetime(config.spacecraftConfig.epoch)
        self.gravityModel = getGravityModel(config)
        self.maxOrder = config.forceModelConfig.gravityOrder
        self.perigeeNoiseGateMinRadiusIncreaseKm = config.densityConfig.perigeeNoiseGateMinRadiusIncreaseM / 1000.0
        self.perigeeNoiseGateCheckWindowSec = config.densityConfig.perigeeNoiseGateCheckWindowSec
        self.perigeeMinSeparationSec = config.densityConfig.perigeeMinSeparationSec
        self.spanOrbits = config.densityConfig.spanOrbits
        self.orbitalPeriodSec = orbitalPeriodSec(config.spacecraftConfig.orbKm, self.gravityModel.muKm3S2)
        self.thirdBodyMuKm3S2 = getThirdBodyMu(config)  # live from GMAT, not hardcoded - see gmatWrapper.getThirdBodyMu
        self.noiseFilter = extendedKalmanFilter(config) if applyNoiseFilter else None

    # Coords should contain time, {satellite pos, vel}, {third Body pos} - see class docstring
    def getDensities(self, times: np.ndarray, coords: np.ndarray):
        n = len(times)
        satPosKm = coords[:, 0:3]
        satVelKmps = coords[:, 3:6]
        thirdBodyKm = {
            name: coords[:, 6 + 3 * i: 6 + 3 * i + 3]
            for i, name in enumerate(self.thirdBodies)
        }
        # coords' satellite position/velocity is whatever the caller measured
        # applyNoiseFilter=False (driver.py's no-noise diagnostic).
        if self.noiseFilter is not None:
            filteredState = self.noiseFilter.filter(satPosKm, satVelKmps, times)
            satPosKm, satVelKmps = filteredState[:, 0:3], filteredState[:, 3:6]
        # energy + relative-wind
        # speed + non-drag specific power at every sample
        energyJPerKg = np.empty(n)
        vRelMps = np.empty(n)
        nonDragPowerMps3 = np.zeros(n)
        for i in range(n):
            # conversions to current frame
            epochDt = self.startDatetime + datetime.timedelta(seconds=float(times[i]))

            # true-pole-axis vRel
            vRel = atmosphereRelativeVelocityTrueAxisKmps(satPosKm[i], satVelKmps[i], epochDt)
            vRelMpsVec = vRel * 1000.0
            vRelMps[i] = float(np.linalg.norm(vRelMpsVec))
            energyJPerKg[i] = specificOrbitalEnergyJPerKg(satPosKm[i], vRel, epochDt, self.gravityModel, self.maxOrder)

            # third body initialization
            for name in self.thirdBodies:
                aTbMps2 = thirdBodyAccelerationMps2(satPosKm[i], thirdBodyKm[name][i], self.thirdBodyMuKm3S2[name])
                nonDragPowerMps3[i] += float(np.dot(aTbMps2, vRelMpsVec))
            # SRP addition
            if self.useSrp and "Sun" in thirdBodyKm:
                aSrpMps2 = srpAccelerationMps2(satPosKm[i], thirdBodyKm["Sun"][i], self.crNominal,
                                                self.srpAreaM2, self.massKg)
                # add SRP to power dif
                # EARTH ALBEDO
                nonDragPowerMps3[i] += float(np.dot(aSrpMps2, vRelMpsVec))
    

        # finds spans - see docstring for full spans vs. partial
        spanSec = self.spanOrbits * self.orbitalPeriodSec
        if abs(self.spanOrbits - round(self.spanOrbits)) < 1e-9:
            spans = detectPerigeeSpans(times, satPosKm,
                                        minRadiusIncreaseKm=self.perigeeNoiseGateMinRadiusIncreaseKm,
                                        checkWindowSec=self.perigeeNoiseGateCheckWindowSec,
                                        minSeparationSec=self.perigeeMinSeparationSec)
            spans = mergeSpansByOrbitCount(spans, int(round(self.spanOrbits)))
        else:
            spans = fixedLengthSpans(times, spanSec)

        densitiesList, denseTimesList, denseCoordsList = [], [], []
        for (i0, i1) in spans:
            # integral of Cd*A*Vrel^3 dt over the span
            integrand = self.cd * self.areaM2 * vRelMps[i0:i1 + 1] ** 3
            integral = np.trapezoid(integrand, times[i0:i1 + 1])
            if integral == 0.0:
                continue

            # isolate drag-only energy loss: subtract the
            # span's SRP + third-body work (integrated the same way as the drag)
            # from the total observed energy change before inverting for density
            deltaEpsilonTotal = energyJPerKg[i1] - energyJPerKg[i0]
            deltaEpsilonNonDrag = np.trapezoid(nonDragPowerMps3[i0:i1 + 1], times[i0:i1 + 1])
            deltaEpsilonDrag = deltaEpsilonTotal - deltaEpsilonNonDrag
            rhoEff = -2.0 * self.massKg * deltaEpsilonDrag / integral

            midIdx = (i0 + i1) // 2
            densitiesList.append(rhoEff)
            denseTimesList.append(times[midIdx])
            denseCoordsList.append(satPosKm[midIdx])

        return np.array(densitiesList), np.array(denseTimesList), np.array(denseCoordsList)

