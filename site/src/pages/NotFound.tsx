import { Link } from 'react-router-dom';
import { PROJECTS } from '../content/projects.ts';

export default function NotFound() {
  return (
    <div className="py-10">
      <p className="font-mono text-sm text-accent-dim">404</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
        No such page
      </h1>
      <p className="mt-4 max-w-xl leading-relaxed text-slate-300">
        That route does not exist. These do:
      </p>
      <ul className="mt-6 space-y-2">
        <li>
          <Link to="/" className="text-accent underline underline-offset-2">
            Home
          </Link>
        </li>
        {PROJECTS.map((p) => (
          <li key={p.slug}>
            <Link to={`/projects/${p.slug}`} className="text-accent underline underline-offset-2">
              {p.title}
            </Link>
          </li>
        ))}
        <li>
          <Link to="/about" className="text-accent underline underline-offset-2">
            About
          </Link>
        </li>
      </ul>
    </div>
  );
}
