# Config file used by gmatWrapper to set up environment and spacecrafts
# used to alter things about the environment/spacecrafts easily
# Eventually portable to a UI.

import os

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Overall Config
class Config:
    def __init__(self):
        # GMAT paths: resolved relative to this project (GMAT/ is gitignored,
        # copy a local GMAT install there before running)
        self.gmatBinDir = os.path.join(PROJECT_ROOT, "GMAT", "R2026a", "bin")
        self.gmatStartupFile = os.path.join(self.gmatBinDir, "api_startup_file.txt")
        self.outputDir = os.path.join(PROJECT_ROOT, "outputs")
        
        self.spacecraftConfig = spacecraftConfig()
        self.forceModelConfig = forceModelConfig()
        self.propagationConfig = propagationConfig()
        self.noiseGaussianGNSSConfig = noiseGaussianGNSSConfig()
        self.monteCarloConfig = monteCarloConfig()
        self.densityConfig = densityConfig()




class spacecraftConfig:
    def __init__(self):
        # Name
        self.name = "Sat"                   # Satellite name
        # Orbit definitions
        self.coordSys = "EarthMJ2000Eq"     # Earth mean equator equinox coord system - GMAT standard
        self.orbKm = 6878.137               # orbit distance: Earth radius (6378.137 km) + 500 km altitude
        self.ecc = 0.001                    # Eccentricity: near-zero (do not set to e=0, makes things like periapsis undefined)
        self.incDeg = 51.6                  # Inclination: matches the ISS
        self.raanDeg = 0.0                  # Right ascension of ascending node: fixes where in the orbital plane the sim starts
        self.aopDeg = 0.0                   # Argument of perigee: 0, since ecc is ~0 makes "perigee" nearly undefined/irrelevant anyway
        self.taDeg = 0.0                    # True anomaly: arbitrary starting point along the orbit (0 = start at the ref point)
        self.epochFormat = "UTCGregorian"   # Set standard to calendar date/time format for the Epoch field below (GMAT standard is Julian-date formats)
        self.epoch = "01 Jan 2024 00:00:00.000"     # Simulation start date/time (UTC): Matters for nrlmsis atmosphere estimation and earth phase

        # Physical properties (nominal / "true" values)
        self.dryMassKg = 2          # Spacecraft mass: drives drag sensitivity
        self.cdNominal = 2.3        # Drag coefficient: typical free-molecular CubeSat value (2.2-2.4)
        self.dragAreaM2 = 0.07      # Cross-sectional area exposed (m^2): ~1U CubeSat scale
        self.srpAreaM2 = 0.07       # Area used for solar radiation pressure: reuses the drag area as a simplification
        self.crNominal = 1.4        # Solar radiation pressure reflectivity coefficient: 1.4 is a typical default, only used when useSrp is True (1.0 is pure black, 2.0 is true mirror)


class forceModelConfig:
    """Toggle individual perturbation terms on/off, and pick models by name."""

    def __init__(self):
        self.centralBody = "Earth"           # Which body's gravity dominates the force model: Earth (duh)
        self.gravityDegree = 20              # Spherical-harmonic gravity expansion degree: # of grid lines to section parts of globe with higher/lower gravity
        self.gravityOrder = self.gravityDegree      # Spherical-harmonic order: matches gravityDegree (creates degree x order square grid) 
        self.gravityModelFile = "JGM3.cof"   # Gravity potential coefficient file, relative to GMAT_DATA/gravity/earth/ (widely-used Earth gravity model)

        # useDrag/atmosphereModel here configure GMAT's NATIVE
        # likely won't be used, and may have to go in and override the drag development
        self.useDrag = True 
        
        # Truth is read from this model
        self.atmosphereModel = "NRLMSISE00"  # GMAT's own NRLMSISE-00 implementation (libMsise00 plugin)
        
        self.useSrp = True  # Solar radiation pressure toggle: included for completeness/realism as a secondary perturbation

        self.thirdBodies = ["Sun", "Luna"]  # Third-body gravitational perturbers: Sun and Moon are the dominant third-body effects at LEO

class propagationConfig:
    def __init__(self):
        self.integrator = "RungeKutta89"  # High-order (8th/9th-order) adaptive Runge-Kutta integrator, GMAT's most accurate general-purpose propagator
        self.durationSec = 6 * 3600.0     # Total propagation duration: 6-hour baseline run, long enough to show meaningful position/density error growth, may tune to be a few exact orbits
        self.stepSizeSec = 60.0           # used for both propagation and position measurement times
        self.reportStepSec = self.stepSizeSec * 1         # Sampling cadence for how often measurements returned Should be a multiple of stepsec
        self.minStep = 0.0                  # set minimum propagator step deprecated
        self.accuracy = 1.0e-12             # set accuracy of propagator
class monteCarloConfig:
    def __init__(self):
        self.nOrbits = 10 # number of orbits of independent monte carlo runs

# deprecated

# class noiseGaussianGNSSConfig:
#     def __init__(self):
#         self.GNSSProductSigmaM = 1.2            # 1-sigma, per axis, defined in GNSS product sheet (RMS translates 1 to 1)
#         self.velocitySigmaMps = 0.03            # 1-sigma, per axis, GNSS-derived velocity error
#         self.randomSeed = 69                    # Seed for the GNSS noise RNG: fixed for reproducible runs

class noiseGaussianGNSSConfig:
    def __init__(self):
        # Existing GNSS noise settings
        self.GNSSProductSigmaM = 1.2
        self.velocitySigmaMps = 0.03
        self.randomSeed = 69

        # Anisotropic position noise (meters)
        self.sigma_R = 0.1
        self.sigma_C = 0.2
        self.sigma_T = 0.4

        # Noise component toggles
        self.anisotropic_noise = True
        self.pink_noise = True
        self.ar1_correlation = True
        self.gdop_scaling = False
        self.along_track_bias = False

        # Temporal noise parameters (seconds)
        self.dt = 60.0
        self.decay_time = 700.0

        # Constant along-track bias (meters)
        self.bias_T = -0.5


class densityConfig:
    def __init__(self):
        # windowEDRDensitySource's measurement-span length, in units of orbital
        # periods: a whole number uses real perigee-to-perigee orbit detection,
        # anything fractional (0.5, 0.25, ...) uses fixed-length chunks instead.
        self.spanOrbits = 1.0

        # windowEDRDensitySource's perigee-to-perigee span detection (EDR guide Step 3) -
        # only used when spanOrbits is a whole number, see above
        self.perigeeNoiseGateMinRadiusIncreaseM = 2.0   # accept a candidate perigee only if r increases by >= this much
        self.perigeeNoiseGateCheckWindowSec = 60.0      # over this many seconds afterward
        self.perigeeMinSeparationSec = 500.0           # merge-guard: candidate perigees closer than this are treated as one