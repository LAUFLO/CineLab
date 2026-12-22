import { app, BrowserWindow } from 'electron'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { mergeCatalogSnapshot } from '@shared/catalog/hydrate'
import {
  applyCatalogSnapshot,
  currentCatalogSnapshot
} from '@shared/catalog/runtime'
import { httpFetch } from '../providers/http'
import { runWithRequestPolicy } from '../providers/request-policy'
import { log } from '../logger'

export function catalogOverridePath(): string {
  return join(app.getPath('userData'), 'model-catalog.json')
}

export function broadcastCatalogChanged(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('catalog:changed')
  }
}

async function applyOverrideRaw(raw: unknown, source: string): Promise<boolean> {
  const merged = mergeCatalogSnapshot(currentCatalogSnapshot(), raw)
  if (merged.errors.length > 0) {
    log.warn('catalog override ignored', { source, errors: merged.errors })
    return false
  }
  applyCatalogSnapshot(merged.snapshot)
  log.info('catalog override applied', { source })
  return true
}

export async function loadCatalogOverride(): Promise<void> {
  const file = catalogOverridePath()
  let raw: unknown
  try {
    raw = JSON.parse(await fs.readFile(file, 'utf8')) as unknown
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code
    if (code !== 'ENOENT') {
      log.warn('catalog override read failed', { file, error: String(error) })
    }
    return
  }
  await applyOverrideRaw(raw, file)
}

async function refreshRemoteCatalog(url: string): Promise<void> {
  try {
    const response = await runWithRequestPolicy({ timeoutMs: 10_000 }, () =>
      httpFetch(url)
    )
    if (!response.ok) {
      log.warn('remote catalog fetch failed', { url, status: response.status })
      return
    }
    const raw = (await response.json().catch(() => null)) as unknown
    const merged = mergeCatalogSnapshot(currentCatalogSnapshot(), raw)
    if (merged.errors.length > 0) {
      log.warn('remote catalog invalid', { url, errors: merged.errors })
      return
    }
    await fs.writeFile(catalogOverridePath(), JSON.stringify(raw, null, 2), 'utf8')
    applyCatalogSnapshot(merged.snapshot)
    broadcastCatalogChanged()
    log.info('remote catalog applied', { url })
  } catch (error) {
    log.warn('remote catalog fetch failed', { url, error: String(error) })
  }
}

export async function startCatalogService(): Promise<void> {
  await loadCatalogOverride()
  const url = process.env.CINELAB_CATALOG_URL?.trim()
  if (url) {
    void refreshRemoteCatalog(url)
  }
}
