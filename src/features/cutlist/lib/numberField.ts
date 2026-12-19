/** Why `text` is not an acceptable value, or null when it is. */
export function numberFieldError(
  text: string,
  { min = 0, max, integer = false }: { min?: number; max?: number; integer?: boolean },
): string | null {
  const trimmed = text.trim()
  if (trimmed === '') return 'Enter a number.'
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) return 'Enter a number.'
  if (integer && !Number.isInteger(parsed)) return 'Enter a whole number.'
  if (parsed < min) return `Must be ${min} or more.`
  if (max !== undefined && parsed > max) return `Must be ${max} or less.`
  return null
}
