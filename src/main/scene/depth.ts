import { app } from 'electron'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { depthStatsFromGray, type DepthStats } from '@shared/scene-calibrate'
import { componentDirectory, isComponentInstalled } from '../components/service'
import { MODEL_FILES } from '../components/installer'
import { ffmpegBinary } from '../media/ffmpeg'
import { log } from '../logger'

export { depthStatsFromGray } from '@shared/scene-calibrate'

const SAMPLE_WIDTH = 64
const SAMPLE_HEIGHT = 36

function runProcess(
  command: string,
  args: string[],
  timeoutMs: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: {
        ...process.env,
        PYTHONIOENCODING: 'utf-8',
        PYTHONUNBUFFERED: '1'
      }
    })
    let stderr = ''
    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk
      if (stderr.length > 4000) stderr = stderr.slice(-4000)
    })
    let settled = false
    const finish = (error?: Error): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) reject(error)
      else resolve()
    }
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL')
      } catch {
        // 忽略
      }
      finish(new Error('timeout'))
    }, timeoutMs)
    child.on('error', (error) => finish(error))
    child.on('close', (code) => {
      if (code === 0) finish()
      else finish(new Error(stderr.trim() || `exit ${code}`))
    })
  })
}

/**
 * 复用 depth 组件对场景图跑单帧深度推理并返回 DepthStats。
 * 组件未安装或推理失败时静默返回 null（调用方回退默认校准）。
 */
export async function analyzeSceneDepth(
  imageFile: string
): Promise<DepthStats | null> {
  const [runtimeReady, modelReady] = await Promise.all([
    isComponentInstalled('depth-runtime'),
    isComponentInstalled('depth-model')
  ])
  if (!runtimeReady || !modelReady) return null

  const runtimeDir = componentDirectory('depth-runtime')
  const modelDir = componentDirectory('depth-model')
  const python =
    process.platform === 'win32'
      ? join(runtimeDir, 'python', 'python.exe')
      : join(runtimeDir, 'python', 'bin', 'python3')
  const worker =
    process.env.CINELAB_DEPTH_WORKER ?? join(runtimeDir, 'worker.py')
  const checkpoint = join(modelDir, MODEL_FILES['depth-model'] as string)
  const temp = join(app.getPath('temp'), `cinelab-scene-depth-${randomUUID()}`)
  const video = join(temp, 'input.mp4')
  const depthVideo = join(temp, 'depth.mp4')
  const rawPath = join(temp, 'depth.gray')

  try {
    await fs.mkdir(temp, { recursive: true })
    await runProcess(
      ffmpegBinary(),
      [
        '-y',
        '-loop',
        '1',
        '-i',
        imageFile,
        '-t',
        '0.2',
        '-r',
        '10',
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-pix_fmt',
        'yuv420p',
        video
      ],
      30000
    )
    await runProcess(
      python,
      [
        worker,
        '--input',
        video,
        '--output',
        depthVideo,
        '--long-edge',
        '854',
        '--fps',
        '0',
        '--input-size',
        '238',
        '--checkpoint',
        checkpoint,
        '--vda-dir',
        runtimeDir,
        '--ffmpeg',
        ffmpegBinary(),
        '--max-frames',
        '4'
      ],
      120000
    )
    await runProcess(
      ffmpegBinary(),
      [
        '-y',
        '-i',
        depthVideo,
        '-frames:v',
        '1',
        '-vf',
        `scale=${SAMPLE_WIDTH}:${SAMPLE_HEIGHT}`,
        '-pix_fmt',
        'gray',
        '-f',
        'rawvideo',
        rawPath
      ],
      30000
    )
    const buffer = await fs.readFile(rawPath)
    return depthStatsFromGray(
      new Uint8Array(buffer),
      SAMPLE_WIDTH,
      SAMPLE_HEIGHT
    )
  } catch (error) {
    log.warn('[scene] depth analysis failed, fallback to default calibration', error)
    return null
  } finally {
    await fs.rm(temp, { recursive: true, force: true }).catch(() => undefined)
  }
}
