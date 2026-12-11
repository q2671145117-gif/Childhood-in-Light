/** A factual display fallback for older archives whose title was empty or a generated placeholder. */
export function photoTitle(title: unknown, activity: unknown, date: string) {
  const name = typeof title === 'string' ? title.trim() : ''
  if (name && name !== '未命名作品') return name
  const event = typeof activity === 'string' ? activity.trim() : ''
  return event ? event + ' · ' + date : date
}
