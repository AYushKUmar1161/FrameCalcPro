import { useCallback, useMemo, useState } from 'react'
import type { Project } from '../../../types/project'
import {
  defaultCutListSettings,
  diffCutListSettings,
  normalizeCutListSettings,
  type CutListSettings,
} from '../lib/plan'

const STORAGE_PREFIX = 'framecalcpro_cutlist_v1:'

function readStored(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as unknown) : null
  } catch {
    return null
  }
}

function writeStored(key: string, value: unknown): void {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or blocked: the settings still apply for this session.
  }
}

/**
 * Cut list settings for one project. They live in localStorage next to the
 * project (only the values that differ from the project's defaults), so they
 * survive a reload without touching the shared Project type.
 */
export function useCutListSettings(project: Project): {
  settings: CutListSettings
  update: (next: CutListSettings) => void
  reset: () => void
  isCustomised: boolean
} {
  const key = `${STORAGE_PREFIX}${project.id}`
  const [stored, setStored] = useState<{ key: string; value: unknown }>(() => ({
    key,
    value: readStored(key),
  }))
  // Switching project: load that project's settings during render.
  if (stored.key !== key) {
    setStored({ key, value: readStored(key) })
  }
  const value = stored.key === key ? stored.value : null

  const settings = useMemo(() => normalizeCutListSettings(value, project), [value, project])

  const update = useCallback(
    (next: CutListSettings) => {
      const diff = diffCutListSettings(next, project)
      writeStored(key, diff)
      setStored({ key, value: diff })
    },
    [key, project],
  )

  const reset = useCallback(() => {
    writeStored(key, null)
    setStored({ key, value: null })
  }, [key])

  const isCustomised = useMemo(
    () => JSON.stringify(settings) !== JSON.stringify(defaultCutListSettings(project)),
    [settings, project],
  )

  return { settings, update, reset, isCustomised }
}
