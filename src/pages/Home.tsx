import { useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { ArrowDown, ArrowUpRight, ChevronLeft, ChevronRight, ChevronUp, Expand } from 'lucide-react'
import { Link } from 'react-router-dom'
import { albums, children, chapters, photographerName, photos, type Photo } from '../data'
import { Atmosphere } from '../components/Atmosphere'
import { openPhotoViewer, PhotoViewer, useRestorePhotoViewer } from '../components/PhotoGallery'
import { buildJourney, type Beat } from '../motion/journey'
import { lensProfiles, optics, smooth } from '../motion/spatialField'
import { useCinematicOpening } from '../motion/useCinematicOpening'
import { useScrollScene } from '../motion/useScrollScene'
import './home.css'

const coverSize = '(max-width: 850px) 94vw, 52vw'
const streamScale = .685

function AtmospherePhoto({ photo, className }: { photo: Photo; className: string }) {
  return photo.focusSrc && <img className={className} src={photo.focusSrc} alt="" aria-hidden="true" width={photo.width} height={photo.height}/>
}

function DepthActions({ step, cinematic = false }: { step: Beat; cinematic?: boolean }) {
  const companion = step.id === 'opening' ? { href: '/updates', label: '最近更新' }
    : step.href.startsWith('/albums/') ? { href: '/albums', label: '全部时光相册' }
    : step.href.startsWith('/growth/') ? { href: '/growth', label: '全部成长小册' }
    : undefined
  return <div className="depth-actions">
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
  const beats = useMemo(buildJourney, [photos, albums, children, chapters])
  if (!beats.length) return <section className="page-wrap missing"><h1>童年有光</h1><p>影展作品将陆续开放。</p><Link to="/updates">查看最近更新</Link></section>
  return <HomeJourney beats={beats}/>
}

function HomeJourney({ beats }: { beats: readonly Beat[] }) {
  const { works, moods } = useMemo(() => ({
    works: [...new Map(beats.flatMap(beat => [beat.image, beat.echo]).map(photo => [photo.id, photo])).values()],
    moods: beats.map(beat => beat.mood),
  }), [beats])
  const first = beats[0]
  const separateForeground = first.foreground && (first.foreground.id !== beats[1].image.id || first.foregroundCaption) ? first.foreground : undefined
  const journey = useRef<HTMLElement>(null)
  const progress = useRef(0)
  const heading = useRef<HTMLDivElement>(null)
  const progressBar = useRef<HTMLSpanElement>(null)
  const [active, setActive] = useState(0)
  const [viewing, setViewing] = useState<string | null>(null)
  const [firstBroken, setFirstBroken] = useState(false)
  useRestorePhotoViewer('home-exhibit', id => {
    if (works.some(photo => photo.id === id)) setViewing(id)
  })
  useCinematicOpening(journey)
  const beat = beats[active]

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
      return { node, lead, index, source, plateWidth: 0, soft: node.querySelector<HTMLElement>('.depth-focus') }
    })
    const clock = { depth: 0 }
    let activeBeat = -1
    let width = 0, height = 0, perspective = 0
    let stacked = false, coverLift = 0, coverTop = 0, coverLeft = 0, size = 0
    const camera = { x: 0 }

    function place() {
      if (!view || !world || !width) return
      const time = clock.depth
      const opening = 1 - smooth(0, .86, time)
      air?.style.setProperty('--opening-light', opening.toFixed(3))
      progress.current = time / (beats.length - 1)
      scope.dataset.camera = time.toFixed(2)
      const next = Math.min(beats.length - 1, Math.max(0, Math.floor(time + .44)))
      if (next !== activeBeat) {
        activeBeat = next
        setActive(next)
      }

      const outward = Math.abs(time - next)
      // Dim the outgoing line a little; the new descriptor never shares the same visual plane.
      heading.current?.style.setProperty('--read-light', (1 - smooth(.30, .50, outward) * .30).toFixed(2))
      if (progressBar.current) progressBar.current.style.transform = `scaleX(${progress.current})`
      for (const {node, lead, index, source, soft, plateWidth} of plates) {
        const [ax, ay] = lead ? beats[index].print : beats[index].echoAt
        const ratio = source.width / source.height
        const planeSize = lead ? beats[index].scale ?? 1 : settings.ghost
        const point = optics(index + (lead ? 0 : .46), time, perspective, ratio, size * planeSize, settings)
        const behindOpening = index > 1 || (index === 1 && !lead)
        const isForeground = node.dataset.slot === '2'
        const exposure = index === 1 && lead && separateForeground ? (isForeground ? opening : 1 - opening) : 1
        const opacity = exposure * point.shown * (lead ? 1 : .65) * (behindOpening ? 1 - opening : 1)
        let x = (stacked ? (lead ? ax * .04 : ax * .76) : ax) * width + camera.x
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
        // Edge echoes leave the draw list as soon as their entire projected print
        // is outside the frame. Include a gutter for the small perspective turn.
        const onScreen = Math.abs(x * zoom) < width * .55 + plateWidth * zoom * .55 &&
          Math.abs(y * zoom) < height * .58 + plateWidth / ratio * zoom * .54
        if (point.distance <= perspective * .16 || opacity < .022 || !onScreen) {
          if (node.dataset.exposure !== 'off') node.dataset.exposure = 'off'
          continue
        }
        if (node.dataset.exposure !== 'on') node.dataset.exposure = 'on'
        node.style.opacity = opacity.toFixed(3)
        node.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${point.z.toFixed(1)}px) rotateY(${angle.toFixed(3)}deg) scale(${scale.toFixed(4)})`
        if (soft) soft.style.opacity = (point.defocus * (lead ? .97 : .88)).toFixed(3)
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
        node.style.width = plate.plateWidth.toFixed(2) + 'px'
      }
      // Reserve a line for the caption even when the introduction wraps.
      const coverHeight = plates[0].plateWidth * first.image.height / first.image.width
      const coverCenter = height * (.435 + first.print[1] * .42)
      coverLift = stacked ? Math.min(0, captionLimit - coverCenter - coverHeight / 2) : 0
      coverTop = coverCenter + coverLift - coverHeight / 2
      coverLeft = width * first.print[0] - plates[0].plateWidth / 2
      scope.style.setProperty('--depth-stride', height * settings.sceneLength + 'px')
      place()
    }
    measure()
    const lastBeat = beats.length - 1
    const controller = gsap.fromTo(clock, { depth: 0 }, { depth: lastBeat, ease: 'none', onUpdate: place,
      scrollTrigger: {
        trigger: scope, start: 'top top', end: 'bottom bottom', scrub: settings.stiffness,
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
      if (event.pointerType !== 'mouse' || compact) return
      pan((event.clientX - width / 2) * -settings.follow)
    }
    const center = () => pan(0)
    view.addEventListener('pointermove', pointer, { passive: true })
    view.addEventListener('pointerleave', center)
    return () => {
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
  }, [beats])

  return <section className="depth-journey" ref={journey} aria-label="童年记忆空间" data-active-beat={beat.id} data-composition={beat.composition}>
    <h1 className="sr-only">童年有光</h1>
    <div className="depth-stage">
      <div className="depth-air-entrance"><Atmosphere mood={first.mood} moods={moods} progress={progress} className="journey-atmosphere"/></div>
      <div className="depth-world">
        {beats.flatMap((step, index) => [step.image, step.echo, ...(!index && separateForeground ? [separateForeground] : [])].map((photo, slot) => {
          const shown = slot === 0 && index === active
          const beginning = !index && !slot
          const props = { '--image-aspect': photo.width / photo.height } as CSSProperties
          const sideCaption = slot === 1 && step.echoCaption || slot === 2 && step.foregroundCaption
          return <div key={step.id + '-' + slot} className={'depth-print' + (beginning ? ' depth-first' : '') + (slot === 1 ? ' depth-echo' : '')}
            data-side-caption={Boolean(sideCaption && index === active) || undefined} data-plane={slot === 2 ? 1 : index} data-slot={slot} data-active-print={shown} data-first={beginning || undefined}>
            <figure className="depth-frame" style={props}>
              <button type="button" tabIndex={shown ? 0 : -1} aria-hidden={!shown} aria-label={'放大查看《' + photo.title + '》'}
                onClick={event => openPhotoViewer(event.currentTarget, () => setViewing(photo.id))}>
                <span className={beginning ? 'intro-lens current-projection' : 'depth-image-layers'}>
                  {beginning && !firstBroken && photo.ambientSrc && <img className="intro-glow" src={photo.ambientSrc} alt="" aria-hidden="true"/>}
                  <img className={beginning ? 'projection-image' : 'depth-original'} src={photo.src} srcSet={photo.srcSet}
                    width={photo.width} height={photo.height} sizes={coverSize} loading={beginning ? 'eager' : 'lazy'}
                    fetchPriority={beginning ? 'high' : 'auto'} data-photo-transition={photo.id}
                    alt={photo.alt} data-cover-photo={shown || undefined} data-failed={beginning && firstBroken || undefined}
                    onError={beginning ? () => setFirstBroken(true) : undefined}/>
                  <AtmospherePhoto photo={photo} className={beginning ? 'intro-soft-focus' : 'depth-focus'}/>
                  {beginning && <AtmospherePhoto photo={photo} className="depth-focus"/>}
                </span>
                <span className="depth-open" aria-hidden="true"><Expand size={17}/></span>
              </button>
              <figcaption><span>{(slot === 0 ? step.caption : slot === 1 ? step.echoCaption : step.foregroundCaption) ?? photo.title}</span><span>{photographerName(photo)} 摄</span></figcaption>
            </figure>
          </div>
        }))}
      </div>
      <div className="depth-copy" ref={heading}>
        <div className="depth-copy-inner" key={beat.id}>
          <p className="reel-date depth-label">{beat.id === 'opening' ? '摄影与成长' : beat.label}{beat.id === 'memories' && <time dateTime={beat.image.takenAt}> · {beat.image.takenAt.replaceAll('-', '.')}</time>}</p>
          <h2 className="reel-name">{beat.title}</h2>
          <p className="reel-byline depth-story">{beat.line}</p>
          <DepthActions step={beat} cinematic/>
        </div>
      </div>
      <ChapterNavigation beats={beats} active={active} progressBar={progressBar}/>
    </div>
    <div className="depth-path">
      {beats.map((step, index) => <section className="depth-stop" key={step.id} id={step.id} tabIndex={-1}
        aria-label={step.label} style={{ '--stop-color': step.mood.background, '--stop-light': step.mood.blob1 } as CSSProperties}>
        <article>
          <header><p>{index === 0 ? '摄影与成长' : step.label}</p><h2>{step.title}</h2></header>
          <figure><button type="button" aria-label={'放大查看《' + step.image.title + '》'}
            onClick={event => openPhotoViewer(event.currentTarget, () => setViewing(step.image.id))}>
            <img src={step.image.src} srcSet={step.image.srcSet} sizes={coverSize} width={step.image.width}
              height={step.image.height} alt={step.image.alt} loading={index ? 'lazy' : 'eager'} data-photo-transition={step.image.id}/>
          </button><figcaption>{step.caption ?? step.image.title} · {photographerName(step.image)} 摄</figcaption></figure>
          <p>{step.line}</p>
          <DepthActions step={step}/>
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
