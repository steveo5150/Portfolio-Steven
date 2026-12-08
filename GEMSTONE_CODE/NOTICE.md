# NOTICE — third-party code in this directory

**Most of the code in this directory is not mine.**

The free-molecular-flow / gas–surface-interaction solver under
`VECTOR Satellite Calculations/CD_CODE/` was written at the Laboratory for
Atmospheric and Space Physics, University of Colorado Boulder. From the header of
`MAIN.m`:

```
%Written by:Marcin D. Pilinski, February 2020
%           Space Weather Technology, Research and Education Center
%           Laboratory for Atmospheric and Space Physics
%           University of Colorado Boulder
```

No license or redistribution terms were supplied with that code. It is present
here because it was provided to me to work with as a member of University of
Maryland Gemstone Team RUBIX.

**If you hold the rights to this code and would prefer it not be distributed
here, please open an issue at
<https://github.com/steveo5150/Portfolio-Steven> and I will remove it.**

Public documentation for the upstream project: <https://swx-trec.com/vector/docs>

---

## What I actually wrote

Written by Steven G. Lewis, 2025, University of Maryland – College Park,
Gemstone Team RUBIX:

**C++ MEX performance kernels** (these replaced pure-MATLAB hot paths):

- `surfacegeometry_mx.cpp` — projects a single 3D triangle onto the plane normal
  to a given flow direction, building an orthonormal basis from the velocity
  vector. Replaced `SURFACE_GEOMETRY2`, which was called once per triangle per
  atmospheric species per attitude.
- `wrlrotator_mx.cpp` — emits rotated copies of a VRML mesh by stream-rewriting
  the vertex block in place and passing all other file content through unchanged.

**MATLAB drivers** (these sit on top of `MAIN.m`):

- `MonteCarlo.m` — Monte Carlo quantification of the error incurred by
  approximating a non-spherical CubeSat as a sphere, across all three rotational
  axes.
- `StoreCoeffSurface.m` — builds a precomputed 4-D
  `coeffSurfaceMatrix(pitch, yaw, sideslip, {area, C_D})` tensor, because the
  full attitude sweep is O(N³) and recomputation is intractable.
- `AverageStoredValue.m` — averages a stored coefficient tensor.
- `RadMass.m` — maximum spacecraft mass that still yields a detectable drag
  signal, as a function of radius.
- `SphereDrag.m` — drag force versus sphere diameter.
- `TESTER.m` — smoke test.

Everything else in `CD_CODE/` is upstream. See
[../ATTRIBUTIONS.md](../ATTRIBUTIONS.md) for the complete file-by-file list.

---

## Build notes

The two `.cpp` files are MATLAB MEX kernels and must be compiled before any
mesh-based run (`obj_type == 4`) will work. Compiled binaries are gitignored
(`*.mex*`), so from inside `VECTOR Satellite Calculations/CD_CODE/`:

```matlab
mex surfacegeometry_mx.cpp
mex wrlrotator_mx.cpp
```

`MonteCarlo.m` writes rotated mesh copies into a `generated/` subdirectory, which
is gitignored. At the committed settings (`totalDegrees = 360`,
`degreeDelta = 1`) that is 360 files of roughly 180 KB each — about 65 MB of
scratch data. Lower `degreeDelta` resolution if you do not want that.
