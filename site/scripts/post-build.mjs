/**
 * Post-build step: give GitHub Pages an SPA fallback.
 *
 * Pages serves static files only and has no rewrite rules, so a deep link like
 * /Portfolio-Steven/projects/orbital-density would 404 before React Router ever
 * loads. Pages does, however, serve 404.html for any unmatched path -- so
 * shipping a byte-identical copy of index.html as 404.html makes deep links,
 * refreshes and shared URLs all resolve to the app, which then routes client
 * side. This is the standard trick and it costs one duplicated HTML file.
 */
import { copyFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(here, '..', 'dist');

const index = join(DIST, 'index.html');
if (!existsSync(index)) {
  console.error('[post-build] dist/index.html not found - did vite build run?');
  process.exit(1);
}

copyFileSync(index, join(DIST, '404.html'));
console.log('[post-build] dist/index.html -> dist/404.html (SPA fallback)');

// Fail the build if an inline <script> made it into the output. The shipped CSP
// has no 'unsafe-inline' in script-src, so an inline script would be silently
// blocked at runtime and the page would render blank. Catching it here is much
// cheaper than discovering it on the live site.
const html = readFileSync(index, 'utf8');
const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].filter(
  (m) => (m[1] ?? '').trim().length > 0,
);
if (inline.length > 0) {
  console.error(
    `[post-build] ${inline.length} inline <script> block(s) in dist/index.html.\n` +
      "            The shipped CSP blocks these (script-src has no 'unsafe-inline').\n" +
      '            First offender:\n' +
      (inline[0]?.[0] ?? '').slice(0, 240),
  );
  process.exit(1);
}
console.log('[post-build] no inline scripts - CSP-safe');

console.log(`[post-build] index.html is ${(statSync(index).size / 1024).toFixed(1)} KB`);
