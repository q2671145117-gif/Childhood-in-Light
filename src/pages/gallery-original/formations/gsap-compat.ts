import { gsap } from 'gsap'

// The 3.12.5 core shipped with the original grid resolves "expo" to this
// ease-out curve. 3.15.1 changed Expo's endpoint correction. Keep this one
// default local to the two source timelines that ask for it.
function sourceExpo(progress: number) {
  return progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress)
}

export const formationsGSAP = {
  utils: gsap.utils,
  timeline(vars: gsap.TimelineVars) {
    if (vars.defaults?.ease !== 'expo') return gsap.timeline(vars)
    return gsap.timeline({ ...vars, defaults: { ...vars.defaults, ease: sourceExpo } })
  },
}
