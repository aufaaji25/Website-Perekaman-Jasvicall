import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
    proxy: {
      '/users-api.php': {
        target: 'http://localhost/jasvicall',
        changeOrigin: true,
      },
      '/settings-api.php': {
        target: 'http://localhost/jasvicall',
        changeOrigin: true,
      },
      '/oauth-api.php': {
        target: 'http://localhost/jasvicall',
        changeOrigin: true,
      },
      '/recordings-api.php': {
        target: 'http://localhost/jasvicall',
        changeOrigin: true,
      },
      '/drive-public.php': {
        target: 'http://localhost/jasvicall',
        changeOrigin: true,
      },
    },
  },
})
