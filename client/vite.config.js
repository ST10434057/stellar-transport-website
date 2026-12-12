import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const additionalAllowedHost = String(process.env.VITE_ALLOWED_HOST || '').trim();

export default defineConfig({
  plugins: [react()],

  server: {
    port: 5173,
    strictPort: true,

    // Localhost is allowed by Vite automatically. To expose the development
    // server temporarily, set one exact hostname rather than allowing every
    // trycloudflare.com address. Presentation mode exposes Express on port 5000
    // and therefore does not need this setting.
    allowedHosts: additionalAllowedHost ? [additionalAllowedHost] : [],

    proxy: {
      '/api': 'http://localhost:5000'
    }
  },

  build: {
    sourcemap: false
  }
});
