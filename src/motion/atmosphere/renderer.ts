/**
 * WebGL background adapted from Atmospheric Depth Gallery's Background class
 * (28190e0, MIT). Copyright (c) 2009 - 2025 Codrops. See third-party notices.
 */
import {
  Color, MathUtils, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, SRGBColorSpace, WebGLRenderer,
} from 'three'
import { atmosphereResponse as response, type AtmosphereMood } from './mood'
import vertexShader from './ambient.vert?raw'
import fragmentShader from './ambient.frag?raw'

export function createAtmosphereRenderer(host: HTMLElement, onContextLoss: () => void) {
  const canvas = document.createElement('canvas')
  canvas.className = 'depth-atmosphere-canvas'
  const context = canvas.getContext('webgl2', {
    alpha: false, antialias: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true,
  })
  if (!context) return undefined
  const rendererDetails = context.getExtension('WEBGL_debug_renderer_info')
  const rendererName = rendererDetails && context.getParameter(rendererDetails.UNMASKED_RENDERER_WEBGL)
  if (typeof rendererName === 'string' && /swiftshader|llvmpipe|software|lavapipe|softpipe/i.test(rendererName)) {
    context.getExtension('WEBGL_lose_context')?.loseContext()
    return undefined
  }

  const renderer = new WebGLRenderer({ canvas, context, antialias: false })
  renderer.outputColorSpace = SRGBColorSpace
  renderer.setPixelRatio(1)
  renderer.autoClear = false
  const scene = new Scene()
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const geometry = new PlaneGeometry(2, 2)
  const colors = {
    uBackgroundColor: { value: new Color() },
    uBlob1Color: { value: new Color() },
    uBlob2Color: { value: new Color() },
  }
  const uniforms = {
    ...colors,
    uNoiseStrength: { value: response.noiseStrength },
    uBlobRadius: { value: response.baseBlobRadius },
    uBlobRadiusSecondary: { value: response.baseBlobRadius * response.secondaryBlobRadiusRatio },
    uBlobStrength: { value: response.baseBlobStrength },
    uTime: { value: 0 },
    uVelocityIntensity: { value: 0 },
  }
  const material = new ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthWrite: false, depthTest: false })
  const plane = new Mesh(geometry, material)
  plane.frustumCulled = false
  scene.add(plane)
  const nextColor = new Color()
  let depth = 0
  let velocity = 0
  let colorKey = ''
  let width = 0
  let height = 0
  let renderScale = 1

  function applyMood(current: AtmosphereMood, next: AtmosphereMood, blend: number) {
    // Avoid reparsing CSS color strings once the camera has reached a plane.
    const key = `${current.background}/${current.blob1}/${current.blob2}/${next.background}/${next.blob1}/${next.blob2}/${blend}`
    if (key === colorKey) return
    colorKey = key
    colors.uBackgroundColor.value.set(current.background).lerp(nextColor.set(next.background), blend)
    colors.uBlob1Color.value.set(current.blob1).lerp(nextColor.set(next.blob1), blend)
    colors.uBlob2Color.value.set(current.blob2).lerp(nextColor.set(next.blob2), blend)
  }

  function resize() {
    const clientWidth = host.clientWidth
    const clientHeight = host.clientHeight
    if (!clientWidth || !clientHeight) return
    const scale = Math.min(1, response.maxWidth / clientWidth, response.maxHeight / clientHeight) * renderScale
    const nextWidth = Math.max(1, Math.round(clientWidth * scale))
    const nextHeight = Math.max(1, Math.round(clientHeight * scale))
    if (nextWidth === width && nextHeight === height) return
    width = nextWidth
    height = nextHeight
    renderer.setSize(width, height, false)
  }

  canvas.addEventListener('webglcontextlost', onContextLoss)
  host.append(canvas)
  resize()
  return {
    resize,
    simplify() { renderScale = 0.68; resize() },
    render(time: number, from: AtmosphereMood, to: AtmosphereMood, blend: number, nextDepth: number, nextVelocity: number) {
      depth = MathUtils.lerp(depth, nextDepth, response.motionSmoothing)
      velocity = MathUtils.lerp(velocity, nextVelocity, response.motionSmoothing)
      const radius = response.baseBlobRadius + depth * response.depthToRadiusAmount
      uniforms.uBlobRadius.value = radius
      uniforms.uBlobRadiusSecondary.value = radius * response.secondaryBlobRadiusRatio
      const intensity = MathUtils.lerp(from.intensity ?? 1, to.intensity ?? 1, blend)
      uniforms.uBlobStrength.value = (response.baseBlobStrength + velocity * response.velocityToStrengthAmount) * intensity
      uniforms.uTime.value = time
      uniforms.uVelocityIntensity.value = velocity
      applyMood(from, to, blend)
      renderer.render(scene, camera)
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', onContextLoss)
      geometry.dispose()
      material.dispose()
      scene.clear()
      renderer.dispose()
      if (!context.isContextLost()) context.getExtension('WEBGL_lose_context')?.loseContext()
      canvas.remove()
    },
  }
}
