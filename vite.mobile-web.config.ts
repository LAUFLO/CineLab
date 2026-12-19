import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8')) as {
  version: string
}

export default defineConfig({
  root: resolve('src/mobile-web'),
  // 复用渲染端公共资源（Three.js KTX2 / Draco 解码器），避免移动端 3D 模型加载卡住
  publicDir: resolve('src/renderer/public'),
  base: '/',
  plugins: [react(), tailwindcss()],
  define: {
    __MOBILE_VERSION__: JSON.stringify(pkg.version)
  },
  resolve: {
    alias: {
      '@shared': resolve('src/shared'),
      '@renderer': resolve('src/renderer/src')
    }
  },
  server: {
    host: '127.0.0.1',
    port: 5180,
    fs: { allow: [resolve('.')] }
  },
  build: {
    outDir: resolve('out/mobile-web'),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve('src/mobile-web/index.html')
    }
  }
})