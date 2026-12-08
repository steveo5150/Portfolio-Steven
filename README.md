# Steven G. Lewis: portfolio

**→ [steveo5150.github.io/Portfolio-Steven](https://steveo5150.github.io/Portfolio-Steven/)**

Simulation and systems engineering work: thermospheric density estimation from
GNSS tracking, free-molecular satellite drag modelling, and game combat systems.
Two of the three projects have demos that run real simulation code in the
browser: one of them executes this repository's own unmodified Python under
WebAssembly.

## What is in here

| Path | What it is |
|---|---|
| [`sims/gmat-edr/`](sims/gmat-edr/) | Thermospheric density estimation from GNSS tracking data, via an energy-dissipation-rate inversion. Python + GMAT. |
| [`GEMSTONE_CODE/`](GEMSTONE_CODE/) | Free-molecular satellite drag solver. MATLAB + hand-written C++ MEX kernels. **Mostly third-party code, see [`GEMSTONE_CODE/NOTICE.md`](GEMSTONE_CODE/NOTICE.md).** |
| [`Game-Project/`](Game-Project/) | Arena shooter combat prototype. C# + Unity 6. |
| [`site/`](site/) | The portfolio website itself. React + Vite + TypeScript + Tailwind. |

## Attribution

Two of these projects build on other people's work, and this matters enough to
say on the front page rather than in a footnote:

- The **drag solver**'s gas–surface-interaction physics was written by
  Marcin D. Pilinski at the Laboratory for Atmospheric and Space Physics,
  University of Colorado Boulder. My contribution is two C++ MEX performance
  kernels and the analysis drivers on top of it: about 816 of roughly 2,150
  lines.
- The **game** contains no original art, audio, models or fonts. All of it is
  Unity's Essentials learning pack and Poly Haven. The gameplay code, prefabs,
  tuning assets and encounter layout are mine.
- The **orbital sim** is my own work, with one exception: the pink (1/f)
  along-track component of the GNSS error model was contributed by a teammate.

[`ATTRIBUTIONS.md`](ATTRIBUTIONS.md) has the complete file-by-file breakdown and
the licence terms for everything third-party. [`LICENSE`](LICENSE) (MIT) covers
only my own work.

## Running the site locally

```bash
cd site
npm ci
npm run dev        # http://localhost:5173/Portfolio-Steven/
```

```bash
npm run build      # typecheck, bundle the Python engine, build, write 404.html
npx vite preview   # serve the production build at the real base path
```

The build bundles the GMAT-free subset of `sims/gmat-edr/` into a JSON asset
that the browser demo loads into Pyodide, and copies the curated run CSVs into
`site/public/`. Both are generated, both are gitignored; the sources of truth
live under `sims/`.

## Running the simulations

Each project has its own prerequisites and its own README:

- [`sims/gmat-edr/README.md`](sims/gmat-edr/README.md): needs Python 3.9+ and a
  local GMAT R2026a install (not vendored; it is ~665 MB).
- [`GEMSTONE_CODE/NOTICE.md`](GEMSTONE_CODE/NOTICE.md): needs MATLAB and two
  compiled MEX kernels.
- [`Game-Project/WEBGL_BUILD.md`](Game-Project/WEBGL_BUILD.md): needs Unity
  6000.0.50f1.

## How the site is built and deployed

Static React, no backend. GitHub Actions builds `site/` and deploys to GitHub
Pages on every push to `main`.

There is no server, no database, no API key, no form handler, no analytics and
no cookies, so there is nothing here to breach and no personal data being
processed. The deliberate choices behind that:

- **Demos run client-side.** The orbital one loads a pinned Pyodide build in a
  Web Worker and calls a single fixed Python function with a JSON string. No
  caller-supplied text ever reaches `runPython` or `eval`, and every numeric
  field is range-clamped on both sides of the boundary.
- **Strict CSP** shipped via `<meta>`, since Pages cannot send response headers.
  `script-src` has no `'unsafe-inline'`, and the build fails if an inline
  `<script>` appears in the output.
- **Every GitHub Action is pinned to a commit SHA**, not a mutable tag.
  `permissions: {}` at the workflow level, with `pages: write` scoped to the
  deploy job alone. Dependabot watches both npm and Actions.
- **No contact email written into any page**: a `mailto:` on an indexed page
  gets scraped within days. Contact routes through LinkedIn; the résumé PDF
  carries an address for anyone who prefers email.
- **Pages has to be enabled once by hand**, under Settings, Pages, Build and
  deployment, Source, set to "GitHub Actions". This is not automatable: creating
  a Pages site needs repository administration permission, which a workflow
  token cannot be granted. `pages: write` authorises deploying to a site that
  already exists, not creating one. After that one setting, every push to `main`
  deploys on its own.
