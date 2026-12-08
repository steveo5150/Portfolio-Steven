# Wraps GMAT API for data purposes and extraction - no other file should directly touch gmat

import os
import sys
import datetime
import re
import numpy as np

from config import Config
defaultCfg = Config()
if defaultCfg.gmatBinDir not in sys.path:
    sys.path.insert(0, defaultCfg.gmatBinDir)

try:
    import gmatpy as gmat
except ImportError as e:
    raise ImportError(
        f"gmatpy could not be imported from '{defaultCfg.gmatBinDir}'. "
        "Check config.gmatBinDir points at the folder containing GMAT's "
        "compiled Python module (usually <GMAT_ROOT>/bin)."
    ) from e


# dateTime conversions    
GMAT_EPOCH_STRPTIME = "%d %b %Y %H:%M:%S.%f"

#instance counter
_engineInstanceCounter = 0

def gmatEpochToDatetime(epochStr: str) -> datetime.datetime:
    """Parses GMAT's UTCGregorian epoch string into a Python datetime."""
    return datetime.datetime.strptime(epochStr, GMAT_EPOCH_STRPTIME)


def datetimeToGmatEpoch(dt: datetime.datetime) -> str:
    """
    Formats a Python datetime as a GMAT UTCGregorian epoch string.
    GMAT displays milliseconds (3 digits), but Python's datetime carries
    microseconds (6 digits), so this truncates to milliseconds explicitly
    rather than relying on %f (which would print 6 digits).
    """
    millis = dt.microsecond // 1000
    return dt.strftime("%d %b %Y %H:%M:%S") + f".{millis:03d}"

class GMATEngine:
    """owns one spacecraft, forcemodel, environment, etc."""
    def __init__(self, config: Config = defaultCfg, engineId: str = None):
        global _engineInstanceCounter
        if engineId is None:
            _engineInstanceCounter += 1
            engineId = f"e{_engineInstanceCounter}"
        self.engineId = engineId
        self.config = config
        self.sat = None
        self.fm = None
        self.started = False
        self.startGMAT()
        self.startSpacecraft()
        self.startForceModel()
        self.startPropagator()
        self.initialize()
    #Helper
    def nameAppend(self, baseName: str) -> str:
        """Suffix a GMAT object name with this engine's unique id."""
        return f"{baseName}_{self.engineId}"

    def startGMAT(self):
        startupPath = self.config.gmatStartupFile
        if (self.started == False):
            if os.path.exists(startupPath) == False:
                raise FileNotFoundError(
                    f"GMAT API startup file not found at '{startupPath}'. "
                    "Point config.gmatStartupFile at your api_startup_file.txt."
                )
            gmat.Setup(self.config.gmatStartupFile)
            self.started = True

    def startSpacecraft(self):
        # Name
        spaceConf = self.config.spacecraftConfig
        if spaceConf.coordSys != "EarthMJ2000Eq":
            # getDensity()/getSunMoon() feed getCartesian()'s position and
            # the third bodies' GetMJ2000Position() straight into GMAT calls
            # that are documented to operate in MJ2000Eq coordinates - mixing
            # that with a different configured frame would silently be wrong.
            # Converting generically (CoordinateConverter + a constructed
            # AxisSystem) isn't implemented yet, so fail instead.
            raise NotImplementedError(
                f"spacecraftConfig.coordSys={spaceConf.coordSys!r} is not supported - "
                "getDensity()/getSunMoon() assume 'EarthMJ2000Eq'."
            )
        sat = gmat.Construct("Spacecraft", self.nameAppend(spaceConf.name))
        # Orbit
        sat.SetField("CoordinateSystem", spaceConf.coordSys)
        sat.SetField("SMA", spaceConf.orbKm)
        sat.SetField("ECC", spaceConf.ecc)
        sat.SetField("INC", spaceConf.incDeg)
        sat.SetField("RAAN", spaceConf.raanDeg)
        sat.SetField("AOP", spaceConf.aopDeg)
        sat.SetField("TA", spaceConf.taDeg)
        sat.SetField("DateFormat", spaceConf.epochFormat)
        sat.SetField("Epoch", spaceConf.epoch)
        sat.SetField("DisplayStateType", "Keplerian")
        
        # Physical properties
        sat.SetField("DryMass", spaceConf.dryMassKg)
        sat.SetField("Cd", spaceConf.cdNominal)
        sat.SetField("DragArea", spaceConf.dragAreaM2)
        sat.SetField("SRPArea", spaceConf.srpAreaM2)
        sat.SetField("Cr", spaceConf.crNominal)

        self.sat = sat
    def startForceModel(self):
        # planet
        forceConf = self.config.forceModelConfig
        fm = gmat.Construct("ForceModel", self.nameAppend("FM"))
        fm.SetField("CentralBody", forceConf.centralBody)

        #gravity
        gravity = gmat.Construct("GravityField", self.nameAppend("EarthGrav"))
        gravity.SetField("BodyName", forceConf.centralBody)
        gravity.SetField("Degree", forceConf.gravityDegree)
        gravity.SetField("Order", forceConf.gravityOrder)
        gravity.SetField("PotentialFile", forceConf.gravityModelFile)
        fm.AddForce(gravity)

        # flags
        if forceConf.useDrag:
            # metadata only
            drag = gmat.Construct("DragForce", self.nameAppend("Drag"))
            drag.SetField("AtmosphereModel", forceConf.atmosphereModel)
            # actual model
            atmosphere = gmat.Construct(forceConf.atmosphereModel, self.nameAppend("Atmos"))
            drag.SetReference(atmosphere)
            ################################
            # gmat.Construct() only returns a bare GmatBase handle for
            # plugin-provided models like NRLMSISE00
            # Give it a solar system/central body, since it
            # doesn't inherit those from the ForceModel/DragForce.
            # Used for probing density
            atmosphere = gmat.AtmosphereModel.SetClass(atmosphere)
            atmosphere.SetSolarSystem(gmat.GetSolarSystem())
            atmosphere.SetCentralBody(gmat.GetSolarSystem().GetBody(forceConf.centralBody))
            ########################################
            self.atmosphereModelObj = atmosphere
            fm.AddForce(drag)
        else:
            self.atmosphereModelObj = None
        
        if forceConf.useSrp:
            srp = gmat.Construct("SolarRadiationPressure", self.nameAppend("SRP"))
            fm.AddForce(srp)

        # used for extraction of third-body positions
        self.thirdBodyObjs = {}
        for body in forceConf.thirdBodies:
            third = gmat.Construct("PointMassForce", self.nameAppend(f"{body}PM"))
            third.SetField("BodyName", body)
            fm.AddForce(third)
            self.thirdBodyObjs[body] = gmat.GetSolarSystem().GetBody(body)
        fm.SetSolarSystem(gmat.GetSolarSystem())
        self.fm = fm



    def startPropagator(self):
        # timesteps, integrator, runtime
        propConfig = self.config.propagationConfig
        propagator = gmat.Construct("Propagator", self.nameAppend("Prop"))
        integrator = gmat.Construct(propConfig.integrator, self.nameAppend("Integrator"))
        propagator.SetReference(integrator)
        propagator.SetField("Accuracy", propConfig.accuracy)
        propagator.SetField("MinStep", propConfig.minStep)
        propagator.SetReference(self.fm)
        propagator.SetField("InitialStepSize", propConfig.stepSizeSec)
        self.propagator = propagator
    def initialize(self):
        # The `self.propagator` needs to be told which object(s) it is actually propagating 
        self.propagator.AddPropObject(self.sat)
        # initialized
        gmat.Initialize()
        self.propagator.PrepareInternals()
        # GetPropagator() returns the internal Propagator object that actually exposes Step()/GetState()
        self.gator = self.propagator.GetPropagator()
        # self.gator.Step() advances its own internal state vector directly
        # and never syncs self.sat, so sat.GetEpoch() would stay frozen at
        # this value forever. getEpoch() reconstructs the live epoch from
        # this baseline plus gator.GetTime() (elapsed seconds since here).
        self.epochBaseA1Mjd = self.sat.GetEpoch()

    # get epoch time
    def getEpoch(self) -> float:
        """Returns the spacecraft's current epoch (A1ModJulian), matching
        the state getCartesian() returns. self.sat.GetEpoch() alone is stale
        after step(): see the comment on epochBaseA1Mjd in initialize()."""
        return self.epochBaseA1Mjd + self.gator.GetTime() / 86400.0
    # get density from propagator
    def getDensity(self) -> float:
        """Returns atmospheric density (kg/m^3) at the spacecraft's current
        position and epoch, from the force model's AtmosphereModel - the same
        model instance the DragForce uses during propagation."""
        if self.atmosphereModelObj is None:
            raise RuntimeError("getDensity() requires forceModelConfig.useDrag=True")
        positionKm = self.getCartesian()[:3].tolist()
        epoch = self.getEpoch()
        density = [0.0]
        self.atmosphereModelObj.Density(positionKm, density, epoch, 1)
        return density[0]
    # get third body positions dict of body: position
    def getSunMoon(self) -> dict:
        """Returns {bodyName: [x, y, z] km} at the spacecraft's current
        epoch, for each configured third body (forceModelConfig.thirdBodies),
        in the same MJ2000Eq frame/origin as getCartesian()."""
        epoch = self.getEpoch()
        return {
            name: np.array(body.GetMJ2000Position(epoch).GetDataVector())
            for name, body in self.thirdBodyObjs.items()
        }
    # return where sat
    def getCartesian(self) -> np.ndarray:
        """Returns [x, y, z, vx, vy, vz] in km, km/s."""
        state = self.gator.GetState()
        return np.array(state[:6], dtype=float)


    def step(self, stepSec: float):
        """advance propagator by stepSec seconds"""
        self.gator.Step(stepSec)

    def propagateDurationByReportStep(self, durationSec: float, stepSec: float, reportStepSec: float):
        """
        Propagate forward integrating every stepSec, but only recording state
        (and, if drag is enabled, true density from getDensity()) every
        reportStepSec - reportStepSec may be larger than stepSec, unlike
        a dense per-step recording this does not record on every integration step.
        Returns: times (s since start), coords [x,y,z,vx,vy,vz] km,km/s,
        truthDensities (kg/m^3, np.nan if forceModelConfig.useDrag is False),
        thirdBodyKm (dict of {bodyName: (nReportSteps+1, 3) km array} - one
        entry per forceModelConfig.thirdBodies, from getSunMoon()),
        all sampled every reportStepSec.
        """
        nFineSteps = int(round(durationSec / stepSec))
        fineStepsPerReport = int(round(reportStepSec / stepSec))
        nReportSteps = nFineSteps // fineStepsPerReport

        times = np.zeros(nReportSteps + 1)
        coords = np.zeros((nReportSteps + 1, 6))
        truthDensities = np.full(nReportSteps + 1, np.nan)
        thirdBodyKm = {name: np.zeros((nReportSteps + 1, 3)) for name in self.thirdBodyObjs}
        coords[0, :] = self.getCartesian()
        if self.atmosphereModelObj is not None:
            truthDensities[0] = self.getDensity()
        for name, posKm in self.getSunMoon().items():
            thirdBodyKm[name][0] = posKm

        reportIdx = 1
        for i in range(1, nFineSteps + 1):
            self.step(stepSec)
            if i % fineStepsPerReport == 0:
                times[reportIdx] = i * stepSec
                coords[reportIdx, :] = self.getCartesian()
                if self.atmosphereModelObj is not None:
                    truthDensities[reportIdx] = self.getDensity()
                for name, posKm in self.getSunMoon().items():
                    thirdBodyKm[name][reportIdx] = posKm
                reportIdx += 1

        return times, coords, truthDensities, thirdBodyKm


class GravityModel:
    """
    Normalized spherical-harmonics gravity coefficients, up to maxDegree,
    as loaded by GMAT's own gmat.HarmonicGravity parser. muKm3S2/reKm are
    km-based (km^3/s^2, km), matching gmat's CelestialBody convention.
    """

    def __init__(self, muKm3S2: float, reKm: float, cCoeffs: np.ndarray, sCoeffs: np.ndarray, maxDegree: int):
        self.muKm3S2 = muKm3S2
        self.reKm = reKm
        self.cCoeffs = cCoeffs  # (maxDegree+1, maxDegree+1)
        self.sCoeffs = sCoeffs
        self.maxDegree = maxDegree


_gmatStartedForGravity = False
def ensureGmatStarted(config: Config):
    """
    getGravityModel() can be called before any GMATEngine exists, but
    gmat.HarmonicGravity/gmat.GetSolarSystem() both require gmat.Setup() to
    have already run
    """
    global _gmatStartedForGravity
    if not _gmatStartedForGravity:
        startupPath = config.gmatStartupFile
        if not os.path.exists(startupPath):
            raise FileNotFoundError(
                f"GMAT API startup file not found at '{startupPath}'. "
                "Point config.gmatStartupFile at your api_startup_file.txt."
            )
        gmat.Setup(startupPath)
        _gmatStartedForGravity = True


def loadGravityModel(path: str, muKm3S2: float, reKm: float, bodyName: str, maxDegree: int) -> GravityModel:
    """
    Loads a .cof gravity file via GMAT's own HarmonicGravity parser and pulls out the normalized Cnm/Snm
    coefficients up to maxDegree.
    """
    harmonicGravity = gmat.HarmonicGravity(path, "", reKm, muKm3S2, bodyName, True)
    cCoeffs = np.zeros((maxDegree + 1, maxDegree + 1))
    sCoeffs = np.zeros((maxDegree + 1, maxDegree + 1))
    # Cnm/Snm are time-invariant, the reference epoch doesn't matter.

    # currently using jgm3
    jday = 2451545.0  # J2000.0
    for n in range(maxDegree + 1):
        for m in range(n + 1):
            cCoeffs[n, m] = harmonicGravity.Cnm(jday, n, m)
            sCoeffs[n, m] = harmonicGravity.Snm(jday, n, m)
    return GravityModel(muKm3S2, reKm, cCoeffs, sCoeffs, maxDegree)


# keyed by (path, degree), so repeated calls for the same gravity file/degree
# reuse the already-loaded GravityModel instead of re-probing gmat.HarmonicGravity
gravityModelCache = {}
def getGravityModel(config: Config) -> GravityModel:
    """
    Returns the GravityModel for config's configured gravity file/degree,
    loading it via loadGravityModel() on first use and caching it in gravityModelCache.
    """
    forceConf = config.forceModelConfig
    path = os.path.join(os.path.dirname(config.gmatBinDir), "data", "gravity", "earth", forceConf.gravityModelFile)
    key = (path, forceConf.gravityDegree)
    if key not in gravityModelCache:
        ensureGmatStarted(config)
        body = gmat.GetSolarSystem().GetBody(forceConf.centralBody)
        muKm3S2 = body.GetGravitationalConstant()
        reKm = body.GetEquatorialRadius()
        gravityModelCache[key] = loadGravityModel(path, muKm3S2, reKm, forceConf.centralBody, forceConf.gravityDegree)
    return gravityModelCache[key]


# keyed by bodyName, same caching reasoning as gravityModelCache
thirdBodyMuCache = {}
def getThirdBodyMu(config: Config) -> dict:
    """
    Returns {bodyName: muKm3S2} for every body in
    config.forceModelConfig.thirdBodies, read from GMAT's own
    CelestialBody objects via the same GetGravitationalConstant() call
    getGravityModel() above already uses for the central body's own mu.
    """
    ensureGmatStarted(config)
    result = {}
    for name in config.forceModelConfig.thirdBodies:
        if name not in thirdBodyMuCache:
            body = gmat.GetSolarSystem().GetBody(name)
            thirdBodyMuCache[name] = body.GetGravitationalConstant()
        result[name] = thirdBodyMuCache[name]
    return result



# keyed by bodyName - the CoordinateSystem/CoordinateConverter objects are
# stateless/reusable, so this avoids reconstructing them on every call
bodyFixedConverterCache = {}
def eciPositionToBodyFixedKm(rEciKm: np.ndarray, epochDt: datetime.datetime,
                              bodyName: str = "Earth", config: Config = defaultCfg) -> np.ndarray:
    """
    Converts an ECI (MJ2000Eq) position to bodyName's body-fixed frame via
    GMAT's own CoordinateConverter, GMAT's actual Earth-orientation model
    (precession/nutation/rotation).
    Returns [x, y, z] km.
    """
    ensureGmatStarted(config)
    if bodyName not in bodyFixedConverterCache:
        eciCS = gmat.Construct("CoordinateSystem", f"{bodyName}EciForDensity", bodyName, "MJ2000Eq")
        bfCS = gmat.Construct("CoordinateSystem", f"{bodyName}BodyFixedForDensity", bodyName, "BodyFixed")
        gmat.Initialize()
        bodyFixedConverterCache[bodyName] = (eciCS, bfCS, gmat.CoordinateConverter())
    eciCS, bfCS, converter = bodyFixedConverterCache[bodyName]
    mjd = gmat.TimeSystemConverter.Instance().ConvertGregorianToMjd(datetimeToGmatEpoch(epochDt))
    inState = [float(rEciKm[0]), float(rEciKm[1]), float(rEciKm[2]), 0.0, 0.0, 0.0]
    outState = [0.0] * 6
    converter.Convert(mjd, inState, eciCS, outState, bfCS)
    return np.array(outState[:3], dtype=float)


def truePoleUnitVectorEci(epochDt: datetime.datetime, bodyName: str = "Earth",
                           config: Config = defaultCfg) -> np.ndarray:
    """
    Returns bodyName's TRUE instantaneous rotation-pole direction, 
    as a unit vector in ECI (MJ2000Eq) coordinates, at epochDt

    Needed because EARTH_ROTATION_RATE_RAD_S-based code assumes Earth spins exactly about the ECI z-axis,
    but the true pole is tilted a small but non-negligible amount away from z by real 
    precession/nutation/polar motion 

    GetLastRotationMatrix() returns a gmat_py.Rmatrix33 with no exposed
    GetElement()/__getitem__: its elements are extracted by parsing its
    str() repr (row-major).
    """
    ensureGmatStarted(config)
    if bodyName not in bodyFixedConverterCache:
        eciCS = gmat.Construct("CoordinateSystem", f"{bodyName}EciForDensity", bodyName, "MJ2000Eq")
        bfCS = gmat.Construct("CoordinateSystem", f"{bodyName}BodyFixedForDensity", bodyName, "BodyFixed")
        gmat.Initialize()
        bodyFixedConverterCache[bodyName] = (eciCS, bfCS, gmat.CoordinateConverter())
    eciCS, bfCS, converter = bodyFixedConverterCache[bodyName]
    mjd = gmat.TimeSystemConverter.Instance().ConvertGregorianToMjd(datetimeToGmatEpoch(epochDt))
    inState = [1.0, 0.0, 0.0, 0.0, 0.0, 0.0]
    outState = [0.0] * 6
    converter.Convert(mjd, inState, eciCS, outState, bfCS)
    nums = [float(x) for x in re.findall(r"-?\d+\.?\d*(?:[eE][+-]?\d+)?", str(converter.GetLastRotationMatrix()))]
    rotMatrix = np.array(nums).reshape(3, 3)
    return rotMatrix[2, :]

    