import { Link } from 'react-router-dom';
import { PROJECTS, REPO_URL } from '../content/projects.ts';
import { PROFILE, hasLink } from '../content/profile.ts';
import { Badge, Panel, SectionHeading, ExternalLink } from '../components/ui.tsx';

/*
  Full literal class strings, never interpolated fragments. Tailwind scans
  source text for complete class names, so `group-hover:${x}` would compile to
  nothing and the styles would silently vanish.
*/
const ACCENT_RING: Record<string, string> = {
  accent: 'hover:border-[var(--colorRoyal)]',
  warm: 'hover:border-[var(--colorPlum)]',
  good: 'hover:border-[var(--colorRoyal)]',
};

const ACCENT_TITLE: Record<string, string> = {
  accent: 'group-hover:text-[var(--colorRoyal)]',
  warm: 'group-hover:text-[var(--colorPlum)]',
  good: 'group-hover:text-[var(--colorRoyal)]',
};

const ACCENT_TEXT: Record<string, string> = {
  accent: 'text-[var(--colorRoyal)]',
  warm: 'text-[var(--colorPlum)]',
  good: 'text-[var(--colorRoyal)]',
};

const DEMO_LABEL: Record<string, string> = {
  pyodide: 'Runs real Python in your browser',
  'webgl-canvas': 'Interactive 3D demo',
  charts: 'Interactive data explorer',
  video: 'Gameplay video',
  none: '',
};

export default function Home() {
  return (
    <div className="space-y-20">
      {/* ---------------------------------------------------------------- hero */}
      <section className="starfield -mx-4 -mt-10 px-4 pb-4 pt-12 sm:-mt-14 sm:pt-20">
        <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-[var(--colorInk)]">
          {PROFILE.location}
        </p>
        <h1 className="max-w-3xl text-pretty text-4xl font-bold leading-[1.1] tracking-tight text-[var(--colorInk)] sm:text-5xl lg:text-6xl">
          {PROFILE.headline}
        </h1>
        <p className="sunken mt-5 max-w-2xl text-pretty p-4 text-lg leading-relaxed text-[var(--colorBodyText)]">
          {PROFILE.subhead}
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a
            href="#work"
            className="retroButton glowButton"
          >
            See the work
          </a>
          <Link
            to="/about"
            className="retroButton"
          >
            About me
          </Link>
          {hasLink(PROFILE.links.resume) && (
            <a
              href={PROFILE.links.resume}
              className="retroButton"
            >
              Résumé (PDF)
            </a>
          )}
        </div>

        <p className="sunken mt-7 max-w-2xl p-4 text-sm leading-relaxed text-[var(--colorMutedText)]">
          Two of the three projects below have demos that run genuine simulation code client-side: one of them executes the project&rsquo;s own unmodified Python under WebAssembly. Nothing
          here is a screenshot pretending to be software.
        </p>
      </section>

      {/* ------------------------------------------------------------ projects */}
      <section id="work" className="scroll-mt-20">
        <SectionHeading kicker="Selected work">Three projects</SectionHeading>

        <div className="grid gap-5 lg:grid-cols-3">
          {PROJECTS.map((p) => (
            <Link
              key={p.slug}
              to={`/projects/${p.slug}`}
              className={`group flex flex-col border border-[var(--colorChromeShade)] bg-[var(--colorChrome)] p-6 transition-all hover:-translate-y-0.5 ${ACCENT_RING[p.accent]}`}
            >
              <p className="text-xs font-bold uppercase tracking-widest text-[var(--colorMutedText)]">
                {p.period} · {p.context}
              </p>
              <h3
                className={`mt-2 text-balance text-xl font-semibold tracking-tight text-[var(--colorInk)] transition-colors ${ACCENT_TITLE[p.accent]}`}
              >
                {p.title}
              </h3>
              <p className="mt-3 grow text-sm leading-relaxed text-[var(--colorBodyText)]">{p.blurb}</p>

              <div className="mt-5 flex flex-wrap gap-1.5">
                {p.stack.slice(0, 4).map((s) => (
                  <Badge key={s}>{s}</Badge>
                ))}
              </div>

              {p.demoKind !== 'none' && (
                <p className={`mt-4 text-xs font-semibold ${ACCENT_TEXT[p.accent]}`}>
                  {DEMO_LABEL[p.demoKind]} →
                </p>
              )}
            </Link>
          ))}
        </div>
      </section>

      {/* --------------------------------------------------------------- honest */}
      <section>
        <SectionHeading kicker="How to read this site">
          What is mine, and what is not
        </SectionHeading>
        <div className="grid gap-5 md:grid-cols-2">
          <Panel>
            <h3 className="mb-3 font-semibold text-[var(--colorInk)]">Attribution</h3>
            <p className="text-sm leading-relaxed text-[var(--colorBodyText)]">
              Two of these projects build on other people&rsquo;s code. The satellite drag solver
              extends a free-molecular-flow code written at CU Boulder&rsquo;s Laboratory for
              Atmospheric and Space Physics; the game is built on Unity&rsquo;s Essentials asset
              pack and contains none of my own art. Each project page says exactly which parts I
              wrote, and{' '}
              <ExternalLink href={`${REPO_URL}/blob/main/ATTRIBUTIONS.md`}>
                ATTRIBUTIONS.md
              </ExternalLink>{' '}
              has the file-by-file breakdown.
            </p>
          </Panel>
          <Panel>
            <h3 className="mb-3 font-semibold text-[var(--colorInk)]">Limitations</h3>
            <p className="text-sm leading-relaxed text-[var(--colorBodyText)]">
              Every project page ends with a list of what the work does not do: unmodelled physics,
              unfinished features, approximations in the browser demos. These are not in fine print.
              Research code that claims no limitations is research code nobody has interrogated.
            </p>
          </Panel>
        </div>
      </section>
    </div>
  );
}
