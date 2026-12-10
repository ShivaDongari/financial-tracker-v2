/// <reference types="vitest/config" />
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// base is set for GitHub Pages; adjust when the v2 repo/deploy is wired up.
export default defineConfig({
  plugins: [react()],
  base: '/financial-tracker-v2/',
  resolve: { dedupe: ['react', 'react-dom'] },
  server: { port: 5175, strictPort: true },
  test: {
    environment: 'node',
  },
})
