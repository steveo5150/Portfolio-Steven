# SRP affect determnaton - conical shadow function, also gives specifc energy for SRP work.
# Sun position is NOT derived here, but passed in.

# maybe add moon?
import numpy as np

AU_KM = 149597870.7         # Astronomical unit in KM
SUN_RADIUS_KM = 696000.0    # Sun Radius in km
EARTH_RADIUS_KM = 6378.137  # Earth Radius in km
P_SRP_1AU_NPM2 = 4.56e-6    # solar radiation pressure at 1 AU, N/m^2


def circleOverlapArea(r1: float, r2: float, d: float) -> float:
    """
    Area of intersection of two circles with radii r1, r2 and center
    separation d (the square root term is a form of Heron's formula).

    Formula (partial overlap):

        A =   r1^2 * arccos( (d^2 + r1^2 - r2^2) / (2*d*r1) )
            + r2^2 * arccos( (d^2 + r2^2 - r1^2) / (2*d*r2) )
            - 0.5 * sqrt( (-d + r1 + r2)
                        * ( d + r1 - r2)
                        * ( d - r1 + r2)
                        * ( d + r1 + r2) )

    Special cases:

        d >= r1 + r2       ->  A = 0                    (no overlap)
        d <= |r1 - r2|     ->  A = pi * min(r1, r2)^2   (one inside the other)
    """
    if d >= r1 + r2:
        return 0.0
    if d <= abs(r1 - r2):
        return np.pi * min(r1, r2) ** 2
    term1 = r1 ** 2 * np.arccos(np.clip((d * d + r1 * r1 - r2 * r2) / (2 * d * r1), -1.0, 1.0))
    term2 = r2 ** 2 * np.arccos(np.clip((d * d + r2 * r2 - r1 * r1) / (2 * d * r2), -1.0, 1.0))
    term3 = 0.5 * np.sqrt(max(0.0, (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2)))
    return term1 + term2 - term3

def shadowFactor(posSatKm : np.ndarray, posSunKm : np.ndarray) -> float:
    """
    takes Sun/Sat position to determine how much sun the sat is getting
    returns a factor [0,1]. 1 is full sun, 0 is none (total umbra as they say)
    Can't treat earth as flat plate, so must use arcsin.
    """
    
    # get triangle side lengths for calculations
    posSatToSunKm = posSunKm - posSatKm
    distSatSunKm = np.linalg.norm(posSatToSunKm)
    distSatKm = np.linalg.norm(posSatKm)

    # get angular sizes of Earth/Sun
    angSunRad = np.arcsin(np.clip(SUN_RADIUS_KM/distSatSunKm, -1.0, 1.0))
    angEarthRad = np.arcsin(np.clip(EARTH_RADIUS_KM/distSatKm, -1.0, 1.0))

    # law of cosines separation:
    # Formula
    cosSep = np.dot(posSatToSunKm, -posSatKm) / (distSatKm * distSatSunKm)
    sepRad = np.arccos(np.clip(cosSep, -1.0, 1.0))
    if sepRad >= angSunRad + angEarthRad:
        return 1
    sunDiskArea = np.pi * angSunRad ** 2
    overlap = circleOverlapArea(angSunRad, angEarthRad, sepRad)
    return np.clip(1.0 - overlap / sunDiskArea, 0,1.0)



def srpAccelerationMps2(rSatKm: np.ndarray, rSunKm: np.ndarray,
                         cr: float, areaM2: float, massKg: float) -> np.ndarray:
    """
    Cannonball-model SRP acceleration, ECI frame, m/s^2.
    """
    # distances and normalized sun direction vector
    rSatToSunKm = rSunKm - rSatKm
    dSatSunKm = np.linalg.norm(rSatToSunKm)
    uSunHat = rSatToSunKm / dSatSunKm

    # put in terms of AU
    dEarthSunAu = np.linalg.norm(rSunKm) / AU_KM
    nu = shadowFactor(rSatKm, rSunKm)
    #pressure * dist for vector of acceleration magnitude, in satellite direction
    pressureAtDistNPm2 = P_SRP_1AU_NPM2 / (dEarthSunAu ** 2)
    accelMagMps2 = nu * pressureAtDistNPm2 * cr * (areaM2 / massKg)
    return -accelMagMps2 * uSunHat


def srpSpecificPowerMps3(rSatKm: np.ndarray, vRelKmps: np.ndarray, rSunKm: np.ndarray,
                          cr: float, areaM2: float, massKg: float) -> float:
    """
    Rate of specific mechanical energy change due to SRP:
      d(eps_SRP)/dt = a_SRP . v_rel   (W/kg == m^2/s^3)
    Uses the SAME co-rotating relative velocity the rest of the EDR
    energy formula uses.
    """
    aSrpMps2 = srpAccelerationMps2(rSatKm, rSunKm, cr, areaM2, massKg)
    vRelMps = np.asarray(vRelKmps, dtype=float) * 1000.0
    return float(np.dot(aSrpMps2, vRelMps))

