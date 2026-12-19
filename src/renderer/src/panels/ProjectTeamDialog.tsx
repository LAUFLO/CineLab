import { useTranslation } from 'react-i18next'
import type { ServerProject } from '@shared/team-schema'
import { Button, Dialog } from '../components/ui'
import { ProjectMembersPanel } from './ProjectMembersPanel'

/** 项目成员与权限（独立弹窗版）；面板本体与协作弹窗「成员」页签共用。 */
export function ProjectTeamDialog({
  project,
  serverId,
  open,
  onClose
}: {
  project: ServerProject | null
  serverId?: string
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()

  if (!project) return null

  return (
    <Dialog mobilePresentation="framed"
      open={open}
      onClose={onClose}
      title={t('projectAcl.title', { name: project.name })}
      description={t('projectAcl.description')}
      size="lg"
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          {t('projectAcl.cancel')}
        </Button>
      }
    >
      <ProjectMembersPanel
        projectId={project.id}
        serverId={serverId}
        canManage
        onSaved={onClose}
      />
    </Dialog>
  )
}
