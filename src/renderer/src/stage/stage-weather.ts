import * as THREE from 'three'

export type StageWeatherKind = 'rain' | 'snow'

export interface StageWeatherView {
  /** 当前渲染相机位置 */
  position: THREE.Vector3
  /** 当前视线焦点（镜头目标 / 注视点 / 导演视角目标） */
  focus: THREE.Vector3
  /** 相机到焦点的距离，用于自适应粒子范围 */
  distance: number
}

export interface StageWeather {
  object: THREE.Object3D
  /** 用确定性时间驱动，视口用真实时钟、导出用帧时间 */
  update: (timeMs: number, view: StageWeatherView) => void
  dispose: () => void
}

const MIN_EXTENT = 24
const MAX_EXTENT = 180
const MIN_HEIGHT = 18
const MAX_HEIGHT = 80
const RAIN_COUNT = 1200
const SNOW_COUNT = 1600

function wrap(value: number, max: number): number {
  return ((value % max) + max) % max
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function createSeeds(count: number): Float32Array {
  const seeds = new Float32Array(count * 3)
  for (let index = 0; index < count; index += 1) {
    seeds[index * 3] = Math.random()
    seeds[index * 3 + 1] = Math.random()
    seeds[index * 3 + 2] = Math.random()
  }
  return seeds
}

/**
 * 跟随视线的粒子盒：范围随相机到焦点的距离自适应，
 * 中心取焦点（场景/镜头目标）而不是相机脚下，拉远视角也能铺满视野。
 */
export function weatherBounds(view: StageWeatherView): {
  extent: number
  height: number
  baseY: number
} {
  const distance = Number.isFinite(view.distance)
    ? Math.max(1, view.distance)
    : 20
  const extent = clamp(
    Math.max(distance * 1.8, MIN_EXTENT),
    MIN_EXTENT,
    MAX_EXTENT
  )
  const height = clamp(
    Math.max(distance * 1.4, MIN_HEIGHT),
    MIN_HEIGHT,
    MAX_HEIGHT
  )
  const baseY = Math.max(0, view.focus.y - height * 0.6)
  return { extent, height, baseY }
}

/** 创建跟随视线的局部天气粒子（雨线 / 雪点），几何与材质可释放。 */
export function createStageWeather(kind: StageWeatherKind): StageWeather {
  const group = new THREE.Group()
  const count = kind === 'rain' ? RAIN_COUNT : SNOW_COUNT
  const seeds = createSeeds(count)

  if (kind === 'rain') {
    const positions = new Float32Array(count * 6)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const material = new THREE.LineBasicMaterial({
      color: '#a9c8ea',
      transparent: true,
      opacity: 0.55
    })
    group.add(new THREE.LineSegments(geometry, material))
    return {
      object: group,
      update: (timeMs, view) => {
        const { extent, height, baseY } = weatherBounds(view)
        group.position.set(view.focus.x, 0, view.focus.z)
        const seconds = timeMs / 1000
        for (let index = 0; index < count; index += 1) {
          const sx = seeds[index * 3]!
          const sy = seeds[index * 3 + 1]!
          const sz = seeds[index * 3 + 2]!
          const y = baseY + wrap(sy * height - seconds * 10, height)
          const x =
            (sx - 0.5) * extent + Math.sin(seconds * 1.5 + index) * 0.25
          const z = (sz - 0.5) * extent
          const offset = index * 6
          positions[offset] = x
          positions[offset + 1] = y
          positions[offset + 2] = z
          positions[offset + 3] = x + 0.06
          positions[offset + 4] = y - 0.5
          positions[offset + 5] = z
        }
        geometry.attributes.position!.needsUpdate = true
      },
      dispose: () => {
        geometry.dispose()
        material.dispose()
      }
    }
  }

  const positions = new Float32Array(count * 3)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const material = new THREE.PointsMaterial({
    color: '#ffffff',
    size: 0.16,
    transparent: true,
    opacity: 0.85,
    sizeAttenuation: true,
    depthWrite: false
  })
  group.add(new THREE.Points(geometry, material))
  return {
    object: group,
    update: (timeMs, view) => {
      const { extent, height, baseY } = weatherBounds(view)
      group.position.set(view.focus.x, 0, view.focus.z)
      const seconds = timeMs / 1000
      for (let index = 0; index < count; index += 1) {
        const sx = seeds[index * 3]!
        const sy = seeds[index * 3 + 1]!
        const sz = seeds[index * 3 + 2]!
        positions[index * 3] =
          (sx - 0.5) * extent + Math.sin(seconds * 0.8 + index) * 0.6
        positions[index * 3 + 1] =
          baseY + wrap(sy * height - seconds * 1.6, height)
        positions[index * 3 + 2] =
          (sz - 0.5) * extent + Math.cos(seconds * 0.6 + index) * 0.4
      }
      geometry.attributes.position!.needsUpdate = true
    },
    dispose: () => {
      geometry.dispose()
      material.dispose()
    }
  }
}
