import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { ArrowDown, ArrowUpRight, ChevronLeft, ChevronRight, ChevronUp, Expand } from 'lucide-react'
import { Link } from 'react-router-dom'
import { readableInk } from '../../supabase/functions/_shared/presentation'
import { albums, children, chapters, homePhotos, homeStyle, siteAppearance, pageSettings, photographerName, photos, type Photo } from '../data'
import { Atmosphere } from '../components/Atmosphere'
import { openPhotoViewer, PhotoViewer, useRestorePhotoViewer } from '../components/PhotoGallery'
import { blendHomeEnvironment, buildJourney, defaultHomeEnvironment, type Beat } from '../motion/journey'
import { moodBlend } from '../motion/atmosphere/mood'
import type { CurationDevice, LayerKey } from '../data/chapters'
import { layerStyle, textProps, useCurationDevice, imageCaption } from '../motion/curationPresentation'
import { lensProfiles, optics, smooth } from '../motion/spatialField'
import { useCinematicOpening } from '../motion/useCinematicOpening'
import { useScrollScene } from '../motion/useScrollScene'
import './home.css'

const coverSize = '(max-width: 850px) 94vw, 52vw'
const streamScale = .685

function photoCredit(photo: Photo) {
  if (photo.homeOnly) return '首页展览素材'
  return photo.exhibitionAsset ? '合成展览素材' : photographerName(photo) + ' 摄'
}

function exhibitCaption(photo: Photo, caption?: string) {
  return imageCaption(caption, photo.homeOnly ? '' : photo.title)
}

function AtmospherePhoto({ photo, className }: { photo: Photo; className: string }) {
  return photo.focusSrc && <img className={className} src={photo.focusSrc} alt="" aria-hidden="true" width={photo.width} height={photo.height}/>
}

function backgroundLayerStyle(step:Beat,device:CurationDevice):CSSProperties {
  const layer = layerStyle(step.config,'background',device)
  return {
    '--backdrop-visibility':step.background ? undefined : layer.hidden ? 0 : layer.opacity,
    '--backdrop-filter':!step.background && layer.blur ? `blur(${layer.blur*10}px)` : undefined,
    '--backdrop-transform':!step.background && Object.keys(layer).length
      ? `translate(${layer.x ?? 0}vw,${layer.y ?? 0}vh) rotate(${layer.rotation ?? 0}deg) scale(${(layer.scale ?? 1)*(layer.zoom ?? 1)*(1+.2*(layer.depth ?? 0))})` : undefined,
    '--backdrop-origin':!step.background && (layer.focusX !== undefined || layer.focusY !== undefined) ? `${layer.focusX ?? 50}% ${layer.focusY ?? 50}%` : undefined,
  } as CSSProperties
}

function applyAirStyle(scope:HTMLElement, steps:readonly Beat[], position:number) {
  const {index,next,blend} = moodBlend(position,steps.length)
  const openingGlow = 1-smooth(0,.86,position*(steps.length-1))
  const environment = blendHomeEnvironment(steps[index].environment ?? {},steps[next].environment ?? {},blend,openingGlow)
  const from = steps[index].mood.background
  const to = steps[next].mood.background
  const surface = '#' + [1, 3, 5].map(offset => {
    const start = parseInt(from.slice(offset, offset + 2), 16)
    const end = parseInt(to.slice(offset, offset + 2), 16)
    return Math.min(255, Math.round((start + (end - start) * blend) * environment.brightness)).toString(16).padStart(2, '0')
  }).join('')
  const masthead = scope.ownerDocument.getElementById('site-masthead')
  const ink = readableInk(surface, siteAppearance.navInk ?? '#fffaf0')
  if (masthead?.style.getPropertyValue('--scene-nav-ink') !== ink) masthead?.style.setProperty('--scene-nav-ink', ink)
  const properties = {
    '--curation-warmth':environment.warmth.toFixed(3),
    '--curation-grain':(environment.grain*.18).toFixed(4),
    '--curation-brightness':environment.brightness.toFixed(3),
    '--curation-air-blur':(environment.blur*10).toFixed(2)+'px',
    '--curation-intensity':environment.intensity.toFixed(3),
  }
  for (const [key,value] of Object.entries(properties)) {
    if (scope.style.getPropertyValue(key) !== value) scope.style.setProperty(key,value)
  }
}

function staticAirStyle(step: Beat, isOpening: boolean): CSSProperties {
  const environment = { ...defaultHomeEnvironment, warmth: isOpening ? 1 : 0, ...step.environment }
  const defaultInk = '#fff7e9'
  const ink = readableInk(step.mood.background, siteAppearance.ink ?? defaultInk)
  return {
    '--stop-color': step.mood.background, '--stop-light': step.mood.blob1, '--stop-cool': step.mood.blob2,
    '--stop-ink': step.authoredStyle && ink !== defaultInk ? ink : undefined,
    '--curation-warmth': environment.warmth,
    '--curation-grain': environment.grain * .18,
    '--curation-brightness': environment.brightness,
    '--curation-air-blur': environment.blur * 10 + 'px',
    '--curation-intensity': environment.intensity,
  } as CSSProperties
}

function staticFraming(step:Beat,device:CurationDevice):CSSProperties | undefined {
  const style = layerStyle(step.config,'main',device)
  if (!Object.keys(style).length) return
  return {
    opacity:style.opacity,
    '--static-zoom':style.zoom,
    '--static-focus':`${style.focusX ?? 50}% ${style.focusY ?? 50}%`,
    // The sequential reading view keeps a stable, uncropped scroll column.
    width:style.scale === undefined ? undefined : `min(100%,${89*style.scale}vw, 1040px)`,
  } as CSSProperties
}

function DepthActions({ step, device, cinematic = false }: { step: Beat; device:CurationDevice; cinematic?: boolean }) {
  const companion = step.id === 'opening' ? { href: '/updates', label: '最近更新' }
    : step.href.startsWith('/albums/') ? { href: '/albums', label: '全部时光相册' }
    : step.href.startsWith('/growth/') ? { href: '/growth', label: '全部成长小册' }
    : undefined
  return <div className="depth-actions" {...textProps(step.config,step.id,'action',device)}>
    {cinematic && step.id === 'opening' && !step.customAction ?
      <a className="depth-action reel-descend" href="#perspectives"><span>沿着光走<ArrowDown size={16} aria-hidden="true"/></span></a> :
      <Link className={cinematic && step.id === 'opening' ? 'depth-action reel-descend' : 'depth-action'} to={step.href}>{step.action}<ArrowUpRight size={16} aria-hidden="true"/></Link>}
    {companion && <Link className="depth-action depth-action-secondary reel-tools" to={companion.href}>
      {companion.label}<ArrowUpRight size={14} aria-hidden="true"/>
    </Link>}
  </div>
}

function ChapterNavigation({ beats, active, progressBar }: { beats: readonly Beat[]; active: number; progressBar: RefObject<HTMLSpanElement | null> }) {
  const [expanded, setExpanded] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const previous = beats[active - 1]
  const next = beats[active + 1]
  return <nav className="depth-controls reel-program" aria-label="记忆空间章节" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false)
  }} onKeyDown={event => {
    if (event.key !== 'Escape' || !expanded) return
    setExpanded(false)
    trigger.current?.focus()
  }}>
    <span className="depth-track" aria-hidden="true"><span ref={progressBar}/></span>
    <div className="depth-chapter-shortcuts">
      {previous ? <a href={'#' + previous.id} aria-label={'上一章：' + previous.label} onClick={() => setExpanded(false)}>
        <ChevronLeft size={19} aria-hidden="true"/>
      </a> : <span aria-hidden="true"/>}
      <button type="button" ref={trigger} aria-expanded={expanded} aria-controls="depth-chapter-links" onClick={() => setExpanded(value => !value)}>
        章节 <strong>{beats[active].label}</strong><ChevronUp size={17} aria-hidden="true"/>
      </button>
      {next ? <a href={'#' + next.id} aria-label={'下一章：' + next.label} onClick={() => setExpanded(false)}>
        <ChevronRight size={19} aria-hidden="true"/>
      </a> : <span aria-hidden="true"/>}
    </div>
    <div className="depth-chapter-links" id="depth-chapter-links" data-expanded={expanded}>
      {beats.map((step, i) => <a href={'#' + step.id} className="depth-stop-link" key={step.id}
        aria-current={active === i ? 'location' : undefined} onClick={() => setExpanded(false)}>{step.label}</a>)}
    </div>
  </nav>
}

export function HomePage() {
  // Unrelated archive updates must not reset the running camera or its scroll position.
  const previous = useRef<{signature:string; beats:readonly Beat[]} | undefined>(undefined)
  const beats = useMemo(() => {
    const value = buildJourney()
    const signature = JSON.stringify(value)
    if (previous.current?.signature === signature) return previous.current.beats
    previous.current = {signature,beats:value}
    return value
  }, [photos, homePhotos, albums, children, chapters, pageSettings, homeStyle, siteAppearance.background])
  if (!beats.length) return <section className="page-wrap missing"><h1>童年有光</h1><p>影展作品将陆续开放。</p><Link to="/updates">查看最近更新</Link></section>
  return <HomeJourney beats={beats}/>
}

function HomeJourney({ beats }: { beats: readonly Beat[] }) {
  const device = useCurationDevice()
  const {speed=1, follow=1, distance=1, blur=1} = siteAppearance.motion ?? {}
  const motion = useMemo(()=>({speed,follow,distance,blur}),[speed,follow,distance,blur])
  const works = useMemo(() => [...new Map(beats.flatMap(beat => {
      const slots = [[beat.image,'main'],[beat.echo,'echo'],[beat.foreground,'foreground']] as const
      return slots.flatMap(([photo,key]) => {
        const layout = layerStyle(beat.config,key,device)
        return photo && !layout.hidden && layout.opacity !== 0 ? [[photo.id,photo] as const] : []
      })
    })).values()], [beats,device])
  // Pose/typography edits must not restart the shared GPU atmosphere.
  const palette = beats.map(({mood,environment}) => [mood.background,mood.blob1,mood.blob2,environment?.intensity].join(',')).join('|')
  const moods = useMemo(() => beats.map(beat => ({...beat.mood,intensity:beat.environment?.intensity})), [palette])
  // The motion effects reuse their current camera on style-only edits.
  const poseKey = JSON.stringify(beats, (key,value) =>
    ['mood','environment','authoredStyle','useOwnStyle'].includes(key) ? undefined : value)
  const cameraBeats = useMemo(() => beats, [poseKey])
  const currentLooks = useRef(beats)
  currentLooks.current = beats
  const first = beats[0]
  const separateForeground = first.foreground && (first.foreground.id !== beats[1].image.id || first.foregroundCaption || first.config?.layers?.foreground || beats[1].config?.layers?.main) ? first.foreground : undefined
  const journey = useRef<HTMLElement>(null)
  const progress = useRef(0)
  const heading = useRef<HTMLDivElement>(null)
  const progressBar = useRef<HTMLSpanElement>(null)
  const [active, setActive] = useState(0)
  const [viewing, setViewing] = useState<string | null>(null)
  const [failedSource,setFailedSource] = useState('')
  const firstBroken = failedSource === first.image.src
  useRestorePhotoViewer('home-exhibit', id => {
    if (works.some(photo => photo.id === id)) setViewing(id)
  })
  useCinematicOpening(journey)
  const beat = beats[active]
  useLayoutEffect(() => {
    if (journey.current) applyAirStyle(journey.current,beats,progress.current)
  }, [beats, siteAppearance.navInk])
  // Constrain manual offsets against the actual line breaks, safe header and chapter navigation.
  useLayoutEffect(() => {
    const block = heading.current
    if (!block) return
    function keepTextInView() {
      const bounds = block!.closest('.depth-stage')?.getBoundingClientRect()
      if (!bounds?.width) return
      const top = Math.max(bounds.top+8,document.querySelector('.masthead')?.getBoundingClientRect().bottom ?? 0)
      const bottom = Math.min(bounds.bottom-8,journey.current?.querySelector('.depth-controls')?.getBoundingClientRect().top ?? bounds.bottom)
      const elements = block!.querySelectorAll<HTMLElement>('[data-curation-text]')
      for (const el of elements) {
        const key = el.dataset.curationText as 'title'|'line'|'subtitle'|'action'
        const style = beat.config?.typography?.[key]?.[device]
        if (!style?.x && !style?.y) continue
        el.style.setProperty('--safe-dx','0px')
        el.style.setProperty('--safe-dy','0px')
        const box = el.getBoundingClientRect()
        const vx = Math.max(bounds.left + 8 - box.left, Math.min(bounds.right - 8 - box.right,(style.x ?? 0) * bounds.width / 100))
        const vy = Math.max(top - box.top, Math.min(bottom - box.bottom,(style.y ?? 0) * bounds.height / 100))
        el.style.setProperty('--safe-dx',vx + 'px')
        el.style.setProperty('--safe-dy',vy + 'px')
      }
    }
    const observer = new ResizeObserver(keepTextInView)
    observer.observe(block)
    keepTextInView()
    return () => observer.disconnect()
  }, [beat, device])

  useScrollScene(journey, (scope, { gsap, compact }) => {
    const view = scope.querySelector<HTMLElement>('.depth-stage')
    const world = scope.querySelector<HTMLElement>('.depth-world')
    const air = scope.querySelector<HTMLElement>('.depth-air-entrance')
    if (!view || !world) return
    const settings = compact ? lensProfiles.compact : lensProfiles.full
    const plates = [...scope.querySelectorAll<HTMLElement>('.depth-print')].map(node => {
      const index = Number(node.dataset.plane)
      const lead = node.dataset.slot !== '1'
      const source = node.dataset.slot === '2' ? first.foreground! : lead ? beats[index].image : beats[index].echo
      const owner = node.dataset.slot === '2' ? first : beats[index]
      const slot: LayerKey = node.dataset.slot === '2' ? 'foreground' : lead ? 'main' : 'echo'
      const layout = layerStyle(owner.config,slot,device)
      return { node, lead, index, source, layout, plateWidth: 0, soft: node.querySelector<HTMLElement>('.depth-focus') }
    })
    const backgrounds = [...scope.querySelectorAll<HTMLElement>('[data-background-plane]')]
    const clock = { depth: 0 }
    let activeBeat = -1
    let width = 0, height = 0, perspective = 0
    let stacked = false, coverLift = 0, coverTop = 0, coverLeft = 0, size = 0
    const camera = { x: 0 }

    function place() {
      if (!view || !world || !width) return
      const frozen = beats.findIndex(row => row.id === document.documentElement.dataset.studioChapter)
      const time = frozen >= 0 ? frozen : clock.depth
      const opening = 1 - smooth(0, .86, time)
      air?.style.setProperty('--opening-light', opening.toFixed(3))
      progress.current = time / (beats.length - 1)
      applyAirStyle(scope,currentLooks.current,progress.current)
      scope.dataset.camera = time.toFixed(2)
      const next = Math.min(beats.length - 1, Math.max(0, Math.floor(time + .44)))
      if (next !== activeBeat) {
        activeBeat = next
        setActive(next)
      }

      for (const image of backgrounds) {
        const i = Number(image.dataset.backgroundPlane)
        const layout = layerStyle(beats[i].config,'background',device)
        const delta = Math.abs(time-i)
        image.style.opacity = String(layout.hidden ? 0 : (layout.opacity ?? 1) * (1-smooth(.12,.86,delta)))
      }
      const outward = Math.abs(time - next)
      // Dim the outgoing line a little; the new descriptor never shares the same visual plane.
      heading.current?.style.setProperty('--read-light', (1 - smooth(.30, .50, outward) * .30).toFixed(2))
      if (progressBar.current) progressBar.current.style.transform = `scaleX(${progress.current})`
      for (const {node, lead, index, source, soft, plateWidth,layout} of plates) {
        const [ax, ay] = lead ? beats[index].print : beats[index].echoAt
        const ratio = source.width / source.height
        const planeSize = lead ? beats[index].scale ?? 1 : settings.ghost
        const point = optics(index + (lead ? 0 : .46), time, perspective, ratio, size * planeSize, settings)
        const behindOpening = index > 1 || (index === 1 && !lead)
        const isForeground = node.dataset.slot === '2'
        const exposure = index === 1 && lead && separateForeground ? (isForeground ? opening : 1 - opening) : 1
        const opacity = (layout.hidden ? 0 : layout.opacity ?? 1) * exposure * point.shown * (lead ? 1 : .65) * (behindOpening ? 1 - opening : 1)
        let x = (stacked ? (lead ? ax * .04 : ax * .76) : ax) * width + (frozen >= 0 ? 0 : camera.x)
        let y = (stacked ? (lead ? ay * .42 - .065 : ay * .85) : ay) * height
        const zoom = perspective / Math.max(point.distance, 1)
        let angle = (lead ? .7 : 3.4) * (ax < 0 ? 1 : -1)
        let scale = 1
        // The boots become the next lead. Ease the opening offsets away in
        // camera space so a reverse scroll reveals the same two prints.
        const boots = index === 1 && lead && (!separateForeground || isForeground)
        const curtain = index === 0 && !lead
        if (opening && !index && lead) {
          y += coverLift * opening
          angle *= 1 - opening
        }
        if (opening && (boots || curtain)) {
          if (curtain) angle += 2.35 * opening
          if (stacked) {
            // Tuck both prints above the wide cover, clear of the masthead.
            const reveal = Math.min(width * (boots ? .19 : .11), Math.max(0, coverTop - 82))
            scale -= (boots ? .31 : .06) * opening
            x += ((boots ? -.245 : .22) * width / zoom - x) * opening
            y += ((coverTop - reveal - height / 2) / zoom + plateWidth * scale / ratio / 2 - y) * opening
            // The frame is centered at the print's top left.
            x -= plateWidth * (1 - scale) / 2
            y -= plateWidth / ratio * (1 - scale) / 2
          } else if (boots) {
            // The unscaled print pivots around its right edge. Leave 24% behind the cover.
            const bootsX = coverLeft * (1 + settings.stride) - plateWidth * (.5 - streamScale * .24)
            scale -= (1 - streamScale) * opening
            x += (bootsX - ax * width) * opening
            y += .075 * height * opening
          } else {
            scale -= .045 * opening
            x -= .012 * width * opening
            y += (height < 500 ? .005 : .037) * height * opening
          }
        }
        // The camera owns its transform. Curator offsets enter the same projection exactly once.
        const q = point.z + perspective * ((layout.depth ?? 0) * .45 + (layout.z ?? 0) * .035)
        const projected = perspective / Math.max(1,perspective-q)
        scale *= layout.scale ?? 1
        x += width * (layout.x ?? 0) / (100 * projected)
        y += height * (layout.y ?? 0) / (100 * projected)
        if (layout.x || layout.y || layout.depth || layout.z || layout.scale) {
          // Guard edited compositions at their focal stop, while retaining the natural exit trajectory.
          const distanceFromStop = Math.abs((isForeground ? 0 : index) - time)
          const settled = 1 - smooth(.04,.64,distanceFromStop)
          const safeX = Math.max(-width*.44,Math.min(width*.44,x*projected)) / projected
          const safeY = Math.max(-height*.38,Math.min(height*.32,y*projected)) / projected
          x += (safeX-x)*settled
          y += (safeY-y)*settled
        }
        // Edge echoes leave the draw list as soon as their entire projected print
        // is outside the frame. Include a gutter for the small perspective turn.
        const onScreen = Math.abs(x * projected) < width * .55 + plateWidth * projected * scale * .55 &&
          Math.abs(y * projected) < height * .58 + plateWidth / ratio * projected * scale * .54
        if (point.distance <= perspective * .16 || opacity < .022 || !onScreen) {
          if (node.dataset.exposure !== 'off') node.dataset.exposure = 'off'
          continue
        }
        if (node.dataset.exposure !== 'on') node.dataset.exposure = 'on'
        node.style.opacity = opacity.toFixed(3)
        node.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${q.toFixed(1)}px) rotateY(${angle.toFixed(3)}deg) rotateZ(${layout.rotation ?? 0}deg) scale(${scale.toFixed(4)})`
        if (soft) soft.style.opacity = Math.min(1,(layout.blur ?? 0) + point.defocus * (lead ? .97 : .88) * (motion?.blur ?? 1)).toFixed(3)
      }
    }

    function measure() {
      if (!view || !world) return
      width = view.clientWidth
      height = view.clientHeight
      perspective = Math.max(350, height * settings.perspective)
      world.style.perspective = perspective + 'px'
      stacked = width <= 850 && height >= width
      const short = !stacked && height < 500
      size = Math.min(height * (short ? .53 : settings.side), width * (stacked ? .74 : .47))
      const captionLimit = (heading.current?.offsetTop ?? height) - 42
      for (const plate of plates) {
        const {node, lead, index, source} = plate
        const planeSize = lead ? beats[index].scale ?? 1 : settings.ghost
        const hint = optics(index, index, perspective, source.width / source.height, size * planeSize, settings)
        plate.plateWidth = Math.min(hint.width, width * (stacked ? .91 : .63))
        if (!index && lead) {
          const coverLimit = stacked ? Math.max(height * .28, captionLimit - 138) * source.width / source.height : width * .59
          // A vertical replacement must leave room above and below for the masthead and chapter controls.
          const portraitLimit = !stacked && source.height > source.width ? height * .73 * source.width / source.height : Infinity
          plate.plateWidth = Math.min(plate.plateWidth, coverLimit, portraitLimit)
        }
        if (!source.exhibitionAsset) {
          // For real replacements, reserve the title/controls below and masthead above.
          const hLimit = stacked && lead ? Math.max(height*.22,captionLimit-height*.14) : height * (lead ? .67 : .54)
          plate.plateWidth = Math.min(plate.plateWidth, hLimit * source.width/source.height)
        }
        node.style.width = plate.plateWidth.toFixed(2) + 'px'
      }
      // Reserve a line for the caption even when the introduction wraps.
      const coverHeight = plates[0].plateWidth * first.image.height / first.image.width
      const coverCenter = height * (.435 + first.print[1] * .42)
      coverLift = stacked ? Math.min(0, captionLimit - coverCenter - coverHeight / 2) : 0
      coverTop = coverCenter + coverLift - coverHeight / 2
      coverLeft = width * first.print[0] - plates[0].plateWidth / 2
      scope.style.setProperty('--depth-stride', height * settings.sceneLength * (motion?.distance ?? 1) + 'px')
      place()
    }
    measure()
    const lastBeat = beats.length - 1
    const controller = gsap.fromTo(clock, { depth: 0 }, { depth: lastBeat, ease: 'none', onUpdate: place,
      scrollTrigger: {
        trigger: scope, start: 'top top', end: 'bottom bottom', scrub: settings.stiffness / (motion?.speed ?? 1),
        invalidateOnRefresh: true, onRefreshInit: measure,
        // ScrollTrigger may jump to a fragment during refresh without notifying the tween.
        onRefresh: trigger => {
          clock.depth = trigger.progress * lastBeat
          place()
        },
      },
    })
    const pan = gsap.quickTo(camera, 'x', { duration: .40, ease: 'power2.out', onUpdate: place })
    const pointer = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || compact || document.documentElement.dataset.studioChapter) return
      pan((event.clientX - width / 2) * -settings.follow * (motion?.follow ?? 1))
    }
    const center = () => pan(0)
    window.addEventListener('studio:position', place)
    view.addEventListener('pointermove', pointer, { passive: true })
    view.addEventListener('pointerleave', center)
    return () => {
      window.removeEventListener('studio:position',place)
      view.removeEventListener('pointermove', pointer)
      view.removeEventListener('pointerleave', center)
      controller.kill()
      pan.tween.kill()
      progress.current = 0
      delete scope.dataset.camera
      air?.style.removeProperty('--opening-light')
      scope.style.removeProperty('--depth-stride')
      heading.current?.style.removeProperty('--read-light')
      for (const {node, soft} of plates) {
        delete node.dataset.exposure
        node.removeAttribute('style')
        soft?.style.removeProperty('opacity')
      }
    }
  }, [cameraBeats,device,motion])

  return <section className="depth-journey" ref={journey} aria-label="童年记忆空间" data-active-beat={beat.id} data-composition={beat.composition}
    style={{...backgroundLayerStyle(beat,device),'--home-base':first.authoredStyle ? first.mood.background : undefined} as CSSProperties}>
    <h1 className="sr-only">童年有光</h1>
    <div className="depth-stage">
      <div className="depth-air-entrance" data-curation-chapter={beat.id} data-curation-layer="background"><Atmosphere mood={moods[0]} moods={moods} progress={progress} className="journey-atmosphere"/>
        {beats.map((step,index) => {
          const bg = step.background
          if (!bg) return null
          const layer = layerStyle(step.config,'background',device)
          return <img key={step.id} className="curation-air-photo" data-background-plane={index} alt="" aria-hidden="true" src={bg.ambientSrc || bg.focusSrc || bg.thumbSrc || bg.src}
            style={{opacity:index === active && !layer.hidden ? layer.opacity ?? 1 : 0,objectPosition:`${layer.focusX ?? 50}% ${layer.focusY ?? 50}%`,
              transform:`translate(${layer.x ?? 0}vw,${layer.y ?? 0}vh) rotate(${layer.rotation ?? 0}deg) scale(${(layer.scale ?? 1)*(layer.zoom ?? 1)*(1+.2*(layer.depth ?? 0))})`,
              zIndex:layer.z,filter:`blur(${(layer.blur ?? 0)*10}px)`}}/>
        })}
      </div>
      <div className="depth-world">
        {beats.flatMap((step, index) => [step.image, step.echo, ...(!index && separateForeground ? [separateForeground] : [])].map((photo, slot) => {
          const shared = !separateForeground && active === 0 && index === 1 && slot === 0
          const key:LayerKey = slot === 2 || shared ? 'foreground' : slot === 1 ? 'echo' : 'main'
          const owner = shared ? first : step
          const layout = layerStyle(owner.config,key,device)
          const shown = slot === 0 && index === active && !layout.hidden && layout.opacity !== 0
          const beginning = !index && !slot
          const props = { '--image-aspect': photo.width / photo.height } as CSSProperties
          const sideCaption = slot === 1 && step.echoCaption || slot === 2 && step.foregroundCaption
          return <div key={step.id + '-' + slot} className={'depth-print' + (beginning ? ' depth-first' : '') + (slot === 1 ? ' depth-echo' : '')}
            data-side-caption={Boolean(sideCaption && index === active) || undefined} data-plane={slot === 2 ? 1 : index} data-slot={slot} data-active-print={shown} data-first={beginning || undefined}>
            <figure className="depth-frame" style={props} data-curation-chapter={owner.id} data-curation-layer={key}>
              <button type="button" tabIndex={shown ? 0 : -1} aria-hidden={!shown} aria-label={'放大查看《' + photo.title + '》'}
                onClick={event => openPhotoViewer(event.currentTarget, () => setViewing(photo.id))}>
                <span className="curation-crop"><span className="curation-focal" style={{transform:layout.zoom && layout.zoom !== 1 ? `scale(${layout.zoom})` : undefined,
                  transformOrigin:`${layout.focusX ?? 50}% ${layout.focusY ?? 50}%`}}>
                <span className={beginning ? 'intro-lens current-projection' : 'depth-image-layers'}>
                  {beginning && !firstBroken && photo.ambientSrc && <img className="intro-glow" src={photo.ambientSrc} alt="" aria-hidden="true"/>}
                  <img className={beginning ? 'projection-image' : 'depth-original'} src={photo.src} srcSet={photo.srcSet}
                    width={photo.width} height={photo.height} sizes={coverSize} loading={beginning ? 'eager' : 'lazy'}
                    fetchPriority={beginning ? 'high' : 'auto'} data-photo-transition={photo.id}
                    alt={photo.alt} data-cover-photo={shown || undefined} data-failed={beginning && firstBroken || undefined}
                    onError={beginning ? () => setFailedSource(photo.src) : undefined}/>
                  <AtmospherePhoto photo={photo} className={beginning ? 'intro-soft-focus' : 'depth-focus'}/>
                  {beginning && <AtmospherePhoto photo={photo} className="depth-focus"/>}
                </span>
                </span></span><span className="depth-open" aria-hidden="true"><Expand size={17}/></span>
              </button>
              <figcaption {...textProps(owner.config,owner.id,'caption',device)}><span>{exhibitCaption(photo,slot === 0 ? step.caption : slot === 1 ? step.echoCaption : step.foregroundCaption)}</span>
                <span>{photoCredit(photo)}</span></figcaption>
            </figure>
          </div>
        }))}
      </div>
      <div className="depth-copy" ref={heading}>
        <div className="depth-copy-inner" key={beat.id}>
          <p className="reel-date depth-label" {...textProps(beat.config,beat.id,'subtitle',device)}>{beat.config?.subtitle ?? (beat.id === 'opening' ? '摄影与成长' : beat.label)}{beat.image.takenAt && beat.id === 'memories' && <time dateTime={beat.image.takenAt}> · {beat.image.takenAt.replaceAll('-', '.')}</time>}</p>
          <h2 className="reel-name" data-long={beat.title.length > 14 || undefined} {...textProps(beat.config,beat.id,'title',device)}>{beat.title}</h2>
          <p className="reel-byline depth-story" data-long={beat.line.length > 62 || undefined} {...textProps(beat.config,beat.id,'line',device)}>{beat.line}</p>
          <DepthActions step={beat} device={device} cinematic/>
        </div>
      </div>
      <ChapterNavigation beats={beats} active={active} progressBar={progressBar}/>
    </div>
    <div className="depth-path">
      {beats.map((step, index) => <section className="depth-stop" key={step.id} id={step.id} tabIndex={-1}
        aria-label={step.label} data-authored-style={step.authoredStyle || undefined}
        style={staticAirStyle(step,index === 0)}>
        <article>
          <header><p {...textProps(step.config,step.id,'subtitle',device)}>{step.config?.subtitle ?? (index === 0 ? '摄影与成长' : step.label)}</p><h2 {...textProps(step.config,step.id,'title',device)}>{step.title}</h2></header>
          <figure hidden={layerStyle(step.config,'main',device).hidden || layerStyle(step.config,'main',device).opacity === 0} style={staticFraming(step,device)} data-curation-chapter={step.id} data-curation-layer="main"><button type="button" aria-label={'放大查看《' + step.image.title + '》'}
            onClick={event => openPhotoViewer(event.currentTarget, () => setViewing(step.image.id))}>
            <img src={step.image.src} srcSet={step.image.srcSet} sizes={coverSize} width={step.image.width}
              height={step.image.height} alt={step.image.alt} loading={index ? 'lazy' : 'eager'} data-photo-transition={step.image.id}/>
          </button><figcaption {...textProps(step.config,step.id,'caption',device)}>{[exhibitCaption(step.image,step.caption),photoCredit(step.image)].filter(Boolean).join(' · ')}</figcaption></figure>
          <p {...textProps(step.config,step.id,'line',device)}>{step.line}</p>
          <DepthActions step={step} device={device}/>
          {index === 0 && <nav className="depth-static-chapters" aria-label="记忆空间章节">
            {beats.slice(1).map(chapter => <a href={'#' + chapter.id} key={chapter.id}>{chapter.label}</a>)}
          </nav>}
        </article>
      </section>)}
    </div>
    {viewing && works.some(photo => photo.id === viewing) &&
      <PhotoViewer photos={works} initialId={viewing} historyScope="home-exhibit" onClose={() => setViewing(null)}/>}
  </section>
}
