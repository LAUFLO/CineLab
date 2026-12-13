import { build } from 'vite'
import { resolve } from 'node:path'

await build({
  configFile: resolve('vite.admin.config.ts'),
  logLevel: 'info'
})
