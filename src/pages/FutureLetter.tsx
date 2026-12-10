import { useRef, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { futurePhoto, photographerName } from '../data'
import { useScrollScene } from '../motion/useScrollScene'
import cloudsSurround from '../assets/cinema/clouds-surround.webp'
import './future.css'

export function FutureLetter() {
  const chapter = useRef<HTMLElement>(null)
  const photo = futurePhoto()
  useScrollScene(chapter, (scope, { gsap, compact }) => {
    const screen = scope.querySelector('.horizon-exposure')
    if (!screen) return
    const open = gsap.timeline({
      defaults: { ease: 'sine.inOut' },
      scrollTrigger: { trigger: screen, start: 'clamp(top 96%)', end: 'clamp(center 46%)', scrub: compact ? .22 : .60 },
    })
    open
      .fromTo('.horizon-panorama', { yPercent: compact ? -3 : -7, scale: compact ? 1.035 : 1.09 },
        { yPercent: 0, scale: 1, duration: 1 }, 0)
      .fromTo('.horizon-left', { scaleX: compact ? .86 : .91 }, { scaleX: 0, duration: .61 }, .04)
      .fromTo('.horizon-right', { scaleX: compact ? .96 : .97 }, { scaleX: 0, duration: .80 }, .12)
      .fromTo('.horizon-glint', { xPercent: -24, opacity: .53 }, { xPercent: 42, opacity: 0, duration: .55 }, .44)
    const focus = scope.querySelector('.horizon-soft')
    if (focus) open.fromTo(focus, { opacity: .91 }, { opacity: 0, duration: .63 }, .23)
    gsap.fromTo('.horizon-recede', { opacity: 1 }, { opacity: 0, duration: 1, ease: 'none',
      scrollTrigger: { trigger: scope, start:'clamp(top 98%)', end:'clamp(center 66%)', scrub: compact ? .20 : .52 } })
    gsap.fromTo('.horizon-letter', { x: compact ? 9 : 19, opacity: .60 }, { x: 0, opacity: 1, ease: 'power1.out',
      scrollTrigger: { trigger: '.horizon-letter', start:'clamp(top 98%)', end:'clamp(top 79%)', scrub: compact ? .20 : .52 } })
  }, [photo?.id])
  const optics = photo ? {
    '--sky-ratio':photo.width / photo.height,
    '--sky-surround': `url("${photo.id === 'clouds' ? cloudsSurround : photo.ambientSrc ?? photo.focusSrc ?? photo.src}")`,
  } as CSSProperties : undefined

  return <section id="future" tabIndex={-1} ref={chapter} className="horizon-room" aria-labelledby="horizon-title"
    data-active-photo={photo?.id} data-ambient={photo?.ambientSrc} style={optics}>
    <div className="horizon-recede" aria-hidden="true"/>
    <header><h2 id="horizon-title">写给未来</h2></header>
    {photo && <figure className="horizon-projection">
      <div className="horizon-exposure">
        <span className="horizon-surround" aria-hidden="true"/>
        <div className="horizon-panorama">
          <Link className="horizon-screen" data-edge-light={photo.id === 'clouds' || undefined} aria-label={'浏览《' + photo.title + '》的拍摄日'} to={'/albums/' + photo.albumId}>
            <img data-photo-transition={photo.id} src={photo.src} srcSet={photo.srcSet} sizes="(max-width:700px) 100vw, 58vw"
              width={photo.width} height={photo.height} alt={photo.alt} loading="lazy" decoding="async"/>
            {photo.focusSrc && <span className="horizon-soft" aria-hidden="true" style={{ backgroundImage:`url("${photo.focusSrc}")` }}/>}
          </Link>
        </div>
        <div aria-hidden="true" className="horizon-shutters"><span className="horizon-door horizon-left"/><span className="horizon-door horizon-right"/></div>
        <div className="horizon-glint" aria-hidden="true"/>
      </div>
      <figcaption><span>{photo.title}</span>
        <Link to={photo.photographerType === 'child' ? '/young-photographers?photographer=' + photo.photographerId : '/teacher'}>{photographerName(photo)} 摄<ArrowUpRight size={12}/></Link>
      </figcaption>
    </figure>}
    <div className="horizon-letter">
      <p className="horizon-salute">长大以后，<br/><strong>再抬一次头吧。</strong></p>
      <p className="horizon-postscript">小时候等过的那朵云，<br/>也许正经过另一片天空。</p>
    </div>
  </section>
}
