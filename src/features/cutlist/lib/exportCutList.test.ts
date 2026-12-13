import { describe, it, expect } from 'vitest'
import { demoProject } from '../../../data/demoProject'
import { calculateFramingEstimate } from '../../../services/framingCalculator'
import { buildCutListPdf, generateCutListCsv } from './exportCutList'
import { buildCutListPlan, defaultCutListSettings } from './plan'

const settings = defaultCutListSettings(demoProject)
const plan = buildCutListPlan(demoProject, calculateFramingEstimate(demoProject), settings)

describe('cut list exports', () => {
  it('writes one CSV row per cut plus the shopping list', () => {
    const csv = generateCutListCsv(demoProject, plan, settings)
    const lines = csv.split('\n')
    const cutHeader = lines.findIndex((line) => line.startsWith('"Lumber Size","Stock Length","Board #"'))
    expect(cutHeader).toBeGreaterThan(0)
    expect(lines.length - cutHeader - 1).toBe(plan.pieces.length)
    const shoppingHeader = lines.findIndex((line) => line.startsWith('"Lumber Size","Stock Length","Stock Length (in)"'))
    expect(lines.slice(shoppingHeader + 1, shoppingHeader + 1 + plan.shopping.length)[0]).toBe(
      '"2x4","16 ft","192.000","76","700.00","53200.00"',
    )
    // Inch marks inside a cell are escaped.
    expect(csv).toContain('"7\' 7 1/2"""')
    expect(csv).toContain('"Common stud"')
    expect(csv).toContain('"North Wall"')
  })

  it('builds a multi-page PDF with vector diagrams without throwing', () => {
    const doc = buildCutListPdf(demoProject, plan, settings)
    // Summary page + one page per lumber size + tickets.
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1 + plan.sizes.length + 1)
    expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(10000)
  })
})
