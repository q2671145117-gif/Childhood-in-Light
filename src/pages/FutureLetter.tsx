import { useRef } from 'react'
import { futurePhoto, photographerName } from '../data'
import { useScrollScene } from '../motion/useScrollScene'
import './future.css'

const background = (source: string) => ({ backgroundImage: 'url(' + JSON.stringify(source) + ')' })

export function FutureLetter() {
  const section = useRef<HTMLElement>(null)
  const photo = futurePhoto()

  useScrollScene(section, (scope, { gsap, compact }) => {
    const air = scope.querySelector('.essay-future-air')
    const sunlight = scope.querySelector('.essay-future-sunlight')
    if (!air || !sunlight) return

    const flight = gsap.timeline({
      defaults: { ease: 'none', force3D: false },
      scrollTrigger: {
        trigger: scope,
        start: 'clamp(top 96%)',
        end: 'clamp(bottom 75%)',
        scrub: compact ? true : .46,
        invalidateOnRefresh: true,
      },
    })
    flight
      .fromTo(air, { xPercent: -3, yPercent: 5, opacity: .65 },
        { xPercent: 4, yPercent: -4, opacity: .95, duration: 1 }, 0)
      .fromTo(sunlight, { xPercent: -5, yPercent: 6, opacity: .88 },
        { xPercent: 4, yPercent: -5, opacity: .52, duration: 1 }, 0)

    const print = scope.querySelector('.essay-sky-plane')
    const glider = scope.querySelector('.essay-glider-flight')
    if (!print || !glider) return

    const distance = compact ? 3 : 7
    const spread = compact ? 4 : 7
    const tilt = compact ? 1.25 : 2.25
    flight
      .fromTo(print, { y: distance }, { y: -distance, duration: 1 }, 0)
      .fromTo(glider,
        { xPercent: spread, yPercent: spread, rotation: tilt * .56, scale: 1.015 },
        { xPercent: -spread, yPercent: -spread, rotation: -tilt, scale: .975, duration: .78, ease: 'power1.inOut' },
        .08)
    const focus = scope.querySelector('.essay-sky-focus')
    if (focus) {
      // The print enters after the poem on phones. Pull focus as its own upper edge enters.
      gsap.fromTo(focus, { opacity: compact ? .54 : .78 }, {
        opacity: 0, ease: 'none',
        scrollTrigger: { trigger: scope.querySelector('.essay-cloud-image'), start: 'clamp(top 99%)', end: 'clamp(top 62%)', scrub: true },
      })
    }
  }, [photo?.id])

  return <section ref={section} id="future" className="essay-future" tabIndex={-1} aria-labelledby="letter-title">
    <div className="essay-future-atmosphere" aria-hidden="true">
      <div className="essay-future-air">
        {photo?.ambientSrc && <span className="essay-future-color" style={background(photo.ambientSrc)}/>}
      </div>
      <span className="essay-future-sunlight"/>
    </div>
    <div className="essay-future-field">
      <div className="essay-future-copy">
        <h2 id="letter-title">写给未来</h2>
        <p className="essay-letter-opening">长大以后，<br/>再抬一次头吧。</p>
        <p className="essay-letter-closing">小时候等过的那朵云，<br/>也许正经过另一片天空。</p>
      </div>
      {photo && <figure className="essay-cloud">
        <div className="essay-cloud-image">
          <div className="essay-sky-plane">
            <img className="essay-sky-print" src={photo.src} srcSet={photo.srcSet}
              sizes="(max-width:600px) 72vw, (max-width:800px) 48vw, 46vw"
              alt={photo.alt} width={photo.width} height={photo.height}
              data-photo-transition={photo.id} loading="lazy" decoding="async"/>
            {photo.focusSrc && <span className="essay-sky-focus" aria-hidden="true" style={background(photo.focusSrc)}/>}
          </div>
          <div className="essay-glider-flight" aria-hidden="true">
            <img src={import.meta.env.BASE_URL + 'exhibit/paper-glider.webp'} width={720} height={467} alt="" loading="lazy" decoding="async"/>
          </div>
        </div>
        <figcaption>《{photo.title}》　摄影／{photographerName(photo)}</figcaption>
      </figure>}
    </div>
  </section>
}
