import { describe, expect, it } from 'vitest'
import { hasLegacyKeyframeVariables } from '@shared/http-template'
import type { ImageRef } from '../http-template'

const refs: ImageRef[] = [
  {
    dataUrl: 'data:image/png;base64,AAAA',
    base64: 'AAAA',
    mime: 'image/png',
    role: 'firstFrame'
  },
  {
    dataUrl: 'data:image/jpeg;base64,BBBB',
    base64: 'BBBB',
    mime: 'image/jpeg',
    role: 'lastFrame'
  }
]
