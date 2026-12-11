export interface AtmosphereMood {
  background: string
  blob1: string
  blob2: string
  intensity?: number
}

export const atmosphereResponse = {
  maxWidth: 640,
  maxHeight: 430,
  renderInterval: 1000 / 32,
  idleInterval: 1000 / 20,
  motionSmoothing: 0.10,
  velocityDamping: 0.12,
  velocityMax: 2.4,
  baseBlobRadius: 0.64,
  secondaryBlobRadiusRatio: 0.78,
  baseBlobStrength: 0.81,
  depthToRadiusAmount: 0.08,
  velocityToStrengthAmount: 0.09,
  noiseStrength: 0.002,
}

/** Adjacent-plane interpolation from Atmospheric Depth Gallery, MIT Codrops.
 *  A native scrolling playhead in [0, 1] takes the place of its virtual camera coordinate.
 */
export function moodBlend(progress: number, length: number) {
  const safeProgress = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0
  const lastIndex = Math.max(0, length - 1)
  const depth = safeProgress * lastIndex
  const index = Math.floor(depth)
  return { index, next: Math.min(index + 1, lastIndex), blend: depth - index, depth: safeProgress }
}
