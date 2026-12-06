import { promises as fs } from 'node:fs'
import { join } from 'node:path'

export interface RepairRequestInput {
  adapterId: string
  dir: string
  error: string
  logs: string[]
  manifest?: unknown
  models?: unknown
}

export interface RepairRequest {
  adapterId: string
  createdAt: string
  task: string
  error: string
  logs: string[]
  manifest?: unknown
  models?: unknown
}

export interface RepairPromptInput {
  adapterId: string
  dir: string
  type: string
  version: string
  error?: string
  logs: string[]
  modelIds: string[]
  repairFile: string
}

/** 「让 Agent 修复」按钮用的提示词：带目录、错误与脱敏日志 */
export function buildRepairPrompt(input: RepairPromptInput): string {
  const logs =
    input.logs.length > 0 ? input.logs.slice(-50).join('\n') : '（暂无日志）'
  return [
    `本地适配器「${input.adapterId}」需要修复。`,
    '',
    `目录：${input.dir}`,
    `类型：${input.type} · 版本：${input.version}`,
    `模型：${input.modelIds.length > 0 ? input.modelIds.join(', ') : '（无）'}`,
    `修复请求：${input.repairFile}`,
    ...(input.error ? [`错误：${input.error}`] : []),
    '',
    '脱敏日志：',
    '```',
    logs,
    '```',
    '',
    '要求：',
    '1. 先读 manifest.json、models.json、template.json / adapter.ts 与 repair-request.json；',
    '2. 直接改适配器目录里的文件，保持 manifest.id 与目录名一致；',
    '3. 不要改内置预设，不要读取或写入 API Key；',
    '4. 保存后应用会在 500ms 内热加载；若已被自动禁用，文件 hash 变化后会自动恢复；',
    '5. 修完说明改了哪些文件、原因，以及下次加载的预期结果。'
  ].join('\n')
}

/** 崩溃禁用后落一份修复请求，Agent 可直接读取并重写适配器 */
export async function writeRepairRequest(
  input: RepairRequestInput
): Promise<string> {
  const file = join(input.dir, 'repair-request.json')
  const payload: RepairRequest = {
    adapterId: input.adapterId,
    createdAt: new Date().toISOString(),
    task: '修复本地适配器：根据 error 与 logs 修正代码，保持 manifest.id 与目录名一致；保存后 hash 变化会自动恢复。',
    error: input.error,
    logs: input.logs,
    ...(input.manifest !== undefined ? { manifest: input.manifest } : {}),
    ...(input.models !== undefined ? { models: input.models } : {})
  }
  await fs.writeFile(file, JSON.stringify(payload, null, 2), 'utf8')
  return file
}

/** 读取 repair-request.json；不存在或损坏时返回 null */
export async function readRepairRequest(
  file: string
): Promise<RepairRequest | null> {
  try {
    const text = await fs.readFile(file, 'utf8')
    const parsed = JSON.parse(text) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null
    }
    return parsed as RepairRequest
  } catch {
    return null
  }
}
