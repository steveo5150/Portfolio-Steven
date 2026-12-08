/**
 * Case-study copy for every project, kept in one place so the pages stay thin.
 *
 * Ground rule for this file: nothing in here overstates what I built. Where a
 * project extends someone else's code, or where a feature genuinely is not
 * finished, it says so.
 */

export type DemoKind = 'pyodide' | 'webgl-canvas' | 'charts' | 'video' | 'none';

export interface Metric {
  label: string;
  value: string;
  note?: string;
}

export interface StorySection {
  heading: string;
  body: string[];
}

export interface Project {
  slug: string;
  title: string;
  /** One line, concrete. No "I turn ideas into reality". */
  tagline: string;
  period: string;
  context: string;
  role: string;
  stack: string[];
  /** Shown on the home page card. Two sentences at most. */
  blurb: string;
  metrics: Metric[];
  story: StorySection[];
  /** Stated plainly on the page. Reviewers trust a project more for having these. */
  limitations: string[];
  repoPath: string;
  demoKind: DemoKind;
  demoTitle?: string;
  demoNote?: string;
  accent: 'accent' | 'warm' | 'good';
}

export const PROJECTS: Project[] = [
  {
    slug: 'orbital-density',
    title: 'Thermospheric density from GNSS tracking',
    tagline:
      'Recovers upper-atmosphere density from a satellite’s own GPS fixes by differencing orbital energy instead of differentiating noisy positions.',
    period: '2026',
    context: 'University of Maryland team research project',
    role:
      'I wrote the simulation: the EDR inversion, the extended Kalman filter, the GMAT boundary layer, the SRP model, and the driver. The pink-noise along-track component of the GNSS error model was contributed by a teammate.',
    stack: ['Python', 'NumPy', 'GMAT / gmatpy', 'Pyodide', 'WebAssembly'],
    blurb:
      'Estimates LEO atmospheric density to within ~1.4% from simulated GPS tracking, using an energy-dissipation-rate inversion rather than numerical differentiation. The noise model and Kalman filter run live in your browser.',
    metrics: [
      {
        label: 'Inversion accuracy',
        // Plain hyphen-minus, matching the sign that toFixed() produces in the
        // live tiles computed from the CSVs further down the page.
        value: '-1.43%',
        note: 'no-noise diagnostic, mean over 6 spans',
      },
      { label: 'Energy conservation', value: '0.06 J/kg', note: 'std. dev. over a 6-hour propagation' },
      { label: 'Filter dynamics error', value: '0.18 m', note: 'vs GMAT over 2 orbits, 4 RK4 substeps' },
      { label: 'Gravity model', value: '20×20', note: 'JGM3 harmonics, matched truth and estimator' },
    ],
    story: [
      {
        heading: 'The problem',
        body: [
          'Thermospheric density is the largest single uncertainty in predicting LEO conjunctions and re-entry. We can measure it indirectly, because atmospheric drag visibly robs a satellite of energy — but getting at drag acceleration from tracking data normally means differentiating position twice, which amplifies measurement noise by 1/Δt and buries the signal.',
          'Energy dissipation rate sidesteps that. Instead of differentiating, it differences the specific orbital energy across an entire orbit. The drag signal over one orbit is about 80 J/kg, which is comparable to the endpoint measurement noise rather than swamped by it. Subtract off the work done by solar radiation pressure and third bodies, attribute what remains to drag, and invert for density.',
        ],
      },
      {
        heading: 'What I built',
        body: [
          'A five-stage pipeline. GMAT propagates a realistic 500 km ISS-like orbit with 20×20 JGM3 gravity, NRLMSISE-00 drag, cannonball SRP and Sun/Moon point masses, and its own NRLMSISE-00 density output at each step becomes ground truth. GPS fixes are then corrupted with a realistic precise-orbit-determination error model, filtered, inverted for density, and scored against truth.',
          'The Jacobi-energy computation needed a scalar gravitational potential, and GMAT exposes coefficients and accelerations but no potential API. So I hand-rolled a normalized (4π) associated-Legendre recursion over the same Cnm/Snm coefficients GMAT itself loaded. The normalization matters: a naive Legendre evaluation overflows well before degree 20.',
          'The extended Kalman filter is written from scratch — no filterpy, no SciPy. It integrates the state and its 6×6 state-transition matrix together under RK4, builds the process-noise covariance in closed form, computes the Kalman gain with a linear solve rather than an explicit matrix inverse, and uses the Joseph form of the covariance update for numerical robustness.',
        ],
      },
      {
        heading: 'Two bugs worth the story',
        body: [
          'The first: Jacobi energy stopped conserving. The rotating-frame energy needs Earth’s rotation axis, and I had been assuming it was the ECI z-axis. It is not — it is tilted by about 0.133° from precession, nutation and polar motion. That sounds negligible, but the gravity-harmonics term already used the true pole, so the two halves of the same expression disagreed. Pulling the true instantaneous pole from GMAT’s own model fixed it.',
          'The second was more instructive because it was not a physics bug at all. A stubborn 25–35% error refused to go away. The giveaway was that it did not shrink when I scaled up the drag signal — a genuine signal-to-residual problem would shrink, a measurement-methodology artifact would not. It turned out truth was being sampled at a single instant while the EDR estimate is a span average over a perigee-to-apogee density swing. Averaging truth over each span’s own range dropped the error to 0.3–1.6% without touching the estimator.',
        ],
      },
      {
        heading: 'Knowing when not to filter',
        body: [
          'The pipeline deliberately turns the Kalman filter off for its no-noise diagnostic run. That looks wrong until you work through it: the filter assumes GNSS-level uncertainty no matter what it is fed, so handing it exact truth drags a perfect state toward the filter’s own lower-fidelity point-mass-plus-J2 dynamics. Measured, that costs about 43% spurious error, versus 1–2% when the filter is correctly skipped.',
          'Every physical constant is derived rather than hardcoded for the same class of reason. J2 comes from the loaded JGM3 C20 coefficient via J2 = -√5·C20; μ and Earth’s radius come from GMAT’s own celestial body. That guarantees the estimator’s model and the truth propagator cannot drift apart — which is exactly the bug that produced the rotation-pole problem above.',
        ],
      },
    ],
    limitations: [
      'GMAT has no Earth-albedo radiation model. It is at least consistent between truth and estimator, so it is not a one-sided bias, but it is unmodelled.',
      'At eccentricity 0.001, J2’s short-period term produces two radius minima per orbit, so perigee-to-perigee spans come out near 0.59T / 0.41T / 0.99T rather than a clean 1.0T.',
      'EGM2008 at degree 120 (what the EDR method guide specifies) is not in this GMAT build. JGM3 at 20×20 is arguably correct anyway, since it must match the truth propagator for the harmonics term to cancel.',
      'With noise applied, mean error is around 44–54% on a 6-hour arc depending on the noise model. The inversion itself is accurate; GNSS noise propagating through the energy differencing is the dominant error term, and reducing it is the open problem.',
      'The extended Kalman filter rejects white measurement noise but does essentially nothing against the realistic correlated noise, because it assumes errors are uncorrelated in time. The interactive demo above shows this directly. Fixing it needs filter states that model the error process itself.',
    ],
    repoPath: 'sims/gmat-edr',
    demoKind: 'pyodide',
    demoTitle: 'GNSS noise and Kalman filter lab',
    demoNote:
      'Runs the project’s actual gnssMeasurement.py and noiseFilter.py in your browser under Pyodide — the same files, unmodified.',
    accent: 'accent',
  },

  {
    slug: 'satellite-drag',
    title: 'Free-molecular satellite drag solver',
    tagline:
      'Made an attitude-dependent CubeSat drag model fast enough to actually design against, with C++ kernels and a precomputed coefficient tensor.',
    period: '2025–2026',
    context: 'University of Maryland Gemstone honors research, Team RUBIX',
    role:
      'I extended an existing free-molecular-flow solver written at CU Boulder’s Laboratory for Atmospheric and Space Physics. I did not write the gas–surface-interaction physics. I wrote the two C++ MEX performance kernels underneath it and the analysis drivers on top of it.',
    stack: ['MATLAB', 'C++ (MEX)', 'VRML / mesh processing', 'TypeScript', 'Three.js'],
    blurb:
      'Profiled a research MATLAB code, moved its per-triangle hot loop into hand-written C++, then replaced an intractable O(N³) attitude sweep with a precomputed lookup tensor. The browser demo runs my projection kernel on a procedurally generated CubeSat.',
    metrics: [
      { label: 'Mesh resolution', value: '~4,900', note: 'triangles per spacecraft model' },
      { label: 'Atmospheric species', value: '5', note: 'N₂, O₂, O, He, H — density-weighted' },
      { label: 'Attitude DOF swept', value: '3', note: 'pitch × yaw × sideslip' },
      { label: 'Full 1° sweep', value: '46.7M', note: 'orientations — why the cache exists' },
    ],
    story: [
      {
        heading: 'The research question',
        body: [
          'Our team is designing a CubeSat to measure atmospheric density. Density is inferred from measured drag acceleration, but that inversion needs the ballistic coefficient — and therefore the drag coefficient times cross-sectional area — known precisely. A sphere is the gold standard here: its drag coefficient is well characterised and completely attitude-independent. A real CubeSat is a box with deployables, and its drag coefficient swings with attitude.',
          'So: how much error do you incur by approximating a tumbling CubeSat as a sphere, and what is the heaviest the spacecraft can be while still producing a drag signal above instrument noise? Answering that meant evaluating the drag model across the whole attitude space, many times.',
        ],
      },
      {
        heading: 'Making it fast enough to iterate on',
        body: [
          'At low-Earth-orbit altitudes the mean free path exceeds the spacecraft, so continuum CFD does not apply. The solver instead applies gas–surface-interaction models per triangle across a mesh of the vehicle. That inner loop runs once per triangle, per atmospheric species, per attitude — roughly 4,900 × 5 for a single orientation.',
          'I profiled it and rewrote the hot path in C++ as a MATLAB MEX kernel. It builds an orthonormal basis from the flow velocity vector and projects each 3D triangle onto the plane normal to the flow. Two details I am glad I caught: a degeneracy guard that swaps the seed vector when the primary axis comes within about 25° of the x-axis, because the cross product goes to zero there, and a divide-by-zero guard on a null velocity vector. I also kept the original function’s dummy return values so the kernel stayed signature-compatible with the upstream call site.',
          'The second kernel rotates meshes, and takes a deliberately unusual approach: it never builds a scene graph. It streams the VRML file line by line, uses a small state machine to spot the vertex block, rotates the coordinates in place, and passes every other byte through unchanged — so normals, faces and metadata survive untouched.',
        ],
      },
      {
        heading: 'Recognising the O(N³) wall',
        body: [
          'Even with the C++ kernels, the sweep is a triple-nested loop over three rotational axes. At 1° resolution that is 360³, about 46.7 million orientations, each one a full mesh evaluation. No amount of micro-optimisation fixes that complexity.',
          'So I stopped recomputing. The sweep now persists a 4-D tensor indexed by pitch, yaw and sideslip, holding projected area and drag coefficient, which downstream analysis reads in constant time. Precompute once, interpolate forever — which is the right shape for a design-iteration loop, and incidentally the reason an interactive browser demo of this is feasible at all.',
        ],
      },
      {
        heading: 'Quantifying the answer properly',
        body: [
          'The Monte Carlo study is built as a real statistical experiment rather than a single number: a seeded generator for reproducibility, independent random draws across all three rotational axes, a running-mean convergence metric against the spherical baseline, and multi-trial statistics that keep standard deviation distinct from standard error of the mean. It reports mean ± 1σ bands, not just a point estimate.',
          'The demo on this page reproduces that experiment live in your browser, on a procedurally generated CubeSat, using my projection kernel ported to TypeScript.',
        ],
      },
    ],
    limitations: [
      'The gas–surface-interaction physics is not mine. The solver was written by Marcin D. Pilinski at LASP / CU Boulder; my contribution is the two C++ kernels and the analysis drivers. See ATTRIBUTIONS.md in the repository.',
      'The browser demo uses a procedurally generated CubeSat rather than our team’s actual flight geometry, and computes drag coefficient from the published Sentman closed form implemented independently — not from the upstream solver.',
      'Free-molecular flow assumes no self-shadowing between surfaces. That is exact for a convex body and approximate once deployables are added.',
      'Running the full MATLAB solver needs a MATLAB licence and compiled MEX binaries, so it cannot run on this site. The demo is a faithful port of my own kernels, not the whole solver.',
    ],
    repoPath: 'GEMSTONE_CODE',
    demoKind: 'webgl-canvas',
    demoTitle: 'Projected area and attitude explorer',
    demoNote:
      'My C++ projection and rotation kernels, ported to TypeScript and running on a mesh generated in your browser.',
    accent: 'warm',
  },

  {
    slug: 'arena-shooter',
    title: 'Arena shooter — combat systems prototype',
    tagline:
      'A Doom-style FPS sandbox built around a closed-form ballistic solver and a dash economy that rewards pushing forward.',
    period: '2025–2026',
    context: 'Personal project',
    role:
      'All gameplay code, prefabs, tuning assets and encounter layout are mine. Every texture, model, font and sound is from Unity’s Essentials learning pack or Poly Haven — I wrote none of the art.',
    stack: ['C#', 'Unity 6', 'Universal Render Pipeline', 'ScriptableObjects'],
    blurb:
      'An in-development combat sandbox: two genuinely distinct enemy AIs, hitscan weapons with decoupled visual tracers, and a kill-refunds-dash loop. The combat architecture is real; the game loop around it is not built yet.',
    metrics: [
      { label: 'Gameplay code', value: '~1,013', note: 'lines of original C#, 13 scripts' },
      { label: 'Enemy archetypes', value: '2', note: 'ranged kiter and commit-charger' },
      { label: 'Dash charges', value: '2', note: '0.8 s recharge, refunded on kill' },
      { label: 'Engine', value: 'Unity 6', note: '6000.0.50f1, URP 17' },
    ],
    story: [
      {
        heading: 'The ballistic solver',
        body: [
          'The ranged enemy lobs projectiles at the player, and I wanted it to actually solve for the launch angle rather than lerp toward a guess. So it solves the projectile equation in closed form for the angle that lands a shot of fixed speed on a target at a given horizontal and vertical offset.',
          'Two parts of that I am happy with. The discriminant can go negative, which means the target is simply out of range for that projectile speed — so the solver checks for it and falls back to firing along the direct vector rather than producing a NaN. And when the discriminant is positive there are two valid solutions, a steep lob and a flat shot; it deliberately picks the flatter root, which reads much better in play. A companion range check gates firing entirely using the maximum-range identity v²/g, so the enemy never attempts an impossible shot.',
        ],
      },
      {
        heading: 'A dash economy, not just a dash button',
        body: [
          'Dash is a consumable resource: two charges on an independent recharge timer. The part that makes it a system rather than a feature is that killing an enemy refunds a charge.',
          'That is the same shape as Doom Eternal’s glory kills. It punishes turtling and rewards pushing into a fight, because the resource that keeps you alive is replenished only by committing. The mechanic is three lines of code and it changes how the whole sandbox plays.',
        ],
      },
      {
        heading: 'Hit resolution separated from visual feedback',
        body: [
          'The pistol resolves damage instantly with a layer-masked raycast, then separately spawns a cosmetic tracer that travels at finite speed from a different muzzle transform. Authoritative hit resolution is fully decoupled from what the player sees.',
          'That split is how shipped shooters actually work, and it is a non-obvious thing to land on. Melee is similar but opposite in character: the fist builds a trigger volume at runtime, parents it to the camera, attaches damage logic and its own debug gizmo renderer, then tears it down on a coroutine timer. Swapping weapons mid-punch destroys any live hitbox, so a weapon switch can never leave an orphaned damage volume in the world.',
        ],
      },
      {
        heading: 'Two enemies that demand different answers',
        body: [
          'The Fodder is a kiting unit with a four-branch distance-band controller: retreat while its attack cools down, approach, melee in close, or back up and lob projectiles at range. The Big Enemy is a commit-charger — it telegraphs, charges past the player with deliberate overshoot, then self-stuns into a punish window, with a latch that prevents multi-hitting on a single pass.',
          'They are different threat profiles that want different responses from the player, which makes the arena read as encounter design rather than one enemy reskinned.',
        ],
      },
    ],
    limitations: [
      'The player cannot currently die. The health component only handles the death branch for non-player entities; the player death path is still a stub.',
      'There is no main menu, pause menu, score, or win condition. The scene still carries its tutorial name.',
      'No combat audio is wired up. The footstep sounds in the project belong to an unused third-party controller.',
      'All visual and audio assets are third-party (Unity Essentials, Poly Haven). Screenshots show their art, not mine.',
      'A playable WebGL build is not embedded yet — the four blockers that prevented it are fixed, but the build itself has to be produced from the Unity editor.',
    ],
    repoPath: 'Game-Project',
    demoKind: 'video',
    demoTitle: 'Gameplay',
    demoNote: 'Playable WebGL embed is wired up and waiting on a build.',
    accent: 'good',
  },
];

export const bySlug = (slug: string): Project | undefined =>
  PROJECTS.find((p) => p.slug === slug);

export const GITHUB_USER = 'steveo5150';
export const REPO_URL = `https://github.com/${GITHUB_USER}/Portfolio-Steven`;
export const repoFileUrl = (path: string) => `${REPO_URL}/tree/main/${path}`;
