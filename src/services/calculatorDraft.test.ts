// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEY } from '../data/constants'
import { buildStarterLayout, createDraftProject } from '../utils/projectEdits'
import {
  CALCULATOR_DRAFT_KEY,
  clearCalculatorDraft,
  loadCalculatorDraft,
  storeCalculatorDraft,
} from './calculatorDraft'

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('calculator draft', () => {
  it('has nothing to load on a first visit', () => {
    expect(loadCalculatorDraft()).toBeNull()
  })

  it('survives a reload, including a draft that has no name yet', () => {
    const draft = { ...createDraftProject('metric', 'commercial'), ...buildStarterLayout('commercial', 'metric') }
    expect(draft.name).toBe('')
    expect(storeCalculatorDraft(draft)).toBe(true)

    const loaded = loadCalculatorDraft()
    expect(loaded).not.toBeNull()
    expect(loaded?.id).toBe(draft.id)
    expect(loaded?.name).toBe('')
    expect(loaded?.measurementSystem).toBe('metric')
    expect(loaded?.walls).toEqual(draft.walls)
    expect(loaded?.openings).toEqual(draft.openings)
    expect(loaded?.settings).toEqual(draft.settings)
    expect(loaded?.materialPrices).toEqual(draft.materialPrices)
  })

  it('keeps a typed name', () => {
    storeCalculatorDraft({ ...createDraftProject(), name: 'Garage  ' })
    expect(loadCalculatorDraft()?.name).toBe('Garage  ')
  })

  it('never writes to the saved-projects list', () => {
    storeCalculatorDraft(createDraftProject())
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('drops a draft it cannot read instead of failing every visit', () => {
    for (const bad of ['{not json', '42', 'null', '{"name":"x"}', '{"name":"x","project":{"id":"a"}}']) {
      sessionStorage.setItem(CALCULATOR_DRAFT_KEY, bad)
      expect(loadCalculatorDraft()).toBeNull()
      expect(sessionStorage.getItem(CALCULATOR_DRAFT_KEY)).toBeNull()
    }
  })

  it('repairs out-of-range values the way imported files are repaired', () => {
    const draft = createDraftProject()
    sessionStorage.setItem(
      CALCULATOR_DRAFT_KEY,
      JSON.stringify({
        name: 'Shed',
        project: { ...draft, name: 'Draft', walls: [{ id: 'w', name: 'A', length: 'abc', height: 8 }, { id: 'v', name: 'B', length: 10, height: 8 }] },
      }),
    )
    const loaded = loadCalculatorDraft()
    expect(loaded?.name).toBe('Shed')
    expect(loaded?.walls.every((w) => Number.isFinite(w.length) && w.length > 0)).toBe(true)
  })

  it('clears the draft', () => {
    storeCalculatorDraft(createDraftProject())
    clearCalculatorDraft()
    expect(loadCalculatorDraft()).toBeNull()
  })

  it('reports failure, without throwing, when storage is full', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(storeCalculatorDraft(createDraftProject())).toBe(false)
  })
})
