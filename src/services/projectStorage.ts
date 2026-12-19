import type {
  CreateProjectInput,
  CustomTakeoffLine,
  FramingSettings,
  MaterialPrices,
  Opening,
  Project,
  Wall,
} from '../types/project'
import {
  DEFAULT_FRAMING_SETTINGS,
  DEFAULT_MATERIAL_PRICES,
  DEMO_PROJECT_ID,
  STORAGE_KEY,
} from '../data/constants'
import { getDefaultMaterialPrices } from '../data/defaultPrices'
import { generateId } from '../utils/id'

/** Where unreadable data is parked so it is never silently destroyed. */
export const CORRUPT_BACKUP_KEY = `${STORAGE_KEY}_unreadable_backup`
export const BACKUP_FORMAT = 'framecalcpro-backup'
export const BACKUP_VERSION = 1

/** Thrown when the browser refuses to store data (quota exceeded, storage disabled). */
export class StorageWriteError extends Error {
  constructor(cause?: unknown) {
    super(
      'This device could not save your changes. Browser storage may be full or disabled — export a backup, then free up space.',
    )
    this.name = 'StorageWriteError'
    this.cause = cause
  }
}

// ---------------------------------------------------------------------------
// Sanitising: anything read from storage or a backup file is untrusted.
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function num(value: unknown, fallback: number, min = Number.NEGATIVE_INFINITY): number {
  const n = typeof value === 'number' ? value : Number.NaN
  return Number.isFinite(n) && n >= min ? n : fallback
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback
}

function isoDate(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  return Number.isNaN(new Date(value).getTime()) ? fallback : value
}

const HEADER_SIZES = ['2x4', '2x6', '2x8', '2x10', '2x12', 'lvl'] as const

function sanitizeSettings(raw: unknown): FramingSettings {
  const s = isRecord(raw) ? raw : {}
  const d = DEFAULT_FRAMING_SETTINGS
  const settings: FramingSettings = {
    studSpacing: oneOf(s.studSpacing, ['12', '16', '24', 'custom'] as const, d.studSpacing),
    customStudSpacing: num(s.customStudSpacing, d.customStudSpacing, 0.0001),
    wallThickness: oneOf(s.wallThickness, ['2x4', '2x6', 'custom'] as const, d.wallThickness),
    customWallThickness: num(s.customWallThickness, d.customWallThickness, 0.0001),
    topPlate: oneOf(s.topPlate, ['single', 'double'] as const, d.topPlate),
    wastePercent: Math.min(100, num(s.wastePercent, d.wastePercent, 0)),
    includeSheathing: typeof s.includeSheathing === 'boolean' ? s.includeSheathing : d.includeSheathing,
    sheathingType: oneOf(s.sheathingType, ['osb', 'plywood'] as const, d.sheathingType),
    boardLength: num(s.boardLength, d.boardLength, 1),
  }
  // Optional fields are kept only when valid, so the calculator's own
  // defaults still apply to projects that never set them.
  const corner = oneOf(s.cornerType, ['2-stud', '3-stud', 'california', ''] as const, '')
  if (corner) settings.cornerType = corner
  const blocking = oneOf(s.blockingType, ['mid-height', 'staggered', 'none', ''] as const, '')
  if (blocking) settings.blockingType = blocking
  const extra = num(s.additionalStuds, Number.NaN, 0)
  if (!Number.isNaN(extra)) settings.additionalStuds = Math.floor(extra)
  return settings
}

function sanitizePrices(raw: unknown): MaterialPrices {
  const p = isRecord(raw) ? raw : {}
  const out = { ...DEFAULT_MATERIAL_PRICES }
  for (const key of Object.keys(out) as (keyof MaterialPrices)[]) {
    out[key] = num(p[key], out[key], 0)
  }
  return out
}

function sanitizeWalls(raw: unknown): Wall[] {
  if (!Array.isArray(raw)) return []
  const walls: Wall[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    const length = num(item.length, Number.NaN, 0)
    const height = num(item.height, Number.NaN, 0)
    if (!(length > 0) || !(height > 0)) continue
    walls.push({
      id: str(item.id) || generateId(),
      name: str(item.name).trim() || `Wall ${walls.length + 1}`,
      length,
      height,
    })
  }
  return walls
}

function sanitizeOpenings(raw: unknown): Opening[] {
  if (!Array.isArray(raw)) return []
  const openings: Opening[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    const width = num(item.width, Number.NaN, 0)
    const height = num(item.height, Number.NaN, 0)
    if (!(width > 0) || !(height > 0)) continue
    const type = oneOf(item.type, ['door', 'window'] as const, 'door')
    openings.push({
      id: str(item.id) || generateId(),
      type,
      name: str(item.name).trim() || (type === 'door' ? 'Door' : 'Window'),
      wallId: str(item.wallId),
      width,
      height,
      quantity: Math.max(1, Math.floor(num(item.quantity, 1, 1))),
      headerSize: oneOf(item.headerSize, HEADER_SIZES, '2x8'),
    })
  }
  return openings
}

function sanitizeCustomLines(raw: unknown): CustomTakeoffLine[] {
  if (!Array.isArray(raw)) return []
  const lines: CustomTakeoffLine[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    lines.push({
      id: str(item.id) || generateId(),
      category: str(item.category, 'Hardware') || 'Hardware',
      material: str(item.material).trim() || 'Custom item',
      size: str(item.size),
      quantity: num(item.quantity, 0, 0),
      linearFeet: num(item.linearFeet, 0, 0),
      unitCost: num(item.unitCost, 0, 0),
    })
  }
  return lines
}

function sanitizeOverrides(raw: unknown): Project['lineOverrides'] {
  if (!isRecord(raw)) return {}
  const out: NonNullable<Project['lineOverrides']> = {}
  for (const [id, value] of Object.entries(raw)) {
    if (!isRecord(value)) continue
    const entry: { quantity?: number; unitCost?: number } = {}
    const quantity = num(value.quantity, Number.NaN, 0)
    const unitCost = num(value.unitCost, Number.NaN, 0)
    if (!Number.isNaN(quantity)) entry.quantity = quantity
    if (!Number.isNaN(unitCost)) entry.unitCost = unitCost
    if (entry.quantity !== undefined || entry.unitCost !== undefined) out[id] = entry
  }
  return out
}

/**
 * Returns a well-formed project from untrusted data, or null when the value
 * is not recognisably a project (no id or name). Missing or invalid fields
 * fall back to defaults so one bad field never takes the whole app down.
 */
export function sanitizeProject(raw: unknown): Project | null {
  if (!isRecord(raw)) return null
  const id = str(raw.id).trim()
  const name = str(raw.name).trim()
  if (!id || !name) return null
  const now = new Date().toISOString()
  const project: Project = {
    id,
    name,
    projectType: (str(raw.projectType) || 'residential') as Project['projectType'],
    measurementSystem: oneOf(raw.measurementSystem, ['imperial', 'metric'] as const, 'imperial'),
    walls: sanitizeWalls(raw.walls),
    openings: sanitizeOpenings(raw.openings),
    settings: sanitizeSettings(raw.settings),
    materialPrices: sanitizePrices(raw.materialPrices),
    customTakeoffLines: sanitizeCustomLines(raw.customTakeoffLines),
    lineOverrides: sanitizeOverrides(raw.lineOverrides),
    notes: str(raw.notes),
    createdAt: isoDate(raw.createdAt, now),
    updatedAt: isoDate(raw.updatedAt, now),
  }
  if (isRecord(raw.propertyConfig)) {
    project.propertyConfig = raw.propertyConfig as Project['propertyConfig']
  }
  return project
}

// ---------------------------------------------------------------------------
// Reading and writing
// ---------------------------------------------------------------------------

function readRaw(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function loadRawProjects(): Project[] {
  const raw = readRaw()
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    const seen = new Set<string>()
    const projects: Project[] = []
    for (const item of parsed) {
      const project = sanitizeProject(item)
      if (!project || seen.has(project.id)) continue
      seen.add(project.id)
      projects.push(project)
    }
    return projects
  } catch {
    return []
  }
}

function saveProjects(projects: Project[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects))
  } catch (err) {
    throw new StorageWriteError(err)
  }
}

export function getProjects(): Project[] {
  return loadRawProjects().sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )
}

export function getProject(id: string): Project | null {
  return getProjects().find((p) => p.id === id) ?? null
}

export function createProject(input: CreateProjectInput): Project {
  const now = new Date().toISOString()
  const project: Project = {
    id: generateId(),
    name: input.name.trim(),
    projectType: input.projectType,
    propertyConfig: input.propertyConfig,
    measurementSystem: input.measurementSystem,
    walls: [],
    openings: [],
    settings: { ...input.settings },
    materialPrices: getDefaultMaterialPrices(),
    customTakeoffLines: [],
    notes: input.notes?.trim() ?? '',
    createdAt: now,
    updatedAt: now,
  }

  const projects = getProjects()
  projects.unshift(project)
  saveProjects(projects)
  return project
}

export function updateProject(project: Project): Project {
  const updated: Project = {
    ...project,
    updatedAt: new Date().toISOString(),
  }
  const projects = getProjects()
  const index = projects.findIndex((p) => p.id === updated.id)
  if (index >= 0) {
    projects[index] = updated
  } else {
    projects.unshift(updated)
  }
  saveProjects(projects)
  return updated
}

export function deleteProject(id: string): void {
  const projects = getProjects().filter((p) => p.id !== id)
  saveProjects(projects)
}

/** "Name (Copy)", then "Name (Copy 2)", … so duplicates stay tell-apart-able. */
function uniqueCopyName(name: string, existing: readonly string[]): string {
  const base = name.replace(/ \((Copy|Imported)( \d+)?\)$/, '')
  const taken = new Set(existing)
  let candidate = `${base} (Copy)`
  let n = 2
  while (taken.has(candidate)) candidate = `${base} (Copy ${n++})`
  return candidate
}

export function duplicateProject(id: string): Project | null {
  const projects = getProjects()
  const original = projects.find((p) => p.id === id)
  if (!original) return null

  const now = new Date().toISOString()
  const duplicate: Project = {
    ...structuredClone(original),
    id: generateId(),
    name: uniqueCopyName(original.name, projects.map((p) => p.name)),
    createdAt: now,
    updatedAt: now,
  }

  projects.unshift(duplicate)
  saveProjects(projects)
  return duplicate
}

/**
 * Adds the demo project the first time the app runs on this device. Once any
 * project list has been stored the demo is never re-added, so deleting it
 * sticks.
 */
export function seedDemoProjectIfNeeded(demoProject: Project): void {
  if (readRaw() !== null) return
  try {
    saveProjects([demoProject])
  } catch {
    // Storage unavailable: the app still works for the session without a demo.
  }
}

/** Puts the demo project back (used by the empty state's "Load sample project"). */
export function restoreDemoProject(demoProject: Project): Project {
  const projects = getProjects().filter((p) => p.id !== DEMO_PROJECT_ID)
  const now = new Date().toISOString()
  const fresh = { ...demoProject, createdAt: now, updatedAt: now }
  projects.unshift(fresh)
  saveProjects(projects)
  return fresh
}

export function isStorageCorrupted(): boolean {
  const raw = readRaw()
  if (!raw) return false
  try {
    return !Array.isArray(JSON.parse(raw))
  } catch {
    return true
  }
}

/**
 * If the stored project list cannot be read, moves it to a backup key and
 * clears the main key so the app can start clean. Returns true when a
 * recovery happened. The unreadable text stays available through
 * `getUnreadableBackup()` until the user discards it.
 */
export function recoverCorruptStorage(): boolean {
  if (!isStorageCorrupted()) return false
  const raw = readRaw()
  try {
    if (raw !== null) localStorage.setItem(CORRUPT_BACKUP_KEY, raw)
  } catch {
    // If even the backup cannot be written we still reset below.
  }
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing more we can do; reads already fall back to an empty list.
  }
  return true
}

export function getUnreadableBackup(): string | null {
  try {
    return localStorage.getItem(CORRUPT_BACKUP_KEY)
  } catch {
    return null
  }
}

export function discardUnreadableBackup(): void {
  try {
    localStorage.removeItem(CORRUPT_BACKUP_KEY)
  } catch {
    // ignore
  }
}

export function clearAllProjects(): void {
  localStorage.removeItem(STORAGE_KEY)
}

// ---------------------------------------------------------------------------
// Backup export / import
// ---------------------------------------------------------------------------

export interface BackupFile {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  currency?: string
  projects: Project[]
}

export function buildBackup(projects: Project[], currency?: string): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    ...(currency ? { currency } : {}),
    projects,
  }
}

export interface ParsedBackup {
  projects: Project[]
  /** Entries in the file that were not usable projects. */
  skipped: number
  currency?: string
}

/**
 * Reads a backup file's text. Accepts a full backup, a bare array of
 * projects, or a single project object (the per-project export).
 * Throws an Error with a user-facing message when nothing usable is found.
 */
export function parseBackup(text: string): ParsedBackup {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('That file is not valid JSON. Choose a FrameCalcPro backup (.json) file.')
  }

  let candidates: unknown[]
  let currency: string | undefined
  if (Array.isArray(data)) {
    candidates = data
  } else if (isRecord(data) && Array.isArray(data.projects)) {
    candidates = data.projects
    currency = typeof data.currency === 'string' ? data.currency : undefined
  } else if (isRecord(data)) {
    candidates = [data]
  } else {
    candidates = []
  }

  const projects: Project[] = []
  let skipped = 0
  for (const candidate of candidates) {
    const project = sanitizeProject(candidate)
    if (project) projects.push(project)
    else skipped++
  }
  if (projects.length === 0) {
    throw new Error('No FrameCalcPro projects were found in that file.')
  }
  return { projects, skipped, currency }
}

export interface ImportResult {
  added: number
  /** Projects whose id already existed here and were imported as renamed copies. */
  renamed: number
}

/**
 * Adds projects from a backup. Nothing on this device is overwritten: a
 * project whose id already exists is imported as a separate "(Imported)" copy.
 */
export function importProjects(incoming: Project[]): ImportResult {
  const projects = getProjects()
  const ids = new Set(projects.map((p) => p.id))
  const names = new Set(projects.map((p) => p.name))
  let renamed = 0
  const additions: Project[] = []
  for (const item of incoming) {
    const project = structuredClone(item)
    if (ids.has(project.id)) {
      project.id = generateId()
      const base = project.name.replace(/ \(Imported( \d+)?\)$/, '')
      let candidate = `${base} (Imported)`
      let n = 2
      while (names.has(candidate)) candidate = `${base} (Imported ${n++})`
      project.name = candidate
      renamed++
    }
    ids.add(project.id)
    names.add(project.name)
    additions.push(project)
  }
  saveProjects([...additions, ...projects])
  return { added: additions.length, renamed }
}
