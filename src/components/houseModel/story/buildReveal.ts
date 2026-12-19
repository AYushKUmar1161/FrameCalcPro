import * as THREE from 'three'
import { BUILD_ATTRIBUTE, BUILD_TIME_OFFSET, PIECE_DURATION } from './buildOrder'

export interface BuildRevealUniforms {
  /** Current build progress (smoothed scroll progress, 0..1). */
  uBuild: { value: number }
  /** Progress a piece takes to settle. */
  uBuildDur: { value: number }
  /** Height in metres a piece descends from while settling. */
  uBuildDrop: { value: number }
}

export function createBuildRevealUniforms(): BuildRevealUniforms {
  return { uBuild: { value: 0 }, uBuildDur: { value: PIECE_DURATION }, uBuildDrop: { value: 1.1 } }
}

const HEADER = /* glsl */ `
attribute vec4 ${BUILD_ATTRIBUTE};
uniform float uBuild;
uniform float uBuildDur;
uniform float uBuildDrop;
`

// Each piece grows out of its own pivot while easing down into place. Vertices without
// build data (w below the offset) are left untouched, so the same materials can be
// shared with geometry that is always present.
const BODY = /* glsl */ `
#include <begin_vertex>
if ( ${BUILD_ATTRIBUTE}.w > ${(BUILD_TIME_OFFSET - 0.5).toFixed(1)} ) {
  float bE = clamp( ( uBuild - ( ${BUILD_ATTRIBUTE}.w - ${BUILD_TIME_OFFSET.toFixed(1)} ) ) / uBuildDur, 0.0, 1.0 );
  float bSettle = 1.0 - pow( 1.0 - bE, 3.0 );
  float bScale = smoothstep( 0.0, 0.55, bE );
  transformed = ${BUILD_ATTRIBUTE}.xyz + ( transformed - ${BUILD_ATTRIBUTE}.xyz ) * bScale;
  transformed.y += ( 1.0 - bSettle ) * uBuildDrop;
}
`

/** Patches a built-in material so pieces assemble according to their `aBuild` attribute. */
export function applyBuildReveal<T extends THREE.Material>(material: T, uniforms: BuildRevealUniforms): T {
  const previousCompile = material.onBeforeCompile
  const previousKey = material.customProgramCacheKey
  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer)
    shader.uniforms.uBuild = uniforms.uBuild
    shader.uniforms.uBuildDur = uniforms.uBuildDur
    shader.uniforms.uBuildDrop = uniforms.uBuildDrop
    shader.vertexShader = HEADER + shader.vertexShader.replace('#include <begin_vertex>', BODY)
  }
  material.customProgramCacheKey = () => `build-reveal|${previousKey.call(material)}`
  material.needsUpdate = true
  return material
}

/** Depth material for the shadow pass, so unbuilt pieces cast no shadow. */
export function createBuildRevealDepthMaterial(uniforms: BuildRevealUniforms): THREE.MeshDepthMaterial {
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  depth.name = 'BuildRevealDepth'
  return applyBuildReveal(depth, uniforms)
}
