import { useRef, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { futurePhoto, photographerName } from '../data'
import { useScrollScene } from '../motion/useScrollScene'
import './future.css'

export function FutureLetter() {
  const chapter = useRef<HTMLElement>(null)
  const photo = futurePhoto()
  useScrollScene(chapter, (scope, { gsap, compact }) => {
    const screen = scope.querySelector('.horizon-exposure')
    if (!screen) return
    const open = gsap.timeline({ defaults: { ease: 'sine.inOut' }, scrollTrigger: {
      trigger: screen, start: 'clamp(top 98%)', end: 'clamp(center 52%)', scrub: true,
    } })
    open.fromTo('.horizon-left', { scaleX: compact ? .62 : .84 }, { scaleX: 0, duration: .86 }, 0)
      .fromTo('.horizon-right', { scaleX: compact ? .7 : .94 }, { scaleX: 0, duration: .85 }, .12)
    const focus = scope.querySelector('.horizon-soft')
    if (focus) open.fromTo(focus, { opacity: .86 }, { opacity: 0, duration: .46 }, .12)
    const line = scope.querySelector('.horizon-letter')
    if (line) gsap.fromTo(line, { y: compact ? 8 : 16, opacity: .73 }, { y: 0, opacity: 1, ease: 'none',
      scrollTrigger: { trigger: line, start:'clamp(top 98%)', end:'clamp(top 77%)', scrub:true } })
  }, [photo?.id])
  return <section id="future" tabIndex={-1} ref={chapter} className="horizon-room" aria-labelledby="horizon-title">
    {photo?.ambientSrc && <div className="horizon-air" aria-hidden="true" style={{ backgroundImage:`url("${photo.ambientSrc}")` }}/>}
    <header><h2 id="horizon-title">写给未来</h2></header>
    {photo && <figure className="horizon-projection" style={{ '--sky-ratio':photo.width / photo.height, '--sky-fringe': `url("${photo.ambientSrc ?? photo.focusSrc ?? photo.src}")`, '--sky-edge':`url("${photo.src}")` } as CSSProperties}>
      <div className="horizon-exposure"><div className="horizon-panorama"><span aria-hidden="true" className="horizon-wing horizon-wing-left"/><Link className="horizon-screen" aria-label={'浏览《' + photo.title + '》的拍摄日'} to={'/albums/' + photo.albumId}>
        <img data-photo-transition={photo.id} src={photo.src} srcSet={photo.srcSet} sizes="(max-width:700px) 92vw, 56vw" width={photo.width} height={photo.height} alt={photo.alt} loading="lazy" decoding="async"/>
        {photo.focusSrc && <span className="horizon-soft" aria-hidden="true" style={{ backgroundImage:`url("${photo.focusSrc}")` }}/>}</Link><span aria-hidden="true" className="horizon-wing horizon-wing-right"/></div>
      <div aria-hidden="true" className="horizon-shutters"><span className="horizon-door horizon-left"/><span className="horizon-door horizon-right"/></div></div>
      <figcaption><span>{photo.title}</span><Link to={photo.photographerType === 'child' ? '/young-photographers?photographer=' + photo.photographerId : '/teacher'}>{photographerName(photo)} 摄<ArrowUpRight size={12}/></Link></figcaption>
    </figure>}
    <div className="horizon-letter"><p className="horizon-salute">长大以后，<br/><strong>再抬一次头吧。</strong></p><p className="horizon-postscript">小时候等过的那朵云，<br/>也许正经过另一片天空。</p></div>
  </section>
}
