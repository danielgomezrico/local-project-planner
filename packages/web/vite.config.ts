import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { LOCAL_SERVER_URL } from '../shared/src/published-page.js';

const PAGES_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data:",
  `connect-src ${LOCAL_SERVER_URL} ${LOCAL_SERVER_URL.replace('http', 'ws')}`,
  "base-uri 'none'",
  "form-action 'none'"
].join('; ');

function contentPolicy(): Plugin {
  return {
    name: 'content-policy',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: PAGES_POLICY },
        injectTo: 'head-prepend'
      }
    ]
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'pages' ? [contentPolicy()] : [])],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: LOCAL_SERVER_URL },
      '/ws': { target: LOCAL_SERVER_URL.replace('http', 'ws'), ws: true }
    }
  },
  build: { outDir: 'dist', emptyOutDir: true }
}));
