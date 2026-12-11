import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react'
import { atmosphereResponse as response, moodBlend, type AtmosphereMood } from '../motion/atmosphere/mood'
import type { createAtmosphereRenderer } from '../motion/atmosphere/renderer'
import './atmosphere.css'

type NativeProgress = { readonly current: number | null }
type Renderer = NonNullable<ReturnType<typeof createAtmosphereRenderer>>

interface AtmosphereProps {
  mood: AtmosphereMood
  moods?: readonly AtmosphereMood[]
  progress?: NativeProgress
  className?: string
}

function atmosphereStyle(mood: AtmosphereMood): CSSProperties {
  return {
    '--air-base': mood.background,
    '--air-warm': mood.blob1,
    '--air-cool': mood.blob2,
    '--air-strength':mood.intensity === undefined ? undefined : Math.min(100,mood.intensity*77)+'%',
  } as CSSProperties
}

export function Atmosphere({ mood, moods, progress, className = '' }: AtmosphereProps) {
  const root = useRef<HTMLDivElement>(null)
  const gpu = useRef<HTMLDivElement>(null)
  const colors = useMemo(() => moods?.length ? moods : [mood], [mood, moods])
  const palette = useRef(colors)
  palette.current = colors
  const refresh = useRef<() => void>(undefined)
  useLayoutEffect(() => refresh.current?.(), [colors])

  useEffect(() => {
    const element = root.current
    const host = gpu.current
    if (!element || !host) return
    let surfaces = Array.from(element.querySelectorAll<HTMLElement>('[data-air-palette]'))
    const nativeMotion = window.matchMedia('(prefers-reduced-motion: reduce), (update: slow), print')
    const desktop = window.matchMedia('(min-width: 850px) and (pointer: fine)')
    const device = navigator as Navigator & {
      deviceMemory?: number
      connection?: EventTarget & { saveData?: boolean }
    }
    let visible = !('IntersectionObserver' in window)
    let frame = 0
    let idle = 0
    let frameTime = 0
    let renderTime = 0
    let lastScroll = window.scrollY
    let lastProgress = 0
    let velocity = 0
    let sampleCount = 0
    let slowFrames = 0
    let slowOnce = false
    let epoch = 0
    let unavailable = false
    let busy = false
    let graphics: Renderer | undefined
    let lastPaint: [number, number, number] = [-1, -1, -1]

    function setMode(mode: string, reason?: string) {
      element!.dataset.atmosphere = mode
      element!.dataset.atmosphereReason = reason ?? ''
    }

    function showFallback(index: number, next: number, blend: number) {
      if (lastPaint[0] === index && lastPaint[1] === next && lastPaint[2] === blend) return
      lastPaint = [index, next, blend]
      surfaces.forEach((surface, position) => {
        const opacity = position === index ? 1 : position === next ? blend : 0
        if (surface.style.opacity !== String(opacity)) surface.style.opacity = String(opacity)
      })
    }

    function currentMood() {
      return moodBlend(progress?.current ?? 0, palette.current.length)
    }

    function releaseRenderer() {
      graphics?.dispose()
      graphics = undefined
    }

    function fallback(reason: string) {
      const { index, next, blend } = currentMood()
      showFallback(index, next, blend)
      setMode('css', reason)
      releaseRenderer()
    }

    function active() { return visible && !document.hidden }

    function schedule() {
      if (!frame && active()) frame = window.requestAnimationFrame(draw)
    }

    function draw(timestamp: number) {
      frame = 0
      if (!active()) return
      const { index, next, blend, depth } = currentMood()
      const nowScroll = window.scrollY
      const elapsed = frameTime ? timestamp - frameTime : 16.7
      const delta = (nowScroll - lastScroll) / Math.max(7, elapsed)
      const advancing = Math.abs(delta) > 0.025 || Math.abs(depth - lastProgress) > 0.0005
      frameTime = timestamp
      lastScroll = nowScroll
      lastProgress = depth
      velocity += (delta - velocity) * response.velocityDamping

      if (!graphics) {
        showFallback(index, next, blend)
        // Leave a short tail for any easing in the native depth scene.
        if (progress && (advancing || Math.abs(velocity) > 0.008)) schedule()
        return
      }

      const interval = advancing ? response.renderInterval : response.idleInterval
      if (timestamp - renderTime >= interval - 2) {
        renderTime = timestamp
        // The upstream fades out the velocity lift at the center of a mood dissolve.
        const center = Math.min(1, Math.max(0, (Math.abs(blend - 0.5) * 2 - 0.35) / 0.65))
        const stability = center * center * (3 - 2 * center)
        graphics.render(timestamp, palette.current[index], palette.current[next], blend, depth, Math.min(1, Math.abs(velocity) / response.velocityMax) * stability)
      }
      if (advancing) {
        // Sustained slow compositing on an active scroll gets one resolution reduction.
        // A second slow sample keeps the same palette with CSS for the rest of the visit.
        slowFrames += elapsed > 36 ? 1 : 0
        sampleCount += 1
        if (sampleCount >= 48) {
          if (slowFrames >= 18) {
            if (slowOnce) {
              unavailable = true
              fallback('frame-budget')
              schedule()
              return
            }
            slowOnce = true
            graphics.simplify()
            setMode('webgl', 'low-resolution')
          }
          sampleCount = 0
          slowFrames = 0
        }
      }
      schedule()
    }

    function startRenderer() {
      idle = 0
      if (busy || graphics || unavailable || !active()) return
      const request = epoch
      busy = true
      void import('../motion/atmosphere/renderer').then(({ createAtmosphereRenderer }) => {
        if (request !== epoch || !active()) return
        graphics = createAtmosphereRenderer(host!, () => {
          unavailable = true
          fallback('context-lost')
          schedule()
        })
        if (!graphics) {
          unavailable = true
          setMode('css', 'no-accelerated-webgl')
          return
        }
        const { index, next, blend, depth } = currentMood()
        graphics.render(performance.now(), palette.current[index], palette.current[next], blend, depth, 0)
        setMode('webgl')
        schedule()
      }).catch(() => {
        if (request !== epoch) return
        unavailable = true
        fallback('renderer-error')
      }).finally(() => {
        if (request !== epoch) return
        busy = false
        if (!graphics && !unavailable && active()) syncMode()
      })
    }

    function stopIdle() {
      if (!idle) return
      if ('cancelIdleCallback' in window) window.cancelIdleCallback(idle)
      else clearTimeout(idle)
      idle = 0
    }

    function syncMode() {
      const weak = device.connection?.saveData || (device.hardwareConcurrency || 4) <= 2 || (device.deviceMemory ?? 8) <= 2
      const reason = nativeMotion.matches ? 'reduced-motion' : !desktop.matches ? 'compact' : weak ? 'low-power' : undefined
      if (reason) {
        if (idle || busy || graphics) {
          stopIdle()
          epoch += 1
          busy = false
        }
        fallback(reason)
      } else if (!document.documentElement.dataset.filmOpening && !idle && !graphics && !unavailable && !busy && active()) {
        idle = 'requestIdleCallback' in window
          ? window.requestIdleCallback(startRenderer, { timeout: 850 })
          : setTimeout(startRenderer, 300)
      }
      schedule()
    }

    function visibilityChanged() {
      if (!active()) {
        stopIdle()
        window.cancelAnimationFrame(frame)
        frame = 0
        frameTime = 0
        velocity = 0
        return
      }
      if (graphics) graphics.resize()
      syncMode()
    }

    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      visibilityChanged()
    }) : undefined
    const resize = 'ResizeObserver' in window ? new ResizeObserver(() => { graphics?.resize(); schedule() }) : undefined
    const opening = document.documentElement.dataset.filmOpening ? new MutationObserver(syncMode) : undefined
    observer?.observe(element)
    resize?.observe(host)
    opening?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-film-opening'] })
    nativeMotion.addEventListener('change', syncMode)
    desktop.addEventListener('change', syncMode)
    device.connection?.addEventListener('change', syncMode)
    document.addEventListener('visibilitychange', visibilityChanged)
    window.addEventListener('scroll', schedule, { passive: true })
    refresh.current = () => {
      surfaces = Array.from(element.querySelectorAll<HTMLElement>('[data-air-palette]'))
      lastPaint = [-1,-1,-1]
      const {index,next,blend,depth} = currentMood()
      showFallback(index,next,blend)
      if (graphics) {
        graphics.render(performance.now(),palette.current[index],palette.current[next],blend,depth,
          Math.min(1,Math.abs(velocity)/response.velocityMax))
      }
    }
    syncMode()

    return () => {
      refresh.current = undefined
      epoch += 1
      stopIdle()
      window.cancelAnimationFrame(frame)
      releaseRenderer()
      observer?.disconnect()
      resize?.disconnect()
      opening?.disconnect()
      nativeMotion.removeEventListener('change', syncMode)
      desktop.removeEventListener('change', syncMode)
      device.connection?.removeEventListener('change', syncMode)
      document.removeEventListener('visibilitychange', visibilityChanged)
      window.removeEventListener('scroll', schedule)
      showFallback(0, 0, 0)
      setMode('css')
    }
  }, [progress])

  return <div className={`depth-atmosphere ${className}`} ref={root} aria-hidden="true" data-atmosphere="css">
    <div className="depth-atmosphere-palettes">
      {colors.map((color, index) => <div key={index} data-air-palette style={atmosphereStyle(color)}/>)}
    </div>
    <div className="depth-atmosphere-gpu" ref={gpu}/>
  </div>
}
