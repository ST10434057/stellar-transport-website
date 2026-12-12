import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],

  server: {
    port: 5173,
    strictPort: true,

    // Allows localhost plus Cloudflare Quick Tunnel hostnames during development.
    // Do not replace this with `true`, which would permit every hostname.
    allowedHosts: ['.trycloudflare.com'],

    proxy: {
      '/api': 'http://localhost:5000'
    }
  },

  build: {
    sourcemap: false
  }
});
