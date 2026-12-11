/** Public presentation protocol v1. Values are plain text, bounded numbers and authorized photo IDs. */
export const pageNames = {
  teacher: '周老师的镜头',
  young: '小小摄影师',
  albums: '时光相册',
  growth: '成长小册',
  future: '写给未来',
  updates: '最近更新',
} as const
export type PageKey = keyof typeof pageNames
export const gallerySubtitles = {
  teacher: '记录童年的每一束光',
  young: '世界，在他们的眼睛里',
} as const
export const pageRoutes: Record<PageKey, string> = {
  teacher: '/teacher',
  young: '/young-photographers',
  albums: '/albums',
  growth: '/growth',
  future: '/#future',
  updates: '/updates',
}
export const navNames = {
  home: '首页',
  rooms: '摄影展厅',
  albums: '时光相册',
  growth: '成长小册',
  updates: '最近更新',
  search: '搜索',
  directory: '展览目录',
} as const
export type NavKey = keyof typeof navNames
export type NavItem = { key: NavKey; label?: string; hidden?: boolean }
export const fontNames = { system: '现代黑体', serif: '书籍宋体', round: '圆体' } as const
export const viewNames = {
  depth: '空间展览',
  grid: '网格',
  list: '列表',
  calendar: '日历',
  timeline: '时间线',
  covers: '封面网格',
  spreads: '艺术展册',
} as const
export type ViewType = keyof typeof viewNames
const galleryViews = ['depth', 'grid', 'list'] as const
export const pageViews: Record<PageKey, readonly ViewType[]> = {
  teacher: galleryViews,
  young: galleryViews,
  albums: ['timeline', 'calendar', 'covers'],
  growth: ['covers', 'list', 'spreads'],
  future: [],
  updates: [],
}
export type PageSettings = {
  title?: string
  intro?: string
  hideIntro?: true
  ambient?: string
  useOwnAmbient?: boolean
  coverId?: string
  featuredIds?: string[]
  mode?: ViewType
}
export type SiteAppearance = {
  name?: string
  englishName?: string
  description?: string
  footer?: string
  contact?: string
  logoId?: string
  iconId?: string
  background?: string
  ink?: string
  font?: keyof typeof fontNames
  navStyle?: 'solid'
  navBackground?: string
  navInk?: string
  footerStyle?: 'centered'
  footerBackground?: string
  footerInk?: string
  mode?: 'depth' | 'grid' | 'list'
  nav?: NavItem[]
  motion?: { speed?: number; follow?: number; blur?: number; distance?: number }
}
export type PageSettingsMap = Partial<Record<PageKey, PageSettings>>
type PublicPhotoRef = { id: string; photographerType: string }
function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
function text(v: unknown, n: number) {
  return typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f]/g, ' ')
        .trim()
        .slice(0, n) || undefined
    : undefined
}
function hex(v: unknown) {
  return typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v) ? v : undefined
}
/** WCAG relative sRGB luminance. Returned text always has at least 4.5:1 contrast. */
function luminance(color: string) {
  const [r, g, b] = [1, 3, 5].map((offset) => {
    const v = parseInt(color.slice(offset, offset + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function readableInk(background = '#f4f0e7', ink = '#191c19') {
  const bg = luminance(background),
    fg = luminance(ink)
  if ((Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05) >= 4.5) return ink
  return (bg + 0.05) / 0.05 >= 1.05 / (bg + 0.05) ? '#000000' : '#ffffff'
}

/** An authored site color takes precedence over legacy page colors. */
export function pageColors(page: PageSettings | undefined, site: SiteAppearance) {
  const background =
    page?.useOwnAmbient === true
      ? page.ambient ?? site.background
      : site.background ?? (page?.useOwnAmbient !== false ? page?.ambient : undefined)
  return { background, ink: background ? readableInk(background, site.ink) : site.ink }
}
function match<T extends string>(v: unknown, allowed: readonly T[]) {
  return typeof v === 'string' && allowed.includes(v as T) ? (v as T) : undefined
}
function compact<T extends object>(data: T): T {
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) as T
}
export function pagePresentation(
  key: PageKey,
  value: unknown,
  photos: ReadonlyMap<string, PublicPhotoRef>,
): PageSettings {
  const v = object(value)
  function id(raw: unknown) {
    const photo = typeof raw === 'string' ? photos.get(raw) : undefined
    return photo &&
      (key !== 'teacher' || photo.photographerType === 'teacher') &&
      (key !== 'young' || photo.photographerType === 'child')
      ? photo.id
      : undefined
  }
  const featured = Array.isArray(v.featuredIds)
    ? [
        ...new Set(
          v.featuredIds
            .slice(0, 100)
            .map(id)
            .filter((x): x is string => !!x),
        ),
      ]
    : []
  return compact<PageSettings>({
    title: text(v.title, 80),
    intro: text(v.intro, 420),
    hideIntro: (key === 'teacher' || key === 'young') && v.hideIntro === true ? true : undefined,
    ambient: hex(v.ambient),
    useOwnAmbient: typeof v.useOwnAmbient === 'boolean' ? v.useOwnAmbient : undefined,
    coverId: id(v.coverId),
    featuredIds: featured.length ? featured : undefined,
    mode: match(v.mode, pageViews[key]),
  })
}
export function sitePresentation(
  value: unknown,
  photos: ReadonlyMap<string, PublicPhotoRef>,
): SiteAppearance {
  const v = object(value),
    source = object(v.motion)
  function scale(key: string) {
    const n = source[key]
    return typeof n === 'number' && Number.isFinite(n) ? Math.max(0.65, Math.min(1.45, n)) : undefined
  }
  const motion = compact({
    speed: scale('speed'),
    follow: scale('follow'),
    blur: scale('blur'),
    distance: scale('distance'),
  })
  const seen = new Set<NavKey>(),
    nav: NavItem[] = []
  if (Array.isArray(v.nav))
    for (const raw of v.nav) {
      const item = object(raw),
        key = match(item.key, Object.keys(navNames) as NavKey[])
      if (key && !seen.has(key)) {
        nav.push(
          compact({
            key,
            label: text(item.label, 20),
            hidden: (key !== 'directory' && item.hidden === true) || undefined,
          }),
        )
        seen.add(key)
      }
    }
  const id = (raw: unknown) => (typeof raw === 'string' && photos.has(raw) ? raw : undefined)
  return compact({
    name: text(v.name, 40),
    englishName: text(v.englishName, 80),
    description: text(v.description, 300),
    footer: text(v.footer, 180),
    contact: text(v.contact, 140),
    logoId: id(v.logoId),
    iconId: id(v.iconId),
    font: match(v.font, Object.keys(fontNames) as (keyof typeof fontNames)[]),
    background: hex(v.background),
    ink: hex(v.background) || hex(v.ink) ? readableInk(hex(v.background), hex(v.ink)) : undefined,
    navStyle: match(v.navStyle, ['solid']),
    navBackground: hex(v.navBackground),
    navInk: hex(v.navInk),
    footerStyle: match(v.footerStyle, ['centered']),
    footerBackground: hex(v.footerBackground),
    footerInk: hex(v.footerInk),
    mode: match(v.mode, galleryViews),
    nav: nav.length ? nav : undefined,
    motion: Object.keys(motion).length ? motion : undefined,
  })
}
export function fullNavigation(nav?: NavItem[]): NavItem[] {
  return [
    ...(nav || []),
    ...(Object.keys(navNames) as NavKey[])
      .filter((key) => !nav?.some((item) => item.key === key))
      .map((key) => ({ key })),
  ]
}
export function projectPresentation(
  pages: unknown,
  site: unknown,
  photos: ReadonlyMap<string, PublicPhotoRef>,
) {
  const raw = object(pages),
    pageSettings: PageSettingsMap = {}
  for (const key of Object.keys(pageNames) as PageKey[]) {
    if (!Object.hasOwn(raw, key)) continue
    const page = pagePresentation(key, raw[key], photos)
    if (page.hideIntro) delete page.intro
    pageSettings[key] = page
  }
  return { presentationVersion: 1, pageSettings, siteAppearance: sitePresentation(site, photos) }
}
