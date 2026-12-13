import { describe, expect, it } from 'vitest'
import type { RecentProject } from '@shared/project-schema'
import type { ServerConfig, ServerProject } from '@shared/team-schema'
import {
  filterProjectItems,
  localProjectItem,
  sortProjectItems,
  teamProjectItem
} from '../project-center-model'

const server: ServerConfig = {
  id: 'server_1',
  name: 'Studio',
  url: 'http://127.0.0.1:8788',
  createdAt: '2026-12-01T00:00:00.000Z'
}

const local: RecentProject = {
  path: 'C:/projects/local.cinelab',
  name: 'Local cut',
  lastOpenedAt: '2026-12-09T10:00:00.000Z',
  canvasCount: 3
}

const team: ServerProject = {
  id: 'project_1',
  name: 'Team cut',
  updatedAt: '2026-12-10T10:00:00.000Z',
  role: 'editor',
  canvasCount: 2
}

describe('project center model', () => {
  it('normalizes local and team projects', () => {
    const localItem = localProjectItem(local, local.path)
    expect(localItem).toMatchObject({
      key: `local:${local.path}`,
      source: 'local',
      canvasCount: 3,
      current: true
    })

    const teamItem = teamProjectItem(server, team, {
      serverId: server.id,
      projectId: team.id
    })
    expect(teamItem).toMatchObject({
      key: `team:${server.id}:${team.id}`,
      source: 'team',
      serverName: 'Studio',
      role: 'editor',
      canvasCount: 2,
      current: true
    })
  })

  it('sorts current first and then by updated time', () => {
    const older = { ...local, name: 'Older', lastOpenedAt: '2026-12-08T00:00:00.000Z' }
    const items = [
      localProjectItem(local),
      localProjectItem(older, older.path),
      teamProjectItem(server, team)
    ]
    expect(sortProjectItems(items).map((item) => item.name)).toEqual([
      'Older',
      'Team cut',
      'Local cut'
    ])
  })

  it('filters by source, server and query', () => {
    const items = [
      localProjectItem(local),
      teamProjectItem(server, team)
    ]
    expect(
      filterProjectItems(items, { source: 'local' }).map((item) => item.name)
    ).toEqual(['Local cut'])
    expect(
      filterProjectItems(items, { source: 'team', serverId: server.id }).map(
        (item) => item.name
      )
    ).toEqual(['Team cut'])
    expect(
      filterProjectItems(items, { query: 'team' }).map((item) => item.name)
    ).toEqual(['Team cut'])
  })
})
