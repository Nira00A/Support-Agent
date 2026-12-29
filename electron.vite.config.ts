import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';

const LEETCODE = /leetcode-mcp-server[\\/]build[\\/]index\.js$/;
const LEFT_OUT: Record<string, string> = {
  '\0no-web-server': 'export const startStreamableHttpTransport = () => { throw new Error("Not included."); };',
  // The real one writes straight to a console, which an app on Windows does not have.
  '\0port-logger': 'import { format } from "node:util"; const say = (...said) => process.parentPort.postMessage(`helper: ${format(...said).split("\\n")[0]}\\n`); export default { info() {}, warn() {}, debug() {}, error: say };',
};

/** The LeetCode server is written to run from its own folder. This lets it run from inside the app. */
const leetcodeServer: Plugin = {
  name: 'leetcode-server',
  enforce: 'pre',
  resolveId(source, importer) {
    // Its web server is never used, so it is left out. Its requests go through the guard in leetcode-fetch.ts.
    if (source === './transport/streamable-http.js' && importer && LEETCODE.test(importer)) return '\0no-web-server';
    if (source.endsWith('/utils/logger.js') && importer?.includes('leetcode-mcp-server')) return '\0port-logger';
    if (source === 'cross-fetch') return join(import.meta.dirname, 'src/main/leetcode-fetch.ts');
    return null;
  },
  load: (id) => LEFT_OUT[id] ?? null,
  transform(code, id) {
    if (!LEETCODE.test(id)) return null;
    const lookup = 'JSON.parse(readFileSync(packageJSONPath, "utf-8"))';
    if (!code.includes(lookup)) throw new Error('The LeetCode server changed how it reads its version.');
    return code.replace(lookup, '{ version: "bundled" }').replace(/^#!.*\n/, '');
  },
};

// Everything is bundled, so the installed app carries no node_modules folder.
export default defineConfig({
  main: {
    plugins: [leetcodeServer],
    build: { externalizeDeps: false, rollupOptions: { input: { index: 'src/main/index.ts', 'leetcode-server': 'src/main/leetcode-server.ts' }, output: { entryFileNames: '[name].js' } } },
  },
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
    build: { minify: true, rollupOptions: { input: 'src/renderer/index.html' }, chunkSizeWarningLimit: 4000 },
  },
});
