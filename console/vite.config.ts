import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  esbuild: { jsx: 'automatic' },
  server: {
    port: 5173,
    headers: { 'Content-Security-Policy': "frame-ancestors 'none'" },
    proxy: {
      '/api/': {
        target: `http://127.0.0.1:${process.env.CONSOLE_PORT || 8092}`,
        ws: true,
      },
    },
  },
  build: { rollupOptions: { output: { entryFileNames: 'bundle.js' } } },
})
