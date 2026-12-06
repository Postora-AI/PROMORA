import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// allowedHosts: true permits the Arena live-preview host (and any deployment host).
// This only relaxes Vite's dev-server Host check; production builds are unaffected.
export default defineConfig({
  plugins: [react()],
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 5173, allowedHosts: true },
});
