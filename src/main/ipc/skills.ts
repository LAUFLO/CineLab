import { dialogText } from './dialog'
import { handle } from './handle'
import {
  BrowserWindow,
  dialog,
  ipcMain,
  shell,
  type OpenDialogOptions
} from 'electron'
import type {
  SkillCloneInput,
  SkillImportInstallInput,
  SkillImportKind,
  SkillOverrideInput,
  SkillScope,
  SkillUploadFolder,
  SkillWriteInput
} from '@shared/skills'
import { AppError } from '@shared/errors'
import {
  cloneSkill,
  createSkill,
  deleteSkill,
  ensureScopeDirectory,
  importSkillFiles,
  listSkillAdmin,
  listSkillFiles,
  readSkillFile,
  removeSkillFile,
  saveSkill,
  setSkillOverride,
  skillDirectoryFor,
  skillFileFor
} from '../agent/skills-admin'
import {
  cleanupStaleSkillImports,
  discardSkillImport,
  installSkillImport,
  previewSkillImport
} from '../agent/skills-import'
import { getCurrentProjectRoot } from '../project/manager'

const SCOPES: SkillScope[] = ['builtin', 'global', 'project']

function currentRoot(): string {
  return getCurrentProjectRoot() ?? ''
}

function readScope(value: unknown): SkillScope {
  if (typeof value !== 'string' || !SCOPES.includes(value as SkillScope)) {
    throw new AppError('skills.scopeInvalid')
  }
  return value as SkillScope
}

function readName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError('skills.nameMissing')
  }
  return value.trim()
}

function readFolder(value: unknown): SkillUploadFolder {
  if (value !== 'references' && value !== 'assets') {
    throw new AppError('skills.uploadFolderInvalid')
  }
  return value
}

function readImportKind(value: unknown): SkillImportKind {
  if (value !== 'folder' && value !== 'zip') {
    throw new AppError('skills.importKindInvalid')
  }
  return value
}

export function registerSkillsIpc(): void {
  void cleanupStaleSkillImports().catch(() => undefined)

  handle('skills:list', () => listSkillAdmin(currentRoot()))

  handle('skills:files', (_event, scope: unknown, name: unknown) => {
    return listSkillFiles(currentRoot(), {
      scope: readScope(scope),
      name: readName(name)
    })
  })

  handle(
    'skills:read-file',
    (_event, scope: unknown, name: unknown, path: unknown) => {
      return readSkillFile(currentRoot(), {
        scope: readScope(scope),
        name: readName(name),
        ...(typeof path === 'string' ? { path } : {})
      })
    }
  )

  handle('skills:create', (_event, input: unknown) => {
    if (!input || typeof input !== 'object') {
    throw new AppError('skills.dataInvalid')
  }
    return createSkill(currentRoot(), input as SkillWriteInput)
  })

  handle('skills:save', (_event, input: unknown) => {
    if (!input || typeof input !== 'object') {
    throw new AppError('skills.dataInvalid')
  }
    return saveSkill(currentRoot(), input as SkillWriteInput)
  })

  handle('skills:remove', (_event, scope: unknown, name: unknown) => {
    return deleteSkill(currentRoot(), readScope(scope), readName(name))
  })

  handle(
    'skills:upload-files',
    async (_event, scope: unknown, name: unknown, folder: unknown) => {
      const skillScope = readScope(scope)
      const skillName = readName(name)
      const targetFolder = readFolder(folder)
      await skillDirectoryFor(currentRoot(), skillScope, skillName)
      const picked = await dialog.showOpenDialog({
        title: `上传到 ${targetFolder}`,
        properties: ['openFile', 'multiSelections']
      })
      if (picked.canceled || picked.filePaths.length === 0) return null
      return importSkillFiles(currentRoot(), {
        scope: skillScope,
        name: skillName,
        folder: targetFolder,
        files: picked.filePaths
      })
    }
  )

  handle(
    'skills:remove-file',
    (_event, scope: unknown, name: unknown, path: unknown) => {
      if (typeof path !== 'string' || !path.trim()) {
        throw new AppError('skills.filePathMissing')
      }
      return removeSkillFile(currentRoot(), {
        scope: readScope(scope),
        name: readName(name),
        path
      })
    }
  )

  handle(
    'skills:pick-import',
    async (event, kind: unknown) => {
      const importKind = readImportKind(kind)
      const win = BrowserWindow.fromWebContents(event.sender)
      const options: OpenDialogOptions =
        importKind === 'folder'
          ? {
              title: dialogText('chooseSkillFolder'),
              properties: ['openDirectory']
            }
          : {
              title: dialogText('chooseSkillZip'),
              properties: ['openFile'],
              filters: [{ name: dialogText('filters.zip'), extensions: ['zip'] }]
            }
      const picked = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)
      if (picked.canceled || picked.filePaths.length === 0) return null
      return previewSkillImport({
        kind: importKind,
        sourcePath: picked.filePaths[0],
        projectRoot: currentRoot()
      })
    }
  )

  handle('skills:install-import', (_event, input: unknown) => {
    if (!input || typeof input !== 'object') {
    throw new AppError('skills.importParamsInvalid')
  }
    const data = input as SkillImportInstallInput
    if (typeof data.token !== 'string' || !data.token.trim()) {
      throw new AppError('skills.importTokenMissing')
    }
    if (data.scope !== 'global' && data.scope !== 'project') {
      throw new AppError('skills.targetScopeInvalid')
    }
    if (data.overwrite !== undefined && typeof data.overwrite !== 'boolean') {
      throw new AppError('skills.overwriteInvalid')
    }
    return installSkillImport({
      projectRoot: currentRoot(),
      data: {
        token: data.token.trim(),
        scope: data.scope,
        ...(data.overwrite !== undefined ? { overwrite: data.overwrite } : {})
      }
    })
  })

  handle('skills:discard-import', (_event, token: unknown) => {
    if (typeof token !== 'string' || !token.trim()) return
    return discardSkillImport(token.trim())
  })

  handle('skills:clone', (_event, input: unknown) => {
    if (!input || typeof input !== 'object') {
    throw new AppError('skills.overwriteInvalid')
  }
    const clone = input as SkillCloneInput
    if (clone.targetScope !== 'global' && clone.targetScope !== 'project') {
      throw new AppError('skills.targetScopeInvalid')
    }
    return cloneSkill(currentRoot(), {
      sourceScope: readScope(clone.sourceScope),
      sourceName: readName(clone.sourceName),
      targetScope: clone.targetScope
    })
  })

  handle('skills:set-override', (_event, input: unknown) => {
    if (!input || typeof input !== 'object') {
    throw new AppError('skills.overrideInvalid')
  }
    return setSkillOverride(currentRoot(), input as SkillOverrideInput)
  })

  handle(
    'skills:open-directory',
    async (_event, scope: unknown, name: unknown) => {
      const skillScope = readScope(scope)
      const directory =
        typeof name === 'string' && name.trim()
          ? await skillDirectoryFor(currentRoot(), skillScope, name.trim())
          : await ensureScopeDirectory(currentRoot(), skillScope)
      const error = await shell.openPath(directory)
      if (error) throw new Error(error)
    }
  )

  handle(
    'skills:open-file',
    async (_event, scope: unknown, name: unknown, path: unknown) => {
      if (typeof path !== 'string') {
    throw new AppError('skills.filePathMissing')
  }
      const file = await skillFileFor(currentRoot(), {
        scope: readScope(scope),
        name: readName(name),
        path
      })
      const error = await shell.openPath(file)
      if (error) throw new Error(error)
    }
  )
}
