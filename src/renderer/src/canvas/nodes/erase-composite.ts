/**
 * 擦除合成：把遮罩中 alpha<128（透明/半透明）的区域在原图上置为全透明。
 * 对应 LibTV 模块 772e3 的 G（erase-composite）。
 * 输出 PNG Data URI，直接作为图生图输入图，不上传、不带原图。
 */

export function getMaskBounds(canvas: HTMLCanvasElement): [number, number, number, number] {
  const context = canvas.getContext('2d')
  if (!context) return [0, 0, 1, 1]
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data
  let minX = canvas.width
  let minY = canvas.height
  let maxX = 0
  let maxY = 0
  let found = false
  for (let y = 0; y < canvas.height; y += 2) {
    for (let x = 0; x < canvas.width; x += 2) {
      if (data[(y * canvas.width + x) * 4 + 3] > 0) {
        found = true
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
    }
  }
  if (!found) return [0, 0, 1, 1]
  return [minX / canvas.width, minY / canvas.height, maxX / canvas.width, maxY / canvas.height]
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('擦除合成：图片加载失败'))
    image.src = src
  })
}

export async function eraseComposite(
  imageUrl: string,
  maskDataUrl: string,
  width: number,
  height: number
): Promise<string | null> {
  const [base, mask] = await Promise.all([
    loadImage(imageUrl),
    loadImage(maskDataUrl)
  ])

  const w = Math.max(1, Math.round(width || base.naturalWidth || 1))
  const h = Math.max(1, Math.round(height || base.naturalHeight || 1))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const context = canvas.getContext('2d')
  if (!context) return null
  context.drawImage(base, 0, 0, w, h)

  const maskCanvas = document.createElement('canvas')
  maskCanvas.width = w
  maskCanvas.height = h
  const maskContext = maskCanvas.getContext('2d')
  if (!maskContext) return null
  maskContext.drawImage(mask, 0, 0, w, h)

  const maskPixels = maskContext.getImageData(0, 0, w, h).data
  const baseImage = context.getImageData(0, 0, w, h)
  const basePixels = baseImage.data
  for (let i = 0; i < maskPixels.length; i += 4) {
    if (maskPixels[i + 3] < 128) {
      basePixels[i] = 0
      basePixels[i + 1] = 0
      basePixels[i + 2] = 0
      basePixels[i + 3] = 0
    }
  }
  context.putImageData(baseImage, 0, 0)
  return canvas.toDataURL('image/png')
}
