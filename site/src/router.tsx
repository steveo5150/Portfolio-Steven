import { createBrowserRouter } from 'react-router-dom';
import Layout from './components/Layout.tsx';
import Home from './pages/Home.tsx';
import ProjectDetail from './pages/ProjectDetail.tsx';
import About from './pages/About.tsx';
import NotFound from './pages/NotFound.tsx';

// Must match vite.config.ts `base`. GitHub Pages serves this project site from
// /Portfolio-Steven/, so the router needs the same prefix or every route 404s.
const BASENAME = '/Portfolio-Steven';

export const router = createBrowserRouter(
  [
    {
      path: '/',
      element: <Layout />,
      children: [
        { index: true, element: <Home /> },
        { path: 'projects/:slug', element: <ProjectDetail /> },
        { path: 'about', element: <About /> },
        { path: '*', element: <NotFound /> },
      ],
    },
  ],
  { basename: BASENAME },
);
