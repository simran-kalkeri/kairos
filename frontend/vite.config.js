import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

// `--mode demo` builds the version on GitHub Pages (at /kairos/app/, under the
// project site in site/): no server, the backend's planning engine runs in the
// browser and the data lives in localStorage.
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  return {
    base: demo ? '/kairos/app/' : '/',
    plugins: [react()],
    resolve: {
      alias: {
        '@kairos/api': here(demo ? './src/demo/api.js' : './src/http-api.js'),
        '@kairos/engine': here('../backend/src/engine'),
      },
    },
    server: { port: 5173, fs: { allow: [here('..')] } },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.js'],
    },
  };
});
