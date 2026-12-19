import type { HouseMaterialOptions } from '../materials/HouseMaterials'
import { buildStoryHouse, packStoryHouse, transferablesOf } from './storyHouse'

/** The slice of the worker global used here (the project compiles against the DOM library). */
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<HouseMaterialOptions>) => void) | null
  postMessage: (message: unknown, transfer?: Transferable[]) => void
}

scope.onmessage = async (event) => {
  try {
    const house = await buildStoryHouse(event.data, () => Promise.resolve())
    if (!house) return
    const packed = packStoryHouse(house)
    scope.postMessage(packed, transferablesOf(packed))
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
}
