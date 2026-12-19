import { useCallback, useState } from 'react'

const STORAGE_PREFIX = 'framecalcpro_cutlist_checks_v1:'

function read(key: string): Record<string, true> {
  try {
    const raw = window.localStorage.getItem(key)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (typeof parsed !== 'object' || parsed === null) return {}
    const result: Record<string, true> = {}
    for (const [id, value] of Object.entries(parsed)) if (value === true) result[id] = true
    return result
  } catch {
    return {}
  }
}

function write(key: string, value: Record<string, true>): void {
  try {
    if (Object.keys(value).length === 0) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or blocked: the ticks still apply for this session.
  }
}

/** Which cut-ticket lines the crew has ticked off, remembered per project on this device. */
export function useTicketChecks(projectId: string): {
  checked: Record<string, true>
  toggle: (lineKey: string) => void
  clear: (lineKeys: string[]) => void
} {
  const key = `${STORAGE_PREFIX}${projectId}`
  const [state, setState] = useState<{ key: string; value: Record<string, true> }>(() => ({
    key,
    value: read(key),
  }))
  if (state.key !== key) setState({ key, value: read(key) })
  const checked = state.key === key ? state.value : {}

  const toggle = useCallback(
    (lineKey: string) => {
      setState((previous) => {
        const value = { ...(previous.key === key ? previous.value : read(key)) }
        if (value[lineKey]) delete value[lineKey]
        else value[lineKey] = true
        write(key, value)
        return { key, value }
      })
    },
    [key],
  )

  const clear = useCallback(
    (lineKeys: string[]) => {
      setState((previous) => {
        const value = { ...(previous.key === key ? previous.value : read(key)) }
        for (const lineKey of lineKeys) delete value[lineKey]
        write(key, value)
        return { key, value }
      })
    },
    [key],
  )

  return { checked, toggle, clear }
}
