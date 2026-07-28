import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          // The execution daemon is bundled as a separate entry so it can be
          // forked as an Electron utilityProcess (and extracted to a
          // standalone daemon later without touching the renderer).
          daemon: resolve(__dirname, 'src/daemon/index.ts'),
          // Exposes internals to scripts/*-smoke.cjs without booting the app.
          'test-api': resolve(__dirname, 'src/main/test-api.ts')
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    plugins: [react(), tailwindcss()]
  }
})
