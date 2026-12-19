import type { Project } from '../types/project'
import { parseBackup } from './projectStorage'

/**
 * The quick calculator's unsaved estimate. It lives in sessionStorage so a
 * reload does not lose it, and goes away when the tab is closed.
 */
export const CALCULATOR_DRAFT_KEY = 'framecalcpro_calculator_draft_v1'

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

/** The stored draft, or null when there is none or it cannot be read. */
export function loadCalculatorDraft(): Project | null {
  const store = storage()
  if (!store) return null
  try {
    const text = store.getItem(CALCULATOR_DRAFT_KEY)
    if (!text) return null
    const stored: unknown = JSON.parse(text)
    if (typeof stored !== 'object' || stored === null) throw new Error('Not a draft')
    const { name, project: rawProject } = stored as { name?: unknown; project?: unknown }
    // parseBackup validates and repairs the shape, as it does for imported files.
    const [project] = parseBackup(JSON.stringify(rawProject)).projects
    if (!project) return null
    return { ...project, name: typeof name === 'string' ? name : '' }
  } catch {
    // Unreadable draft: drop it rather than fail every visit.
    clearCalculatorDraft()
    return null
  }
}

/** Best effort: a full or blocked sessionStorage must not break the calculator. */
export function storeCalculatorDraft(project: Project): boolean {
  const store = storage()
  if (!store) return false
  try {
    // A draft may have no name yet, which a stored project is not allowed to,
    // so the name travels beside the project.
    store.setItem(
      CALCULATOR_DRAFT_KEY,
      JSON.stringify({ name: project.name, project: { ...project, name: 'Draft' } }),
    )
    return true
  } catch {
    return false
  }
}

export function clearCalculatorDraft(): void {
  try {
    storage()?.removeItem(CALCULATOR_DRAFT_KEY)
  } catch {
    // Nothing to clear.
  }
}
