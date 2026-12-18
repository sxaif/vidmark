import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'chrome120',
    minify: false,
    sourcemap: false,
    rollupOptions: {
      input: 'src/background/index.ts',
      output: {
        format: 'es',
        entryFileNames: 'background.js',
      },
    },
  },
});
