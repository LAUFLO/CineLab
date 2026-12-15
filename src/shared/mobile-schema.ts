import type { CanvasCommand, CanvasCommandEdge, CanvasCommandNode } from './canvas-commands'

export interface MobileDeviceInfo {
  id: string
  name: string
  pairedAt: number
  lastActiveAt: number
}

export interface MobilePairingCodeResult {
  /** 完整配对链接：隧道公网 URL + /auth/connect/<一次性token> */
  url: string
  /** 一次性配对码原文（仅当次弹窗复制链接时使用） */
  code: string
  expiresAt: number
}

export type MobileTunnelState =
  | 'off'
  | 'creating'
  | 'connecting'
  | 'ready'
  | 'error'

export interface MobileRemoteStatus {
  enabled: boolean
  tunnelState: MobileTunnelState
  tunnelUrl: string | null
  tunnelError: string | null
  keepAwake: boolean
  warningAgreed: boolean
  deviceCount: number
  port: number | null
}

export interface MobileCanvasPush {
  canvasId: string | null
  viewport: { x: number; y: number; zoom: number } | null
  theme: 'dark' | 'light' | null
  operationsByNode: Record<string, string[]>
  nodes: CanvasCommandNode[]
  edges: CanvasCommandEdge[]
  projectName: string | null
  updatedAt: number
}

export type MobileRemoteCommand =
  | { type: 'canvas'; commands: CanvasCommand[] }
  | { type: 'runOperation'; nodeId: string; operationId?: string }
  | { type: 'selectNodes'; nodeIds: string[] }

export interface MobileMediaItem {
  id: string
  title: string
  kind: 'video' | 'image'
  source: 'stage' | 'studio' | 'canvas'
  updatedAt: number
  sizeBytes: number
}

export interface MobileModelOption {
  key: string
  label: string
  kind: string
}

export interface MobilePasswordChangeInput {
  oldPassword: string
  newPassword: string
}