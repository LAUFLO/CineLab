/// <reference lib="webworker" />

import { FaceDetector } from '@mediapipe/tasks-vision'
import loaderUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import wasmUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'
import modelUrl from './assets/blaze_face_short_range.tflite?url'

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
      const vision = {
        wasmLoaderPath: loaderUrl,
        wasmBinaryPath: wasmUrl
      }
      return FaceDetector.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelUrl
        },
        runningMode: 'IMAGE',
        minDetectionConfidence: 0.5
      })
    })()
  }
  return detectorPromise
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
