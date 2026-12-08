/**
 * Procedural CubeSat mesh generator.
 *
 * Generated in the browser at runtime rather than loading my research team's
 * actual flight geometry. The team's meshes are their unpublished spacecraft
 * design; a parametric box built to the published CubeSat standard makes the
 * same engineering point without putting their design on a public page.
 *
 * Dimensions follow the CubeSat Design Specification: a 1U unit is a 10 cm
 * cube. Deployable panels are a generic representative configuration, not
 * anyone's actual layout.
 */

import type { Mesh, Vec3 } from './geometry.ts';

const U = 0.1; // one CubeSat unit, metres

export interface CubeSatOptions {
  /** 1U, 2U, 3U ... extends along the body z-axis. */
  units: number;
  /** Add two deployable panels, which is what makes drag attitude-dependent. */
  deployables: boolean;
  /** Panel span as a multiple of the body width. */
  panelSpan?: number;
}

/** Appends an axis-aligned box as 12 triangles with outward-facing winding. */
function pushBox(
  out: number[],
  cx: number,
  cy: number,
  cz: number,
  hx: number,
  hy: number,
  hz: number,
): void {
  // Eight corners.
  const v: Vec3[] = [
    [cx - hx, cy - hy, cz - hz],
    [cx + hx, cy - hy, cz - hz],
    [cx + hx, cy + hy, cz - hz],
    [cx - hx, cy + hy, cz - hz],
    [cx - hx, cy - hy, cz + hz],
    [cx + hx, cy - hy, cz + hz],
    [cx + hx, cy + hy, cz + hz],
    [cx - hx, cy + hy, cz + hz],
  ];

  // Each face as two triangles, wound counter-clockwise seen from outside so
  // the cross-product normal points away from the body. The projected-area
  // calculation relies on that winding to tell windward from leeward.
  const faces: [number, number, number][] = [
    [0, 2, 1], [0, 3, 2], // -z
    [4, 5, 6], [4, 6, 7], // +z
    [0, 1, 5], [0, 5, 4], // -y
    [2, 3, 7], [2, 7, 6], // +y
    [1, 2, 6], [1, 6, 5], // +x
    [0, 4, 7], [0, 7, 3], // -x
  ];

  for (const [a, b, c] of faces) {
    for (const idx of [a, b, c]) {
      const p = v[idx]!;
      out.push(p[0], p[1], p[2]);
    }
  }
}

export function makeCubeSat(opts: CubeSatOptions): Mesh {
  const { units, deployables, panelSpan = 2.2 } = opts;
  const out: number[] = [];

  const half = U / 2;
  const halfLen = (units * U) / 2;

  // Main bus.
  pushBox(out, 0, 0, 0, half, half, halfLen);

  if (deployables) {
    // Two thin panels extending along +y and -y, centred on the bus.
    const panelHalfSpan = (panelSpan * U) / 2;
    const panelThickness = 0.002;
    const panelHalfLen = halfLen * 0.85;
    const yOffset = half + panelHalfSpan;

    pushBox(out, 0, yOffset, 0, panelThickness, panelHalfSpan, panelHalfLen);
    pushBox(out, 0, -yOffset, 0, panelThickness, panelHalfSpan, panelHalfLen);
  }

  const tris = new Float64Array(out);
  return { tris, triCount: tris.length / 9 };
}

/** Physical reference values for the generated body. */
export function cubeSatProperties(opts: CubeSatOptions) {
  const { units, deployables, panelSpan = 2.2 } = opts;

  const busVolume = U * U * units * U;
  const busMass = units * 1.33; // CDS mass limit guidance, ~1.33 kg per U

  // Radius of the sphere with the same volume as the bus, which is the
  // baseline the Monte Carlo study compares against.
  const equivalentSphereRadius = Math.cbrt((3 * busVolume) / (4 * Math.PI));

  return {
    units,
    deployables,
    panelSpan,
    massKg: busMass,
    busVolumeM3: busVolume,
    equivalentSphereRadiusM: equivalentSphereRadius,
    equivalentSphereAreaM2: Math.PI * equivalentSphereRadius ** 2,
  };
}
