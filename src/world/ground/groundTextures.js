import { DataTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'

const assetRoot = './assets/'

function placeholder(rgba, colorSpace) {
  const texture = new DataTexture(new Uint8Array(rgba), 1, 1)
  if (colorSpace) texture.colorSpace = colorSpace
  texture.needsUpdate = true
  return texture
}

const neutralColor = placeholder([255, 255, 255, 255], SRGBColorSpace)
const neutralSurface = placeholder([128, 128, 255, 255])
const rendererTextures = new WeakMap()

// Each renderer shares one set of uniforms across all ground programs. A set
// becomes visible together so its color, relief and roughness always agree.
export function groundTextureUniforms(renderer, sets) {
  let cache = rendererTextures.get(renderer)
  if (!cache) {
    const loader = new KTX2Loader()
      .setTranscoderPath(assetRoot + 'basis/')
      .setWorkerLimit(2)
      .detectSupport(renderer)
    cache = { loader, sets: new Map() }
    rendererTextures.set(renderer, cache)
  }
  const uniforms = {}
  for (const set of sets) {
    if (!cache.sets.has(set)) {
      const color = { value: neutralColor }
      const surface = { value: neutralSurface }
      const ready = { value: 0 }
      cache.sets.set(set, {
        [`uGroundColor_${set}`]: color,
        [`uGroundSurface_${set}`]: surface,
        [`uGroundReady_${set}`]: ready,
      })
      if (location.protocol !== 'file:') {
        const folder = assetRoot + `textures/${set}/`
        Promise.allSettled([
          cache.loader.loadAsync(folder + 'albedo.ktx2'),
          cache.loader.loadAsync(folder + 'surface.ktx2'),
        ]).then(([albedo, data]) => {
          if (albedo.status !== 'fulfilled' || data.status !== 'fulfilled') {
            albedo.value?.dispose()
            data.value?.dispose()
            return
          }
          for (const texture of [albedo.value, data.value]) {
            texture.wrapS = texture.wrapT = RepeatWrapping
            texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
          }
          color.value = albedo.value
          surface.value = data.value
          ready.value = 1
        })
      }
    }
    Object.assign(uniforms, cache.sets.get(set))
  }
  return uniforms
}
