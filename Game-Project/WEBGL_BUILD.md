# Producing the WebGL build for the portfolio site

Everything that previously stopped this project from producing a working WebGL
build is fixed in the repository. What remains is running the build itself,
which has to happen from the Unity editor.

## What was fixed, and why each one mattered

| Problem | Fix |
|---|---|
| `EditorBuildSettings.asset` listed six scenes that do not exist in this repo, and the one real scene (`6_Bonus_Custom_Scene`) was not in the list. A build would have produced an **empty player**. | Replaced the list with the real scene and its actual GUID (`9f23fd4a84396415f878719f61b600b0`). |
| `PlayerController.Start()` requested `CursorLockMode.Locked` on load. Browsers only grant the Pointer Lock API in response to a user gesture, so this **silently failed** and mouse look never worked. | Cursor capture moved to a click handler in `Update()`. Behaves identically in a standalone build. |
| Escape was the key for releasing the cursor, but the browser consumes Escape itself to exit pointer lock — so the game never saw the keypress. | Rebound to Tab, plus `OnApplicationFocus` so the game notices when the browser revokes the lock. Mouse look is now gated on the lock actually being held. |
| `webGLCompressionFormat: 0` (Brotli) with `webGLDecompressionFallback: 0`. **GitHub Pages cannot send `Content-Encoding` headers**, so a Brotli build fails to load entirely. | Set to Gzip (`1`) with decompression fallback enabled (`1`) in `ProjectSettings.asset`. The fallback makes the build decompress itself in JavaScript, so it works on any static host. |

Those Player Settings are version-controlled, so a build from this checkout
picks them up automatically — **do not change them back.**

## Steps

1. Open the project in Unity **6000.0.50f1** (exact revision `f1ef1dca8bff`).
   First import takes 5–15 minutes; there is no `Library/` cache committed.
2. `File → Build Profiles`. Add a **Web** profile. (The existing
   `New Windows Profile.asset` is standalone-only. A WebGL profile asset is not
   committed because Unity serialises it with unstable internal reference IDs
   that do not survive being hand-written.)
3. Confirm, under Player Settings → Publishing Settings:
   - **Compression Format: Gzip**
   - **Decompression Fallback: enabled**

   These should already be set from `ProjectSettings.asset`. If the editor shows
   Brotli, something reverted — fix it before building.
4. Build to a scratch directory. Expect roughly 15–30 MB; Unity strips assets
   that no scene in the build list references, so most of the 60 MB of unused
   tutorial content does not ship.
5. Copy the build output — `index.html`, `Build/`, `TemplateData/` — into
   `site/public/game/`.
6. In `site/src/demos/GameShowcase.tsx`, set `WEBGL_BUILD = true`. That is the
   only code change needed; the iframe, the click-to-start gate and the controls
   hint are already wired.
7. `cd site && npm run build` and check the demo locally before pushing.

## Checking it works

Serve the build over HTTP (not `file://`, which breaks WASM loading):

```bash
cd site && npm run build && npx vite preview --port 4173
# then open http://localhost:4173/Portfolio-Steven/projects/arena-shooter
```

Watch for:

- No `Content-Encoding` or decompression errors in the console. If you see
  them, the compression/fallback settings are wrong.
- Clicking the canvas captures the mouse and look works.
- Tab releases the cursor; clicking again re-captures it.
- No CSP violations. The site ships a strict policy via `<meta>`; `frame-src`
  is `'self'`, which is why the build must be hosted on this origin rather than
  iframed from itch.io or Unity Play.

## A note on the repository size

About 95% of this project's 60 MB is third-party Unity Essentials tutorial
content that the one real scene does not use. Stripping it would cut the folder
to under 5 MB and resolve most of the asset-redistribution questions noted in
`../ATTRIBUTIONS.md` at the same time. It is not done here because deleting
assets a scene might reference risks breaking the scene, and that needs its own
verification pass in the editor.
