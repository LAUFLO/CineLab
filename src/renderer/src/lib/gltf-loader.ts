import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type * as THREE from 'three'

export interface RobustGltfLoader {
  loader: GLTFLoader
  dispose: () => void
}

/**
 * 通用 glTF 加载器：支持 Meshopt / Draco 压缩网格与 KTX2(Basis) 贴图。
 * 传入 WebGLRenderer 时启用 KTX2 转码器（需渲染器探测格式支持）。
 */
export function createRobustGltfLoader(
  renderer?: THREE.WebGLRenderer,
  resourcePath?: string
): RobustGltfLoader {
  const loader = new GLTFLoader()
  if (resourcePath) loader.setResourcePath(resourcePath)
  loader.setMeshoptDecoder(MeshoptDecoder)
  const draco = new DRACOLoader()
  draco.setDecoderPath('./three/draco/')
  loader.setDRACOLoader(draco)
  let ktx2: KTX2Loader | null = null
  if (renderer) {
    try {
      ktx2 = new KTX2Loader()
        .setTranscoderPath('./three/basis/')
        .detectSupport(renderer)
      loader.setKTX2Loader(ktx2)
    } catch {
      // KTX2 探测失败时保留其余解码能力
      ktx2 = null
    }
  }
  return {
    loader,
    dispose: () => {
      try {
        draco.dispose()
      } catch {
        // 忽略释放失败
      }
      try {
        ktx2?.dispose()
      } catch {
        // 忽略释放失败
      }
    }
  }
}
