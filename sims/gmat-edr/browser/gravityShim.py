"""
Browser substitute for gmatWrapper.getGravityModel().

WHY THIS EXISTS
---------------
src/noiseFilter.py is pure numpy apart from a single import:

    from gmatWrapper import getGravityModel

...which drags in gmatpy, a 13 MB native x86-64 extension backed by ~665 MB of
SPICE kernels and planetary ephemerides. None of that can run in WebAssembly.

But noiseFilter only ever reads THREE scalars off the returned model:

    self.muM3S2 = gravityModel.muKm3S2 * 1.0e9
    self.reM    = gravityModel.reKm * 1000.0
    self.j2     = -np.sqrt(5.0) * gravityModel.cCoeffs[2, 0]

So this module reproduces just enough of the GravityModel interface to satisfy
that, using the published JGM3 values as literals instead of parsing JGM3.cof
through GMAT's HarmonicGravity loader.

WHAT THIS CHANGES, HONESTLY
---------------------------
Nothing, for the extended Kalman filter. The filter's dynamics are point-mass +
analytic J2 only (see SimpleOrbitalDynamics' own docstring), so mu, Re and J2 are
the complete set of gravity parameters it consumes. The literals below are the
same numbers GMAT reads out of JGM3.cof, to the precision JGM3 publishes.

What this does NOT support: densityExtraction.py's 20x20 harmonic potential,
which genuinely needs the full Cnm/Snm tensor plus GMAT's coordinate converter.
That stays server-side / local-only. See ../README.md.

Reference: Tapley, B. D., et al. (1996). The Joint Gravity Model 3.
           Journal of Geophysical Research, 101(B12), 28029-28049.
"""

import numpy as np


# --- JGM3 constants -----------------------------------------------------------
# Earth gravitational parameter, km^3/s^2 (km-based, matching GMAT's
# CelestialBody.GetGravitationalConstant() convention).
JGM3_MU_KM3_S2 = 398600.4415

# Earth equatorial radius, km (GMAT's CelestialBody.GetEquatorialRadius()).
JGM3_RE_KM = 6378.1363

# Normalized C(2,0) harmonic coefficient. noiseFilter derives
# J2 = -sqrt(5) * C20, which gives J2 = 1.0826360e-3 from this value.
JGM3_C20_NORMALIZED = -4.841692151273e-04


class _ShimGravityModel:
    """Mirrors the attribute surface of gmatWrapper.GravityModel.

    Only degree 2 is populated. cCoeffs/sCoeffs are shaped (3, 3) so that
    cCoeffs[2, 0] resolves exactly as it does against the real loader, and any
    attempt to reach a higher degree raises IndexError rather than silently
    returning a wrong (zero) coefficient.
    """

    def __init__(self):
        self.muKm3S2 = JGM3_MU_KM3_S2
        self.reKm = JGM3_RE_KM
        self.maxDegree = 2

        cCoeffs = np.zeros((3, 3))
        cCoeffs[2, 0] = JGM3_C20_NORMALIZED
        self.cCoeffs = cCoeffs
        self.sCoeffs = np.zeros((3, 3))


_cached = None


def getGravityModel(config=None):
    """Drop-in replacement for gmatWrapper.getGravityModel.

    Accepts and ignores `config`: the real function keys its cache on the
    configured gravity file and degree, but this shim only knows JGM3 at
    degree 2, so there is nothing to vary.
    """
    global _cached
    if _cached is None:
        _cached = _ShimGravityModel()
    return _cached


def installAsGmatWrapper():
    """Register this module under the name `gmatWrapper` in sys.modules.

    Called by the browser bridge BEFORE importing noiseFilter, so that
    noiseFilter's `from gmatWrapper import getGravityModel` resolves here
    instead of attempting to load gmatpy. The vendored src/noiseFilter.py is
    then used completely unmodified.
    """
    import sys
    sys.modules.setdefault("gmatWrapper", sys.modules[__name__])
