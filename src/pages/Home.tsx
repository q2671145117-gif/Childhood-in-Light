import { useRef, useState, type CSSProperties } from 'react'
import { ArrowDown, ArrowUpRight, Expand } from 'lucide-react'
import { Link } from 'react-router-dom'
import { photographerName, type Photo } from '../data'
import { Atmosphere } from '../components/Atmosphere'
import { openPhotoViewer, PhotoViewer } from '../components/PhotoGallery'
import { beats, moods } from '../motion/journey'
import { lensProfiles, optics, smooth } from '../motion/spatialField'
import { useCinematicOpening } from '../motion/useCinematicOpening'
import { useScrollScene } from '../motion/useScrollScene'
import './home.css'

const coverSize = '(max-width: 850px) 94vw, 52vw'
const works = [...new Map(beats.flatMap(beat => [beat.image, beat.echo]).map(photo => [photo.id, photo])).values()]
const first = beats[0]

function AtmospherePhoto({ photo, className }: { photo: Photo; className: string }) {
  return photo.focusSrc && <img className={className} src={photo.focusSrc} alt="" aria-hidden="true" width={photo.width} height={photo.height}/>
}

export function HomePage() {
  const journey = useRef<HTMLElement>(null)
  const progress = useRef(0)
  const heading = useRef<HTMLDivElement>(null)
  const progressBar = useRef<HTMLSpanElement>(null)
  const [active, setActive] = useState(0)
  const [viewing, setViewing] = useState<string | null>(null)
  const [firstBroken, setFirstBroken] = useState(false)
  useCinematicOpening(journey)
  const beat = beats[active]

  useScrollScene(journey, (scope, { gsap, compact }) => {
    const view = scope.querySelector<HTMLElement>('.depth-stage')
    const world = scope.querySelector<HTMLElement>('.depth-world')
    if (!view || !world) return
    const settings = compact ? lensProfiles.compact : lensProfiles.full
    const plates = [...scope.querySelectorAll<HTMLElement>('.depth-print')].map((node, i) => {
      const lead = i % 2 === 0
      const index = Math.floor(i / 2)
      const source = lead ? beats[index].image : beats[index].echo
      return { node, lead, index, source, plateWidth: 0, soft: node.querySelector<HTMLElement>('.depth-focus') }
    })
    const clock = { depth: 0 }
    let activeBeat = -1
    let width = 0, height = 0, perspective = 0
    const camera = { x: 0 }

    function place() {
      if (!view || !world || !width) return
      const time = clock.depth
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
      const size = Math.min(height * settings.side, width * (compact ? .74 : .47))
      for (const {node, lead, index, source, soft, plateWidth} of plates) {
        const [ax, ay] = lead ? beats[index].print : beats[index].echoAt
        const ratio = source.width / source.height
        const planeSize = lead ? beats[index].scale ?? 1 : settings.ghost
        const point = optics(index + (lead ? 0 : .46), time, perspective, ratio, size * planeSize, settings)
        const opacity = point.shown * (lead ? 1 : .65)
        const x = (compact ? (lead ? ax * .04 : ax * .76) : ax) * width + camera.x
        const y = (compact ? (lead ? ay * .42 - .065 : ay * .85) : ay) * height
        const zoom = perspective / Math.max(point.distance, 1)
        // Edge echoes leave the draw list as soon as their entire projected print
        // is outside the frame. Include a gutter for the small perspective turn.
        const onScreen = Math.abs(x * zoom) < width * .55 + plateWidth * zoom * .55 &&
          Math.abs(y * zoom) < height * .58 + plateWidth / ratio * zoom * .54
        if (point.distance <= perspective * .16 || opacity < .022 || !onScreen) {
          if (node.dataset.exposure !== 'off') node.dataset.exposure = 'off'
          continue
        }
        if (node.dataset.exposure !== 'on') node.dataset.exposure = 'on'
        const angle = (lead ? .7 : 3.4) * (ax < 0 ? 1 : -1)
        node.style.opacity = opacity.toFixed(3)
        node.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${point.z.toFixed(1)}px) rotateY(${angle}deg)`
        if (soft) soft.style.opacity = (point.defocus * (lead ? .97 : .88)).toFixed(3)
      }
    }

    function measure() {
      if (!view || !world) return
      width = view.clientWidth
      height = view.clientHeight
      perspective = Math.max(350, height * settings.perspective)
      world.style.perspective = perspective + 'px'
      const size = Math.min(height * settings.side, width * (compact ? .74 : .47))
      for (const plate of plates) {
        const {node, lead, index, source} = plate
        const planeSize = lead ? beats[index].scale ?? 1 : settings.ghost
        const hint = optics(index, index, perspective, source.width / source.height, size * planeSize, settings)
        plate.plateWidth = Math.min(hint.width, width * (compact ? .91 : .63))
        node.style.width = plate.plateWidth.toFixed(2) + 'px'
      }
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
      scope.style.removeProperty('--depth-stride')
      heading.current?.style.removeProperty('--read-light')
      for (const {node, soft} of plates) {
        delete node.dataset.exposure
        node.removeAttribute('style')
        soft?.style.removeProperty('opacity')
      }
    }
  })

  return <section className="depth-journey" ref={journey} aria-label="童年记忆空间" data-active-beat={beat.id} data-composition={beat.composition}>
    <h1 className="sr-only">童年有光</h1>
    <div className="depth-stage">
      <div className="depth-air-entrance"><Atmosphere mood={first.mood} moods={moods} progress={progress} className="journey-atmosphere"/></div>
      <div className="depth-world">
        {beats.flatMap((step, index) => [step.image, step.echo].map((photo, slot) => {
          const shown = slot === 0 && index === active
          const beginning = !index && !slot
          const props = { '--image-aspect': photo.width / photo.height } as CSSProperties
          return <div key={step.id + '-' + slot} className={'depth-print' + (beginning ? ' depth-first' : '') + (slot ? ' depth-echo' : '')}
            data-active-print={shown} data-first={beginning || undefined}>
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
              <figcaption><span>{photo.title}</span><span>{photographerName(photo)} 摄</span></figcaption>
            </figure>
          </div>
        }))}
      </div>
      <div className="depth-copy" ref={heading}>
        <div className="depth-copy-inner" key={beat.id}>
          <p className="reel-date depth-label">{beat.id === 'opening' ? '摄影与成长' : beat.label}{beat.id === 'memories' && <time dateTime={beat.image.takenAt}> · {beat.image.takenAt.replaceAll('-', '.')}</time>}</p>
          <h2 className="reel-name">{beat.title}</h2>
          <p className="reel-byline depth-story">{beat.line}</p>
          {active === 0 ?
            <a className="depth-action reel-descend" href="#perspectives">沿着光走<ArrowDown size={16} aria-hidden="true"/></a> :
            <Link className="depth-action" to={beat.href}>{beat.action}<ArrowUpRight size={16} aria-hidden="true"/></Link>}
        </div>
      </div>
      <nav className="depth-controls reel-program" aria-label="记忆空间章节">
        <span className="depth-track" aria-hidden="true"><span ref={progressBar}/></span>
        {beats.map((step, i) => <a href={'#' + step.id} className="depth-stop-link" key={step.id}
          aria-current={active === i ? 'location' : undefined}>{step.label}</a>)}
      </nav>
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
          </button><figcaption>{step.image.title} · {photographerName(step.image)} 摄</figcaption></figure>
          <p>{step.line}</p>
          <Link className="depth-action" to={step.href}>{step.action}<ArrowUpRight size={16} aria-hidden="true"/></Link>
        </article>
      </section>)}
    </div>
    {viewing && <PhotoViewer photos={works} initialId={viewing} onClose={() => setViewing(null)}/>}
  </section>
}
