import { build } from 'vite'

await build({
  configFile: new URL('../vite.mobile-web.config.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
  logLevel: 'info'
})