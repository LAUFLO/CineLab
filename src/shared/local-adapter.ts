export type LocalAdapterStatusKind = 'loading' | 'ready' | 'error' | 'disabled'

export interface LocalAdapterCaptureAudit {
  ready: boolean
  usesCtxFetch: boolean
  directClients: string[]
  /** full：标准 HTTP 栈完整记录；connection：自定义 socket 只记录 host/port */
  captureMode?: 'full' | 'connection'
}

export interface LocalAdapterStatus {
  id: string
  version: string
  type: 'config' | 'template' | 'code' | 'sidecar'
  dir: string
  status: LocalAdapterStatusKind
  error?: string
  modelCount: number
  models: Array<{ id: string; name: string }>
  updatedAt: string
  capture?: LocalAdapterCaptureAudit
}

export interface LocalAdapterRepairPrompt {
  prompt: string
  file: string
}
