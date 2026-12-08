import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { PROFILE, hasLink } from '../content/profile.ts';
import { REPO_URL } from '../content/projects.ts';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

const navClass = ({ isActive }: { isActive: boolean }) =>
  [
    'rounded-md px-3 py-2 text-sm font-medium transition-colors',
    isActive ? 'bg-surface-3 text-white' : 'text-slate-300 hover:bg-surface-2 hover:text-white',
  ].join(' ');

export default function Layout() {
  return (
    <>
      <ScrollToTop />
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-line/70 bg-ink/85 backdrop-blur-md">
        <nav
          aria-label="Main"
          className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3"
        >
          <Link
            to="/"
            className="flex min-w-0 items-center gap-2 font-semibold tracking-tight text-white"
          >
            <span aria-hidden="true" className="text-lg">
              🛰️
            </span>
            <span className="truncate">Steven Lewis</span>
          </Link>

          <div className="flex items-center gap-1">
            <NavLink to="/" end className={navClass}>
              Work
            </NavLink>
            <NavLink to="/about" className={navClass}>
              About
            </NavLink>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-surface-2 hover:text-white"
            >
              GitHub<span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
        </nav>
      </header>

      <main id="main" className="mx-auto max-w-6xl px-4 pb-24 pt-10 sm:pt-14">
        <Outlet />
      </main>

      <footer className="border-t border-line/70 bg-surface/40">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {PROFILE.name}. Built with React, Vite and Tailwind;
            deployed on GitHub Pages.
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <a
              className="hover:text-accent"
              href={PROFILE.links.github}
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
            </a>
            {hasLink(PROFILE.links.linkedin) && (
              <a
                className="hover:text-accent"
                href={PROFILE.links.linkedin}
                target="_blank"
                rel="noopener noreferrer"
              >
                LinkedIn
              </a>
            )}
            <a
              className="hover:text-accent"
              href={`${REPO_URL}/blob/main/ATTRIBUTIONS.md`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Attributions
            </a>
          </div>
        </div>
      </footer>
    </>
  );
}
