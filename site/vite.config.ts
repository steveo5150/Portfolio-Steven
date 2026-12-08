import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// This deploys to a GitHub Pages *project* site, so everything is served from
// /Portfolio-Steven/ rather than the domain root. Getting `base` wrong is the
// classic Pages failure mode (blank page, 404s on every asset).
const BASE = '/Portfolio-Steven/';

export default defineConfig({
  base: BASE,
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist',
    // The site ships a strict CSP via <meta> and GitHub Pages cannot send
    // headers, so there is no nonce/hash mechanism available. Vite's module
    // preload polyfill is injected as an INLINE <script>, which a CSP without
    // 'unsafe-inline' correctly blocks. Disabling it keeps script-src clean.
    // Cost: no modulepreload in a handful of older browsers. Worth it.
    modulePreload: { polyfill: false },
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Three.js and Recharts are both heavy and only needed on specific
        // project pages. Splitting them keeps the landing page small.
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three';
          if (id.includes('node_modules/recharts') || id.includes('node_modules/d3-'))
            return 'charts';
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler'))
            return 'react';
          return undefined;
        },
      },
    },
  },
  server: { port: 5173 },
  preview: { port: 4173 },
});
