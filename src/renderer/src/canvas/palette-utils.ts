import { normalizeHex, rgbToHex } from '@shared/palette-color'
import { extractPaletteColors } from '@shared/palette-extract'

const SWATCH_SIZE = 1024

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('image-load-failed'))
    image.src = source
  })
}

/**
 * 生成发送给模型的色条图。
 * UI 始终横向显示；这里按生成画幅方向输出横/纵色条，避免模型中心裁剪丢色。
 */
export async function renderPaletteSwatch(
  colors: readonly string[],
  orientation: 'h' | 'v'
): Promise<ArrayBuffer> {
  const canvas = document.createElement('canvas')
  canvas.width = SWATCH_SIZE
  canvas.height = SWATCH_SIZE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas-unavailable')

  const count = Math.max(1, colors.length)
  const step = SWATCH_SIZE / count
  colors.forEach((color, index) => {
    context.fillStyle = color
    if (orientation === 'h') {
      context.fillRect(
        Math.floor(index * step),
        0,
        Math.ceil(step),
        SWATCH_SIZE
      )
    } else {
      context.fillRect(
        0,
        Math.floor(index * step),
        SWATCH_SIZE,
        Math.ceil(step)
      )
    }
  })

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => {
      if (value) resolve(value)
      else reject(new Error('palette-swatch-encode-failed'))
    }, 'image/png')
  })
  return blob.arrayBuffer()
}

/** 把项目内 cinelab-asset URL 或远程图片转成 data URL，避免 canvas 被跨域污染。 */
export async function urlToDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url)
    if (!response.ok) return null
    const blob = await response.blob()
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () =>
        typeof reader.result === 'string' ? resolve(reader.result) : reject()
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

/** 从图片提取最多 5 色；图片会缩到最长边 96px。 */
export async function extractPaletteFromDataUrl(
  dataUrl: string,
  max = 5
): Promise<string[]> {
  const image = await loadImage(dataUrl)
  const scale = Math.min(1, 96 / Math.max(image.naturalWidth, image.naturalHeight))
  const width = Math.max(1, Math.round(image.naturalWidth * scale))
  const height = Math.max(1, Math.round(image.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas-unavailable')
  context.drawImage(image, 0, 0, width, height)
  const data = context.getImageData(0, 0, width, height).data
  return extractPaletteColors(data, width, height, max)
}

/** 点击图片取色；x/y 为 0–1 的相对坐标。 */
export async function pickColorFromDataUrl(
  dataUrl: string,
  x: number,
  y: number
): Promise<string | null> {
  const image = await loadImage(dataUrl)
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')
  if (!context) return null
  context.drawImage(image, 0, 0)
  const px = Math.max(0, Math.min(image.naturalWidth - 1, Math.floor(x * image.naturalWidth)))
  const py = Math.max(0, Math.min(image.naturalHeight - 1, Math.floor(y * image.naturalHeight)))
  const data = context.getImageData(px, py, 1, 1).data
  if (data[3] < 128) return null
  return normalizeHex(rgbToHex(data[0], data[1], data[2]))
}
