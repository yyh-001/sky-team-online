import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const base = process.env.VITE_BASE || (mode === 'pages' ? '/sky-team-online/' : '/');
  const isPagesMode = mode === 'pages' && !process.env.VITE_TRANSPORT;

  return {
    root: '.',
    base,
    plugins: [react()],
    define: isPagesMode
      ? {
          'import.meta.env.VITE_TRANSPORT': JSON.stringify('p2p'),
        }
      : undefined,
    server: {
      port: 5173,
      host: true,
      proxy: {
        '/ws': {
          target: 'http://localhost:3001',
          ws: true,
        },
        '/api': {
          target: 'http://localhost:3001',
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
  };
});
