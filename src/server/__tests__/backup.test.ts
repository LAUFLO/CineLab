import { afterEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { BackupStore, backupDue } from '../backup'

const created: string[] = []

async function fixture(): Promise<{ root: string; projectFile: string }> {
  const root = await fs.mkdtemp(join(tmpdir(), 'cinelab-backup-'))
  created.push(root)
  const project = join(root, 'projects', 'Demo.cinelab')
  const projectFile = join(project, 'project.json')
  await fs.mkdir(project, { recursive: true })
  await fs.writeFile(projectFile, '{"name":"Demo"}\n', 'utf8')
  await fs.mkdir(join(root, 'config'), { recursive: true })
  await fs.writeFile(join(root, 'config', 'users.json'), '{"users":[]}\n', 'utf8')
  await fs.mkdir(join(root, 'library', 'files'), { recursive: true })
  await fs.writeFile(join(root, 'library', 'files', 'abc'), 'asset', 'utf8')
  await fs.writeFile(join(root, 'audit.jsonl'), '{"action":"seed"}\n', 'utf8')
  return { root, projectFile }
}

afterEach(async () => {
  await Promise.all(
    created.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true }))
  )
})

describe('BackupStore', () => {
  it('creates a backup with manifest and copies data', async () => {
    const { root } = await fixture()
    const store = new BackupStore(root)
    const backup = await store.create('manual-test')

    expect(backup.id).toMatch(/^backup-/)
    expect(backup.bytes).toBeGreaterThan(0)
    expect(store.backupsRoot).toBe(join(root, 'backups'))

    const list = await store.list()
    expect(list).toHaveLength(1)
    expect(list[0].reason).toBe('manual-test')

    const manifest = JSON.parse(
      await fs.readFile(
        join(root, 'backups', backup.id, 'manifest.json'),
        'utf8'
      )
    ) as { items: string[] }
    expect(manifest.items).toContain('projects')
    expect(manifest.items).toContain('config')
    expect(manifest.items).toContain('audit.jsonl')

    const copied = await fs.readFile(
      join(root, 'backups', backup.id, 'projects', 'Demo.cinelab', 'project.json'),
      'utf8'
    )
    expect(copied).toContain('Demo')
  })

  it('restores data and keeps a before-restore backup', async () => {
    const { root, projectFile } = await fixture()
    const store = new BackupStore(root)
    const backup = await store.create('manual-test')

    await fs.writeFile(projectFile, '{"name":"Changed"}\n', 'utf8')
    const result = await store.restore(backup.id)

    expect(result.restored).toBe(backup.id)
    expect(await fs.readFile(projectFile, 'utf8')).toContain('Demo')

    const list = await store.list()
    expect(list.some((item) => item.reason === 'before-restore')).toBe(true)
  })

  it('prunes old backups by retention', async () => {
    const { root } = await fixture()
    const store = new BackupStore(root)
    await store.create('one')
    await new Promise((resolve) => setTimeout(resolve, 5))
    await store.create('two')
    await new Promise((resolve) => setTimeout(resolve, 5))
    await store.create('three')

    const removed = await store.prune(2)
    expect(removed).toBe(1)
    expect(await store.list()).toHaveLength(2)
  })

  it('rejects unknown backup ids', async () => {
    const { root } = await fixture()
    const store = new BackupStore(root)
    await expect(store.restore('../escape')).rejects.toThrow('backup_not_found')
  })

  it('encrypts backup files at rest and restores with the key', async () => {
    const { root, projectFile } = await fixture()
    process.env.CINELAB_BACKUP_KEY = 'test-backup-secret'
    try {
      const store = new BackupStore(root)
      const backup = await store.create('encrypted')
      expect(backup.encrypted).toBe(true)

      const encrypted = await fs.readFile(
        join(
          root,
          'backups',
          backup.id,
          'projects',
          'Demo.cinelab',
          'project.json'
        )
      )
      expect(encrypted.subarray(0, 4).toString()).toBe('CLB1')
      expect(encrypted.toString('utf8')).not.toContain('Demo')

      await fs.writeFile(projectFile, '{"name":"Changed"}\n', 'utf8')
      await store.restore(backup.id)
      expect(await fs.readFile(projectFile, 'utf8')).toContain('Demo')
    } finally {
      delete process.env.CINELAB_BACKUP_KEY
    }
  })

  it('requires the key to restore an encrypted backup', async () => {
    const { root } = await fixture()
    process.env.CINELAB_BACKUP_KEY = 'test-backup-secret'
    let backupId = ''
    try {
      backupId = (await new BackupStore(root).create('encrypted')).id
    } finally {
      delete process.env.CINELAB_BACKUP_KEY
    }
    const store = new BackupStore(root)
    await expect(store.restore(backupId)).rejects.toThrow('backup_key_required')
  })
})

describe('backupDue', () => {
  it('is due when no backup exists', () => {
    expect(backupDue(null, 24)).toBe(true)
  })

  it('waits for the configured interval', () => {
    const now = Date.parse('2026-12-09T12:00:00.000Z')
    expect(backupDue('2026-12-09T00:00:00.000Z', 24, now)).toBe(false)
    expect(backupDue('2026-12-08T00:00:00.000Z', 24, now)).toBe(true)
  })
})
