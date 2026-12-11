import { useSyncExternalStore, type CSSProperties } from 'react'
import type { CurationDevice, HomeChapter, LayerKey, LayerStyle, TextKey } from '../data/chapters.ts'

const mobileQuery = '(max-width:600px)'
function subscribe(update: () => void) {
  const match = window.matchMedia(mobileQuery)
  match.addEventListener('change', update)
  return () => match.removeEventListener('change', update)
}
export function useCurationDevice(): CurationDevice {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(mobileQuery).matches,
    () => false,
  )
    ? 'mobile'
    : 'desktop'
}
const unchanged: LayerStyle = {}
export function layerStyle(
  chapter: HomeChapter | undefined,
  layer: LayerKey,
  device: CurationDevice,
): LayerStyle {
  const styles = chapter?.layers?.[layer]
  return styles?.[device] ?? unchanged
}
export function textProps(
  chapter: HomeChapter | undefined,
  owner: string,
  key: TextKey,
  device: CurationDevice,
) {
  const value = chapter?.typography?.[key]?.[device]
  const style: CSSProperties | undefined = value && {
    ...(value.hidden && { display: 'none' }),
    ...(value.size !== undefined && { fontSize: 'calc(var(--curation-base,1em) * ' + value.size + ')' }),
    fontWeight: value.weight,
    lineHeight: value.leading,
    color: value.color,
    textAlign: value.align,
    ...(value.tracking !== undefined && { letterSpacing: value.tracking + 'em' }),
    ...(value.font && {
      fontFamily:
        value.font === 'serif'
          ? 'var(--gallery-serif)'
          : value.font === 'sans'
            ? '"Inter","PingFang SC","Microsoft YaHei",sans-serif'
            : 'system-ui,sans-serif',
    }),
    ...((value.x || value.y) && {
      translate: `var(--safe-dx,${value.x ?? 0}vw) var(--safe-dy,${value.y ?? 0}vh)`,
    }),
  }
  return {
    'data-curation-chapter': owner,
    'data-curation-layer': 'text',
    'data-curation-text': key,
    style,
  }
}
export function imageCaption(custom: string | undefined, title: string) {
  return custom ?? (title === '未命名作品' || title === '未命名照片' ? '' : title)
}
