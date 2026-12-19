import { supabase, isSupabaseConfigured } from './supabaseClient'
import { sanitizeProject } from './projectStorage'
import type { Project } from '../types/project'

/**
 * Cloud storage for signed-in users.
 *
 * Each project is stored as one JSON document in `project_documents`
 * (see supabase/schema.sql), keyed by (user_id, id). Row Level Security
 * restricts every row to its owner; queries here also filter by user id so
 * a mis-configured policy cannot leak another user's projects into the UI.
 */

const TABLE = 'project_documents'

export class CloudSyncError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CloudSyncError'
  }
}

async function currentUserId(): Promise<string | null> {
  if (!isSupabaseConfigured()) return null
  const { data } = await supabase.auth.getUser()
  return data?.user?.id ?? null
}

/** Returns the signed-in user's projects. Throws CloudSyncError on failure. */
export async function fetchProjectsFromCloud(): Promise<Project[]> {
  const userId = await currentUserId()
  if (!userId) return []

  const { data, error } = await supabase
    .from(TABLE)
    .select('id, data, updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })

  if (error) throw new CloudSyncError(error.message)

  const projects: Project[] = []
  for (const row of data ?? []) {
    // Cloud data is untrusted input like any other.
    const project = sanitizeProject(row.data)
    if (project && project.id === row.id) projects.push(project)
  }
  return projects
}

/**
 * Saves one project. Returns false when nobody is signed in (nothing to do);
 * throws CloudSyncError when the save was attempted and failed.
 */
export async function saveProjectToCloud(project: Project): Promise<boolean> {
  const userId = await currentUserId()
  if (!userId) return false

  const { error } = await supabase.from(TABLE).upsert(
    {
      user_id: userId,
      id: project.id,
      name: project.name,
      data: project,
      updated_at: project.updatedAt,
    },
    { onConflict: 'user_id,id' },
  )
  if (error) throw new CloudSyncError(error.message)
  return true
}

export async function deleteProjectFromCloud(projectId: string): Promise<boolean> {
  const userId = await currentUserId()
  if (!userId) return false

  const { error } = await supabase.from(TABLE).delete().eq('user_id', userId).eq('id', projectId)
  if (error) throw new CloudSyncError(error.message)
  return true
}
