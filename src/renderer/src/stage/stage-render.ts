import * as THREE from 'three'
import type {
  DirectorStageDoc,
  StageCamera,
  StageShot
} from '@shared/stage-schema'
import { stageAspectRatio } from '@shared/stage-schema'
import { sampleActionTrack, sampleCameraTrack } from '@shared/stage-timeline'
import {
  buildProgramTimeline,
  formatTimecode,
  programAt
} from '@shared/stage-program'
import { resolveStageLighting } from '@shared/stage-lighting'
import { applyStageFigurePose } from './stage-figure'
import {
  createStageObject,
  disposeObject3D,
  waitForStageModels
} from './stage-scene'
import { createStageGround, type StageGround } from './stage-ground'
import { createStageLightRig } from './stage-lights'
import { createStageWeather, type StageWeather } from './stage-weather'
import { assetUrl } from '../lib/asset-url'

interface StageRenderInput {
  doc: DirectorStageDoc
  shotId: string
  width: number
  height: number
}

interface StageProgramInput {
  doc: DirectorStageDoc
  width: number
  height: number
  fps: number
}

interface ProgramOverlay {
  shotLabel?: string
  timecode?: string
  caption?: string
}

interface ProgramFrame {
  frame: string
  clean: string
}

interface StageRenderBridge {
  writeFrame(buffer: ArrayBuffer): Promise<void>
  reportProgress(frame: number): void
}

interface StageRangeLabel {
  shotLabel?: string
  caption?: string
}

interface StageRangeInput {
  startFrame: number
  endFrame: number
  fps: number
  mode: 'shot' | 'program'
  shotId?: string
  rangeStartMs?: number
  labels?: Record<string, StageRangeLabel>
}

declare global {
  interface Window {
    __setStagePreview?: (input: StageRenderInput) => Promise<boolean>
    __renderStageFrame?: (timeMs: number) => string
    __setStageProgram?: (input: StageProgramInput) => Promise<boolean>
    __renderProgramFrame?: (
      globalTimeMs: number,
      overlay?: ProgramOverlay
    ) => ProgramFrame
    __renderShotFrame?: (shotId: string, timeMs: number) => string
    __renderOverview?: (width: number, height: number) => string
    __renderStageRange?: (input: StageRangeInput) => Promise<number>
    stageRenderBridge?: StageRenderBridge
  }
}

let scene: THREE.Scene | null = null
let renderer: THREE.WebGLRenderer | null = null
let camera: THREE.PerspectiveCamera | null = null
const renderTarget = new THREE.Vector3()
let objectsGroup: THREE.Group | null = null
let lightsGroup: THREE.Group | null = null
let doc: DirectorStageDoc | null = null
let shot: StageShot | null = null
let ground: StageGround | null = null
let programTimeline: ReturnType<typeof buildProgramTimeline> | null = null
let fps = 24
let overlayCanvas: HTMLCanvasElement | null = null
let panoramaMesh: THREE.Mesh | null = null
let weather: StageWeather | null = null
let renderWidth = 1280
let renderHeight = 720

function disposeCurrent(): void {
  if (weather) {
    scene?.remove(weather.object)
    weather.dispose()
    weather = null
  }
  if (lightsGroup) {
    disposeObject3D(lightsGroup)
    lightsGroup.clear()
  }
  if (!objectsGroup) return
  disposeObject3D(objectsGroup)
  objectsGroup.clear()
}

function buildScene(input: StageRenderInput): void {
  doc = input.doc
  shot = input.doc.shots.find((item) => item.id === input.shotId) ?? null

  if (!renderer) {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true
    })
    renderer.setPixelRatio(1)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    document.body.appendChild(renderer.domElement)
  }
  renderer.setSize(input.width, input.height, false)
  renderWidth = input.width
  renderHeight = input.height
  renderer.setScissorTest(false)
  renderer.setViewport(0, 0, renderWidth, renderHeight)

  if (!scene) {
    scene = new THREE.Scene()
    const lighting = resolveStageLighting(doc)
    renderer.toneMappingExposure = lighting.exposure

    const ambient = new THREE.AmbientLight(
      lighting.ambient.color,
      lighting.ambient.intensity
    )
    scene.add(ambient)

    const hemi = new THREE.HemisphereLight(
      lighting.hemi.sky,
      lighting.hemi.ground,
      lighting.hemi.intensity
    )
    scene.add(hemi)

    const directional = new THREE.DirectionalLight(
      lighting.sun.color,
      lighting.sun.intensity
    )
    directional.position.set(...lighting.sun.position)
    directional.castShadow = true
    directional.shadow.mapSize.set(1024, 1024)
    directional.shadow.camera.left = -40
    directional.shadow.camera.right = 40
    directional.shadow.camera.top = 40
    directional.shadow.camera.bottom = -40
    directional.shadow.camera.near = 0.5
    directional.shadow.camera.far = 120
    scene.add(directional)

    if (lighting.fill) {
      const fill = new THREE.DirectionalLight(
        lighting.fill.color,
        lighting.fill.intensity
      )
      fill.position.set(...lighting.fill.position)
      scene.add(fill)
    }

    ground = createStageGround(lighting.background)
    scene.add(ground.mesh)

    objectsGroup = new THREE.Group()
    scene.add(objectsGroup)
  }

  if (!camera) {
    camera = new THREE.PerspectiveCamera(
      50,
      input.width / input.height,
      0.1,
      300
    )
  }
  camera.aspect = input.width / input.height

  if (!scene || !objectsGroup) return
  const lighting = resolveStageLighting(doc)
  renderer.toneMappingExposure = lighting.exposure
  const isPanorama = doc.background.kind === 'panorama' && Boolean(doc.background.value.trim())
  const background =
    doc.background.kind === 'color' && doc.background.value
      ? doc.background.value
      : lighting.background
  scene.background = isPanorama ? null : new THREE.Color(background)
  ground?.setBackground(background)

  if (panoramaMesh) {
    scene.remove(panoramaMesh)
    panoramaMesh.geometry.dispose()
    const mat = panoramaMesh.material
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
    else mat.dispose()
    panoramaMesh = null
  }
  if (isPanorama) {
    const geometry = new THREE.SphereGeometry(500, 64, 40)
    const material = new THREE.MeshBasicMaterial({ side: THREE.BackSide })
    panoramaMesh = new THREE.Mesh(geometry, material)
    new THREE.TextureLoader().load(
      assetUrl(doc.background.value, 'project'),
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace
        texture.minFilter = THREE.LinearFilter
        texture.generateMipmaps = false
        material.map = texture
        material.needsUpdate = true
      },
      undefined,
      () => undefined
    )
    scene.add(panoramaMesh)
  }
  scene.fog = lighting.fog
    ? new THREE.Fog(lighting.fog.color, lighting.fog.near, lighting.fog.far)
    : null

  disposeCurrent()
  for (const object of doc.objects) {
    objectsGroup.add(createStageObject(object, { renderer }))
  }
  if (scene) {
    if (!lightsGroup) {
      lightsGroup = new THREE.Group()
      scene.add(lightsGroup)
    }
    for (const light of doc.lights ?? []) {
      const rig = createStageLightRig(light)
      if (rig) lightsGroup.add(rig)
    }
  }
  objectsGroup.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true
      child.receiveShadow = true
    }
  })
  if (lighting.weather && scene) {
    weather = createStageWeather(lighting.weather)
    scene.add(weather.object)
  }
}

function resetObjectsToDoc(): Map<string, THREE.Group> {
  const entries = new Map<string, THREE.Group>()
  if (!objectsGroup || !doc) return entries
  for (const child of objectsGroup.children) {
    const id = child.userData.stageObjectId
    if (typeof id === 'string' && child instanceof THREE.Group) {
      entries.set(id, child)
    }
  }
  for (const object of doc.objects) {
    const group = entries.get(object.id)
    if (!group) continue
    group.position.fromArray(object.transform.position)
    group.rotation.fromArray(object.transform.rotation)
  }
  return entries
}

function applyActionPose(target: StageShot, timeMs: number): void {
  const entries = resetObjectsToDoc()
  for (const track of target.actionTracks ?? []) {
    const group = entries.get(track.objectId)
    if (!group) continue
    const sample = sampleActionTrack(track, timeMs)
    if (!sample) continue
    if (sample.position) group.position.fromArray(sample.position)
    if (sample.rotation) group.rotation.fromArray(sample.rotation)
    if (sample.pose) {
      const figure = group.children.find(
        (child) => child.name === 'stageFigure'
      )
      if (figure instanceof THREE.Group) {
        applyStageFigurePose(figure, sample.pose, sample.poseTimeMs)
      }
    }
  }
}

window.__setStagePreview = async (input: StageRenderInput): Promise<boolean> => {
  buildScene(input)
  await waitForStageModels()
  return true
}

/** 按画幅在输出画布内居中渲染；画幅与输出尺寸不一致时两侧/上下留黑 */
function renderFitted(aspect: number): void {
  if (!renderer || !scene || !camera) {
    throw new Error('stage renderer not ready')
  }
  const width = renderWidth
  const height = renderHeight
  const outputAspect = width / height
  renderer.setScissorTest(false)
  renderer.setViewport(0, 0, width, height)
  if (Math.abs(aspect - outputAspect) < 0.001) {
    renderer.render(scene, camera)
    return
  }
  let viewWidth = width
  let viewHeight = height
  if (outputAspect > aspect) {
    viewWidth = height * aspect
  } else {
    viewHeight = width / aspect
  }
  const viewX = (width - viewWidth) / 2
  const viewY = (height - viewHeight) / 2
  renderer.setClearColor(0x000000, 1)
  renderer.clear()
  renderer.setViewport(viewX, viewY, viewWidth, viewHeight)
  renderer.setScissor(viewX, viewY, viewWidth, viewHeight)
  renderer.setScissorTest(true)
  renderer.render(scene, camera)
  renderer.setScissorTest(false)
  renderer.setViewport(0, 0, width, height)
}

function renderShotFrame(
  source: StageCamera,
  target: StageShot,
  timeMs: number
): void {
  if (!renderer || !scene || !camera) {
    throw new Error('stage renderer not ready')
  }
  applyActionPose(target, timeMs)
  const sample = sampleCameraTrack(source, target, timeMs)
  const aspect = stageAspectRatio(target.aspect)
  camera.position.fromArray(sample.position)
  camera.fov = sample.fov
  camera.aspect = aspect
  renderTarget.set(sample.target[0], sample.target[1], sample.target[2])
  camera.lookAt(renderTarget)
  camera.updateProjectionMatrix()
  ground?.setCameraPosition(camera.position)
  weather?.update(timeMs, {
    position: camera.position,
    focus: renderTarget,
    distance: camera.position.distanceTo(renderTarget)
  })
  renderFitted(aspect)
}

function renderBlack(): string {
  if (!renderer) throw new Error('stage renderer not ready')
  renderer.setScissorTest(false)
  renderer.setViewport(0, 0, renderWidth, renderHeight)
  renderer.setClearColor(0x000000, 1)
  renderer.clear()
  return renderer.domElement.toDataURL('image/jpeg', 0.92)
}

function composeOverlay(overlay: ProgramOverlay): HTMLCanvasElement {
  if (!renderer) throw new Error('stage renderer not ready')
  const width = renderer.domElement.width
  const height = renderer.domElement.height
  if (!overlayCanvas) overlayCanvas = document.createElement('canvas')
  overlayCanvas.width = width
  overlayCanvas.height = height
  const context = overlayCanvas.getContext('2d')
  if (!context) throw new Error('overlay canvas missing')
  context.drawImage(renderer.domElement, 0, 0, width, height)

  const unit = Math.min(width, height) / 720
  context.shadowColor = 'rgba(0,0,0,0.85)'
  context.shadowBlur = 4 * unit
  context.fillStyle = '#fff'
  context.textBaseline = 'top'
  context.font = `600 ${Math.round(22 * unit)}px system-ui, "Microsoft YaHei", sans-serif`
  context.textAlign = 'left'
  context.fillText(overlay.shotLabel ?? '', 24 * unit, 20 * unit)
  context.textAlign = 'right'
  context.fillText(overlay.timecode ?? '', width - 24 * unit, 20 * unit)

  if (overlay.caption) {
    context.textAlign = 'center'
    context.textBaseline = 'bottom'
    context.font = `500 ${Math.round(30 * unit)}px system-ui, "Microsoft YaHei", sans-serif`
    context.fillText(overlay.caption, width / 2, height - 36 * unit)
  }
  context.shadowBlur = 0
  return overlayCanvas
}

function renderOverlay(overlay: ProgramOverlay): string {
  return composeOverlay(overlay).toDataURL('image/jpeg', 0.92)
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('渲染帧为空'))),
      'image/jpeg',
      0.92
    )
  })
}

window.__renderStageRange = async (input: StageRangeInput): Promise<number> => {
  if (!doc || !renderer || !scene || !camera) {
    throw new Error('stage renderer not ready')
  }
  const bridge = window.stageRenderBridge
  if (!bridge) throw new Error('stage render bridge missing')
  const rangeStart = input.rangeStartMs ?? 0
  const count = Math.max(0, input.endFrame - input.startFrame)

  if (input.mode === 'program') {
    const timeline = programTimeline ?? buildProgramTimeline(doc)
    for (let frame = input.startFrame; frame < input.endFrame; frame += 1) {
      const timeMs = rangeStart + (frame * 1000) / input.fps
      const segment = programAt(timeline, timeMs)
      const target = segment
        ? doc.shots.find((item) => item.id === segment.shotId)
        : undefined
      const source = target
        ? doc.cameras.find((item) => item.id === target.cameraId)
        : undefined
      if (target && source && segment) {
        renderShotFrame(source, target, timeMs - segment.startMs)
        const label = input.labels?.[target.id]
        const canvas = label
          ? composeOverlay({
              shotLabel: label.shotLabel,
              timecode: formatTimecode(timeMs, input.fps),
              caption: label.caption
            })
          : renderer.domElement
        const blob = await canvasToBlob(canvas)
        await bridge.writeFrame(await blob.arrayBuffer())
      } else {
        renderer.setClearColor(0x000000, 1)
        renderer.clear()
        const blob = await canvasToBlob(renderer.domElement)
        await bridge.writeFrame(await blob.arrayBuffer())
      }
      bridge.reportProgress(frame - input.startFrame + 1)
    }
    return count
  }

  const target = doc.shots.find((item) => item.id === input.shotId)
  if (!target) throw new Error('shot missing')
  const source = doc.cameras.find((item) => item.id === target.cameraId)
  if (!source) throw new Error('camera missing')
  for (let frame = input.startFrame; frame < input.endFrame; frame += 1) {
    const timeMs = rangeStart + (frame * 1000) / input.fps
    renderShotFrame(source, target, timeMs)
    const blob = await canvasToBlob(renderer.domElement)
    await bridge.writeFrame(await blob.arrayBuffer())
    bridge.reportProgress(frame - input.startFrame + 1)
  }
  return count
}

window.__renderStageFrame = (timeMs: number): string => {
  if (!doc || !shot || !renderer || !scene || !camera) {
    throw new Error('stage renderer not ready')
  }
  const source = doc.cameras.find((item) => item.id === shot?.cameraId)
  if (!source) throw new Error('camera missing')

  renderShotFrame(source, shot, timeMs)
  return renderer.domElement.toDataURL('image/jpeg', 0.92)
}

window.__setStageProgram = async (
  input: StageProgramInput
): Promise<boolean> => {
  buildScene({
    doc: input.doc,
    shotId: '',
    width: input.width,
    height: input.height
  })
  await waitForStageModels()
  doc = input.doc
  shot = null
  programTimeline = buildProgramTimeline(input.doc)
  fps = input.fps === 30 ? 30 : 24
  void fps
  return true
}

window.__renderProgramFrame = (
  globalTimeMs: number,
  overlay?: ProgramOverlay
): ProgramFrame => {
  if (!doc || !renderer || !programTimeline) {
    throw new Error('stage program not ready')
  }
  const segment = programAt(programTimeline, globalTimeMs)
  if (!segment) {
    const black = renderBlack()
    return { frame: black, clean: black }
  }

  const target = doc.shots.find((item) => item.id === segment.shotId)
  const source = target
    ? doc.cameras.find((camera) => camera.id === target.cameraId)
    : undefined
  if (!target || !source) throw new Error('camera missing')

  renderShotFrame(source, target, globalTimeMs - segment.startMs)
  const clean = renderer.domElement.toDataURL('image/jpeg', 0.92)
  return {
    frame: overlay ? renderOverlay(overlay) : clean,
    clean
  }
}

window.__renderShotFrame = (shotId: string, timeMs: number): string => {
  if (!doc || !renderer) throw new Error('stage program not ready')
  const target = doc.shots.find((item) => item.id === shotId)
  const source = target
    ? doc.cameras.find((camera) => camera.id === target.cameraId)
    : undefined
  if (!target || !source) throw new Error('camera missing')

  renderShotFrame(source, target, timeMs)
  return renderer.domElement.toDataURL('image/jpeg', 0.92)
}

window.__renderOverview = (width: number, height: number): string => {
  if (!renderer || !scene || !camera || !objectsGroup) {
    throw new Error('stage program not ready')
  }
  resetObjectsToDoc()
  renderer.setSize(width, height, false)
  renderWidth = width
  renderHeight = height
  renderer.setScissorTest(false)
  renderer.setViewport(0, 0, width, height)
  camera.aspect = width / height
  camera.fov = 35

  const box = new THREE.Box3().setFromObject(objectsGroup)
  if (box.isEmpty()) {
    camera.position.set(8, 8, 8)
    camera.lookAt(new THREE.Vector3(0, 1, 0))
  } else {
    const center = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    const radius = Math.max(4, size.length() / 2)
    const distance = radius * 2.2
    camera.position.set(
      center.x + distance * 0.55,
      center.y + distance * 0.45,
      center.z + distance * 0.55
    )
    camera.lookAt(center)
  }
  camera.updateProjectionMatrix()
  ground?.setCameraPosition(camera.position)
  renderer.render(scene, camera)
  return renderer.domElement.toDataURL('image/jpeg', 0.92)
}
