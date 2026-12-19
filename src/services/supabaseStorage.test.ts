import { beforeEach, describe, expect, it, vi } from 'vitest'

type Result = { data?: unknown; error: null | { message: string } }

const state = vi.hoisted(() => ({
  configured: true,
  userId: 'user-1' as string | null,
  calls: [] as { table: string; op: string; args: unknown[]; filters: [string, unknown][] }[],
  result: { data: [], error: null } as { data?: unknown; error: null | { message: string } },
}))

vi.mock('./supabaseClient', () => {
  function builder(table: string) {
    const call = { table, op: '', args: [] as unknown[], filters: [] as [string, unknown][] }
    const chain = {
      select: (...args: unknown[]) => ((call.op = 'select'), (call.args = args), chain),
      upsert: (...args: unknown[]) => ((call.op = 'upsert'), (call.args = args), chain),
      delete: (...args: unknown[]) => ((call.op = 'delete'), (call.args = args), chain),
      eq: (column: string, value: unknown) => (call.filters.push([column, value]), chain),
      order: () => chain,
      then: (resolve: (value: Result) => unknown) => {
        state.calls.push(call)
        return Promise.resolve(state.result).then(resolve)
      },
    }
    return chain
  }
  return {
    isSupabaseConfigured: () => state.configured,
    supabase: {
      auth: {
        getUser: async () => ({ data: { user: state.userId ? { id: state.userId } : null } }),
      },
      from: (table: string) => builder(table),
    },
  }
})

import { createDemoProjectWithWallIds } from '../data/demoProject'
import {
  CloudSyncError,
  deleteProjectFromCloud,
  fetchProjectsFromCloud,
  saveProjectToCloud,
} from './supabaseStorage'

beforeEach(() => {
  state.configured = true
  state.userId = 'user-1'
  state.calls = []
  state.result = { data: [], error: null }
})

describe('cloud storage', () => {
  it('does nothing at all when Supabase is not configured', async () => {
    state.configured = false
    expect(await fetchProjectsFromCloud()).toEqual([])
    expect(await saveProjectToCloud(createDemoProjectWithWallIds())).toBe(false)
    expect(await deleteProjectFromCloud('x')).toBe(false)
    expect(state.calls).toEqual([])
  })

  it('does nothing when nobody is signed in', async () => {
    state.userId = null
    expect(await fetchProjectsFromCloud()).toEqual([])
    expect(await saveProjectToCloud(createDemoProjectWithWallIds())).toBe(false)
    expect(state.calls).toEqual([])
  })

  it('saves the whole project (non-UUID ids, property config included) under the signed-in user', async () => {
    const project = createDemoProjectWithWallIds()
    expect(await saveProjectToCloud(project)).toBe(true)
    const [call] = state.calls
    expect(call.table).toBe('project_documents')
    expect(call.op).toBe('upsert')
    expect(call.args[0]).toMatchObject({ user_id: 'user-1', id: project.id, name: project.name, data: project })
    expect(call.args[1]).toEqual({ onConflict: 'user_id,id' })
  })

  it('always scopes reads and deletes to the signed-in user', async () => {
    await fetchProjectsFromCloud()
    await deleteProjectFromCloud('p1')
    expect(state.calls[0].filters).toEqual([['user_id', 'user-1']])
    expect(state.calls[1].filters).toEqual([
      ['user_id', 'user-1'],
      ['id', 'p1'],
    ])
  })

  it('round-trips a project and drops rows that are not valid projects', async () => {
    const project = createDemoProjectWithWallIds()
    state.result = {
      data: [
        { id: project.id, data: project },
        { id: 'broken', data: { nope: true } },
        { id: 'mismatch', data: { ...project, id: 'other' } },
      ],
      error: null,
    }
    const result = await fetchProjectsFromCloud()
    expect(result).toHaveLength(1)
    expect(result[0].walls).toEqual(project.walls)
    expect(result[0].openings).toEqual(project.openings)
  })

  it('reports failures instead of pretending the sync worked', async () => {
    state.result = { error: { message: 'permission denied for table project_documents' } }
    await expect(saveProjectToCloud(createDemoProjectWithWallIds())).rejects.toBeInstanceOf(CloudSyncError)
    await expect(fetchProjectsFromCloud()).rejects.toThrow(/permission denied/)
    await expect(deleteProjectFromCloud('p1')).rejects.toBeInstanceOf(CloudSyncError)
  })
})
