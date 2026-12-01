import i18n from '../../i18n'

const ox = i18n.getFixedT(null, 'canvas-overlays') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

export type CanvasFaceBox = {
  id: string
  x: number
  y: number
  width: number
  height: number
  confidence?: number
  source: 'detected' | 'manual'
}

type WorkerFace = {
  id: string
  x: number
  y: number
  width: number
  height: number
  confidence?: number
}

type DetectResponse = {
  id: number
  faces?: WorkerFace[]
  imageWidth?: number
  imageHeight?: number
  error?: string
}

export type CanvasFaceDetectionResult = {
  faces: CanvasFaceBox[]
  imageWidth: number
  imageHeight: number
}

let worker: Worker | null = null
let sequence = 0
const pending = new Map<
  number,
  {
    resolve: (result: CanvasFaceDetectionResult) => void
    reject: (error: Error) => void
    cleanup: () => void
  }
>()

export async function detectCanvasFaces(
  src: string,
  signal?: AbortSignal
): Promise<CanvasFaceDetectionResult> {
  if (signal?.aborted) {
    throw new DOMException(ox('emotion.detectCancelled'), 'AbortError')
  }
  const { buffer, mime } = await loadImageBuffer(src)
  const detector = getWorker()
  const id = ++sequence
  const request = new Promise<CanvasFaceDetectionResult>((resolve, reject) => {
    const abort = (): void => {
      const pendingRequest = pending.get(id)
      if (!pendingRequest) return
      pending.delete(id)
      pendingRequest.cleanup()
      reject(new DOMException(ox('emotion.detectCancelled'), 'AbortError'))
    }
    const cleanup = (): void => signal?.removeEventListener('abort', abort)
    pending.set(id, { resolve, reject, cleanup })
    signal?.addEventListener('abort', abort, { once: true })
    detector.postMessage({ id, buffer, mime }, [buffer])
  })
  return withTimeout(request, 8000, ox('emotion.detectTimeout'))
}

function getWorker(): Worker {
  if (worker) return worker
  const next = new Worker(
    new URL('./face-detector.worker.ts', import.meta.url),
    { type: 'module' }
  )
  next.onmessage = (event: MessageEvent<DetectResponse>): void => {
    const request = pending.get(event.data.id)
    if (!request) return
    pending.delete(event.data.id)
    request.cleanup()
    if (event.data.error) {
      request.reject(new Error(event.data.error))
      return
    }
    request.resolve({
      faces: (event.data.faces ?? []).map((face) => ({
        ...face,
        source: 'detected'
      })),
      imageWidth: event.data.imageWidth ?? 0,
      imageHeight: event.data.imageHeight ?? 0
    })
  }
  next.onerror = (event): void => {
    const error = new Error(event.message || ox('emotion.detectInitFailed'))
    pending.forEach((request) => {
      request.cleanup()
      request.reject(error)
    })
    pending.clear()
    next.terminate()
    worker = null
  }
  worker = next
  return next
}

async function loadImageBuffer(
  src: string
): Promise<{ buffer: ArrayBuffer; mime: string }> {
  const response = await fetch(src)
  if (!response.ok) throw new Error(ox('emotion.imageReadFailed'))
  return {
    buffer: await response.arrayBuffer(),
    mime: response.headers.get('content-type') ?? 'image/png'
  }
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), ms)
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        window.clearTimeout(timer)
        reject(error)
      }
    )
  })
}
