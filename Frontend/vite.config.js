import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: {
    ...(!process.env.VITE_API_URL && mode === 'production'
      ? { 'import.meta.env.VITE_API_URL': JSON.stringify('/api/v1') }
      : {}),
  },
  server: {
    host: '0.0.0.0', // Listen on all network interfaces
    port: 5174,
    strictPort: true, // Fail if port is already in use
    open: true,
  },
}))
