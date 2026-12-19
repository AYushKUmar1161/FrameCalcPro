import type * as THREE from 'three'
import type { RenderQuality } from './types'

/** Quick capability probe so weak or software GPUs start in the light pipeline. */
export function detectDefaultQuality(renderer: THREE.WebGLRenderer): RenderQuality {
  try {
    const gl = renderer.getContext()
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''
    if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) return 'low'
    // integrated graphics start in the light pipeline; High stays one click away
    if (/intel.*(hd|uhd|iris)|mali|adreno|powervr/i.test(gpu)) return 'low'
    if (!renderer.capabilities.isWebGL2 || renderer.capabilities.maxTextureSize < 8192) return 'low'
    if (typeof navigator !== 'undefined') {
      if (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) return 'low'
      if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) return 'low'
    }
  } catch {
    return 'low'
  }
  return 'high'
}
