/// <reference lib="webworker" />

import { FaceDetector } from '@mediapipe/tasks-vision'

export type DetectedFace = {
  id: string
  x: number
  y: number
  width: number
  height: number
  confidence?: number
}

type DetectRequest = {
  id: number
  buffer: ArrayBuffer
  mime: string
}

type DetectResponse = {
  id: number
  faces?: DetectedFace[]
  imageWidth?: number
  imageHeight?: number
  error?: string
}

let detectorPromise: Promise<FaceDetector> | null = null

function getDetector(): Promise<FaceDetector> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const loaderUrl = await createBlobUrl(
        '/mediapipe/wasm/vision_wasm_module_internal.js'
      )
      const vision = {
        wasmLoaderPath: loaderUrl,
        wasmBinaryPath: '/mediapipe/wasm/vision_wasm_module_internal.wasm'
      }
      return FaceDetector.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: '/models/blaze_face_short_range.tflite'
        },
        runningMode: 'IMAGE',
        minDetectionConfidence: 0.5
      })
    })()
  }
  return detectorPromise
}

async function createBlobUrl(path: string): Promise<string> {
  const response = await fetch(path)
  if (!response.ok) {
    throw new Error(`MediaPipe loader 加载失败：${response.status}`)
  }
  const text = await response.text()
  return URL.createObjectURL(
    new Blob([text], { type: 'text/javascript' })
  )
}

self.onmessage = async (event: MessageEvent<DetectRequest>) => {
  const { id, buffer, mime } = event.data
  const response: DetectResponse = { id }
  let image: ImageBitmap | null = null
  try {
    image = await createImageBitmap(new Blob([buffer], { type: mime }))
    response.imageWidth = image.width
    response.imageHeight = image.height
    const detector = await getDetector()
    const result = detector.detect(image)
    response.faces = result.detections.flatMap((detection, index) => {
      const box = detection.boundingBox
      if (!box) return []
      return [
        {
          id: `face-${id}-${index}`,
          x: box.originX,
          y: box.originY,
          width: box.width,
          height: box.height,
          confidence: detection.categories[0]?.score
        }
      ]
    })
  } catch (error) {
    response.error =
      error instanceof Error ? error.message : '人脸识别失败'
  } finally {
    image?.close()
  }
  self.postMessage(response)
}

export {}
