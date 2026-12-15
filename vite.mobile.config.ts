import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8')) as {
  version: string
}

export default defineConfig({
  root: resolve('src/mobile'),
  publicDir: resolve('src/mobile/public'),
  base: '/',
  plugins: [react()],
  define: {
    __MOBILE_VERSION__: JSON.stringify(pkg.version)
  },
  resolve: {
    alias: {
      '@shared': resolve('src/shared')
    }
  },
  build: {
    outDir: resolve('out/mobile'),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve('src/mobile/index.html')
    }
  }
})