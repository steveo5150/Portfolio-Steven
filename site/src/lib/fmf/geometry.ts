/**
 * TypeScript port of my two MATLAB MEX kernels from GEMSTONE_CODE:
 *   surfacegeometry_mx.cpp  -> projectTriangle / projectedArea
 *   wrlrotator_mx.cpp       -> rotateZ (and the pitch/yaw/sideslip composition)
 *
 * Ported line-for-line, including both guard conditions from the original:
 *   - a zero-magnitude flow vector is treated as magnitude 1 rather than
 *     producing NaN, and
 *   - the orthonormal-basis seed vector is swapped from x to y when the primary
 *     axis comes within ~25 degrees of x, because the cross product degenerates
 *     to near-zero there.
 *
 * Only the gas-surface-interaction physics in the upstream LASP solver is NOT
 * mine and is NOT reproduced anywhere in this directory. See ATTRIBUTIONS.md.
 */

export type Vec3 = readonly [number, number, number];

/** A triangle mesh in the flat layout the MATLAB code used: 9 floats per tri. */
export interface Mesh {
  /** Flat vertex triples, 9 numbers (3 vertices x xyz) per triangle. */
  tris: Float64Array;
  triCount: number;
}

// --- small vector helpers -----------------------------------------------------

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const norm = (a: Vec3): number => Math.sqrt(dot(a, a));

const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];

/**
 * Builds the orthonormal basis {I, J, K} used to project onto the plane normal
 * to `flow`. This is the heart of surfacegeometry_mx.cpp.
 */
export function flowBasis(flow: Vec3): { I: Vec3; J: Vec3; K: Vec3 } {
  // Prevent dividing by zero if a zero vector is passed (original: Vmag = 1).
  let vmag = norm(flow);
  if (vmag === 0) vmag = 1;
  const I: Vec3 = [flow[0] / vmag, flow[1] / vmag, flow[2] / vmag];

  // Temporary vector that must NOT be parallel to I. If I is too closely
  // aligned with x, switch the seed to y to avoid a near-zero cross product.
  // |I.x| > 0.9 is about 25 degrees off the x-axis.
  const tmp: Vec3 = Math.abs(I[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];

  const jRaw = cross(I, tmp);
  let jmag = norm(jRaw);
  if (jmag === 0) jmag = 1;
  const J = scale(jRaw, 1 / jmag);

  // K completes a right-handed orthonormal set; it is already unit length.
  const K = cross(I, J);

  return { I, J, K };
}

/**
 * Projects one triangle onto the plane normal to `flow`, returning 2D
 * coordinates relative to the first vertex: u = v.J, w = v.K.
 */
export function projectTriangle(
  tri: Float64Array,
  offset: number,
  flow: Vec3,
): [number, number, number, number, number, number] {
  const { J, K } = flowBasis(flow);

  const ax = tri[offset + 0]!;
  const ay = tri[offset + 1]!;
  const az = tri[offset + 2]!;

  const out: number[] = [0, 0]; // vertex A sits at the origin by construction
  for (let v = 1; v < 3; v++) {
    const rel: Vec3 = [
      tri[offset + v * 3 + 0]! - ax,
      tri[offset + v * 3 + 1]! - ay,
      tri[offset + v * 3 + 2]! - az,
    ];
    out.push(dot(rel, J), dot(rel, K));
  }
  return out as [number, number, number, number, number, number];
}

/** Unit outward normal of triangle `i`, from the vertex winding. */
export function triangleNormal(mesh: Mesh, i: number): Vec3 {
  const o = i * 9;
  const t = mesh.tris;
  const e1: Vec3 = [t[o + 3]! - t[o]!, t[o + 4]! - t[o + 1]!, t[o + 5]! - t[o + 2]!];
  const e2: Vec3 = [t[o + 6]! - t[o]!, t[o + 7]! - t[o + 1]!, t[o + 8]! - t[o + 2]!];
  const n = cross(e1, e2);
  const m = norm(n);
  return m === 0 ? [0, 0, 0] : scale(n, 1 / m);
}

/**
 * Total area the mesh presents to the oncoming flow, in the same length units
 * squared as the mesh.
 *
 * Each triangle is projected onto the plane normal to the flow and its 2D area
 * taken (the `polyarea` step in PLATEaeroCoeffs.m). Only triangles facing into
 * the flow contribute: free-molecular flow assumes no shadowing between
 * surfaces, which is exact for a convex body and approximate once deployables
 * are added. Back-facing triangles are skipped rather than double-counted.
 */
export function projectedArea(mesh: Mesh, flow: Vec3): number {
  const { I, J, K } = flowBasis(flow);

  let area = 0;
  const t = mesh.tris;

  for (let i = 0; i < mesh.triCount; i++) {
    const n = triangleNormal(mesh, i);

    // Flow travels along +I. A surface is windward when its outward normal
    // opposes the flow direction.
    if (dot(n, I) >= 0) continue;

    const o = i * 9;
    const ax = t[o]!;
    const ay = t[o + 1]!;
    const az = t[o + 2]!;

    // Projected 2D coordinates of B and C relative to A (A is the origin).
    const b: Vec3 = [t[o + 3]! - ax, t[o + 4]! - ay, t[o + 5]! - az];
    const c: Vec3 = [t[o + 6]! - ax, t[o + 7]! - ay, t[o + 8]! - az];
    const bu = dot(b, J);
    const bw = dot(b, K);
    const cu = dot(c, J);
    const cw = dot(c, K);

    // Shoelace area of the projected triangle.
    area += Math.abs(bu * cw - cu * bw) * 0.5;
  }

  return area;
}

// --- rotations (wrlrotator_mx.cpp) -------------------------------------------

/**
 * Rotation about Z applied to (x, y) while preserving z -- the standard 2D
 * rotation matrix the MEX file applies in place to each vertex. cos/sin are
 * hoisted out of the loop exactly as in the original.
 */
export function rotateZ(mesh: Mesh, angleRad: number): Mesh {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const src = mesh.tris;
  const out = new Float64Array(src.length);

  for (let i = 0; i < src.length; i += 3) {
    const x = src[i]!;
    const y = src[i + 1]!;
    out[i] = x * c - y * s;
    out[i + 1] = x * s + y * c;
    out[i + 2] = src[i + 2]!;
  }
  return { tris: out, triCount: mesh.triCount };
}

/**
 * Full attitude as the sweep in MonteCarlo.m / StoreCoeffSurface.m treats it:
 * three independent rotational degrees of freedom. Rather than rotate the mesh
 * three times (and pay three array copies per frame), rotate the *flow vector*
 * into the body frame instead -- mathematically equivalent for projected area,
 * and it means the mesh is generated once and never touched again.
 */
export function flowInBodyFrame(pitchDeg: number, yawDeg: number, sideslipDeg: number): Vec3 {
  const p = (pitchDeg * Math.PI) / 180;
  const y = (yawDeg * Math.PI) / 180;
  const s = (sideslipDeg * Math.PI) / 180;

  // Start with flow along +x in the wind frame, then apply the inverse of each
  // body rotation in reverse order.
  let v: Vec3 = [1, 0, 0];

  // inverse yaw: about z
  v = [v[0] * Math.cos(-y) - v[1] * Math.sin(-y), v[0] * Math.sin(-y) + v[1] * Math.cos(-y), v[2]];
  // inverse pitch: about y
  v = [v[0] * Math.cos(-p) + v[2] * Math.sin(-p), v[1], -v[0] * Math.sin(-p) + v[2] * Math.cos(-p)];
  // inverse sideslip: about x
  v = [v[0], v[1] * Math.cos(-s) - v[2] * Math.sin(-s), v[1] * Math.sin(-s) + v[2] * Math.cos(-s)];

  return v;
}
