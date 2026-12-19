import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { CreateProjectInput, Project } from '../types/project'
import type { FramingEstimate } from '../types/estimate'
import { createDemoProjectWithWallIds } from '../data/demoProject'
import { STORAGE_KEY } from '../data/constants'
import { calculateFramingEstimate } from '../services/framingCalculator'
import {
  buildBackup,
  createProject,
  deleteProject,
  discardUnreadableBackup,
  duplicateProject,
  getProject,
  getProjects,
  getUnreadableBackup,
  importProjects,
  parseBackup,
  recoverCorruptStorage,
  restoreDemoProject,
  seedDemoProjectIfNeeded,
  updateProject,
  type ImportResult,
} from '../services/projectStorage'
import {
  fetchProjectsFromCloud,
  saveProjectToCloud,
  deleteProjectFromCloud,
} from '../services/supabaseStorage'
import { getCurrency } from '../utils/currency'
import { useAuth } from './AuthContext'

/**
 * - `local`: no account in use; projects live in this browser only.
 * - `syncing` / `synced` / `error`: a signed-in user's cloud copy.
 */
export type CloudStatus = 'local' | 'syncing' | 'synced' | 'error'

export interface BackupImportResult extends ImportResult {
  skipped: number
}

interface ProjectContextValue {
  projects: Project[]
  activeProject: Project | null
  estimate: FramingEstimate | null
  loading: boolean
  /** True when unreadable saved data was found and set aside on start-up. */
  storageError: boolean
  /** True when Supabase is configured (accounts and cloud sync exist). */
  isCloudConnected: boolean
  cloudStatus: CloudStatus
  /** Message for the last failed save to this device, or null. */
  saveError: string | null
  /** Time (ms) of the last successful save in this session, or null. */
  lastSavedAt: number | null
  refreshProjects: () => void
  syncWithCloud: () => Promise<void>
  loadProject: (id: string) => Project | null
  setActiveProject: (project: Project | null) => void
  saveProject: (project: Project) => Project
  addProject: (input: CreateProjectInput) => Project
  removeProject: (id: string) => void
  copyProject: (id: string) => Project | null
  getEstimate: (project: Project) => FramingEstimate
  /** JSON text of every project, for a downloadable backup. */
  exportBackup: () => string
  /** Adds the projects in a backup file. Throws an Error with a readable message. */
  importBackup: (text: string) => BackupImportResult
  restoreDemo: () => Project | null
  /** The unreadable data set aside on start-up, if any. */
  getUnreadableData: () => string | null
  dismissStorageError: () => void
}

const ProjectContext = createContext<ProjectContextValue | null>(null)

/** Runs once, before first render: recover, seed, read. */
function initialLoad(): { projects: Project[]; storageError: boolean } {
  recoverCorruptStorage()
  seedDemoProjectIfNeeded(createDemoProjectWithWallIds())
  return { projects: getProjects(), storageError: getUnreadableBackup() !== null }
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'This device could not save your changes.'
}

export function ProjectProvider({ children }: { children: ReactNode }) {
  const { user, isConfigured: isCloudConnected } = useAuth()
  const userId = user?.id ?? null

  const [initial] = useState(initialLoad)
  const [projects, setProjects] = useState<Project[]>(initial.projects)
  const [storageError, setStorageError] = useState(initial.storageError)
  const [activeProject, setActiveProject] = useState<Project | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null)
  const [cloudState, setCloudState] = useState<Exclude<CloudStatus, 'local'>>('synced')
  const pendingCloud = useRef(0)

  const cloudStatus: CloudStatus = userId ? cloudState : 'local'

  const refreshProjects = useCallback(() => {
    setProjects(getProjects())
  }, [])

  /** Runs a local write; records success or failure truthfully. */
  const write = useCallback(<T,>(action: () => T): T | undefined => {
    try {
      const result = action()
      setSaveError(null)
      setLastSavedAt(Date.now())
      return result
    } catch (err) {
      setSaveError(messageOf(err))
      return undefined
    }
  }, [])

  /** Tracks background cloud writes so the status reflects all of them. */
  const cloud = useCallback(
    (task: () => Promise<unknown>) => {
      if (!userId) return
      pendingCloud.current++
      setCloudState('syncing')
      task()
        .then(() => {
          pendingCloud.current--
          if (pendingCloud.current === 0) setCloudState((s) => (s === 'error' ? s : 'synced'))
        })
        .catch((err: unknown) => {
          pendingCloud.current--
          console.warn('Cloud sync failed:', err)
          setCloudState('error')
        })
    },
    [userId],
  )

  /**
   * Two-way merge with the signed-in user's cloud copy: the newer version of
   * each project wins, and projects that exist on only one side are copied
   * to the other. Nothing is deleted by a sync.
   */
  const syncWithCloud = useCallback(async () => {
    if (!userId) return
    setCloudState('syncing')
    try {
      const cloudProjects = await fetchProjectsFromCloud()
      const local = new Map(getProjects().map((p) => [p.id, p]))
      const cloudIds = new Set<string>()
      const toImport: Project[] = []
      const toUpload: Project[] = []

      for (const remote of cloudProjects) {
        cloudIds.add(remote.id)
        const mine = local.get(remote.id)
        if (!mine) toImport.push(remote)
        else if (new Date(remote.updatedAt) > new Date(mine.updatedAt)) toImport.push(remote)
        else if (new Date(remote.updatedAt) < new Date(mine.updatedAt)) toUpload.push(mine)
      }
      for (const mine of local.values()) {
        if (!cloudIds.has(mine.id)) toUpload.push(mine)
      }

      if (toImport.length > 0) {
        const all = new Map(local)
        for (const p of toImport) all.set(p.id, p)
        localStorage.setItem(STORAGE_KEY, JSON.stringify([...all.values()]))
      }
      for (const p of toUpload) await saveProjectToCloud(p)

      setProjects(getProjects())
      setActiveProject((current) => (current ? (getProject(current.id) ?? current) : current))
      setCloudState('synced')
    } catch (err) {
      console.warn('Cloud sync failed:', err)
      setCloudState('error')
    }
  }, [userId])

  // Sync whenever a user signs in (or the signed-in user changes).
  useEffect(() => {
    if (!userId) return
    const timer = setTimeout(() => void syncWithCloud(), 0)
    return () => clearTimeout(timer)
  }, [userId, syncWithCloud])

  // Keep several open tabs in step with each other.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== STORAGE_KEY) return
      setProjects(getProjects())
      setActiveProject((current) => (current ? getProject(current.id) : current))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const estimate = useMemo(() => {
    if (!activeProject) return null
    return calculateFramingEstimate(activeProject)
  }, [activeProject])

  const loadProject = useCallback((id: string) => {
    const project = getProject(id)
    if (project) setActiveProject(project)
    return project
  }, [])

  const saveProject = useCallback(
    (project: Project) => {
      const saved = write(() => updateProject(project))
      if (!saved) {
        // Keep the edit on screen even though it could not be stored.
        setActiveProject(project)
        return project
      }
      setActiveProject(saved)
      refreshProjects()
      cloud(() => saveProjectToCloud(saved))
      return saved
    },
    [write, cloud, refreshProjects],
  )

  const addProject = useCallback(
    (input: CreateProjectInput) => {
      // Creating a project that cannot be stored would only lose the user's
      // work later, so this one is allowed to throw to the caller.
      let project: Project
      try {
        project = createProject(input)
      } catch (err) {
        setSaveError(messageOf(err))
        throw err
      }
      setSaveError(null)
      setLastSavedAt(Date.now())
      refreshProjects()
      setActiveProject(project)
      cloud(() => saveProjectToCloud(project))
      return project
    },
    [cloud, refreshProjects],
  )

  const removeProject = useCallback(
    (id: string) => {
      const done = write(() => {
        deleteProject(id)
        return true
      })
      if (!done) return
      setActiveProject((current) => (current?.id === id ? null : current))
      refreshProjects()
      cloud(() => deleteProjectFromCloud(id))
    },
    [write, cloud, refreshProjects],
  )

  const copyProject = useCallback(
    (id: string) => {
      const copy = write(() => duplicateProject(id)) ?? null
      refreshProjects()
      if (copy) cloud(() => saveProjectToCloud(copy))
      return copy
    },
    [write, cloud, refreshProjects],
  )

  const getEstimate = useCallback(
    (project: Project) => calculateFramingEstimate(project),
    [],
  )

  const exportBackup = useCallback(
    () => JSON.stringify(buildBackup(getProjects(), getCurrency()), null, 2),
    [],
  )

  const importBackup = useCallback(
    (text: string): BackupImportResult => {
      const parsed = parseBackup(text)
      let result: ImportResult
      try {
        result = importProjects(parsed.projects)
      } catch (err) {
        setSaveError(messageOf(err))
        throw err
      }
      setSaveError(null)
      setLastSavedAt(Date.now())
      refreshProjects()
      if (userId) void syncWithCloud()
      return { ...result, skipped: parsed.skipped }
    },
    [refreshProjects, syncWithCloud, userId],
  )

  const restoreDemo = useCallback(() => {
    const demo = write(() => restoreDemoProject(createDemoProjectWithWallIds())) ?? null
    refreshProjects()
    if (demo) cloud(() => saveProjectToCloud(demo))
    return demo
  }, [write, cloud, refreshProjects])

  const getUnreadableData = useCallback(() => getUnreadableBackup(), [])

  const dismissStorageError = useCallback(() => {
    discardUnreadableBackup()
    setStorageError(false)
  }, [])

  const value: ProjectContextValue = {
    projects,
    activeProject,
    estimate,
    loading: false,
    storageError,
    isCloudConnected,
    cloudStatus,
    saveError,
    lastSavedAt,
    refreshProjects,
    syncWithCloud,
    loadProject,
    setActiveProject,
    saveProject,
    addProject,
    removeProject,
    copyProject,
    getEstimate,
    exportBackup,
    importBackup,
    restoreDemo,
    getUnreadableData,
    dismissStorageError,
  }

  return (
    <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>
  )
}

// eslint-disable-next-line react/only-export-components -- hook lives beside its provider
export function useProjectContext(): ProjectContextValue {
  const ctx = useContext(ProjectContext)
  if (!ctx) {
    throw new Error('useProjectContext must be used within ProjectProvider')
  }
  return ctx
}
