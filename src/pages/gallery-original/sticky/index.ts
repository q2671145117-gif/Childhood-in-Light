import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import type { Photo } from '../../../data/types'
import { StickyGridScroll } from './StickyGridScroll.js'
import base from './base.css?raw'
import layout from './index.css?raw'
import template from './template.html?raw'

interface StickyOptions {
  title: string
  subtitle?: string
  photos: Photo[]
  cover?: Photo
  still?: boolean
  economy?: boolean
  onOpen: (photo: Photo, trigger: HTMLElement) => void
}

// The upstream rem is 100vw / 1440. Keep that exact unit local to this portion of
// the document so it cannot change the 16px rem in the following 09 or 10 template.
const scopeRules = (source: string) => source
  .replace(/(:root|\bhtml|\bbody)(?=\s*[,\{])/g, ':scope')
  .replace(/(\d+(?:\.\d+)?)rem\b/g, 'calc($1 * var(--sticky-rem))')

const stickyStyle = `
@scope (.original-sticky) {
  ${scopeRules(base)}
  ${scopeRules(layout)}
  :scope {
    --sticky-rem: calc(100vw / 1440);
    --color-bg: var(--original-background, #fff);
    --color-text: var(--original-ink, #000);
    display: flow-root;
    height: auto;
  }
  /* The original fixed frame follows its own scene, then leaves with it. */
  .frame { position: sticky; margin-bottom: -100vh; }
  .content, .media__caption { pointer-events: none; }
  .content__button { pointer-events: auto; }
  img[role="button"] { cursor: zoom-in; }
  img[role="button"]:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
  img:not([src]) { visibility: hidden; }
  :scope[data-still] .block.block--main { height: auto; }
  :scope[data-still] .block__wrapper { position: relative; }
  :scope[data-still] .gallery { position: relative; top: auto; left: auto; transform: none; margin: auto; max-width: 100%; }
  :scope[data-still] .content { height: auto; padding-block: 5vh; }
  @media (prefers-reduced-motion: reduce) {
    .block.block--main { height: auto; }
    .block__wrapper { position: relative; }
    .gallery { position: relative; top: auto; left: auto; transform: none; margin: auto; max-width: 100%; }
    .content { height: auto; padding-block: 5vh; }
  }
}
`

export function renderSticky(host: HTMLElement, options: StickyOptions) {
  const controller = new AbortController()
  const { signal } = controller
  const root = document.createElement('div')
  root.className = 'original-sticky loading'
  root.toggleAttribute('data-still', Boolean(options.still))
  const style = document.createElement('style')
  style.textContent = stickyStyle
  const fragment = document.createElement('template')
  fragment.innerHTML = template
  root.append(style, fragment.content)

  for (const heading of root.querySelectorAll('h1, .content__title')) heading.textContent = options.title
  for (const caption of root.querySelectorAll('.media__caption, .content__description')) {
    caption.textContent = options.subtitle ?? ''
  }

  const images = root.querySelectorAll<HTMLImageElement>('img')
  const seen = new Set<string>()
  for (const image of images) {
    const index = Number(image.dataset.slot)
    const photo = image.classList.contains('media__image')
      ? options.cover ?? options.photos[index] ?? options.photos[0]
      : options.photos[index % options.photos.length]
    if (!photo) continue
    image.alt = photo.alt
    image.dataset.photoTransition = photo.id
    image.dataset.photoId = photo.id
    image.src = options.economy && photo.thumbSrc ? photo.thumbSrc : photo.src
    // The photo viewer cycles through the unique selection, even when a
    // small selection repeats across the twelve positions of the original.
    image.tabIndex = seen.has(photo.id) ? -1 : 0
    if (image.classList.contains('gallery__image')) seen.add(photo.id)
    image.setAttribute('role', 'button')
    image.setAttribute('aria-label', `放大查看《${photo.title}》`)
    image.addEventListener('click', () => options.onOpen(photo, image), { signal })
    image.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        options.onOpen(photo, image)
      }
    }, { signal })
  }
  host.append(root)

  let context: gsap.Context | undefined
  let match: gsap.MatchMedia | undefined
  const ready = Promise.allSettled(Array.from(images).filter(image => image.hasAttribute('src')).map(image => image.decode()))
    .then(() => {
      if (signal.aborted) return
      root.classList.remove('loading')
      if (options.still) return
      gsap.registerPlugin(ScrollTrigger)
      context = gsap.context(() => {
        match = gsap.matchMedia()
        match.add('(prefers-reduced-motion: no-preference)', () => { new StickyGridScroll(root) })
      }, root)
      ScrollTrigger.refresh()
    })

  return {
    ready,
    destroy() {
      controller.abort()
      match?.revert()
      context?.revert()
      gsap.killTweensOf(root.querySelectorAll('.content__title, .content__description, .content__button'))
      root.remove()
    },
  }
}
