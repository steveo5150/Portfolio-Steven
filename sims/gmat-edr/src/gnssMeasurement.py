#develops gnss measurements from truth model.

import numpy as np
from config import Config
from typing import NamedTuple
from abc import ABC, abstractmethod
import colorednoise as cn


defaultConfig = Config().noiseGaussianGNSSConfig
#may alter to not store error as it is a simple computation away
class GNSSMeasurement(NamedTuple):
    truePosKm: np.ndarray
    trueVelKmps: np.ndarray
    sensePosKm: np.ndarray
    senseVelKmps: np.ndarray
    errPosKm: np.ndarray
    errVelKmps: np.ndarray

class MeasurementNoiseModel(ABC):
    """Interface every GNSS noise model must implement."""

    @abstractmethod
    def measure(self, truePosKm: np.ndarray, trueVelKmps: np.ndarray) -> GNSSMeasurement:
        ...

    
#currently alters pure position, no pseudrange or other measurements, based on product sheet
class noiseGaussianInjectorGNSS(MeasurementNoiseModel):
    """Gaussian GNSS noise injection"""
    def __init__(self, gnssConfig : Config = defaultConfig, rng : np.random.Generator = None):
        self.gnssConfig = gnssConfig
        self.rng = rng if rng is not None else np.random.default_rng(gnssConfig.randomSeed)
        

    #takes in pos/vel for a single sample (3,) or a whole batch (N,3); returns matching-shape GNSS measurement with injected gaussian error
    def measure(self, truePosKm : np.ndarray, trueVelKmps : np.ndarray) -> GNSSMeasurement:
        truePosKm = np.asarray(truePosKm)
        trueVelKmps = np.asarray(trueVelKmps)
        posKmErr = self.gaussianErrorKm(self.gnssConfig.GNSSProductSigmaM, truePosKm.shape)
        velKmpsErr = self.gaussianErrorKm(self.gnssConfig.velocitySigmaMps, trueVelKmps.shape)
        sensePosKm = truePosKm + posKmErr
        senseVelKmps = trueVelKmps + velKmpsErr
        return GNSSMeasurement(truePosKm, trueVelKmps, sensePosKm, senseVelKmps, posKmErr, velKmpsErr)

    #generates error from sigmaM, matching the given shape
    def gaussianErrorKm(self, sigmaM : float, shape) -> np.ndarray:
        sigmaKm = sigmaM / 1000
        return self.rng.normal(loc=0.0, scale=sigmaKm, size=shape)


def generate_base_noise(N, cfg, rng):
    if cfg.anisotropic_noise:
        radial = rng.normal(0, cfg.sigma_R, N)
        cross = rng.normal(0, cfg.sigma_C, N)
        along = rng.normal(0, cfg.sigma_T, N)
    else:
        sigma = np.mean([cfg.sigma_R, cfg.sigma_C, cfg.sigma_T])
        radial = rng.normal(0, sigma, N)
        cross = rng.normal(0, sigma, N)
        along = rng.normal(0, sigma, N)

    return radial, cross, along


def apply_ar1(noise, cfg):
    alpha = np.exp(-cfg.dt / cfg.decay_time)

    correlated_noise = np.zeros_like(noise, dtype=float)
    correlated_noise[0] = noise[0]

    for i in range(1, len(noise)):
        correlated_noise[i] = (
            alpha * correlated_noise[i - 1]
            + np.sqrt(1 - alpha**2) * noise[i]
        )

    return correlated_noise


def apply_pink_noise(noise, rng=None):
    # rng is threaded through to colorednoise explicitly. Without it,
    # powerlaw_psd_gaussian draws from numpy's GLOBAL random state rather than
    # the seeded Generator PODNoiseModel was constructed with -- which silently
    # made every pink run non-reproducible, and (worse) broke the paired-seed
    # control in noiseModelComparisonSim, where the whole point is that the
    # gaussian and pink arms see the same draw so any difference is
    # attributable to noise-model structure rather than luck.
    pink = cn.powerlaw_psd_gaussian(exponent=1, size=len(noise), random_state=rng)
    return pink * np.std(noise)


def transform_to_position_error(position, velocity, radial, cross, along):
    radial_direction = position / np.linalg.norm(position, axis=1)[:, None]

    cross_direction = np.cross(position, velocity)
    cross_direction /= np.linalg.norm(cross_direction, axis=1)[:, None]

    along_direction = np.cross(cross_direction, radial_direction)

    return (
        radial[:, None] * radial_direction
        + cross[:, None] * cross_direction
        + along[:, None] * along_direction
    )


class PODNoiseModel(MeasurementNoiseModel):
    def __init__(self, config, rng=None):
        self.cfg = config.noiseGaussianGNSSConfig
        self.rng = rng if rng is not None else np.random.default_rng()

    #expects a batch over N samples (shape (N,3)) - AR1/pink-noise correlation
    #only make sense across a time series, not a single sample
    def measure(self, truePosKm, trueVelKmps):
        truePosKm = np.asarray(truePosKm)
        trueVelKmps = np.asarray(trueVelKmps)
        position = truePosKm * 1000
        velocity = trueVelKmps * 1000
        N = len(position)

        radial, cross, along = generate_base_noise(N, self.cfg, self.rng)

        if self.cfg.pink_noise:
            along = apply_pink_noise(along, self.rng)

        if self.cfg.ar1_correlation:
            radial = apply_ar1(radial, self.cfg)
            cross = apply_ar1(cross, self.cfg)
            along = apply_ar1(along, self.cfg)

        if self.cfg.along_track_bias:
            along += self.cfg.bias_T

        # Apply GDOP scaling (to be implemented)
        # if self.cfg.gdop_scaling:
        #     ...

        position_error = transform_to_position_error(position, velocity, radial, cross, along)

        sensePosKm = (position + position_error) / 1000
        errPosKm = position_error / 1000
        senseVelKmps = trueVelKmps          # velocity error not modeled here
        errVelKmps = np.zeros_like(trueVelKmps)
        return GNSSMeasurement(truePosKm, trueVelKmps, sensePosKm, senseVelKmps, errPosKm, errVelKmps)
