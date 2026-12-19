import type { Project } from '../types/project'
import { formatStudSpacing } from './units'

/** "5 Mar 2026" — unambiguous in every locale. */
export function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Unknown date'
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** "1 wall", "3 walls". */
export function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`
}

/** Stud spacing in inches for a project, whatever option is selected. */
export function studSpacingInches(project: Project): number {
  const { studSpacing, customStudSpacing } = project.settings
  const inches = studSpacing === 'custom' ? customStudSpacing : Number(studSpacing)
  return Number.isFinite(inches) && inches > 0 ? inches : 16
}

/** `16" O.C.` for imperial projects, `406 mm O.C.` for metric ones. */
export function studSpacingLabel(project: Project): string {
  return formatStudSpacing(studSpacingInches(project), project.measurementSystem)
}

/** `2x6` and `2X8 × 8 ft` read better as `2×6` and `2×8 × 8 ft`. Display only. */
export function formatSizeLabel(size: string): string {
  return size.replace(/(\d)\s*[xX]\s*(\d)/g, '$1×$2')
}

export function unitSystemLabel(project: Project): string {
  return project.measurementSystem === 'imperial' ? 'Imperial' : 'Metric'
}
