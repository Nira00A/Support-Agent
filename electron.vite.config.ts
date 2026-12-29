import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

// Everything is bundled, so the installed app carries no node_modules folder.
export default defineConfig({
  main: { build: { externalizeDeps: false, rollupOptions: { input: 'src/main/index.ts' } } },
  preload: {
    build: {
      externalizeDeps: false,
      rollupOptions: {
        input: 'src/preload/index.ts',
        output: { format: 'cjs', entryFileNames: 'index.cjs' },
      },
    },
  },
  renderer: {
    root: 'src/renderer',
    plugins: [react()],
    build: { rollupOptions: { input: 'src/renderer/index.html' }, chunkSizeWarningLimit: 4000 },
  },
});
