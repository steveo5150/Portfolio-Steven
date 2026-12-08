import { useState } from 'react';
import { Button, Caveat, Panel } from '../components/ui.tsx';
import { repoFileUrl } from '../content/projects.ts';

/*
  Flip these two flags when the media lands. Everything else is already wired.

  WEBGL_BUILD: set true once a Unity WebGL build is committed to
    site/public/game/ (index.html + Build/). It must be produced with
    Compression Format = Gzip AND Decompression Fallback = ON -- GitHub Pages
    cannot send Content-Encoding headers, so a Brotli build simply fails to
    load, and a Gzip build without the fallback fails the same way.

  GAMEPLAY_VIDEO: set true once a capture is committed to
    site/public/media/gameplay.mp4 (plus a poster frame).
*/
const WEBGL_BUILD = false;
const GAMEPLAY_VIDEO = false;

const BASE = import.meta.env.BASE_URL;

const CODE_NOTES: { file: string; lines: string; what: string }[] = [
  {
    file: 'enemyScripts/FodderEnemyController.cs',
    lines: '188–224',
    what: 'Closed-form ballistic launch-angle solver, with a negative-discriminant fallback and a deliberate preference for the flatter of the two valid roots.',
  },
  {
    file: 'playerScripts/healthManager.cs',
    lines: '23–38',
    what: 'The dash refund on kill: the three lines that turn dash from a button into an economy.',
  },
  {
    file: 'weaponScrpts/pistolCode.cs',
    lines: '45, 64',
    what: 'Hitscan damage resolution decoupled from the cosmetic tracer, which spawns from a separate muzzle transform and travels at finite speed.',
  },
  {
    file: 'weaponScrpts/FistCode.cs',
    lines: '37–96',
    what: 'Runtime-constructed melee hitbox with its own gizmo renderer, torn down on a coroutine timer and destroyed on weapon swap so a switch cannot orphan a damage volume.',
  },
  {
    file: 'enemyScripts/bigEnemy.cs',
    lines: '1–159',
    what: 'Commit-charge state machine: telegraph, charge with overshoot, self-stun into a punish window, with a latch preventing multi-hit on one pass.',
  },
];

export default function GameShowcase() {
  const [playing, setPlaying] = useState(false);

  return (
    <div className="space-y-5">
      <Panel>
        {WEBGL_BUILD ? (
          playing ? (
            <div className="aspect-video w-full overflow-hidden bg-black">
              {/*
                Same-origin iframe. A sandbox attribute is of limited value here
                (allow-scripts + allow-same-origin together negates it), and
                Unity needs both plus pointer lock. The real mitigation is that
                there are no credentials, cookies or secrets anywhere on this
                origin for a compromised build to reach.
              */}
              <iframe
                src={`${BASE}game/index.html`}
                title="Arena shooter: playable WebGL build"
                allow="fullscreen; autoplay"
                className="size-full border-0"
              />
            </div>
          ) : (
            <div className="flex aspect-video w-full flex-col items-center justify-center gap-4 border border-[var(--colorChromeShade)] bg-[var(--colorScreen)]">
              <p className="max-w-md px-6 text-center text-sm leading-relaxed text-[var(--colorBodyText)]">
                Loads a Unity WebGL build of roughly 15–30&nbsp;MB. Mouse look needs pointer
                lock, so it starts on a click rather than on page load.
              </p>
              <Button onClick={() => setPlaying(true)}>Load and play</Button>
              <p className="text-xs text-[var(--colorMutedText)]">WASD · mouse · space ×2 · shift dash · 1/2 weapons</p>
            </div>
          )
        ) : GAMEPLAY_VIDEO ? (
          <div className="aspect-video w-full overflow-hidden bg-black">
            <video
              className="size-full"
              controls
              preload="metadata"
              poster={`${BASE}media/gameplay-poster.jpg`}
            >
              <source src={`${BASE}media/gameplay.mp4`} type="video/mp4" />
              Your browser cannot play this video.
            </video>
          </div>
        ) : (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 border border-dashed border-[var(--colorChromeShade)] bg-white px-6 text-center">
            <p className="text-3xl" aria-hidden="true">
              🎮
            </p>
            <p className="font-semibold text-[var(--colorBodyText)]">Gameplay capture coming soon</p>
            <p className="max-w-lg text-sm leading-relaxed text-[var(--colorMutedText)]">
              The code walkthrough below covers the combat systems in the meantime.
            </p>
          </div>
        )}
      </Panel>

      <Panel>
        <h3 className="mb-1 font-semibold text-[var(--colorInk)]">Where to look in the code</h3>
        <p className="mb-4 text-sm text-[var(--colorMutedText)]">
          All paths relative to{' '}
          <code className="font-mono text-xs text-[var(--colorBodyText)]">
            Game-Project/Assets/_Unity Essentials/Scripts/
          </code>
          .
        </p>
        <ul className="space-y-3">
          {CODE_NOTES.map((n) => (
            <li key={n.file} className="border-l-2 border-[var(--colorChromeShade)] pl-4">
              <p className="font-mono text-xs text-[var(--colorRoyal)]">
                {n.file}
                <span className="ml-2 text-[var(--colorMutedText)]">:{n.lines}</span>
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[var(--colorBodyText)]">{n.what}</p>
            </li>
          ))}
        </ul>
        <p className="mt-5 text-sm">
          <a
            href={repoFileUrl('Game-Project/Assets/_Unity%20Essentials/Scripts')}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[var(--colorRoyal)] underline decoration-[var(--colorRoyal)] underline-offset-2 hover:decoration-[var(--colorPlum)]"
          >
            Browse all 13 scripts on GitHub
          </a>
        </p>
      </Panel>

      <Caveat title="About the visuals">
        <p>
          Every texture, model, font, skybox and sound in this project is third-party: Unity&rsquo;s
          Essentials learning pack and Poly Haven. I wrote none of the art. What is mine is the
          gameplay code, the prefabs, the tuning assets and the encounter layout.
        </p>
      </Caveat>
    </div>
  );
}
