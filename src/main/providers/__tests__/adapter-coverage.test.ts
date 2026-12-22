import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BUILTIN_ADAPTER_IDS } from '@shared/adapter-registry'

interface CoverageEntry {
  test?: string
  replay?: string
}

const dir = join(process.cwd(), 'src/main/providers/__tests__')
const fixturesDir = join(dir, 'fixtures')

describe('provider fixture coverage gate', () => {
  it('maps every builtin adapter to an existing test / replay fixture', () => {
    const coverage = JSON.parse(
      readFileSync(join(fixturesDir, 'coverage.json'), 'utf8')
    ) as { adapters: Record<string, CoverageEntry> }
    const missing: string[] = []
    for (const adapter of BUILTIN_ADAPTER_IDS) {
      const entry = coverage.adapters[adapter]
      if (!entry) {
        missing.push(adapter)
        continue
      }
      if (entry.test && !existsSync(join(dir, entry.test))) {
        missing.push(`${adapter} -> missing test ${entry.test}`)
      }
      if (entry.replay && !existsSync(join(fixturesDir, entry.replay))) {
        missing.push(`${adapter} -> missing replay ${entry.replay}`)
      }
      if (!entry.test && !entry.replay) {
        missing.push(`${adapter} -> empty coverage entry`)
      }
    }
    expect(missing).toEqual([])
  })

  it('every replay fixture is valid JSON with steps', () => {
    const coverage = JSON.parse(
      readFileSync(join(fixturesDir, 'coverage.json'), 'utf8')
    ) as { adapters: Record<string, CoverageEntry> }
    for (const entry of Object.values(coverage.adapters)) {
      if (!entry.replay) continue
      const fixture = JSON.parse(
        readFileSync(join(fixturesDir, entry.replay), 'utf8')
      ) as { adapter?: string; steps?: unknown[] }
      expect(typeof fixture.adapter).toBe('string')
      expect(Array.isArray(fixture.steps) && fixture.steps.length > 0).toBe(true)
    }
  })
})
