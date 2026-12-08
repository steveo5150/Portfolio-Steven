import numpy as np
from abc import ABC, abstractmethod

from config import Config
from gmatWrapper import getGravityModel


class NoiseFilterModel(ABC):

    @abstractmethod
    def filter(self, measurePosKm: np.ndarray, measureVelKmps: np.ndarray,
               measureEpoch: np.ndarray) -> np.ndarray:
        """
        measurePosKm, measureVelKmps: (N, 3) km, km/s noisy GNSS fixes.
        measureEpoch: (N,) seconds elapsed since the first sample (same convention as
        densityExtraction.py's `times` - not an absolute datetime/GMAT epoch).
        Returns (N, 6) [x, y, z, vx, vy, vz] km, km/s.
        """
        ...


def pointMassJ2AccelerationMps2(rM: np.ndarray, muM3S2: float, reM: float, j2: float) -> np.ndarray:
    """
    Point-mass + J2 (zonal, symmetry axis = ECI z) acceleration, m/s^2, Vallado's Cartesian
    form. This is the ONLY force modeled by SimpleOrbitalDynamics below - no higher-degree
    harmonics, no SRP, no third-body. Closed-form in ECI, so (unlike the full harmonic
    gradient src2/noiseFilter.py's OrbitalDynamics uses) it needs no body-fixed rotation
    lookup at all.
    """
    # unpack the position vector into its 3 ECI components
    x, y, z = rM
    # r^2 = x^2 + y^2 + z^2: squared distance from Earth's center
    r2 = x * x + y * y + z * z
    # r: the actual distance (magnitude of rM)
    r = np.sqrt(r2)
    # the point-mass gravity term's shared scale factor, mu / r^3 - multiplying this by
    # [x,y,z] gives the plain inverse-square pull straight toward Earth's center
    muOverR3 = muM3S2 / (r2 * r)
    # shared scale factor for the J2 (oblateness) correction term
    k = 1.5 * j2 * muM3S2 * reM * reM / (r2 * r2 * r)   # 3 J2 mu Re^2 / (2 r^5)
    # (z/r)^2 - how far "up" out of the equatorial plane we are, as a fraction of distance;
    # this is what makes J2's effect depend on latitude
    z2r2 = z * z / r2
    # combine the point-mass term (-muOverR3 * component) with the J2 correction
    # (-k * component * (latitude-dependent factor)) for each of x, y, z
    return np.array([
        -muOverR3 * x - k * x * (1.0 - 5.0 * z2r2),
        -muOverR3 * y - k * y * (1.0 - 5.0 * z2r2),
        -muOverR3 * z - k * z * (3.0 - 5.0 * z2r2),
    ])


class SimpleOrbitalDynamics:
    """
    Point-mass + analytic J2 acceleration/propagation, shared by extendedKalmanFilter.
    Deliberately minimal - no higher-degree harmonics, no SRP, no third-body. Add those
    (densityExtraction.py already has thirdBodyAccelerationMps2/srpModel.srpAccelerationMps2
    to reuse), or port src2/noiseFilter.py's richer OrbitalDynamics wholesale, once more
    fidelity is needed; this is "the simple version" on purpose.

    mu/Re are pulled from the configured gravity file (getGravityModel) so they match the
    truth propagator; j2 is derived from that same model's C20 coefficient, not a hardcoded
    constant, for the same reason.
    """

    def __init__(self, config: Config):
        # loads (or fetches from cache) the real gravity coefficients GMAT itself uses,
        # for config's configured gravity file (JGM3.cof by default)
        gravityModel = getGravityModel(config)
        # Earth's gravitational parameter (G * mass), converted km^3/s^2 -> m^3/s^2
        self.muM3S2 = gravityModel.muKm3S2 * 1.0e9
        # Earth's equatorial radius, converted km -> m (needed to scale the J2 term)
        self.reM = gravityModel.reKm * 1000.0
        # J2 (the dominant oblateness coefficient) derived from the loaded C20 harmonic
        # coefficient via the standard normalization relation, not a hardcoded constant
        self.j2 = -np.sqrt(5.0) * gravityModel.cCoeffs[2, 0]

    def acceleration(self, rM: np.ndarray) -> np.ndarray:
        # thin wrapper: just hands this object's own stored mu/Re/j2 to the free function
        return pointMassJ2AccelerationMps2(rM, self.muM3S2, self.reM, self.j2)

    def accelerationJacobian(self, rM: np.ndarray, hM: float = 1.0) -> np.ndarray:
        """d(accel)/d(r) by central differences - adequate for the state-transition matrix
        (the full acceleration is still used for the state itself)."""
        # will hold the 3x3 matrix of "how much does each acceleration component change
        # per unit nudge in each position component"
        G = np.empty((3, 3))
        # one column of G per position direction (x, y, z) being nudged
        for j in range(3):
            # a tiny offset vector pointing only along direction j
            d = np.zeros(3); d[j] = hM
            # central difference: (accel at r+d) - (accel at r-d), divided by the step
            # size (2*hM) - a standard numerical stand-in for the exact derivative
            G[:, j] = (pointMassJ2AccelerationMps2(rM + d, self.muM3S2, self.reM, self.j2)
                       - pointMassJ2AccelerationMps2(rM - d, self.muM3S2, self.reM, self.j2)) / (2.0 * hM)
        return G

    def rk4Step(self, x: np.ndarray, S: np.ndarray, hSec: float):
        """
        One RK4 step of the state x = [r, v] and its sensitivity matrix S (6 x 6) with
        dS/dt = F S. Returns (x, S) after hSec.
        """
        # the "derivative" function: given a state x_ and sensitivity matrix S_ at some
        # instant, returns how fast each of them is currently changing (dx_/dt, dS_/dt)
        def deriv(x_, S_):
            # split the 6-number state into its position and velocity halves
            r, v = x_[0:3], x_[3:6]
            # gravity's acceleration at the current position
            acc = self.acceleration(r)
            # F is the (linearized) state-transition rate matrix: dr/dt = v (identity
            # block), dv/dt = acceleration, whose sensitivity to r is accelerationJacobian
            F = np.zeros((6, 6))
            F[0:3, 3:6] = np.eye(3)
            F[3:6, 0:3] = self.accelerationJacobian(r)
            # rate of change of the state is [velocity, acceleration]; rate of change of
            # the sensitivity matrix is F @ S_ (the chain rule applied to "how does an
            # initial perturbation propagate")
            return np.concatenate([v, acc]), F @ S_

        # RK4: sample the derivative at 4 chosen points within the step...
        k1x, k1s = deriv(x, S)
        k2x, k2s = deriv(x + 0.5 * hSec * k1x, S + 0.5 * hSec * k1s)
        k3x, k3s = deriv(x + 0.5 * hSec * k2x, S + 0.5 * hSec * k2s)
        k4x, k4s = deriv(x + hSec * k3x, S + hSec * k3s)
        # ...then combine them in RK4's standard weighted average (1,2,2,1)/6 to get a
        # much more accurate estimate of the state (and sensitivity matrix) after hSec
        # seconds than a single, naive step would give
        return (x + (hSec / 6.0) * (k1x + 2 * k2x + 2 * k3x + k4x),
                S + (hSec / 6.0) * (k1s + 2 * k2s + 2 * k3s + k4s))

    def propagate(self, x: np.ndarray, S: np.ndarray, dtSec: float, substeps: int):
        # split the full interval dtSec into `substeps` smaller pieces - RK4 is more
        # accurate over shorter steps, so this trades more computation for less error
        h = dtSec / substeps
        for _ in range(substeps):
            x, S = self.rk4Step(x, S, h)
        return x, S


class extendedKalmanFilter(NoiseFilterModel):
    """
    Simple extended Kalman filter on the state [r (m), v (m/s)] using SimpleOrbitalDynamics
    (point-mass + J2), Measures position AND velocity directly each step with the configured GNSS
    sigmas


    Forward pass only - no RTS (backward) smoothing (yet).
    """

    def __init__(self, config: Config, sigmaPosM: float = None, sigmaVelMps: float = None,
                 processAccelSigmaMps2: float = 3.0e-4, substeps: int = 4):
        # the GNSS noise settings (used as defaults for sigmaPosM/sigmaVelMps below)
        gnssCfg = config.noiseGaussianGNSSConfig
        # builds this filter's own copy of the (point-mass + J2) dynamics model
        self.dynamics = SimpleOrbitalDynamics(config)
        # how noisy we ASSUME each GNSS position fix is (1-sigma, meters) - falls back to
        # the configured GNSS product spec if the caller doesn't override it
        self.sigmaPosM = float(sigmaPosM if sigmaPosM is not None else gnssCfg.GNSSProductSigmaM)
        # same, for velocity (1-sigma, m/s)
        self.sigmaVelMps = float(sigmaVelMps if sigmaVelMps is not None else gnssCfg.velocitySigmaMps)
        # how much we distrust our OWN dynamics model per second of propagation - the key
        # tuning knob; see the docstring above for how this default was chosen
        self.processAccelSigmaMps2 = float(processAccelSigmaMps2)
        # how many RK4 sub-steps to use per predict call (accuracy vs. speed trade-off)
        self.substeps = max(1, int(substeps))

    def _processNoise(self, dtSec: float) -> np.ndarray:
        # q is the assumed VARIANCE (sigma^2) of a small random acceleration wobble per
        # second, driving how much extra uncertainty gets injected this step
        q = self.processAccelSigmaMps2 ** 2
        I3 = np.eye(3)
        # Q is the 6x6 process-noise covariance for this one predict step - how much
        # additional uncertainty (and position/velocity cross-correlation) a wobble of
        # size q accumulates into, over dtSec seconds, under "integrate acceleration twice
        # to get position, once to get velocity" - this is the standard closed-form result
        # for that constant-white-noise-acceleration assumption
        Q = np.zeros((6, 6))
        Q[0:3, 0:3] = q * dtSec ** 4 / 4.0 * I3   # position-position block (double integral)
        Q[0:3, 3:6] = q * dtSec ** 3 / 2.0 * I3   # position-velocity cross-correlation
        Q[3:6, 0:3] = q * dtSec ** 3 / 2.0 * I3   # (symmetric to the block above)
        Q[3:6, 3:6] = q * dtSec ** 2 * I3         # velocity-velocity block (single integral)
        return Q

    def _predict(self, x: np.ndarray, dtSec: float):
        """Propagates the 6-state and returns (xPred, Phi)."""
        # starts the sensitivity matrix at the identity (an un-perturbed initial state
        # maps to an un-perturbed final state), then lets propagate() turn it into Phi
        return self.dynamics.propagate(x, np.eye(6), dtSec, self.substeps)

    def filter(self, measurePosKm: np.ndarray, measureVelKmps: np.ndarray,
               measureEpoch: np.ndarray) -> np.ndarray:
        # the measurement timestamps, as plain seconds-elapsed floats
        times = np.asarray(measureEpoch, dtype=float)
        n = len(times)
        # stack each sample's noisy [x,y,z] and [vx,vy,vz] into one 6-number measurement
        # vector per row, converting km/km-s -> m/m-s (this filter's internal units)
        z = np.hstack([np.asarray(measurePosKm, dtype=float) * 1000.0,
                       np.asarray(measureVelKmps, dtype=float) * 1000.0])   # (N, 6) m, m/s
        # R: the assumed measurement-noise covariance - diagonal, since each of the 6
        # measured numbers is assumed to have independent error
        R = np.diag([self.sigmaPosM ** 2] * 3 + [self.sigmaVelMps ** 2] * 3)
        I6 = np.eye(6)

        # pre-allocate arrays to hold, for every sample k: the predicted state/covariance
        # (before seeing that sample's measurement) and the filtered state/covariance
        # (after blending it in)
        xPred = np.empty((n, 6)); PPred = np.empty((n, 6, 6))
        xFilt = np.empty((n, 6)); PFilt = np.empty((n, 6, 6))

        # there's no "previous estimate" before the first sample, so just start from the
        # first measurement directly, with a deliberately loose uncertainty (10x R) - we
        # don't actually trust it that much, and want the filter free to correct away
        # from it quickly if the next few measurements disagree
        xPred[0] = z[0]
        PPred[0] = 10.0 * R   # loose start, free to leave the first fix

        for k in range(n):
            # PREDICT step (skipped for k=0, which starts from the raw measurement above):
            # push the previous FILTERED estimate forward through the dynamics model to
            # get this step's prediction, then grow the uncertainty by both the
            # dynamics-propagated previous uncertainty (Phi @ P @ Phi.T) and the fresh
            # process noise injected over this time gap
            if k > 0:
                dt = times[k] - times[k - 1]
                xPred[k], Phi = self._predict(xFilt[k - 1], dt)
                PPred[k] = Phi @ PFilt[k - 1] @ Phi.T + self._processNoise(dt)

            # UPDATE step: blend this step's prediction with the actual measurement.
            # Sk: how much uncertainty is riding on the comparison between prediction and
            # measurement (predicted uncertainty + measurement noise; H = I here, so the
            # predicted uncertainty maps straight across with no extra transformation)
            Sk = PPred[k] + R                                      # H = I, so H P H^T = P
            # K (Kalman gain): how much of the "surprise" (measurement minus prediction)
            # to actually act on, computed via a linear solve rather than literally
            # inverting Sk (equivalent math, better numerical behavior)
            K = np.linalg.solve(Sk.T, PPred[k].T).T                # P H^T S^-1, H = I
            # correct the predicted state by K times the residual (measured - predicted)
            xFilt[k] = xPred[k] + K @ (z[k] - xPred[k])
            # shrink the uncertainty to reflect having just incorporated new information -
            # the "Joseph form" of the covariance update, an algebraically equivalent but
            # more numerically robust rearrangement than the simple (I-K)@P version
            IK = I6 - K
            PFilt[k] = IK @ PPred[k] @ IK.T + K @ R @ K.T          # Joseph form

        # return the filtered position and velocity, converted back from this filter's
        # internal m/m-s units to the km/km-s units everything else in the pipeline uses
        return np.hstack([xFilt[:, 0:3] / 1000.0, xFilt[:, 3:6] / 1000.0])
