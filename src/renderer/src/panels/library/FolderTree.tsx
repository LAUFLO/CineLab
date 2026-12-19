import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LibraryFolderNode } from '@shared/library-schema'
import {
  DEFAULT_LIBRARY_FOLDERS,
  POSES_FOLDER,
  PROMPT_FOLDER,
  STYLE_FOLDER
} from '@shared/library-schema'
import { WORKFLOW_FOLDER } from '@shared/workflow-schema'
import { Icon } from '../../components/Icon'
import { IconButton, Button } from '../../components/ui'
import { folderLabel } from './folder-labels'

interface FolderTreeProps {
  tree: LibraryFolderNode[]
  current: string
  onSelect: (path: string) => void
  onCreate?: (parent: string) => void
  onRename?: (node: LibraryFolderNode) => void
  onDelete?: (node: LibraryFolderNode) => void
  readOnly?: boolean
}

const SPECIAL_FOLDERS = new Set<string>([
  STYLE_FOLDER,
  POSES_FOLDER,
  PROMPT_FOLDER,
  WORKFLOW_FOLDER
])

function isDefaultFolder(node: LibraryFolderNode): boolean {
  return (
    !node.path.includes('/') &&
    (DEFAULT_LIBRARY_FOLDERS as readonly string[]).includes(node.path)
  )
}

function isSpecialFolder(node: LibraryFolderNode): boolean {
  return SPECIAL_FOLDERS.has(node.path)
}

interface TreeRowProps extends FolderTreeProps {
  node: LibraryFolderNode
  depth: number
  expanded: Set<string>
  toggle: (path: string) => void
}

function TreeRow({
  node,
  depth,
  expanded,
  toggle,
  current,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  readOnly
}: TreeRowProps) {
  const { t } = useTranslation('library')
  const open = expanded.has(node.path)
  const hasChildren = node.children.length > 0
  const fixed = isDefaultFolder(node)
  const special = isSpecialFolder(node)

  return (
    <div>
      <div
        className={`cm-mobile-folder-row group flex h-8 items-center gap-0.5 rounded-md pr-1.5 text-fg-muted transition-colors hover:bg-[var(--ctl-ghost-hover)] hover:text-fg ${
          current === node.path
            ? 'bg-[var(--ctl-selected-bg)] font-medium text-fg shadow-[inset_0_0_0_1px_var(--ctl-selected-border)]'
            : ''
        }`}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
      >
        <Button
          type="button"
          variant="ghost"
          size="none"
          className="h-full w-5 shrink-0 cursor-pointer !p-0 text-fg-subtle hover:!bg-transparent hover:!text-fg-subtle"
          onClick={() => toggle(node.path)}
          aria-label={open ? t('folders.collapse') : t('folders.expand')}
        >
          {hasChildren ? (
            <Icon name={open ? 'chevron-down' : 'chevron-right'} size={11} />
          ) : (
            <span className="h-[3px] w-[3px] rounded-full bg-fg-subtle opacity-50" />
          )}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="none"
          className="h-full min-w-0 flex-1 cursor-pointer !justify-start gap-[7px] !p-0 text-left text-[12.5px] !text-inherit hover:!bg-transparent hover:!text-inherit"
          onClick={() => onSelect(node.path)}
          onDoubleClick={() => toggle(node.path)}
        >
          <Icon
            name="folder"
            size={14}
            className={current === node.path ? 'text-accent' : 'text-fg-subtle'}
          />
          <span className="min-w-0 flex-1 truncate">{folderLabel(node.name, t)}</span>
        </Button>

        {readOnly || special ? null : (
          <div className="cm-mobile-folder-actions flex shrink-0 gap-px opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100">
            {onCreate ? (
              <IconButton
                label={t('folders.createChild')}
                size="xs"
                className="cursor-pointer"
                onClick={() => onCreate(node.path)}
              >
                <Icon name="folder-plus" size={13} />
              </IconButton>
            ) : null}
            {fixed ? null : (
              <>
                {onRename ? (
                  <IconButton
                    label={t('common.rename')}
                    size="xs"
                    className="cursor-pointer"
                    onClick={() => onRename(node)}
                  >
                    <Icon name="edit" size={13} />
                  </IconButton>
                ) : null}
                {onDelete ? (
                  <IconButton
                    label={t('folders.deleteEmpty')}
                    size="xs"
                    className="cursor-pointer hover:!text-danger"
                    onClick={() => onDelete(node)}
                  >
                    <Icon name="trash" size={13} />
                  </IconButton>
                ) : null}
              </>
            )}
          </div>
        )}

        <span
          className={`flex h-[18px] min-w-[22px] shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-medium leading-none tabular-nums ${
            node.assetCount > 0
              ? current === node.path
                ? 'bg-[color-mix(in_srgb,var(--accent)_16%,transparent)] text-accent'
                : 'bg-[var(--ctl-ghost-hover)] text-fg-subtle'
              : 'text-transparent'
          }`}
        >
          {node.assetCount > 0 ? node.assetCount : ''}
        </span>
      </div>

      {open
        ? node.children.map((child) => (
            <TreeRow
              key={child.path}
              node={child}
              depth={depth + 1}
              expanded={expanded}
              toggle={toggle}
              current={current}
              onSelect={onSelect}
              onCreate={onCreate}
              onRename={onRename}
              onDelete={onDelete}
              readOnly={readOnly}
              tree={[]}
            />
          ))
        : null}
    </div>
  )
}

export function FolderTree(props: FolderTreeProps) {
  const { t } = useTranslation('library')
  const { tree, current, onSelect, onCreate } = props
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (!current) return
    const parts = current.split('/')
    const ancestors = parts.map((_, index) =>
      parts.slice(0, index + 1).join('/')
    )
    setExpanded((previous) => {
      const next = new Set(previous)
      for (const path of ancestors) next.add(path)
      return next
    })
  }, [current])

  const toggle = (path: string): void => {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-2">
      <div
        className={`cm-mobile-folder-row group flex h-8 items-center gap-0.5 rounded-md pr-1.5 text-fg-muted transition-colors hover:bg-[var(--ctl-ghost-hover)] hover:text-fg ${
          current === ''
            ? 'bg-[var(--ctl-selected-bg)] font-medium text-fg shadow-[inset_0_0_0_1px_var(--ctl-selected-border)]'
            : ''
        }`}
      >
        <span className="flex h-full w-5 shrink-0 items-center justify-center">
          <span className="h-[3px] w-[3px] rounded-full bg-fg-subtle opacity-50" />
        </span>
        <Button
          type="button"
          variant="ghost"
          size="none"
          className="h-full min-w-0 flex-1 cursor-pointer !justify-start gap-[7px] !p-0 text-left text-[12.5px] !text-inherit hover:!bg-transparent hover:!text-inherit"
          onClick={() => onSelect('')}
        >
          <Icon
            name="grid"
            size={13}
            className={current === '' ? 'text-accent' : 'text-fg-subtle'}
          />
          <span className="min-w-0 flex-1 truncate">{t('folders.root')}</span>
        </Button>
        {props.readOnly || !props.onCreate ? null : (
          <div className="cm-mobile-folder-actions flex gap-px opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100">
            <IconButton
              label={t('folders.createRoot')}
              size="xs"
              className="cursor-pointer"
              onClick={() => props.onCreate?.('')}
            >
              <Icon name="folder-plus" size={13} />
            </IconButton>
          </div>
        )}
      </div>

      <div>
        {tree.map((node) => (
          <TreeRow
            key={node.path}
            node={node}
            depth={0}
            expanded={expanded}
            toggle={toggle}
            tree={tree}
            current={current}
            onSelect={onSelect}
            onCreate={onCreate}
            onRename={props.onRename}
            onDelete={props.onDelete}
            readOnly={props.readOnly}
          />
        ))}
      </div>
    </div>
  )
}
