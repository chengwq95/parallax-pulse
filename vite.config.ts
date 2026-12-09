import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  let sourceAssets: string;
  let outputDir: string;

  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        configResolved(config): void {
          sourceAssets = path.resolve(config.root, 'src/assets');
          outputDir = path.resolve(config.root, config.build.outDir);
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          if (fs.existsSync(outputDir) && fs.existsSync(sourceAssets)) {
            fs.cpSync(sourceAssets, path.join(outputDir, 'src/assets'), {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      // The largest chunk is the 3D Solar System (three.js), which only loads
      // when that view is opened; everything on first load is well below this.
      chunkSizeWarningLimit: 550,
      rolldownOptions: {
        output: {
          // Libraries change far less often than the app, so they get their own
          // long-lived cache entries: an app update does not re-download them.
          codeSplitting: {
            groups: [
              { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
              { name: 'astronomy', test: /node_modules[\\/]astronomy-engine[\\/]/ },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': import.meta.dirname,
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
