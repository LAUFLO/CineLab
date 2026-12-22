import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { inlineGltfResources } from '../gltf-package'

const tempDirs: string[] = []

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cinelab-gltf-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
})

describe('inlineGltfResources', () => {
  it('inlines external buffers and images as data URIs', async () => {
    const dir = await makeTempDir()
    await fs.writeFile(join(dir, 'mesh.bin'), Buffer.from([1, 2, 3, 4]))
    await fs.writeFile(join(dir, 'tex.png'), Buffer.from([137, 80, 78, 71]))
    const gltf = {
      asset: { version: '2.0' },
      buffers: [{ uri: 'mesh.bin', byteLength: 4 }],
      images: [{ uri: 'tex.png' }],
      nodes: []
    }
    const file = join(dir, 'scene.gltf')
    await fs.writeFile(file, JSON.stringify(gltf), 'utf8')

    const result = await inlineGltfResources(file)
    expect(result.inlined).toBe(2)
    expect(result.missing).toEqual([])
    const parsed = JSON.parse(result.data.toString('utf8')) as {
      buffers: Array<{ uri: string }>
      images: Array<{ uri: string }>
    }
    expect(parsed.buffers[0]!.uri.startsWith('data:application/octet-stream;base64,')).toBe(true)
    expect(parsed.images[0]!.uri.startsWith('data:image/png;base64,')).toBe(true)
    // data URI 与原始字节一致
    expect(Buffer.from(parsed.buffers[0]!.uri.split(',')[1]!, 'base64')).toEqual(
      Buffer.from([1, 2, 3, 4])
    )
  })

  it('keeps data URIs, remote URLs and records missing or escaping files', async () => {
    const dir = await makeTempDir()
    const gltf = {
      asset: { version: '2.0' },
      buffers: [
        { uri: 'data:application/octet-stream;base64,AAAA' },
        { uri: 'missing.bin' },
        { uri: '../outside.bin' }
      ],
      images: [{ uri: 'https://example.com/a.png' }]
    }
    const file = join(dir, 'scene.gltf')
    await fs.writeFile(file, JSON.stringify(gltf), 'utf8')

    const result = await inlineGltfResources(file)
    expect(result.inlined).toBe(0)
    expect(result.missing).toEqual(['missing.bin', '../outside.bin'])
    const parsed = JSON.parse(result.data.toString('utf8')) as {
      buffers: Array<{ uri: string }>
      images: Array<{ uri: string }>
    }
    expect(parsed.buffers[0]!.uri).toBe('data:application/octet-stream;base64,AAAA')
    expect(parsed.images[0]!.uri).toBe('https://example.com/a.png')
  })
})
