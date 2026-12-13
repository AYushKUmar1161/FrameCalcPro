import { describe, expect, it } from 'vitest'
import { canRedo, canUndo, commit, createHistory, redo, undo } from './history'

describe('history', () => {
  it('undoes and redoes commits', () => {
    let h = createHistory('a')
    h = commit(h, 'b')
    h = commit(h, 'c')
    expect(h.present).toBe('c')
    h = undo(h)
    expect(h.present).toBe('b')
    expect(canRedo(h)).toBe(true)
    h = undo(h)
    expect(h.present).toBe('a')
    expect(canUndo(h)).toBe(false)
    expect(undo(h)).toBe(h)
    h = redo(redo(h))
    expect(h.present).toBe('c')
    expect(redo(h)).toBe(h)
  })

  it('drops the redo stack on a new commit', () => {
    let h = commit(commit(createHistory(1), 2), 3)
    h = undo(h)
    h = commit(h, 9)
    expect(canRedo(h)).toBe(false)
    expect(h.past).toEqual([1, 2])
  })

  it('ignores a commit of the current state', () => {
    const state = { n: 1 }
    const h = createHistory(state)
    expect(commit(h, state)).toBe(h)
  })

  it('caps the number of undo steps', () => {
    let h = createHistory(0)
    for (let i = 1; i <= 10; i++) h = commit(h, i, 3)
    expect(h.past).toEqual([7, 8, 9])
    expect(h.present).toBe(10)
  })
})
