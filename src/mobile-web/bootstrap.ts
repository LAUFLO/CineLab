import { installApiShim } from './api-shim'
import { installGestures } from './gestures'
import { installChrome } from './chrome'
import { installViewport } from './viewport'
import './mobile.css'

installViewport()
installApiShim()

// 静态资源 SW：仅移动端注册（桌面构建不引用）；注册失败静默跳过
if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {})
}

// 垫片安装后再加载真实渲染端（动态导入保证执行顺序）
void import('../renderer/src/main').then(() => {
  installGestures()
  installChrome()
})