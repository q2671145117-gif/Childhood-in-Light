import { useRef, type CSSProperties, type ReactNode } from 'react'
import { getPhoto, homeExhibits, homePerspectives, futurePhoto, type Photo } from '../data'
import { useScrollScene } from '../motion/useScrollScene'
import './cinema.css'

const doubleGaze = homePerspectives()
const acts = [
  { select: '.opening-reel', photo: homeExhibits(1)[0], color: '#171d15', light: .32, position: '68% 52%' },
  { select: '#perspectives', photo: doubleGaze?.teacher, color: '#152222', light: .48, position: '56% 65%' },
  { select: '#perspectives', photo: doubleGaze?.child, color: '#253826', light: .53, position: '24% 72%' },
  { select: '#memories', photo: getPhoto('friends'), color: '#28251e', light: .52, position: '33% 55%' },
  { select: '#growth-moments', photo: getPhoto('window'), color: '#3e3726', light: .61, position: '76% 43%' },
  { select: '#future', photo: futurePhoto(), color: '#354f57', light: .63, position: '48% 29%' },
]

// Each join borrows its own photographic texture: enter the water at ground level,
// run a horizontal reflection into the dates, and let the window open out into sky.
const joins = [
  { entering: 1, photo: doubleGaze?.teacher, form: 'water', size: 1.2, from: 78, to: 21, opacity: .9 },
  { entering: 3, photo: getPhoto('friends'), form: 'dates', size: 1.08, from: -32, to: 36, opacity: .67 },
  { entering: 4, photo: getPhoto('window'), form: 'window', size: 1.22, from: 69, to: 42, opacity: .78 },
  { entering: 5, photo: futurePhoto(), form: 'sky', size: 1.1, from: 5, to: 49, opacity: .88 },
]
function imageURL(src: string | undefined) {
  return src ? 'url("' + src + '")' : undefined
}
function fieldStyle(act: typeof acts[number]) {
  return { '--field-tone': act.color, '--field-light': act.light, '--field-center': act.position,
    '--field-image': imageURL(act.photo?.ambientSrc) } as CSSProperties
}
function joinLight(photo?: Photo) {
  return imageURL(photo?.focusSrc ?? photo?.ambientSrc)
}

export function Cinema({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  useScrollScene(root, (scope, { gsap, ScrollTrigger, compact }) => {
    const scrub = compact ? .26 : .62
    const layers = [...scope.querySelectorAll<HTMLElement>('.cinema-field')]
    const plates = acts.map(act => scope.querySelector<HTMLElement>(act.select))
    gsap.set(layers, { autoAlpha: 0 })
    gsap.set(layers[0], { autoAlpha: 1 })

    let travel = 0
    let cuts: { index: number; start: number; end: number }[] = []
    const track = { progress: 0 }
    const setOpacity = layers.map(layer => gsap.quickSetter(layer, 'opacity'))
    const setVisibility = layers.map(layer => gsap.quickSetter(layer, 'visibility'))
    const last = layers.map((_, index) => Number(index === 0))

    function expose() {
      const y = track.progress * travel
      let incoming = 0
      let outgoing = 0
      let mix = 1
      for (const cut of cuts) {
        if (y < cut.start) break
        outgoing = incoming
        incoming = cut.index
        const linear = gsap.utils.clamp(0, 1, (y - cut.start) / (cut.end - cut.start))
        mix = .5 - Math.cos(Math.PI * linear) * .5
        if (mix < 1) break
      }
      layers.forEach((_, index) => {
        const alpha = index === incoming ? mix : index === outgoing && mix < 1 ? 1 : 0
        if (last[index] === alpha) return
        if (!last[index] || !alpha) setVisibility[index](alpha ? 'visible' : 'hidden')
        setOpacity[index](alpha)
        last[index] = alpha
      })
    }

    // A single playhead controls the exposure. Fast jumps and reversal cannot leave
    // an earlier section's fade competing for the opacity of the same field.
    gsap.to(track, {
      progress: 1,
      ease: 'none',
      onUpdate: expose,
      scrollTrigger: {
        trigger: scope, start: 'top top', end: 'bottom bottom', scrub,
        onRefresh: trigger => {
          travel = trigger.end - trigger.start
          const frame = scope.getBoundingClientRect().top
          const view = window.innerHeight
          cuts = acts.slice(1).flatMap((act, index) => {
            const section = plates[index + 1]
            if (!section) return []
            const top = section.getBoundingClientRect().top - frame
            const same = act.select === acts[index].select
            return [{ index: index + 1, start: top + view * (same ? .19 : -.98),
              end: top + view * (same ? .68 : -.10) }]
          })
          expose()
        },
      },
    })

    joins.forEach((join, index) => {
      const section = plates[join.entering]
      const bridge = scope.querySelector<HTMLElement>('[data-cinema-join="' + index + '"]')
      if (!section || !bridge) return
      const photo = bridge.querySelector('.cinema-echo')
      if (!photo) return
      const lineUp = () => {
        bridge.style.top = (section.getBoundingClientRect().top - scope.getBoundingClientRect().top) + 'px'
      }
      lineUp()
      const handoff = gsap.timeline({
        defaults: { ease: 'sine.inOut' },
        scrollTrigger: {
          trigger: section, start: 'top 99%', end: compact ? 'top 32%' : 'top 19%',
          scrub: compact ? .20 : .46, invalidateOnRefresh: true,
          onRefresh: lineUp,
        },
      })
      handoff.fromTo(bridge, { autoAlpha: 0 }, { autoAlpha: join.opacity, duration: .39 }, 0)
        .to(bridge, { autoAlpha: 0, duration: .49 }, .51)
        .fromTo(photo,
          { xPercent: join.from * (compact ? .16 : .55), yPercent: compact ? 11 : 17, scale: join.size },
          { xPercent: join.to * (compact ? .09 : .19), yPercent: -12, scale: .94, duration: 1 }, 0)
    })
    // CSS sticky planes preserve browser scrolling and anchors while their local timelines follow input.
    ScrollTrigger.sort()
  })

  return <div className="light-exhibition cinema" ref={root}>
    <div className="cinema-atmosphere" aria-hidden="true">
      {acts.map((act, index) => <div className="cinema-field" key={index} style={fieldStyle(act)}>
        <span className="cinema-glow"/>
      </div>)}
    </div>
    {children}
    <div className="cinema-joins" aria-hidden="true">
      {joins.map((join, index) => <div className={'cinema-join cinema-join-' + join.form} key={join.form}
        data-cinema-join={index} style={{ backgroundImage: joinLight(join.photo) }}>
        <span className="cinema-echo" style={{ backgroundImage: joinLight(join.photo) }}/>
      </div>)}
    </div>
  </div>
}
