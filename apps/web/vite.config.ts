import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command }) => ({
  // Relative asset paths in production builds, so the game works from any
  // sub-path, e.g. GitHub Pages at https://<user>.github.io/I-wanna-Slap/.
  base: command === 'build' ? './' : '/',
  plugins: [react()],
  server: { port: 5173 },
  build: {
    // n8ao (ambient shading) is imported by the postprocessing library whether used or not. Marked free of side
    // effects, it leaves the main download and only comes with effects/AmbientShading.tsx.
    rolldownOptions: { treeshake: { moduleSideEffects: [{ test: /node_modules\/n8ao\//, sideEffects: false }] } },
    // three.js is large by nature; the 3D scene is already lazy-loaded
    // into its own chunk so the menu shell paints first.
    chunkSizeWarningLimit: 1600,
  },
}))
