import { useCallback, useRef } from 'react'
import { useProjectContext } from '../context/ProjectContext'
import { useToast } from '../context/ToastContext'
import { downloadTextFile } from '../services/exportService'
import { isCurrencyCode, setCurrency } from '../utils/currency'
import { parseBackup } from '../services/projectStorage'

const MAX_BACKUP_BYTES = 20 * 1024 * 1024

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

/**
 * Backup export/import for the whole workspace.
 *
 * Render `inputProps` on a hidden `<input>` and call `chooseFile()` from a
 * button; the file picker must be opened by a real user gesture.
 */
export function useBackup() {
  const { exportBackup, importBackup, projects } = useProjectContext()
  const { showToast } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)

  const downloadBackup = useCallback(() => {
    try {
      downloadTextFile(`framecalcpro-backup-${today()}.json`, exportBackup(), 'application/json')
      showToast(
        `Backup downloaded (${projects.length} project${projects.length === 1 ? '' : 's'}).`,
        'success',
      )
    } catch {
      showToast('The backup could not be created.', 'error')
    }
  }, [exportBackup, projects.length, showToast])

  const chooseFile = useCallback(() => inputRef.current?.click(), [])

  const handleFile = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      // Reset so choosing the same file again fires another change event.
      event.target.value = ''
      if (!file) return
      if (file.size > MAX_BACKUP_BYTES) {
        showToast('That file is too large to be a FrameCalcPro backup.', 'error')
        return
      }
      try {
        const text = await file.text()
        const result = importBackup(text)
        // Adopt the backup's currency only on a workspace with nothing else in it.
        const { currency } = parseBackup(text)
        if (projects.length === 0 && isCurrencyCode(currency)) setCurrency(currency)

        const parts = [`Imported ${result.added} project${result.added === 1 ? '' : 's'}.`]
        if (result.renamed > 0) {
          parts.push(
            `${result.renamed} already existed here and ${result.renamed === 1 ? 'was' : 'were'} added as a copy.`,
          )
        }
        if (result.skipped > 0) {
          parts.push(`${result.skipped} unreadable entr${result.skipped === 1 ? 'y was' : 'ies were'} skipped.`)
        }
        showToast(parts.join(' '), 'success')
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'That file could not be imported.', 'error')
      }
    },
    [importBackup, projects.length, showToast],
  )

  return {
    downloadBackup,
    chooseFile,
    inputProps: {
      ref: inputRef,
      type: 'file' as const,
      accept: 'application/json,.json',
      onChange: handleFile,
      className: 'sr-only',
      tabIndex: -1,
      'aria-hidden': true,
    },
  }
}
