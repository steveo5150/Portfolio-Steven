/**
 * Free-molecular drag coefficient from the published Sentman diffuse-reflection
 * closed form.
 *
 * IMPORTANT: this is an independent implementation written from the published
 * equations, NOT a port of sentman.m in GEMSTONE_CODE. That file is part of the
 * upstream LASP solver and is not mine to redistribute or translate. The
 * underlying result is standard, widely reproduced literature:
 *
 *   Sentman, L. H. (1961). Free Molecule Flow Theory and its Application to the
 *   Determination of Aerodynamic Forces. Lockheed Missiles and Space Co.,
 *   LMSC-448514.
 *
 *   Moe, K., & Moe, M. M. (2005). Gas-surface interactions and satellite drag
 *   coefficients. Planetary and Space Science, 53(8), 793-801.
 *
 * Model assumptions: fully diffuse re-emission, a single accommodation
 * coefficient, and no shadowing between surfaces.
 */

const K_B = 1.380649e-23; // Boltzmann constant, J/K

/** Atomic/molecular masses of the five modelled species, kg. */
export const SPECIES_MASS_KG = {
  N2: 4.6528299e-26,
  O2: 5.3120356e-26,
  O: 2.656_017_8e-26,
  He: 6.6465e-27,
  H: 1.6737e-27,
} as const;

export type SpeciesKey = keyof typeof SPECIES_MASS_KG;

/** Number densities per species, m^-3. */
export type NumberDensities = Record<SpeciesKey, number>;

/**
 * Speed ratio s = V / sqrt(2 k T / m): the ratio of bulk flow speed to the most
 * probable thermal speed of the incident species.
 */
export function speedRatio(speedMps: number, tempK: number, massKg: number): number {
  return speedMps / Math.sqrt((2 * K_B * tempK) / massKg);
}

/**
 * Drag coefficient of a sphere in free-molecular flow with diffuse reflection.
 *
 * Cd = (2s^4 + 2s^2 - 1)/(sqrt(pi) s^3) * exp(-s^2)
 *      + (4s^4 + 4s^2 - 1)/(2 s^4) * erf(s)
 *      + (2 sqrt(pi) / (3 s)) * sqrt(Tr / T_inf)
 *
 * The first two terms are the specular/incident momentum transfer; the third is
 * the re-emission contribution, which depends on the reflected-gas temperature
 * Tr and therefore on the energy accommodation coefficient.
 */
export function sphereCd(
  speedMps: number,
  tempK: number,
  massKg: number,
  accommodation: number,
  wallTempK: number,
): number {
  const s = speedRatio(speedMps, tempK, massKg);
  if (!Number.isFinite(s) || s <= 0) return 0;

  // Reflected-gas temperature: Tr = (m/(3k)) V^2 (1 - alpha) + alpha * Tw.
  // alpha = 1 means full accommodation, so the gas leaves at the wall
  // temperature; alpha = 0 means it retains its incident energy.
  const tr = (massKg / (3 * K_B)) * speedMps ** 2 * (1 - accommodation) + accommodation * wallTempK;

  const s2 = s * s;
  const s3 = s2 * s;
  const s4 = s2 * s2;

  const incident =
    ((2 * s4 + 2 * s2 - 1) / (Math.sqrt(Math.PI) * s3)) * Math.exp(-s2) +
    ((4 * s4 + 4 * s2 - 1) / (2 * s4)) * erf(s);

  const reemission = ((2 * Math.sqrt(Math.PI)) / (3 * s)) * Math.sqrt(tr / tempK);

  return incident + reemission;
}

/**
 * Density-weighted drag coefficient across all five species.
 *
 * This weighting is not cosmetic: at CubeSat altitudes atomic oxygen dominates
 * momentum transfer, and treating the thermosphere as one average gas gives a
 * materially wrong answer.
 */
export function mixtureCd(
  densities: NumberDensities,
  speedMps: number,
  tempK: number,
  accommodation: number,
  wallTempK: number,
): { cd: number; rhoTotal: number; perSpecies: Record<SpeciesKey, number> } {
  const keys = Object.keys(SPECIES_MASS_KG) as SpeciesKey[];

  let rhoTotal = 0;
  const massDensity: Record<string, number> = {};
  for (const k of keys) {
    const rho = densities[k] * SPECIES_MASS_KG[k];
    massDensity[k] = rho;
    rhoTotal += rho;
  }

  const perSpecies = {} as Record<SpeciesKey, number>;
  let cd = 0;
  for (const k of keys) {
    const cdk =
      densities[k] > 0
        ? sphereCd(speedMps, tempK, SPECIES_MASS_KG[k], accommodation, wallTempK)
        : 0;
    perSpecies[k] = cdk;
    if (rhoTotal > 0) cd += (cdk * (massDensity[k] ?? 0)) / rhoTotal;
  }

  return { cd, rhoTotal, perSpecies };
}

/** Ballistic coefficient B = m / (Cd * A), kg/m^2. */
export function ballisticCoefficient(massKg: number, cd: number, areaM2: number): number {
  if (cd <= 0 || areaM2 <= 0) return Number.NaN;
  return massKg / (cd * areaM2);
}

/** Drag acceleration magnitude, m/s^2. */
export function dragAcceleration(
  rhoKgM3: number,
  cd: number,
  areaM2: number,
  speedMps: number,
  massKg: number,
): number {
  return (0.5 * rhoKgM3 * cd * areaM2 * speedMps ** 2) / massKg;
}

/**
 * Abramowitz & Stegun 7.1.26 rational approximation to erf, max absolute error
 * 1.5e-7 -- far below the model uncertainty in any gas-surface interaction
 * coefficient, and it avoids pulling in a numerics dependency.
 */
export function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-ax * ax);
  return sign * y;
}
