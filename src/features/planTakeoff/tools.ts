import type { HeaderSize, MeasurementSystem } from '../../types/project'
import type { OpeningKind } from './lib/types'

export type Tool = 'select' | 'wall' | 'door' | 'window' | 'measure' | 'calibrate'

export interface ToolDefinition {
  id: Tool
  label: string
  /** Single-key shortcut, upper case. */
  shortcut: string
  /** Disabled until the plan has a scale. */
  needsScale: boolean
}

export const TOOLS: readonly ToolDefinition[] = [
  { id: 'select', label: 'Select and edit', shortcut: 'V', needsScale: false },
  { id: 'wall', label: 'Trace walls', shortcut: 'W', needsScale: true },
  { id: 'door', label: 'Place door', shortcut: 'D', needsScale: true },
  { id: 'window', label: 'Place window', shortcut: 'N', needsScale: true },
  { id: 'measure', label: 'Measuring tape', shortcut: 'M', needsScale: true },
  { id: 'calibrate', label: 'Calibrate scale', shortcut: 'C', needsScale: false },
]

export interface Selection {
  kind: 'wall' | 'opening'
  id: string
}

export interface OpeningDefaults {
  widthIn: number
  heightIn: number
  headerSize: HeaderSize
}

/** Door 3'-0" x 6'-8", window 3'-0" x 4'-0"; headers match the Openings page. */
export const OPENING_DEFAULTS: Record<OpeningKind, OpeningDefaults> = {
  door: { widthIn: 36, heightIn: 80, headerSize: '2x8' },
  window: { widthIn: 36, heightIn: 48, headerSize: '2x6' },
}

/**
 * Minimum gap kept between an opening and the wall ends or another opening,
 * roughly the king and jack stud that frame each side.
 */
export const OPENING_CLEARANCE_IN = 3

export function wallHeightHint(system: MeasurementSystem): string {
  return system === 'imperial' ? `e.g. 8' or 9' 1 1/8"` : 'e.g. 2.44'
}

/** True when a key press belongs to a form control and must not trigger a shortcut. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}
