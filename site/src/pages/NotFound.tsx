import { Link } from 'react-router-dom';
import { PROJECTS } from '../content/projects.ts';

export default function NotFound() {
  return (
    <div className="py-10">
      <p className="font-mono text-sm text-[var(--colorInk)]">404</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-[var(--colorInk)] sm:text-4xl">
        No such page
      </h1>
      <p className="mt-4 max-w-xl leading-relaxed text-[var(--colorBodyText)]">
        That route does not exist. These do:
      </p>
      <ul className="mt-6 space-y-2">
        <li>
          <Link to="/" className="text-[var(--colorRoyal)] underline underline-offset-2">
            Home
          </Link>
        </li>
        {PROJECTS.map((p) => (
          <li key={p.slug}>
            <Link to={`/projects/${p.slug}`} className="text-[var(--colorRoyal)] underline underline-offset-2">
              {p.title}
            </Link>
          </li>
        ))}
        <li>
          <Link to="/about" className="text-[var(--colorRoyal)] underline underline-offset-2">
            About
          </Link>
        </li>
      </ul>
    </div>
  );
}
