import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// The app reads city data straight from /data/cities/* (owned by the data pipeline),
// so the project root doubles as the Vite root. `base: './'` keeps the build portable
// for any static host or sub-path (e.g. GitHub Pages).
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  test: {
    include: ['src/**/*.test.ts'],
  },
})
