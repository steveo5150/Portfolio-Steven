import { Link, useParams } from 'react-router-dom';
import { useEffect } from 'react';
import { bySlug, repoFileUrl } from '../content/projects.ts';
import {
  Badge,
  Caveat,
  ExternalLink,
  MetricTile,
  Panel,
  SectionHeading,
} from '../components/ui.tsx';
import NotFound from './NotFound.tsx';
import DemoFor from '../demos/DemoFor.tsx';

export default function ProjectDetail() {
  const { slug } = useParams<{ slug: string }>();
  const project = slug ? bySlug(slug) : undefined;

  useEffect(() => {
    if (project) document.title = `${project.title}: Steven Lewis`;
    return () => {
      document.title = 'Steven Lewis: Software & Simulation Engineering';
    };
  }, [project]);

  if (!project) return <NotFound />;

  return (
    <article className="space-y-16">
      <header>
        <Link to="/" className="termFont text-xs font-bold text-[var(--colorInk)] hover:text-[var(--colorPlum)]">
          ← all work
        </Link>
        <p className="mt-4 text-xs font-bold uppercase tracking-widest text-[var(--colorInk)]">
          {project.period} · {project.context}
        </p>
        <h1 className="mt-2 max-w-4xl text-pretty text-3xl font-bold leading-tight tracking-tight text-[var(--colorInk)] sm:text-4xl lg:text-5xl">
          {project.title}
        </h1>
        <p className="sunken mt-5 max-w-3xl text-pretty p-4 text-lg leading-relaxed text-[var(--colorBodyText)]">
          {project.tagline}
        </p>

        <div className="mt-6 flex flex-wrap gap-1.5">
          {project.stack.map((s) => (
            <Badge key={s}>{s}</Badge>
          ))}
        </div>

        <p className="mt-6">
          <ExternalLink href={repoFileUrl(project.repoPath)}>
            Source: {project.repoPath}
          </ExternalLink>
        </p>
      </header>

      {/* ----------------------------------------------------------- my role */}
      <Panel className="border-l-4 border-l-accent">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--colorRoyal)]">
          My role
        </h2>
        <p className="text-pretty leading-relaxed text-[var(--colorBodyText)]">{project.role}</p>
      </Panel>

      {/* ----------------------------------------------------------- metrics */}
      <section aria-labelledby="numbers">
        <SectionHeading id="numbers" kicker="At a glance">
          The numbers
        </SectionHeading>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {project.metrics.map((m) => (
            <MetricTile key={m.label} label={m.label} value={m.value} {...(m.note ? { note: m.note } : {})} />
          ))}
        </div>
      </section>

      {/* -------------------------------------------------------------- demo */}
      {project.demoKind !== 'none' && (
        <section aria-labelledby="demo" className="scroll-mt-20">
          <SectionHeading id="demo" kicker="Interactive">
            {project.demoTitle ?? 'Demo'}
          </SectionHeading>
          {project.demoNote && (
            <p className="mb-5 max-w-3xl text-sm leading-relaxed text-[var(--colorMutedText)]">
              {project.demoNote}
            </p>
          )}
          <DemoFor slug={project.slug} />
        </section>
      )}

      {/* ------------------------------------------------------------- story */}
      <section aria-labelledby="writeup" className="space-y-10">
        <SectionHeading id="writeup" kicker="Write-up">
          How it works
        </SectionHeading>
        {project.story.map((s) => (
          <div key={s.heading} className="max-w-3xl">
            <h3 className="mb-3 text-xl font-semibold tracking-tight text-[var(--colorInk)]">{s.heading}</h3>
            <div className="sunken space-y-4 p-5">
              {s.body.map((para, i) => (
                <p key={i} className="text-pretty leading-relaxed text-[var(--colorBodyText)]">
                  {para}
                </p>
              ))}
            </div>
          </div>
        ))}
      </section>

      {/* ------------------------------------------------------- limitations */}
      <section aria-labelledby="limits">
        <SectionHeading id="limits" kicker="Honest accounting">
          What this does not do
        </SectionHeading>
        <div className="max-w-3xl">
          <Caveat title="Limitations and caveats">
            <ul className="list-disc space-y-2 pl-5">
              {project.limitations.map((l, i) => (
                <li key={i} className="text-pretty">
                  {l}
                </li>
              ))}
            </ul>
          </Caveat>
        </div>
      </section>
    </article>
  );
}
