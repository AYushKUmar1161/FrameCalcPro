import type { PieceRole } from './pieces'

/**
 * Diagram colours per piece role. Light tints only, so black labels stay
 * legible on screen, on a colour printer and in greyscale. Colour is never the
 * only cue: every segment is outlined and labelled with its role.
 */
export const ROLE_FILL: Record<PieceRole, string> = {
  'common-stud': '#fad4a2',
  'end-stud': '#fad4a2',
  'corner-stud': '#fad4a2',
  'additional-stud': '#fad4a2',
  'king-stud': '#fcd579',
  'jack-stud': '#ffd5d9',
  'cripple-above': '#e9d5ff',
  'cripple-below': '#e9d5ff',
  'bottom-plate': '#bae6fd',
  'top-plate': '#c7d2fe',
  header: '#bbf7d0',
  sill: '#99f6e4',
  blocking: '#e4e4e7',
}

export const ROLE_LEGEND: { label: string; role: PieceRole }[] = [
  { label: 'Stud', role: 'common-stud' },
  { label: 'King', role: 'king-stud' },
  { label: 'Jack', role: 'jack-stud' },
  { label: 'Cripple', role: 'cripple-above' },
  { label: 'Bottom plate', role: 'bottom-plate' },
  { label: 'Top plate', role: 'top-plate' },
  { label: 'Header', role: 'header' },
  { label: 'Sill', role: 'sill' },
  { label: 'Blocking', role: 'blocking' },
]
