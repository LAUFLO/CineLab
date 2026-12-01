import { handle } from './handle'

import type { CloudStorageInput } from '@shared/cloud-storage'
import {
  clearCloudStorage,
  getCloudStorageStatus,
  saveCloudStorage
} from '../storage/store'
import {
  clearCloudUploads,
  getCloudUploadStats,
  testCloudStorage,
  uploadToCloudStorage
} from '../storage/s3'

export function registerStorageIpc(): void {
  handle('storage:get-cloud', () => getCloudStorageStatus())
  handle('storage:save-cloud', (_event, input: CloudStorageInput) =>
    saveCloudStorage(input)
  )
  handle('storage:clear-cloud', () => clearCloudStorage())
  handle('storage:test-cloud', () => testCloudStorage())
  handle('storage:cloud-uploads', () => getCloudUploadStats())
  handle('storage:clear-uploads', () => clearCloudUploads())
  handle(
    'storage:upload',
    (_event, path: string, contentType?: string) =>
      uploadToCloudStorage(path, contentType)
  )
}
