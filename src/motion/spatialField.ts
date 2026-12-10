/**
 * Adapted from Depth Scroll Effects, variation 03 (Field.measure / optics / render).
 * Copyright (c) 2009–2026 Codrops. MIT. See public/licenses/depth-scroll-effects.txt.
 * Source: github.com/codrops/DepthScrollEffects at b29cba7.
 *
 * A curated, finite field replaces the repeating randomized grid. The scene renderer
 * is CSS perspective and native image links, with prefiltered image copies instead
 * of the original texture kernel. The distance, focal band and exposure are retained.
 */
export function smooth(from: number, to: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

export const lensProfiles = {
  full: { perspective: .91, stride: .82, field: 2.89, focusRange: .30,
    sceneLength: .89, follow: .023, stiffness: .46, side: .72, ghost: .67 },
  compact: { perspective: .79, stride: .79, field: 2.77, focusRange: .39,
    sceneLength: .91, follow: 0, stiffness: .25, side: .69, ghost: .52 },
} as const

type LensProfile = (typeof lensProfiles)[keyof typeof lensProfiles]

export function optics(depth: number, playhead: number, perspective: number, ratio: number, side: number, profile: LensProfile) {
  const distance = perspective + (depth - playhead) * profile.stride * perspective
  const far = profile.field * perspective
  const focusWidth = perspective * profile.focusRange
  const sharpFrom = perspective - focusWidth * .5
  const sharpTo = perspective + focusWidth * .5
  const shown = (1 - smooth(far * .64, far, distance)) * smooth(perspective * .23, sharpFrom * .97, distance)
  const defocus = Math.max(smooth(sharpTo, far * .86, distance), 1 - smooth(0, sharpFrom, distance))
  // Equal image area for similar sized plates, even if aspect ratios differ.
  return { distance, z: perspective - distance, width: side * Math.sqrt(ratio), shown, defocus }
}
