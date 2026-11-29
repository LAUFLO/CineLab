/** 云端素材存储配置；当前只支持 S3 兼容协议。 */
export interface CloudStorageConfig {
  enabled: boolean
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  /** 公共读 bucket 的访问前缀；为空时使用预签名 URL */
  publicBaseUrl?: string
  /** 对象 key 前缀，默认 cinelab */
  pathPrefix?: string
  /** 预签名有效期，秒 */
  presignExpiry: number
  /** MinIO / OSS / TOS 通常需要 path-style */
  forcePathStyle: boolean
}

/** 保存时允许携带明文 secret；读取时不会返回它。 */
export interface CloudStorageInput extends CloudStorageConfig {
  secretAccessKey?: string
}

/** 设置页展示用的脱敏状态。 */
export interface CloudStorageStatus {
  configured: boolean
  enabled: boolean
  endpoint?: string
  region?: string
  bucket?: string
  accessKeyId?: string
  publicBaseUrl?: string
  pathPrefix?: string
  presignExpiry?: number
  forcePathStyle?: boolean
  hasSecret?: boolean
}

export interface CloudUploadInput {
  /** 主进程可读的绝对路径 */
  path: string
  contentType?: string
}

export interface CloudUploadResult {
  url: string
  key: string
  expiresAt?: number
  cached: boolean
}

export interface CloudStorageTestResult {
  ok: boolean
  message: string
}

export interface CloudUploadRecord {
  key: string
  size: number
  uploadedAt: number
}

export interface CloudUploadStats {
  count: number
  bytes: number
}

export interface CloudClearResult {
  deleted: number
  failed: number
  /** 正在被生成任务使用、本次跳过的对象数 */
  skipped: number
}

export const DEFAULT_CLOUD_STORAGE: CloudStorageConfig = {
  enabled: false,
  endpoint: '',
  region: 'us-east-1',
  bucket: '',
  accessKeyId: '',
  pathPrefix: 'cinelab',
  presignExpiry: 3600,
  forcePathStyle: true
}
