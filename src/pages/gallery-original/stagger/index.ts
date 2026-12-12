import { editionSlots } from '../editions'
import type { Photo } from '../../../data/types'
import { runAnimations } from './animations.js'
import template from './template.html?raw'
import './base.css'

/** The unmodified page uses img/1.jpg…img/20.jpg plus an independent img/bg.jpg. */
export const staggerCapacity = 21

type Options = {
  title: string
  photos: Photo[]
  still?: boolean
  economy?: boolean
  onOpen: (photo: Photo, trigger: HTMLElement) => void
}

function bindPrint(element: HTMLElement, photo: Photo, seen: Set<string>) {
  element.dataset.photoId = photo.id
  element.setAttribute('role', 'button')
  element.setAttribute('aria-label', '放大查看《' + photo.title + '》')
  element.tabIndex = seen.has(photo.id) ? -1 : 0
  seen.add(photo.id)
}

function background(photo: Photo, economy: boolean) {
  const src = economy && photo.thumbSrc ? photo.thumbSrc : photo.src
  return 'url(' + JSON.stringify(src) + ')'
}

function bindEdition(edition: HTMLElement, photos: Photo[], title: string, economy: boolean, seen: Set<string>) {
  const intro = edition.querySelector<HTMLElement>('.intro')!
  const cover = photos[20] ?? photos[0]
  edition.style.setProperty('--stagger-backdrop', background(cover, economy))
  bindPrint(intro, cover, seen)

  // The upstream heading has an explicit line break, including on wide screens.
  const letters = Array.from(title)
  const split = Math.floor(letters.length / 2)
  const heading = intro.querySelector('h1')!
  heading.prepend(letters.slice(0, split).join(''))
  heading.append(letters.slice(split).join(''))
  const tags = [cover.theme, cover.category, cover.activity]
  intro.querySelectorAll('.tags span').forEach((span, index) => {
    span.textContent = tags[index] ? '#' + tags[index] : ''
  })
  edition.querySelectorAll<HTMLElement>('.grid__item-img').forEach(surface => {
    const photo = photos[Number(surface.dataset.image) - 1]
    surface.style.backgroundImage = background(photo, economy)
    bindPrint(surface.closest('figure')!, photo, seen)
  })
  edition.querySelectorAll('.mark__inner span').forEach((span, index) => {
    span.textContent = photos[index]?.title ?? ''
  })
  edition.querySelector('.text')!.textContent = title
  // Replace the demo's two outbound credit links in their existing animated text slots.
  const credits = edition.querySelectorAll('.credits a')
  credits[0].textContent = '浏览网格'
  credits[1].textContent = '返回首页'
}

export function mountStagger(host: HTMLElement, options: Options) {
  const slots = editionSlots(staggerCapacity)
  const seen = new Set<string>()
  const contexts: ReturnType<typeof runAnimations>[] = []
  const byId = new Map<string, Photo>()
  const editions: HTMLElement[] = []

  function append(batch: Photo[]) {
    for (let base = 0; base < batch.length; base += staggerCapacity) {
      const photos = batch.slice(base, base + staggerCapacity)
      photos.forEach(photo => byId.set(photo.id, photo))
      const edition = document.createElement('div')
      edition.className = 'stagger-edition'
      edition.innerHTML = template
      bindEdition(edition, slots(photos), options.title, options.economy === true, seen)
      host.append(edition)
      editions.push(edition)
      // All image geometry is defined by the upstream CSS before image decoding.
      if (!options.still) contexts.push(runAnimations(edition))
    }
  }

  function open(event: MouseEvent | KeyboardEvent) {
    if (event instanceof KeyboardEvent && !['Enter', ' '].includes(event.key)) return
    if (!(event.target instanceof Element)) return
    const trigger = event.target.closest<HTMLElement>('[data-photo-id]')
    if (!trigger || !host.contains(trigger)) return
    const photo = byId.get(trigger.dataset.photoId!)
    if (!photo) return
    event.preventDefault()
    options.onOpen(photo, trigger)
  }

  host.addEventListener('click', open)
  host.addEventListener('keydown', open)
  append(options.photos)
  return {
    append,
    destroy() {
      host.removeEventListener('click', open)
      host.removeEventListener('keydown', open)
      contexts.forEach(context => context.revert())
      editions.forEach(edition => edition.remove())
      byId.clear()
    },
  }
}
