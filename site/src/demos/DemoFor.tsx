import { Suspense, lazy } from 'react';

/*
  Every demo is code-split. The drag explorer pulls in Three.js and the results
  explorer pulls in Recharts; neither should be in the bundle a visitor
  downloads to read the landing page.
*/
const AttitudeExplorer = lazy(() => import('./AttitudeExplorer.tsx'));
const NoiseFilterLab = lazy(() => import('./NoiseFilterLab.tsx'));
const EdrResultsExplorer = lazy(() => import('./EdrResultsExplorer.tsx'));
const GameShowcase = lazy(() => import('./GameShowcase.tsx'));

function Loading() {
  return (
    <div
      role="status"
      className="flex min-h-64 items-center justify-center rounded-xl border border-line/80 bg-surface/70"
    >
      <p className="animate-pulse font-mono text-sm text-slate-400">loading demo…</p>
    </div>
  );
}

export default function DemoFor({ slug }: { slug: string }) {
  let demo: React.ReactNode = null;

  switch (slug) {
    case 'orbital-density':
      // Two demos: the live Pyodide lab, then the committed results from the
      // full GMAT pipeline that cannot run client-side.
      demo = (
        <div className="space-y-10">
          <NoiseFilterLab />
          <div>
            <h3 className="mb-1 text-xl font-semibold tracking-tight text-white">
              Results from the full pipeline
            </h3>
            <p className="mb-5 max-w-3xl text-sm leading-relaxed text-slate-400">
              The part that needs GMAT, and therefore cannot run in your browser: real
              propagation, real NRLMSISE-00 truth, and the energy-dissipation density inversion.
              These are committed outputs from a local run.
            </p>
            <EdrResultsExplorer />
          </div>
        </div>
      );
      break;
    case 'satellite-drag':
      demo = <AttitudeExplorer />;
      break;
    case 'arena-shooter':
      demo = <GameShowcase />;
      break;
    default:
      return null;
  }

  return <Suspense fallback={<Loading />}>{demo}</Suspense>;
}
