import { editionSlots } from '../editions'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import type { Photo } from '../../../data/types'
import { animateFormations } from './index.upstream.js'
import source from './grid.html?raw'
import './base.css'

type Options = {
  photos: Photo[]
  title: string
  still?: boolean
  economy?: boolean
  onOpen: (photo: Photo, trigger: HTMLElement) => void
}

// Upstream reuses 42 image files in 182 positions across its ten grids.
// Keep that exact recurrence, mapping a photo to its file on first appearance.
export const formationCapacity = 42

function placeCopy(cycle: HTMLElement, title: string, byFile: Map<string, Photo>, prints: Photo[]) {
  cycle.querySelector<HTMLElement>('.frame__title')!.textContent = title
  const used = new Set<string>()
  const captions = new Set<string>()
  const total = new Set(prints.map(photo => photo.id)).size
  for (const block of cycle.querySelectorAll<HTMLElement>('.content__text, .content__title, .grid__item')) {
    const section = block.closest('section')!
    const plates = section.querySelector('.grid') ? section : section.nextElementSibling
    const nearby = plates ? Array.from(plates.querySelectorAll<HTMLElement>('[data-source-print]'),
      element => byFile.get(element.dataset.sourcePrint!)) : []
    if (used.size === total) used.clear()
    const photo = nearby.find(photo => photo && !used.has(photo.id)) ?? prints.find(photo => !used.has(photo.id))
      ?? nearby[0] ?? prints[prints.length - 1]
    used.add(photo.id)
    // Use public catalogue copy in the existing title/story elements of the template.
    if (block.classList.contains('content__text')) {
      block.previousElementSibling!.textContent = photo.title
      block.textContent = !captions.has(photo.id) && photo.story ? photo.story : photo.takenAt.replaceAll('-', '.')
      captions.add(photo.id)
    } else if (block.classList.contains('grid__item')) {
      // These caption slots may be a single narrow grid column on a phone.
      // Put the story in the full-width passage and the viewer, as upstream
      // uses the small slots for a label and a short phrase.
      block.querySelector('h4')!.textContent = photo.theme
      const title = Array.from(photo.title)
      block.querySelector('p')!.textContent = title.length > 12 ? title.slice(0, 11).join('') + '…' : photo.title
    } else {
      block.querySelector('h2')!.textContent = photo.title
      block.querySelector('p')!.textContent = photo.theme
    }
  }
}

export function mountFormations(host: HTMLElement, options: Options) {
  gsap.registerPlugin(ScrollTrigger)
  const slots = editionSlots(formationCapacity)
  const seen = new Set<string>()
  const cycles: HTMLElement[] = []
  const contexts: gsap.Context[] = []
  const contents = new WeakMap<HTMLElement, Photo>()
  let disposed = false

  function activate(event: Event) {
    if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return
    const trigger = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-photo-id]') : null
    const photo = trigger && contents.get(trigger)
    if (!trigger || !photo) return
    event.preventDefault()
    options.onOpen(photo, trigger)
  }
  host.addEventListener('click', activate)
  host.addEventListener('keydown', activate)

  function append(photos: Photo[]) {
    if (disposed) return
    for (let start = 0; start < photos.length; start += formationCapacity) {
      const batch = slots(photos.slice(start, start + formationCapacity))
      const cycle = document.createElement('main')
      cycle.className = 'locked-formations'
      cycle.toggleAttribute('data-still', !!options.still)
      cycle.innerHTML = source
      const byFile = new Map<string, Photo>()
      const files = new Set(Array.from(cycle.querySelectorAll<HTMLElement>('[data-source-print]'),
        element => element.dataset.sourcePrint!))
      Array.from(files).slice(0, batch.length).forEach((file, index) => byFile.set(file, batch[index]))
      for (const image of cycle.querySelectorAll<HTMLElement>('[data-source-print]')) {
        const photo = byFile.get(image.dataset.sourcePrint!)
        if (!photo) continue
        const source = options.economy ? photo.thumbSrc || photo.src : photo.src
        image.style.backgroundImage = 'url(' + JSON.stringify(source) + ')'
        const trigger = image.closest<HTMLElement>('.grid__img')!
        trigger.dataset.photoId = photo.id
        trigger.setAttribute('role', 'button')
        trigger.setAttribute('aria-label', '放大查看《' + photo.title + '》')
        trigger.tabIndex = seen.has(photo.id) ? -1 : 0
        seen.add(photo.id)
        contents.set(trigger, photo)
      }
      const indexUrl = new URL(import.meta.env.BASE_URL, location.origin)
      for (const link of cycle.querySelectorAll<HTMLAnchorElement>('a[data-action]')) {
        const mode = link.dataset.action
        link.href = new URL(mode === 'home' ? './' : 'teacher/?view=' + mode, indexUrl).href
        link.target = '_parent'
      }
      placeCopy(cycle, options.title, byFile, batch)
      host.append(cycle)
      cycles.push(cycle)
      if (!options.still) contexts.push(gsap.context(() => {
        animateFormations(cycle)
        // The original frame is the start of its document, so clamp(top bottom) resolves
        // to scroll zero. Restore that same local zero after the preceding sticky opening.
        const frame = cycle.querySelector('.frame')
        const entrance = ScrollTrigger.getAll().find(trigger => trigger.trigger === frame)
        if (entrance) {
          entrance.vars.start = 'top top'
          entrance.refresh()
        }
      }, cycle))
    }
  }

  append(options.photos)
  return {
    append,
    destroy() {
      disposed = true
      host.removeEventListener('click', activate)
      host.removeEventListener('keydown', activate)
      for (const context of contexts.reverse()) context.revert()
      for (const cycle of cycles) cycle.remove()
    },
  }
}
