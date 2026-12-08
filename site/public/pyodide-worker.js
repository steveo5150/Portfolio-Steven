/**
 * Pyodide worker for the GNSS noise + Kalman filter demo.
 *
 * Runs off the main thread so a ~25 MB Pyodide download and a multi-second
 * NumPy computation never block the UI. This file lives in public/ so Vite
 * serves it verbatim -- it is loaded as a module worker, which lets it import
 * Pyodide's ESM build straight from the CDN.
 *
 * SECURITY: the only thing that ever crosses into the interpreter from the page
 * is a JSON string handed to a fixed Python function, `bridge.run`. There is no
 * code path from a message into `runPython`, `eval`, or an f-string. Even a
 * hand-crafted postMessage can only deliver JSON, which bridge.py then
 * range-clamps field by field before using any of it.
 *
 * Cross-origin isolation is deliberately not required. SharedArrayBuffer only
 * matters for Pyodide's interrupt buffer and worker-mode input(); a
 * JSON-in/JSON-out worker uses neither, so this works on GitHub Pages, which
 * cannot send COOP/COEP headers.
 *
 * Protocol
 *   in : {type:'init'}            {type:'run', id, config}
 *   out: {type:'status', phase, detail}
 *        {type:'ready', pythonVersion, numpyVersion, colorednoise}
 *        {type:'result', id, payload}
 *        {type:'error', id?, message}
 */

// Pinned exactly. The version appears here and in the CSP allowlist in
// index.html; bump both together, never float to "latest".
const PYODIDE_VERSION = '314.0.8';
const PYODIDE_BASE = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

let pyodide = null;
let runFn = null;
let initPromise = null;

const status = (phase, detail) => self.postMessage({ type: 'status', phase, detail });

async function init() {
  status('loading-runtime', `Pyodide ${PYODIDE_VERSION}`);

  const { loadPyodide } = await import(`${PYODIDE_BASE}pyodide.mjs`);
  pyodide = await loadPyodide({ indexURL: PYODIDE_BASE });

  status('loading-packages', 'NumPy');
  await pyodide.loadPackage(['numpy']);

  // colorednoise is pure Python and comes from PyPI via micropip. The pink
  // along-track component needs it; if it is unavailable the demo still runs
  // with pink noise disabled rather than failing outright.
  let colorednoise = false;
  try {
    status('loading-packages', 'colorednoise');
    await pyodide.loadPackage(['micropip']);
    const micropip = pyodide.pyimport('micropip');
    await micropip.install('colorednoise');
    colorednoise = true;
  } catch (e) {
    console.warn('[worker] colorednoise unavailable:', e);
  }

  status('loading-engine', 'simulation source');

  // Fetch the bundle relative to this worker's own URL, so it resolves under
  // the /Portfolio-Steven/ base path without hardcoding it.
  const engineUrl = new URL('engine/edr-engine.json', self.location.href);
  const res = await fetch(engineUrl);
  if (!res.ok) throw new Error(`engine bundle: HTTP ${res.status}`);
  const bundle = await res.json();

  // Write each module into Pyodide's virtual filesystem and put it on the path.
  pyodide.FS.mkdirTree('/engine');
  for (const [name, source] of Object.entries(bundle.files)) {
    pyodide.FS.writeFile(`/engine/${name}`, source, { encoding: 'utf8' });
  }

  status('starting-engine', 'importing modules');

  // The only runPython call in this file, and it contains no caller input.
  await pyodide.runPythonAsync(`
import sys
if "/engine" not in sys.path:
    sys.path.insert(0, "/engine")
import bridge
`);

  runFn = pyodide.runPython('bridge.run');

  const versions = pyodide.runPython(`
import sys, numpy, json
json.dumps({"python": sys.version.split()[0], "numpy": numpy.__version__})
`);

  const v = JSON.parse(versions);
  self.postMessage({
    type: 'ready',
    pythonVersion: v.python,
    numpyVersion: v.numpy,
    colorednoise,
  });
}

self.onmessage = async (ev) => {
  const msg = ev.data ?? {};

  try {
    if (msg.type === 'init') {
      initPromise ??= init();
      await initPromise;
      return;
    }

    if (msg.type === 'run') {
      initPromise ??= init();
      await initPromise;

      // JSON.stringify here is the boundary. Whatever `config` is, it becomes
      // inert text before Python sees it, and bridge.run re-validates it.
      const configJson = JSON.stringify(msg.config ?? {});
      const started = performance.now();
      const payload = runFn(configJson);
      const elapsedMs = performance.now() - started;

      self.postMessage({
        type: 'result',
        id: msg.id,
        payload: JSON.parse(payload),
        elapsedMs,
      });
      return;
    }
  } catch (e) {
    self.postMessage({
      type: 'error',
      id: msg.id,
      message: e instanceof Error ? e.message : String(e),
    });
  }
};
