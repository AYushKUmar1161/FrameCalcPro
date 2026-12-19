import { PDF_POINTS_PER_INCH, fitWithin, pdfRenderScale } from './lib/scale'
import type { PlanMeta } from './lib/types'

export type PlanLoadErrorCode =
  | 'unsupported'
  | 'corrupt'
  | 'password'
  | 'too-large'
  | 'engine'
  | 'timeout'
  | 'failed'

const ERROR_MESSAGES: Record<PlanLoadErrorCode, string> = {
  unsupported: 'That file type is not supported. Use a PNG, JPG, WebP or PDF.',
  corrupt: 'The file could not be read. It may be damaged or not a valid image or PDF.',
  password:
    'This PDF is password-protected. Remove the password (or print it to a new PDF) and open it again.',
  'too-large': 'That file is too large to open in the browser (limit 150 MB).',
  engine:
    'The PDF reader could not start in this browser (it needs a recent version of Chrome, Edge, Firefox or Safari). Export the plan page as a PNG or JPG and open that instead.',
  timeout:
    'The PDF took too long to open. Export the plan page as a PNG or JPG and open that instead.',
  failed: 'The plan could not be rendered. Try exporting it as a PNG or a smaller PDF.',
}

export class PlanLoadError extends Error {
  code: PlanLoadErrorCode

  constructor(code: PlanLoadErrorCode) {
    super(ERROR_MESSAGES[code])
    this.name = 'PlanLoadError'
    this.code = code
  }
}

export function planErrorMessage(error: unknown): string {
  return error instanceof PlanLoadError ? error.message : ERROR_MESSAGES.failed
}

export interface LoadedPlan {
  /** The raster the tracing coordinates refer to. */
  blob: Blob
  meta: PlanMeta
}

export const MAX_FILE_BYTES = 150 * 1024 * 1024
export const ACCEPTED_PLAN_TYPES = 'image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf'

export function detectPlanKind(file: File): 'image' | 'pdf' | null {
  const name = file.name.toLowerCase()
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf'
  if (
    file.type === 'image/png' ||
    file.type === 'image/jpeg' ||
    file.type === 'image/webp' ||
    /\.(png|jpe?g|webp)$/.test(name)
  ) {
    return 'image'
  }
  return null
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new PlanLoadError('failed'))),
      type,
      quality,
    )
  })
}

function decodeImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new PlanLoadError('corrupt'))
    image.src = url
  })
}

/** Reads the pixel size of a stored raster. */
export async function measureBlob(blob: Blob): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(blob)
  try {
    const image = await decodeImage(url)
    return { width: image.naturalWidth, height: image.naturalHeight }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Loads a PNG / JPG / WebP. Images larger than the maximum plan dimension are
 * downscaled; tracing and calibration then happen on the downscaled raster,
 * so measurements stay consistent.
 */
export async function loadImagePlan(file: File): Promise<LoadedPlan> {
  if (file.size > MAX_FILE_BYTES) throw new PlanLoadError('too-large')
  const url = URL.createObjectURL(file)
  try {
    const image = await decodeImage(url)
    const { naturalWidth, naturalHeight } = image
    if (!(naturalWidth > 0 && naturalHeight > 0)) throw new PlanLoadError('corrupt')
    const fitted = fitWithin(naturalWidth, naturalHeight)
    let blob: Blob = file
    if (fitted.factor !== 1) {
      const canvas = document.createElement('canvas')
      canvas.width = fitted.width
      canvas.height = fitted.height
      const context = canvas.getContext('2d')
      if (!context) throw new PlanLoadError('failed')
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, 0, 0, fitted.width, fitted.height)
      const jpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name)
      blob = await canvasToBlob(canvas, jpeg ? 'image/jpeg' : 'image/png', 0.92)
      canvas.width = 0
      canvas.height = 0
    }
    return {
      blob,
      meta: {
        kind: 'image',
        fileName: file.name,
        width: fitted.width,
        height: fitted.height,
      },
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export interface PdfPlan {
  fileName: string
  pageCount: number
  renderPage: (pageNumber: number) => Promise<LoadedPlan>
  destroy: () => void
}

function errorName(error: unknown): string {
  return typeof error === 'object' && error !== null && 'name' in error
    ? String((error as { name: unknown }).name)
    : ''
}

/** How long a PDF may take to open or to render one page before we give up. */
export const PDF_TIMEOUT_MS = 45_000

/** Rejects with a `PlanLoadError` when `work` has not settled after `ms`. */
export function withTimeout<T>(
  work: Promise<T>,
  ms: number,
  code: PlanLoadErrorCode = 'timeout',
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const handle = setTimeout(() => reject(new PlanLoadError(code)), ms)
    work.then(
      (value) => {
        clearTimeout(handle)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(handle)
        reject(error)
      },
    )
  })
}

/** Maps a pdf.js failure onto the message the user should see. */
export function classifyPdfError(error: unknown): PlanLoadErrorCode {
  if (error instanceof PlanLoadError) return error.code
  const name = errorName(error)
  if (name === 'PasswordException') return 'password'
  if (name === 'InvalidPDFException' || name === 'FormatError') return 'corrupt'
  if (name === 'MissingPDFException' || name === 'UnexpectedResponseException') return 'corrupt'
  // Anything else while the document is opening means pdf.js itself (or its
  // worker) could not run: a syntax or type error in an older browser.
  if (name === 'SyntaxError' || name === 'TypeError' || name === 'ReferenceError') return 'engine'
  return 'failed'
}

/**
 * Opens a PDF with pdf.js. The library is imported dynamically so it ships as
 * its own chunk and is only downloaded when a PDF is actually opened.
 */
export async function openPdfPlan(file: File): Promise<PdfPlan> {
  if (file.size > MAX_FILE_BYTES) throw new PlanLoadError('too-large')

  let pdfjs: typeof import('pdfjs-dist')
  try {
    pdfjs = await import('pdfjs-dist')
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString()
  } catch {
    // The library targets recent browsers; older ones fail to parse it.
    throw new PlanLoadError('engine')
  }

  const data = new Uint8Array(await file.arrayBuffer())
  let task: ReturnType<typeof pdfjs.getDocument>
  let pdf: Awaited<typeof task.promise>
  try {
    task = pdfjs.getDocument({ data })
    // A password-protected file calls back for a password; without a handler
    // pdf.js rejects with PasswordException, which is what we want.
    pdf = await withTimeout(task.promise, PDF_TIMEOUT_MS, 'engine')
  } catch (error) {
    throw new PlanLoadError(classifyPdfError(error))
  }

  const renderPage = async (pageNumber: number): Promise<LoadedPlan> => {
    try {
      const page = await pdf.getPage(pageNumber)
      const base = page.getViewport({ scale: 1 })
      const scale = pdfRenderScale(base.width, base.height)
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(viewport.width))
      canvas.height = Math.max(1, Math.round(viewport.height))
      const context = canvas.getContext('2d')
      if (!context) throw new PlanLoadError('failed')
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      // `print` intent draws straight through. The default `display` intent
      // yields to requestAnimationFrame between chunks, which never fires in
      // a background or occluded tab and would leave the page stuck on
      // "Rendering PDF…".
      const renderTask = page.render({ canvas, canvasContext: context, viewport, intent: 'print' })
      try {
        await withTimeout(renderTask.promise, PDF_TIMEOUT_MS)
      } catch (error) {
        renderTask.cancel()
        throw error
      }
      const blob = await canvasToBlob(canvas, 'image/png')
      const meta: PlanMeta = {
        kind: 'pdf',
        fileName: file.name,
        width: canvas.width,
        height: canvas.height,
        pageNumber,
        pageCount: pdf.numPages,
        pixelsPerPaperInch: PDF_POINTS_PER_INCH * scale,
      }
      page.cleanup()
      canvas.width = 0
      canvas.height = 0
      return { blob, meta }
    } catch (error) {
      if (error instanceof PlanLoadError) throw error
      throw new PlanLoadError('failed')
    }
  }

  return {
    fileName: file.name,
    pageCount: pdf.numPages,
    renderPage,
    destroy: () => {
      void task.destroy()
    },
  }
}
