import { nativeImage } from 'electron'
import { AppError } from '@shared/errors'
import { httpFetch } from './http'
import type { ModelDef } from '@shared/provider-schema'
import { mergeHeaders } from './headers'
import { sleep } from './retry'
import type { AdapterContext, ProviderOutput, ProviderRuntime } from './openai-compat'
import type { ImageRef } from './volcengine'
import {
  releaseCloudUpload,
  retainCloudUpload,
  uploadDataUrlToCloudStorage
} from '../storage/s3'
import yauzl from 'yauzl'

const MIME_BY_EXT: Record<string, string> = {
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  obj: 'model/obj',
  usd: 'model/usd',
  usdz: 'model/usdz',
  fbx: 'model/fbx',
  stl: 'model/stl'
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '')
}

function strParam(params: Record<string, unknown>, key: string, fallback: string): string {
  const v = params[key]
  return typeof v === 'string' && v !== '' ? v : fallback
}

function boolParam(params: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const v = params[key]
  return typeof v === 'boolean' ? v : fallback
}

function modelOutput(data: Buffer, filename: string): ProviderOutput {
  const ext = filename.split('.').pop()?.toLowerCase() ?? 'glb'
  return { data, mime: MIME_BY_EXT[ext] ?? 'model/gltf-binary', filename }
}

interface DecodedRef {
  buffer: Buffer
  mime: string
}

function decodeRef(ref: ImageRef): DecodedRef {
  const match = /^data:([^;]+);base64,(.*)$/s.exec(ref.dataUrl)
  if (!match) {
    throw new AppError(
      'provider.modelPrecheckFailed',
      { message: '参考图数据无效' },
      '参考图数据无效'
    )
  }
  return { mime: match[1].toLowerCase(), buffer: Buffer.from(match[2], 'base64') }
}

function precheckFailed(reason: string): AppError {
  return new AppError('provider.modelPrecheckFailed', { message: reason }, reason)
}

/** Seed3D 2.0 硬约束：格式、宽高比 [0.4, 2.5]、边长 [300, 6000]、单图小于 30MB、仅 1 张。 */
function precheckSeed3d(ref: ImageRef): void {
  const { buffer, mime } = decodeRef(ref)
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/bmp', 'image/tiff', 'image/gif']
  if (!allowed.includes(mime)) throw precheckFailed('Seed3D 仅支持 jpeg/png/webp/bmp/tiff/gif 图片')
  if (buffer.length > 30 * 1024 * 1024) throw precheckFailed('参考图不能超过 30MB')
  const size = nativeImage.createFromBuffer(buffer).getSize()
  if (size.width < 300 || size.height < 300 || size.width > 6000 || size.height > 6000) {
    throw precheckFailed('参考图宽高须在 300–6000px 之间')
  }
  const ratio = size.width / size.height
  if (ratio < 0.4 || ratio > 2.5) throw precheckFailed('参考图宽高比须在 0.4–2.5 之间')
}

/** Hyper3D/Hitem3D 共用约束族：格式、体积、总像素。 */
function precheckCommon(
  ref: ImageRef,
  opts: { formats: string[]; maxBytes: number; label: string }
): void {
  const { buffer, mime } = decodeRef(ref)
  if (!opts.formats.includes(mime)) {
    throw precheckFailed(opts.label + '仅支持 ' + opts.formats.join('/') + ' 图片')
  }
  if (buffer.length > opts.maxBytes) {
    throw precheckFailed('参考图不能超过 ' + Math.round(opts.maxBytes / 1024 / 1024) + 'MB')
  }
  const size = nativeImage.createFromBuffer(buffer).getSize()
  if (size.width * size.height > 4096 * 4096) {
    throw precheckFailed('参考图总像素不能超过 4096×4096')
  }
}

function readZipEntry(buffer: Buffer, wantedExt: string): Promise<{ data: Buffer; filename: string }> {
  return new Promise((resolvePromise, rejectPromise) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (openErr, zip) => {
      if (openErr) {
        rejectPromise(openErr)
        return
      }
      let fallback: { data: Buffer; filename: string } | null = null
      const readEntry = (entry: yauzl.Entry): void => {
        const name = entry.fileName
        if (name.endsWith('/')) {
          zip.readEntry()
          return
        }
        zip.openReadStream(entry, (error, stream) => {
          if (error || !stream) {
            zip.close()
            rejectPromise(error ?? new Error('openReadStream failed'))
            return
          }
          const chunks: Buffer[] = []
          stream.on('data', (chunk: Buffer) => chunks.push(chunk))
          stream.on('end', () => {
            const data = Buffer.concat(chunks)
            const ext = name.split('.').pop()?.toLowerCase() ?? ''
            if (ext === wantedExt.toLowerCase()) {
              zip.close()
              resolvePromise({ data, filename: name.split('/').pop() ?? name })
              return
            }
            if (!fallback) fallback = { data, filename: name.split('/').pop() ?? name }
            zip.readEntry()
          })
          stream.on('error', (err: Error) => {
            zip.close()
            rejectPromise(err)
          })
        })
      }
      zip.on('entry', readEntry)
      zip.on('end', () => {
        zip.close()
        if (fallback) {
          resolvePromise(fallback)
        } else {
          rejectPromise(
            new AppError('provider.modelFileMissing', undefined, '产物包内没有模型文件')
          )
        }
      })
      zip.on('error', rejectPromise)
      zip.readEntry()
    })
  })
}

interface ArkTaskResponse {
  id?: string
  status?: string
  content?: { file_url?: string }
  error?: { message?: string }
}

async function runArk3dTask(
  provider: ProviderRuntime,
  body: Record<string, unknown>,
  wantedExt: string,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const baseUrl = normalizeBaseUrl(provider.baseUrl)
  const headers = mergeHeaders(
    {
      Authorization: 'Bearer ' + provider.apiKey,
      'Content-Type': 'application/json'
    },
    provider.headers
  )

  ctx.onProgress(5, '提交任务')
  const submit = await httpFetch(baseUrl + '/contents/generations/tasks', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: ctx.signal
  })
  if (!submit.ok) {
    const text = await submit.text().catch(() => '')
    throw new AppError(
      'provider.httpError',
      { status: submit.status, message: text.slice(0, 400) },
      'HTTP ' + submit.status + ': ' + text.slice(0, 400)
    )
  }
  const created = (await submit.json()) as ArkTaskResponse
  if (!created.id) {
    throw new AppError('provider.missingTaskIdGeneric', undefined, '接口没有返回任务 ID')
  }
  const taskId = created.id
  ctx.onProgress(10, '任务已创建，等待生成')

  for (let attempt = 0; attempt < 180; attempt += 1) {
    await sleep(5000, ctx.signal)
    const response = await httpFetch(baseUrl + '/contents/generations/tasks/' + taskId, {
      headers,
      signal: ctx.signal
    })
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new AppError(
        'provider.queryHttpError',
        { status: response.status, message: text.slice(0, 1000) },
        '查询任务失败 HTTP ' + response.status + ': ' + text.slice(0, 1000)
      )
    }
    const task = (await response.json()) as ArkTaskResponse
    if (task.status === 'failed' || task.status === 'cancelled') {
      const message = task.error?.message ?? '任务状态：' + task.status
      throw task.error?.message
        ? new AppError('provider.upstreamError', { message }, message)
        : new AppError('provider.taskStatusFailed', { status: String(task.status) }, message)
    }
    if (task.status === 'succeeded') {
      const fileUrl = task.content?.file_url
      if (!fileUrl) {
        throw new AppError('provider.modelFileMissing', undefined, '任务成功但没有返回文件地址')
      }
      ctx.onProgress(92, '下载模型')
      const download = await httpFetch(fileUrl, { signal: ctx.signal })
      if (!download.ok) {
        throw new AppError(
          'provider.downloadModelHttpError',
          { status: download.status },
          '下载模型失败：HTTP ' + download.status
        )
      }
      const zipBuffer = Buffer.from(await download.arrayBuffer())
      const picked = await readZipEntry(zipBuffer, wantedExt)
      return [modelOutput(picked.data, picked.filename)]
    }
    const percent = Math.min(10 + Math.round((attempt / 60) * 80), 90)
    ctx.onProgress(percent, '生成中（' + (task.status ?? 'running') + '）')
  }
  throw new AppError('provider.modelTaskTimeout', undefined, '3D 生成任务超时')
}

export async function generate3dArk(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: ImageRef[],
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const remote = model.remoteModel.toLowerCase()

  if (remote.startsWith('hitem3d')) {
    if (refs.length === 0) throw precheckFailed('Hitem3D 需要至少 1 张参考图')
    for (const ref of refs) {
      precheckCommon(ref, {
        formats: ['image/jpeg', 'image/png', 'image/webp'],
        maxBytes: 10 * 1024 * 1024,
        label: 'Hitem3D '
      })
    }
    const order = ['front', 'back', 'left', 'right'] as const
    type HitemView = (typeof order)[number]
    const assigned: Partial<Record<HitemView, ImageRef>> = {}
    refs.forEach((ref, index) => {
      const explicit = ref.viewRole
      const view = (order as readonly string[]).includes(explicit ?? '')
        ? (explicit as HitemView)
        : order[index % order.length]!
      if (!assigned[view]) assigned[view] = ref
    })
    const present = order.filter((view) => assigned[view])
    const bits = order.map((view) => (assigned[view] ? '1' : '0')).join('')
    const ffMap: Record<string, string> = { '1': 'obj', '2': 'glb', '3': 'stl', '4': 'fbx', '5': 'usdz' }
    const ff = strParam(params, 'ff', '2')
    const flags = [
      '--ff ' + ff,
      '--resolution ' + strParam(params, 'resolution', '1536'),
      '--request_type ' + strParam(params, 'request_type', '3')
    ]
    const face = params.face
    if (typeof face === 'number' && face > 0) flags.push('--face ' + Math.round(face))
    const explicitFrontOnly =
      refs.length === 1 &&
      (!refs[0]!.viewRole || refs[0]!.viewRole === 'front')
    if (!explicitFrontOnly) flags.push('--multi_images_bit ' + bits)
    const uploadedKeys: string[] = []
    try {
      const urls: string[] = []
      for (const ref of refs) {
        const uploaded = await uploadDataUrlToCloudStorage(ref.dataUrl)
        retainCloudUpload(uploaded.key)
        uploadedKeys.push(uploaded.key)
        urls.push(uploaded.url)
      }
      const body = {
        model: model.remoteModel,
        content: [
          { type: 'text', text: flags.join(' ') },
          ...urls.map((url) => ({ type: 'image_url', image_url: { url } }))
        ]
      }
      return await runArk3dTask(provider, body, ffMap[ff] ?? 'glb', ctx)
    } finally {
      for (const key of uploadedKeys) {
        await releaseCloudUpload(key).catch(() => undefined)
      }
    }
  }

  if (remote.startsWith('hyper3d')) {
    for (const ref of refs) {
      precheckCommon(ref, {
        formats: ['image/jpeg', 'image/png'],
        maxBytes: 30 * 1024 * 1024,
        label: 'Hyper3D '
      })
    }
    const fileformat = strParam(params, 'fileformat', 'glb')
    const flags = [
      '--material ' + strParam(params, 'material', 'PBR'),
      '--mesh_mode ' + strParam(params, 'mesh_mode', 'Quad'),
      '--subdivisionlevel ' + strParam(params, 'subdivisionlevel', 'low'),
      '--fileformat ' + fileformat,
      '--hd_texture ' + String(boolParam(params, 'hd_texture', false)),
      '--TAPose ' + String(boolParam(params, 'TAPose', false)),
      '--use_original_alpha ' + String(boolParam(params, 'use_original_alpha', false))
    ]
    const addons = strParam(params, 'addons', '')
    if (addons) flags.push('--addons ' + addons)
    const seed = params.seed
    if (typeof seed === 'number' && seed >= 0) flags.push('--seed ' + Math.round(seed))
    const text = [prompt.trim(), flags.join(' ')].filter(Boolean).join(' ')
    const content: unknown[] = [{ type: 'text', text }]
    for (const ref of refs) {
      content.push({ type: 'image_url', image_url: { url: ref.dataUrl } })
    }
    const body = { model: model.remoteModel, content }
    return runArk3dTask(provider, body, fileformat, ctx)
  }

  // Doubao-Seed3D 2.0：仅单图图生，文本只传参数串（弱校验，拼写须严格）。
  // 3.0 多视图（1–6 张 front/back/left/right/top/bottom + 五档几何精度）待官方 HTTP 字段公开后在此分支接入，
  // 上游的 viewRole 角色已通过 refs[].viewRole 透传就绪。
  if (remote.startsWith('doubao-seed3d-3')) {
    throw precheckFailed('Seed3D 3.0 尚未开放 API')
  }
  if (refs.length === 0) throw precheckFailed('Seed3D 需要 1 张参考图')
  for (const ref of refs) precheckSeed3d(ref)
  const fileformat = strParam(params, 'fileformat', 'glb')
  const text =
    '--subdivisionlevel ' +
    strParam(params, 'subdivisionlevel', 'low') +
    ' --fileformat ' +
    fileformat
  const body = {
    model: model.remoteModel,
    content: [
      { type: 'text', text },
      ...refs.map((ref) => ({
        type: 'image_url' as const,
        image_url: { url: ref.dataUrl }
      }))
    ]
  }
  return runArk3dTask(provider, body, fileformat, ctx)
}
