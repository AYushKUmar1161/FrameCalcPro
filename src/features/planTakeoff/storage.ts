import { parseSession, serializeSession } from './lib/sessionCodec'
import type { StoredSession } from './lib/types'

const SESSION_KEY_PREFIX = 'framecalcpro_plan_takeoff_v1:'
const DB_NAME = 'framecalcpro-plan-takeoff'
const STORE_NAME = 'plans'

/** Plan rasters above this size are not kept; the user re-opens the file. */
export const MAX_STORED_PLAN_BYTES = 12 * 1024 * 1024

export type SaveSessionResult = 'ok' | 'quota' | 'unavailable'

export function loadStoredSession(projectId: string): StoredSession | null {
  try {
    return parseSession(localStorage.getItem(SESSION_KEY_PREFIX + projectId))
  } catch {
    return null
  }
}

export function saveStoredSession(
  projectId: string,
  session: StoredSession,
): SaveSessionResult {
  try {
    localStorage.setItem(SESSION_KEY_PREFIX + projectId, serializeSession(session))
    return 'ok'
  } catch (error) {
    const name =
      typeof error === 'object' && error !== null && 'name' in error
        ? String((error as { name: unknown }).name)
        : ''
    return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED'
      ? 'quota'
      : 'unavailable'
  }
}

export function clearStoredSession(projectId: string): void {
  try {
    localStorage.removeItem(SESSION_KEY_PREFIX + projectId)
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

function openDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null)
        return
      }
      const request = indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
          request.result.createObjectStore(STORE_NAME)
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

function runRequest<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<{ ok: true; value: T } | { ok: false }> {
  return openDatabase().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) {
          resolve({ ok: false })
          return
        }
        try {
          const transaction = db.transaction(STORE_NAME, mode)
          const request = run(transaction.objectStore(STORE_NAME))
          transaction.oncomplete = () => {
            db.close()
            resolve({ ok: true, value: request.result })
          }
          const fail = () => {
            db.close()
            resolve({ ok: false })
          }
          transaction.onerror = fail
          transaction.onabort = fail
        } catch {
          db.close()
          resolve({ ok: false })
        }
      }),
  )
}

export type SavePlanResult = 'stored' | 'too-large' | 'failed'

/**
 * Keeps the plan raster in IndexedDB so a refresh restores it. Never throws:
 * a full disk, private browsing or a large file just means the user is asked
 * to re-open the plan next time.
 */
export async function savePlanBlob(
  projectId: string,
  blob: Blob,
): Promise<SavePlanResult> {
  if (blob.size > MAX_STORED_PLAN_BYTES) {
    await deletePlanBlob(projectId)
    return 'too-large'
  }
  const result = await runRequest('readwrite', (store) => store.put(blob, projectId))
  return result.ok ? 'stored' : 'failed'
}

export async function loadPlanBlob(projectId: string): Promise<Blob | null> {
  const result = await runRequest<unknown>('readonly', (store) => store.get(projectId))
  return result.ok && result.value instanceof Blob ? result.value : null
}

export async function deletePlanBlob(projectId: string): Promise<void> {
  await runRequest('readwrite', (store) => store.delete(projectId))
}
