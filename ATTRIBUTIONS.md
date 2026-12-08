# Attributions

This repository contains a mix of original work and third-party code and assets.
This file records who wrote what. It exists so that nothing here is mistaken for
my own work, and so that anyone reusing part of this repository knows which terms
apply.

My own work is MIT licensed (see [LICENSE](LICENSE)). Everything listed below as
third-party is **not** mine and **not** covered by that license.

---

## 1. GEMSTONE_CODE — satellite drag coefficient solver

This directory is an **extension of an existing research code, not an original
solver.** The underlying free-molecular-flow / gas–surface-interaction solver was
written by someone else; I added drivers on top of it and performance kernels
underneath it.

### Upstream — not my work

> Written by: Marcin D. Pilinski, February 2020
> Space Weather Technology, Research and Education Center
> Laboratory for Atmospheric and Space Physics
> University of Colorado Boulder

(from the header of `GEMSTONE_CODE/VECTOR Satellite Calculations/CD_CODE/MAIN.m`)

Upstream files, approximately 1,330 lines:

`MAIN.m`, `CD_sphere.m`, `CD_sphere2.m`, `CD_plate_effective.m`, `CD_cyl.m`,
`CD_cyl_effective.m`, `CD_triFile_effective.m`, `CD_RB_ENGINEERING4.m`,
`PLATEaeroCoeffs.m`, `sentman.m`, `schamberg_plate2.m`, `schamberg_sphere.m`,
`CLL_plate.m`, `CLL_sphere.m`, `sphere_incident_angle_weighting.m`,
`langmuirKmodel_v3.m`, `geometry_wizard.m`, `make_surface.m`, `DSMC_surface2.m`,
`obliqueCylProjection.m`

No redistribution terms were supplied with this code. It is included here because
it was provided to me to work with as part of my research team. **If you are the
rights holder and would like it removed, please open an issue and I will take it
down.** See `GEMSTONE_CODE/NOTICE.md`.

Related public documentation: <https://swx-trec.com/vector/docs>

### My work

Written by Steven G. Lewis, 2025, University of Maryland – College Park,
Gemstone Team RUBIX. Approximately 816 lines:

| File | What it is |
|---|---|
| `surfacegeometry_mx.cpp` | C++ MEX kernel — projects a 3D triangle onto the plane normal to the flow vector |
| `wrlrotator_mx.cpp` | C++ MEX kernel — stream-rewrites VRML vertex blocks to emit rotated mesh copies |
| `MonteCarlo.m` | Monte Carlo study of the error from approximating a CubeSat as a sphere |
| `StoreCoeffSurface.m` | Builds the precomputed pitch × yaw × sideslip coefficient tensor |
| `AverageStoredValue.m` | Averages a stored coefficient tensor |
| `RadMass.m` | Mass-vs-radius sizing for a target drag acceleration |
| `SphereDrag.m` | Drag force vs diameter |
| `TESTER.m` | Smoke test |

The TypeScript port of `surfacegeometry_mx.cpp` and `wrlrotator_mx.cpp` used by
this site's interactive demo (`site/src/lib/fmf/`) is likewise my own work.

### Third-party physics implemented independently

The site's demo computes a free-molecular drag coefficient from the **published**
Sentman diffuse-reflection closed form:

- Sentman, L. H. (1961). *Free Molecule Flow Theory and its Application to the
  Determination of Aerodynamic Forces.* Lockheed Missiles and Space Co.,
  LMSC-448514.
- Moe, K., & Moe, M. M. (2005). Gas–surface interactions and satellite drag
  coefficients. *Planetary and Space Science*, 53(8), 793–801.

That implementation was written from the published equations, independently of
`sentman.m`.

Atmospheric species number densities used by the demo are tabulated from the
**NRLMSISE-00** empirical model (Picone et al., 2002), a public reference model,
evaluated at fixed solar conditions that are stated on the demo page.

---

## 2. sims/gmat-edr — orbital density estimation

Written by me, with one exception.

| Component | Author |
|---|---|
| Energy-dissipation-rate inversion, Jacobi energy, span detection (`densityExtraction.py`) | Steven G. Lewis |
| Extended Kalman filter and orbital dynamics (`noiseFilter.py`) | Steven G. Lewis |
| Solar radiation pressure and conical eclipse model (`srpModel.py`) | Steven G. Lewis |
| GMAT boundary layer (`gmatWrapper.py`), driver, configuration | Steven G. Lewis |
| GNSS measurement noise models (`gnssMeasurement.py`) | Steven G. Lewis, **except** the pink (1/f) along-track noise component, contributed by a teammate |

The project's git server is hosted by another team member (infrastructure; no
code contribution).

This work is part of a University of Maryland team research project. It is
presented here as my individual contribution to that project.

### Dependencies

- **GMAT (General Mission Analysis Tool)** — NASA Goddard Space Flight Center,
  Apache License 2.0. <https://gmat.gsfc.nasa.gov/> Required for the full
  pipeline; **not vendored here** (it is a 665 MB install). The browser demo runs
  only the GMAT-free subset of the code.
- **`colorednoise`** — Felix Patzelt, MIT License.
- **NumPy** — BSD 3-Clause.

---

## 3. Game-Project — Unity FPS prototype

**All art, audio, fonts, models, and visual effects in this project are
third-party.** The original work is the gameplay code, the prefabs under
`Assets/_Unity Essentials/Prefabs/My Prefabs/`, the two ScriptableObject tuning
assets, and the scene layout.

### My work

13 C# scripts, approximately 1,013 lines, under
`Assets/_Unity Essentials/Scripts/`: `PlayerController.cs`, `healthManager.cs`,
`PlayerSettings.cs`, `playerUI.cs`, `CameraRotation.cs`, `Collectible.cs`,
`FodderEnemyController.cs`, `bigEnemy.cs`, `pistolCode.cs`, `FistCode.cs`,
`FistHitboxLogic.cs`, `WeaponController.cs`, `weaponData.cs`, `Pistol Ammo.cs`.

### Third-party — not my work

| Asset | Source | Terms |
|---|---|---|
| Unity Essentials learning pack — all textures, models, materials, VFX, shape prefabs | Unity Technologies (Unity Learn) | Unity Asset Store / Unity Learn EULA |
| Unity Starter Assets — `ThirdPersonController.cs`, `BasicRigidBodyPush.cs`, `StarterAssetsInputs.cs` (`namespace StarterAssets`), under `Source Files/` | Unity Technologies | Unity Companion License. **Not used by this game** — `PlayerController.cs` is my own replacement. |
| Space Robot Kyle — character model, animations, footstep audio | Unity Technologies | Unity Asset Store EULA |
| TextMesh Pro — shaders, font atlases, sprite assets | Unity Technologies | Unity Companion License |
| HDRI skyboxes: `kloofendal_48d_partly_cloudy_puresky`, `kloppenheim_02_puresky`, `table_mountain_2_puresky`, `overcast_soil_puresky` | [Poly Haven](https://polyhaven.com/) | CC0 (public domain) |
| Font atlases: Bangers, Caveat, Dancing Script, Exo 2, Inter, Lora, Margarine, Merriweather, Oswald, Press Start 2P, Raleway, Rye, Source Code Pro, ZCOOL KuaiLe | Google Fonts, respective designers | SIL Open Font License 1.1 — see `Assets/_Unity Essentials/Fonts/OFL.txt` |
| Liberation Sans | Red Hat / Google | SIL OFL 1.1 — see `Assets/TextMesh Pro/Fonts/LiberationSans - OFL.txt` |

The project folder is still named `_Unity Essentials` and
`ProjectSettings.asset` still carries `companyName: UnityLearn` because the
project was started from that template.

---

## 4. site/ — this portfolio website

Written by me. Third-party dependencies, each under its own license:

| Dependency | License |
|---|---|
| React, React DOM | MIT |
| React Router | MIT |
| Vite | MIT |
| TypeScript | Apache-2.0 |
| Tailwind CSS | MIT |
| Three.js | MIT |
| Recharts | MIT |
| Pyodide (loaded at runtime from jsDelivr) | Mozilla Public License 2.0 |

---

## Corrections

If anything here is misattributed, or if you hold rights to something included in
this repository and want it removed or credited differently, please open an issue
on <https://github.com/steveo5150/Portfolio-Steven> and I will fix it.
