import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { assetUrl } from '../../lib/asset-url'
import { createRobustGltfLoader, type RobustGltfLoader } from '../../lib/gltf-loader'
import { isMobileWeb } from '../../lib/mobile-web'
import { Icon } from '../../components/Icon'
import type { ReferenceScope } from '@shared/asset-schema'
import {
  MODEL3D_CAPTURE_BG_COLORS,
  type Model3dCaptureBg
} from '@shared/model3d-capture'

export interface Model3dView {
  path?: string
  position: [number, number, number]
  target: [number, number, number]
}

export interface Model3dStageCameraPose {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
}

export interface Model3dViewerApi {
  capture: (bg?: Model3dCaptureBg) => string | null
  orbit: () => string[] | null
  stagePose: () => Model3dStageCameraPose | null
  resetView: () => void
}

export interface Model3dViewerProps {
  path: string
  scope?: ReferenceScope
  ext: string
  title: string
  loadingText: string
  failedText: string
  unsupportedText: string
  captureBg: Model3dCaptureBg
  initialView?: Model3dView | null
  needsThumbnail?: boolean
  onViewChange?: (view: Model3dView) => void
  onThumbnail?: (dataUrl: string) => void
  apiRef?: MutableRefObject<Model3dViewerApi | null>
}

const VIEWABLE = ['glb', 'gltf', 'obj']

/** 环拍顺序：正面、右前45°、右侧、背面、左侧、左前45°（绕 Y 轴角度）。 */
const ORBIT_ANGLES_DEG = [0, 45, 90, 180, -90, -45]

function isVec3(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => typeof item === 'number' && Number.isFinite(item))
  )
}

function disposeMaterial(material: THREE.Material): void {
  const record = material as unknown as Record<string, unknown>
  for (const value of Object.values(record)) {
    if (value instanceof THREE.Texture) value.dispose()
  }
  material.dispose()
}

function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return
    if (child.geometry) geometries.add(child.geometry)
    const list = Array.isArray(child.material) ? child.material : [child.material]
    for (const material of list) {
      if (material) materials.add(material)
    }
  })
  for (const material of materials) disposeMaterial(material)
  for (const geometry of geometries) geometry.dispose()
}

export function Model3dViewer(props: Model3dViewerProps) {
  const { path, scope, title } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const propsRef = useRef(props)
  propsRef.current = props
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const normalizedExt = props.ext.toLowerCase().replace(/^\./, '')
  const supported = VIEWABLE.includes(normalizedExt)

  useEffect(() => {
    const container = containerRef.current
    if (!container || !supported) return
    let disposed = false
    setStatus('loading')

    const mobile = isMobileWeb()
    const renderer = new THREE.WebGLRenderer({
      antialias: !mobile,
      alpha: true
    })
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2)
    )
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 10000)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3f4a, 1.15))
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.6)
    keyLight.position.set(4, 6, 5)
    scene.add(keyLight)
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.5)
    fillLight.position.set(-5, 2, -4)
    scene.add(fillLight)

    let ready = false
    let frameBox: THREE.Box3 | null = null
    let frameInfo: {
      center: THREE.Vector3
      maxDim: number
      direction: THREE.Vector3
    } | null = null
    let autoPlace: (() => void) | null = null
    let thumbnailSent = false
    let gltfBundle: RobustGltfLoader | null = null

    const pose = (): Model3dView => ({
      path,
      position: camera.position.toArray() as [number, number, number],
      target: controls.target.toArray() as [number, number, number]
    })

    const makePng = (bgOverride?: Model3dCaptureBg): string | null => {
      renderer.render(scene, camera)
      const source = renderer.domElement
      const out = document.createElement('canvas')
      out.width = source.width
      out.height = source.height
      const ctx = out.getContext('2d')
      if (!ctx) return null
      const mode = bgOverride ?? propsRef.current.captureBg
      if (mode !== 'transparent') {
        ctx.fillStyle = MODEL3D_CAPTURE_BG_COLORS[mode]
        ctx.fillRect(0, 0, out.width, out.height)
      }
      ctx.drawImage(source, 0, 0)
      return out.toDataURL('image/png')
    }

    const frameObject = (root: THREE.Object3D): void => {
      const box = new THREE.Box3().setFromObject(root)
      const center = box.getCenter(new THREE.Vector3())
      const size = box.getSize(new THREE.Vector3())
      const maxDim = Math.max(size.x, size.y, size.z, 0.001)
      const direction = new THREE.Vector3(1, 0.55, 1.35).normalize()
      const place = (): void => {
        camera.position.copy(center).addScaledVector(direction, maxDim * 2.4)
        camera.near = maxDim / 100
        camera.far = maxDim * 100
        camera.updateProjectionMatrix()
        controls.target.copy(center)
        controls.update()
      }
      place()
      frameBox = box
      frameInfo = { center, maxDim, direction }
      autoPlace = place
    }

    // 按需渲染：只有交互/阻尼收敛/尺寸变化时才请求动画帧，静止时不占用 GPU。
    let raf = 0
    let inFrame = false
    let interacting = false
    let visible = true

    const frame = (): void => {
      raf = 0
      if (disposed || !visible) return
      inFrame = true
      const changed = controls.update()
      renderer.render(scene, camera)
      inFrame = false
      if (changed || interacting) {
        raf = requestAnimationFrame(frame)
      }
    }

    const requestRender = (): void => {
      if (disposed || raf || !visible) return
      raf = requestAnimationFrame(frame)
    }

    const onControlsChange = (): void => {
      if (!inFrame) requestRender()
    }
    const onControlsStart = (): void => {
      interacting = true
      requestRender()
    }
    const onControlsEnd = (): void => {
      interacting = false
      requestRender()
    }
    controls.addEventListener('change', onControlsChange)
    controls.addEventListener('start', onControlsStart)
    controls.addEventListener('end', onControlsEnd)

    const visibilityObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        visible = entry.isIntersecting
        if (!visible) {
          if (raf) {
            cancelAnimationFrame(raf)
            raf = 0
          }
        } else {
          requestRender()
        }
      },
      { threshold: 0.01 }
    )
    visibilityObserver.observe(container)

    const url = assetUrl(path, scope ?? 'project')
    let load: Promise<THREE.Object3D>
    if (normalizedExt === 'obj') {
      load = new OBJLoader().loadAsync(url)
    } else {
      gltfBundle = createRobustGltfLoader(renderer)
      load = gltfBundle.loader.loadAsync(url).then((gltf) => gltf.scene)
    }
    load
      .then((obj) => {
        if (disposed) {
          disposeObject3D(obj)
          return
        }
        scene.add(obj)
        frameObject(obj)
        renderer.render(scene, camera)
        if (!thumbnailSent && propsRef.current.needsThumbnail) {
          thumbnailSent = true
          const thumb = makePng()
          if (thumb) propsRef.current.onThumbnail?.(thumb)
        }
        const saved = propsRef.current.initialView
        if (saved && isVec3(saved.position) && isVec3(saved.target)) {
          camera.position.set(saved.position[0], saved.position[1], saved.position[2])
          controls.target.set(saved.target[0], saved.target[1], saved.target[2])
          controls.update()
        }
        ready = true
        setStatus('ready')
        requestRender()
      })
      .catch(() => {
        if (!disposed) setStatus('error')
      })

    const onEnd = (): void => {
      if (!ready) return
      propsRef.current.onViewChange?.(pose())
    }
    controls.addEventListener('end', onEnd)

    const orbitViews = (): string[] | null => {
      if (!ready || !frameInfo) return null
      const startPos = camera.position.clone()
      const startTarget = controls.target.clone()
      const urls: string[] = []
      const yAxis = new THREE.Vector3(0, 1, 0)
      try {
        for (const deg of ORBIT_ANGLES_DEG) {
          const dir = frameInfo.direction
            .clone()
            .applyAxisAngle(yAxis, THREE.MathUtils.degToRad(deg))
          camera.position
            .copy(frameInfo.center)
            .addScaledVector(dir, frameInfo.maxDim * 2.4)
          controls.target.copy(frameInfo.center)
          controls.update()
          const png = makePng()
          if (png) urls.push(png)
        }
      } finally {
        camera.position.copy(startPos)
        controls.target.copy(startTarget)
        controls.update()
        renderer.render(scene, camera)
      }
      return urls
    }

    const computeStagePose = (): Model3dStageCameraPose | null => {
      if (!frameBox) return null
      const box = frameBox
      const scale = 2 / Math.max(box.max.y - box.min.y, 0.0001)
      const map = (v: THREE.Vector3): [number, number, number] => [
        v.x * scale,
        (v.y - box.min.y) * scale,
        v.z * scale
      ]
      return {
        position: map(camera.position),
        target: map(controls.target),
        fov: camera.fov
      }
    }

    const api: Model3dViewerApi = {
      capture: (bg) => (ready ? makePng(bg) : null),
      orbit: () => orbitViews(),
      stagePose: () => computeStagePose(),
      resetView: () => {
        if (!ready || !autoPlace) return
        autoPlace()
        propsRef.current.onViewChange?.(pose())
        requestRender()
      }
    }
    const apiRef = propsRef.current.apiRef
    if (apiRef) apiRef.current = api

    const resize = (): void => {
      const w = container.clientWidth || 1
      const h = container.clientHeight || 1
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      if (ready) requestRender()
    }
    resize()
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(container)

    return () => {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      visibilityObserver.disconnect()
      resizeObserver.disconnect()
      controls.removeEventListener('change', onControlsChange)
      controls.removeEventListener('start', onControlsStart)
      controls.removeEventListener('end', onControlsEnd)
      controls.removeEventListener('end', onEnd)
      controls.dispose()
      disposeObject3D(scene)
      gltfBundle?.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
      if (apiRef && apiRef.current === api) apiRef.current = null
    }
  }, [path, scope, normalizedExt, supported])

  if (!supported) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-surface text-fg-subtle">
        <Icon name="model3d" size={36} />
        <div className="max-w-full truncate px-3 text-[11px]">{title}</div>
        <div className="text-[10px] uppercase">{normalizedExt || '?'}</div>
        <div className="px-3 text-center text-[10px]">{props.unsupportedText}</div>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className="nodrag relative h-full w-full overflow-hidden bg-surface"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {status === 'loading' ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-fg-subtle">
          {props.loadingText}
        </div>
      ) : null}
      {status === 'error' ? (
        <div className="absolute inset-0 flex items-center justify-center px-3 text-center text-[11px] text-danger">
          {props.failedText}
        </div>
      ) : null}
    </div>
  )
}
