import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/photowalkplanner/' : '/',
  plugins: [react()],
  server: {
    port: 5188,
    host: true,
    allowedHosts: true,
  },
  preview: {
    port: 5188,
    host: true,
    allowedHosts: true,
  },
}))
