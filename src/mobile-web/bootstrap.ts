import { installApiShim } from './api-shim'
import { installGestures } from './gestures'
import { installChrome } from './chrome'
import { installViewport } from './viewport'
import './mobile.css'

installViewport()
installApiShim()

// 垫片安装后再加载真实渲染端（动态导入保证执行顺序）
void import('../renderer/src/main').then(() => {
  installGestures()
  installChrome()
})