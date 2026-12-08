import { useEffect } from 'react';
import { PROFILE, hasLink } from '../content/profile.ts';
import { REPO_URL } from '../content/projects.ts';
import { ExternalLink, Panel, SectionHeading } from '../components/ui.tsx';

const SKILLS: { group: string; items: string[] }[] = [
  {
    group: 'Languages',
    items: ['Python', 'C#', 'C++', 'MATLAB', 'TypeScript', 'JavaScript'],
  },
  {
    group: 'Simulation & numerics',
    items: [
      'NumPy',
      'Kalman filtering / state estimation',
      'Numerical integration (RK4, RK89)',
      'Orbital mechanics',
      'GMAT',
      'Monte Carlo methods',
    ],
  },
  {
    group: 'Engines & frontend',
    items: ['Unity 6 / URP', 'React', 'Vite', 'Three.js', 'Tailwind CSS', 'Pyodide / WebAssembly'],
  },
  {
    group: 'Tooling',
    items: ['Git', 'GitHub Actions', 'MATLAB MEX', 'Graphviz'],
  },
];

export default function About() {
  useEffect(() => {
    document.title = 'About — Steven Lewis';
    return () => {
      document.title = 'Steven Lewis — Software & Simulation Engineering';
    };
  }, []);

  return (
    <div className="space-y-16">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">About</h1>
        <p className="mt-2 font-mono text-sm text-slate-400">{PROFILE.location}</p>
      </header>

      <section className="max-w-3xl space-y-4">
        {PROFILE.about.map((para, i) => (
          <p key={i} className="text-pretty leading-relaxed text-slate-300">
            {para}
          </p>
        ))}
      </section>

      <section aria-labelledby="skills">
        <SectionHeading id="skills" kicker="Toolkit">
          What I work with
        </SectionHeading>
        <p className="mb-6 max-w-2xl text-sm leading-relaxed text-slate-400">
          Limited to things I would be comfortable being questioned about in an interview.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {SKILLS.map((s) => (
            <Panel key={s.group}>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-accent">
                {s.group}
              </h3>
              <ul className="flex flex-wrap gap-x-3 gap-y-1.5 text-sm text-slate-300">
                {s.items.map((i) => (
                  <li key={i} className="after:ml-3 after:text-slate-600 after:content-['·'] last:after:content-['']">
                    {i}
                  </li>
                ))}
              </ul>
            </Panel>
          ))}
        </div>
      </section>

      <section aria-labelledby="contact">
        <SectionHeading id="contact" kicker="Get in touch">
          Contact
        </SectionHeading>
        <div className="max-w-2xl space-y-4">
          <p className="leading-relaxed text-slate-300">
            There is deliberately no email address written on this page — a mailto link on an
            indexed page gets scraped within days. LinkedIn is the most reliable way to reach me;
            my résumé carries an email if you prefer that.
          </p>
          <div className="flex flex-wrap gap-3">
            <a
              href={PROFILE.links.github}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface-2/60 px-5 py-3 text-sm font-semibold text-slate-200 transition-colors hover:bg-surface-3"
            >
              GitHub
            </a>
            {hasLink(PROFILE.links.linkedin) && (
              <a
                href={PROFILE.links.linkedin}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-ink transition-colors hover:bg-white"
              >
                LinkedIn
              </a>
            )}
            {hasLink(PROFILE.links.resume) && (
              <a
                href={PROFILE.links.resume}
                className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface-2/60 px-5 py-3 text-sm font-semibold text-slate-200 transition-colors hover:bg-surface-3"
              >
                Résumé (PDF)
              </a>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="site">
        <SectionHeading id="site" kicker="Meta">
          About this site
        </SectionHeading>
        <div className="max-w-3xl space-y-4 text-sm leading-relaxed text-slate-300">
          <p>
            Static React, built with Vite and deployed to GitHub Pages by a GitHub Actions workflow.
            No backend, no database, no analytics, no cookies, no third-party trackers — which means
            there is nothing here to breach and no personal data being processed.
          </p>
          <p>
            The simulation demos run entirely client-side. The orbital one loads a pinned Pyodide
            build and executes the project&rsquo;s own Python under WebAssembly in a Web Worker; the
            drag one is a TypeScript port of my own C++ kernels. A strict Content-Security-Policy
            ships in the page, every GitHub Action is pinned to a commit hash rather than a mutable
            tag, and Dependabot watches both npm and Actions dependencies.
          </p>
          <p>
            Source for the site and all three projects:{' '}
            <ExternalLink href={REPO_URL}>github.com/steveo5150/Portfolio-Steven</ExternalLink>.
          </p>
        </div>
      </section>
    </div>
  );
}
