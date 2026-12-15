import { installApiShim } from './api-shim'
import { installGestures } from './gestures'
import { installChrome } from './chrome'
import './mobile.css'

installApiShim()

// 垫片安装后再加载真实渲染端（动态导入保证执行顺序）
void import('../renderer/src/main').then(() => {
  installGestures()
  installChrome()
})