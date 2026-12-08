import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { PROFILE, hasLink } from '../content/profile.ts';
import { REPO_URL } from '../content/projects.ts';

const LOGO = `${import.meta.env.BASE_URL}rubix-logo.png`;

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

/* Nav items are buttons on the window chrome: pressed state when active. */
const navClass = ({ isActive }: { isActive: boolean }) =>
  `retroButton !min-h-0 !px-3 !py-1.5 !text-sm${isActive ? ' !bg-white' : ''}`;

export default function Layout() {
  /* The tiled wallpaper goes on <body> so it covers the whole scroll height
     without wrapping the app in an extra element. */
  useEffect(() => {
    document.body.classList.add('skyDesktop');
    return () => document.body.classList.remove('skyDesktop');
  }, []);

  return (
    <>
      <ScrollToTop />
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="noPrint sticky top-0 z-40">
        <div className="retroWindow !shadow-none border-b-2 border-black">
          <nav
            aria-label="Main"
            className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-2 py-1"
          >
            <Link to="/" className="flex min-w-0 items-center gap-2.5 no-underline">
              <img
                src={LOGO}
                alt=""
                width={36}
                height={36}
                className="size-9 shrink-0 border-2 border-black bg-black"
              />
              <span className="pixelFont truncate text-base font-bold text-[var(--colorInk)]">
                {PROFILE.name}
              </span>
            </Link>

            <div className="flex items-center gap-1.5">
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
                className="retroButton !min-h-0 !px-3 !py-1.5 !text-sm"
              >
                GitHub<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </div>
          </nav>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:pt-12">
        <Outlet />
      </main>

      {/* Taskbar-style footer: the persistent way back around. */}
      <footer className="noPrint sticky bottom-0 z-40 border-t-2 border-white bg-[var(--colorChrome)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-3 py-2 text-xs text-[var(--colorMutedText)] sm:flex-row sm:items-center sm:justify-between">
          <p className="termFont">
            © {new Date().getFullYear()} {PROFILE.name}
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <a className="font-bold text-[var(--colorInk)] hover:text-[var(--colorPlum)]" href={PROFILE.links.github} target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
            {hasLink(PROFILE.links.linkedin) && (
              <a
                className="font-bold text-[var(--colorInk)] hover:text-[var(--colorPlum)]"
                href={PROFILE.links.linkedin}
                target="_blank"
                rel="noopener noreferrer"
              >
                LinkedIn
              </a>
            )}
            <a
              className="font-bold text-[var(--colorInk)] hover:text-[var(--colorPlum)]"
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
