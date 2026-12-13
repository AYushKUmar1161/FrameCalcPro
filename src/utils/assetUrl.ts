/**
 * Resolves a file in /public against the deployed base path.
 * The app is served from "/" locally and on Vercel, but from "/FrameCalcPro/"
 * on GitHub Pages, so root-absolute URLs like "/images/x.jpg" 404 there.
 */
export function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`
}
