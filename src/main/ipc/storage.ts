import { ipcMain } from 'electron'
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
  ipcMain.handle('storage:get-cloud', () => getCloudStorageStatus())
  ipcMain.handle('storage:save-cloud', (_event, input: CloudStorageInput) =>
    saveCloudStorage(input)
  )
  ipcMain.handle('storage:clear-cloud', () => clearCloudStorage())
  ipcMain.handle('storage:test-cloud', () => testCloudStorage())
  ipcMain.handle('storage:cloud-uploads', () => getCloudUploadStats())
  ipcMain.handle('storage:clear-uploads', () => clearCloudUploads())
  ipcMain.handle(
    'storage:upload',
    (_event, path: string, contentType?: string) =>
      uploadToCloudStorage(path, contentType)
  )
}
