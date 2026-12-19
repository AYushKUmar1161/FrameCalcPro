// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FRAMING_SETTINGS, DEMO_PROJECT_ID, STORAGE_KEY } from '../data/constants'
import { createDemoProjectWithWallIds } from '../data/demoProject'
import {
  BACKUP_FORMAT,
  CORRUPT_BACKUP_KEY,
  StorageWriteError,
  buildBackup,
  createProject,
  deleteProject,
  discardUnreadableBackup,
  duplicateProject,
  getProject,
  getProjects,
  getUnreadableBackup,
  importProjects,
  isStorageCorrupted,
  parseBackup,
  recoverCorruptStorage,
  restoreDemoProject,
  sanitizeProject,
  seedDemoProjectIfNeeded,
  updateProject,
} from './projectStorage'

function newProject(name = 'Garage') {
  return createProject({
    name,
    projectType: 'residential',
    measurementSystem: 'imperial',
    settings: { ...DEFAULT_FRAMING_SETTINGS },
  })
}

describe('project storage', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('persists create, update and delete across a reload', () => {
    const project = newProject()
    updateProject({ ...project, walls: [{ id: 'w', name: 'North', length: 12, height: 8 }] })
    // A reload has nothing but localStorage to go on.
    const reloaded = getProject(project.id)
    expect(reloaded?.walls).toEqual([{ id: 'w', name: 'North', length: 12, height: 8 }])
    deleteProject(project.id)
    expect(getProject(project.id)).toBeNull()
  })

  it('seeds the demo once and does not bring it back after it is deleted', () => {
    seedDemoProjectIfNeeded(createDemoProjectWithWallIds())
    expect(getProject(DEMO_PROJECT_ID)).not.toBeNull()
    deleteProject(DEMO_PROJECT_ID)
    seedDemoProjectIfNeeded(createDemoProjectWithWallIds())
    expect(getProject(DEMO_PROJECT_ID)).toBeNull()
    expect(getProjects()).toEqual([])
  })

  it('can restore the demo on request without duplicating it', () => {
    seedDemoProjectIfNeeded(createDemoProjectWithWallIds())
    restoreDemoProject(createDemoProjectWithWallIds())
    expect(getProjects().filter((p) => p.id === DEMO_PROJECT_ID)).toHaveLength(1)
  })

  it('numbers repeated duplicates instead of stacking "(Copy) (Copy)"', () => {
    const project = newProject('Barn')
    const first = duplicateProject(project.id)
    const second = duplicateProject(project.id)
    const third = duplicateProject(first!.id)
    expect(first?.name).toBe('Barn (Copy)')
    expect(second?.name).toBe('Barn (Copy 2)')
    expect(third?.name).toBe('Barn (Copy 3)')
    expect(new Set(getProjects().map((p) => p.id)).size).toBe(4)
    expect(duplicateProject('missing')).toBeNull()
  })

  describe('corrupt data recovery', () => {
    it.each([
      ['truncated JSON', '[{"id":"a","name":"x"'],
      ['a non-array value', '{"hello":"world"}'],
      ['plain text', 'not json at all'],
    ])('sets %s aside and starts clean', (_label, raw) => {
      localStorage.setItem(STORAGE_KEY, raw)
      expect(isStorageCorrupted()).toBe(true)
      expect(getProjects()).toEqual([])

      expect(recoverCorruptStorage()).toBe(true)
      expect(getUnreadableBackup()).toBe(raw)
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
      expect(isStorageCorrupted()).toBe(false)

      // The app is usable again and the backup survives until discarded.
      const project = newProject()
      expect(getProject(project.id)?.name).toBe('Garage')
      expect(localStorage.getItem(CORRUPT_BACKUP_KEY)).toBe(raw)
      discardUnreadableBackup()
      expect(getUnreadableBackup()).toBeNull()
    })

    it('does nothing when storage is healthy or empty', () => {
      expect(recoverCorruptStorage()).toBe(false)
      newProject()
      expect(recoverCorruptStorage()).toBe(false)
      expect(getUnreadableBackup()).toBeNull()
    })

    it('keeps good projects and repairs damaged fields in a partly bad list', () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify([
          null,
          42,
          { id: '', name: 'no id' },
          {
            id: 'ok',
            name: 'Half broken',
            measurementSystem: 'furlongs',
            walls: [
              { id: 'w1', name: 'Good', length: 10, height: 8 },
              { id: 'w2', name: 'Negative', length: -3, height: 8 },
              { id: 'w3', name: 'Text', length: 'ten', height: 8 },
              'garbage',
            ],
            openings: 'nope',
            settings: { studSpacing: '19', wastePercent: 900, boardLength: 0 },
            materialPrices: { stud2x4: -5, osb4x8: 12.5 },
            updatedAt: 'yesterday-ish',
          },
          { id: 'ok', name: 'Duplicate id' },
        ]),
      )
      expect(isStorageCorrupted()).toBe(false)
      const projects = getProjects()
      expect(projects).toHaveLength(1)
      const [p] = projects
      expect(p.measurementSystem).toBe('imperial')
      expect(p.walls.map((w) => w.id)).toEqual(['w1'])
      expect(p.openings).toEqual([])
      expect(p.customTakeoffLines).toEqual([])
      expect(p.settings.studSpacing).toBe('16')
      expect(p.settings.wastePercent).toBe(100)
      expect(p.settings.boardLength).toBe(DEFAULT_FRAMING_SETTINGS.boardLength)
      expect(p.materialPrices.stud2x4).toBe(350)
      expect(p.materialPrices.osb4x8).toBe(12.5)
      expect(Number.isNaN(new Date(p.updatedAt).getTime())).toBe(false)
    })
  })

  it('raises StorageWriteError when the browser refuses to store data', () => {
    const project = newProject()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError')
    })
    expect(() => updateProject({ ...project, notes: 'x' })).toThrow(StorageWriteError)
  })

  describe('backup export and import', () => {
    it('round-trips every project through a backup file', () => {
      const a = newProject('A')
      const b = updateProject({ ...newProject('B'), walls: [{ id: 'w', name: 'W', length: 5, height: 2.4 }] })
      const text = JSON.stringify(buildBackup(getProjects(), 'USD'))
      expect(JSON.parse(text).format).toBe(BACKUP_FORMAT)

      localStorage.clear()
      const parsed = parseBackup(text)
      expect(parsed.currency).toBe('USD')
      expect(parsed.skipped).toBe(0)
      expect(importProjects(parsed.projects)).toEqual({ added: 2, renamed: 0 })
      expect(getProject(a.id)?.name).toBe('A')
      expect(getProject(b.id)?.walls).toHaveLength(1)
    })

    it('never overwrites an existing project: a clashing id is imported as a renamed copy', () => {
      const original = newProject('Cabin')
      const text = JSON.stringify(buildBackup([{ ...original, notes: 'from file' }]))
      updateProject({ ...original, notes: 'on device' })

      const result = importProjects(parseBackup(text).projects)
      expect(result).toEqual({ added: 1, renamed: 1 })
      const all = getProjects()
      expect(all).toHaveLength(2)
      expect(getProject(original.id)?.notes).toBe('on device')
      expect(all.find((p) => p.name === 'Cabin (Imported)')?.notes).toBe('from file')
    })

    it('accepts a single exported project and a bare array', () => {
      const project = newProject('Solo')
      expect(parseBackup(JSON.stringify(project)).projects).toHaveLength(1)
      expect(parseBackup(JSON.stringify([project, { junk: true }]))).toMatchObject({ skipped: 1 })
    })

    it('explains what is wrong with unusable files', () => {
      expect(() => parseBackup('<html>')).toThrow(/not valid JSON/)
      expect(() => parseBackup('[]')).toThrow(/No FrameCalcPro projects/)
      expect(() => parseBackup('"just a string"')).toThrow(/No FrameCalcPro projects/)
      expect(() => parseBackup('{"projects":[{"nope":1}]}')).toThrow(/No FrameCalcPro projects/)
    })
  })

  it('rejects values that are not projects', () => {
    expect(sanitizeProject(null)).toBeNull()
    expect(sanitizeProject([])).toBeNull()
    expect(sanitizeProject({ id: 'x' })).toBeNull()
    expect(sanitizeProject({ id: 'x', name: '  ' })).toBeNull()
  })
})
