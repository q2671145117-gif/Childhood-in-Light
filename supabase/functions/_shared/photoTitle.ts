/** Blank titles follow the actual activity and shot date. A saved caption always wins. */
export function photoTitle(title: unknown, activity: unknown, date: string, captionIndex?: unknown) {
  const name = typeof title === 'string' ? title.trim() : ''
  if (name && name !== '未命名作品') return name
  const event = typeof activity === 'string' ? activity.trim() : ''
  const suffix = typeof captionIndex === 'number' && Number.isSafeInteger(captionIndex) &&
    captionIndex > 0 && captionIndex < 1_000_000 ? ' · ' + String(captionIndex).padStart(2, '0') : ''
  return (event ? event + ' · ' + date : date) + suffix
}
