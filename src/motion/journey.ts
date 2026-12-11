import * as catalog from '../data/index.ts'
import { mockArchive } from '../data/mock.ts'
import type { ChapterEnvironment, ChapterId, HomeChapter, HomeStyleConfig, Mood } from '../data/chapters.ts'
import { archiveAlbumPath, archiveChildPath, type createArchive, type Photo } from '../data/index.ts'

const light = (background: string, blob1: string, blob2: string) => ({ background, blob1, blob2 })
export const archiveMoods = {
  album: light('#242824','#8c6349','#526956'),
  growth: light('#39372b','#b28c69','#7a8790'),
}

export const chapterMoods = {
  opening: light('#101c1d','#645336','#24434a'),
  perspectives: light('#142625','#465c46','#86704d'),
  'little-view': light('#1d2b24','#68744f','#3a6180'),
  memories: archiveMoods.album,
  'growth-moments': archiveMoods.growth,
  future: light('#395365','#adbdcb','#9b87a2'),
}

export const defaultHomeEnvironment = {
  warmth: 0, brightness: 1, grain: .065 / .18, blur: 0, intensity: 1,
}

function visualStyle(defaultMood: Mood, chapter: HomeChapter | undefined, id: ChapterId, siteBackground: string | undefined, style: HomeStyleConfig | undefined) {
  const setting = style?.overrides?.[id]
  const local = setting ? (setting.useOwnStyle ? setting : undefined) : chapter?.useOwnStyle ? chapter : undefined
  const mood = { ...defaultMood, ...(siteBackground && {background:siteBackground}), ...style?.mood, ...local?.mood }
  const environment = { ...style?.environment, ...local?.environment }
  const authoredStyle = Boolean(siteBackground || style?.mood || local?.mood || Object.keys(environment).length)
  return { mood, environment, authoredStyle }
}

export function blendHomeEnvironment(from: ChapterEnvironment, to: ChapterEnvironment, blend: number, closingGlow: number) {
  const mix = (start: number, end: number) => start + (end - start) * blend
  const numeric = (key:'brightness'|'grain'|'blur'|'intensity') =>
    mix(from[key] ?? defaultHomeEnvironment[key], to[key] ?? defaultHomeEnvironment[key])
  return {
    warmth: mix(from.warmth ?? closingGlow,to.warmth ?? closingGlow),
    brightness:numeric('brightness'),grain:numeric('grain'),blur:numeric('blur'),intensity:numeric('intensity'),
  }
}

export interface Beat {
  id: ChapterId
  config?: HomeChapter
  background?: Photo
  label: string
  title: string
  line: string
  image: Photo
  foreground?: Photo
  caption?: string
  echoCaption?: string
  foregroundCaption?: string
  customAction?: boolean
  echo: Photo
  href: string
  action: string
  mood: ReturnType<typeof light>
  environment?: ChapterEnvironment
  authoredStyle?: boolean
  print: readonly [number, number]
  echoAt: readonly [number, number]
  composition: 'left' | 'right' | 'low' | 'sky'
  scale?: number
}

// This fixed edition uses licensed illustrations. Never register these copies in a CMS catalog.
const exhibitById = new Map(mockArchive.photos.map(photo => [photo.id, {
  ...photo, exhibitionAsset:true as const, subjectIds:[], creatorId:undefined, activity:undefined,
  albumId:'', takenAt:'', photographerId:'', photographerLabel:undefined, downloadAllowed:false,
}]))
function exhibit(name:string, bundledDemo:boolean): Photo {
  const photo = exhibitById.get(name)
  if (!photo) throw new Error('缺少展览素材 ' + name)
  // A CMS owner may legitimately choose the same ID as a bundled sample.
  return bundledDemo ? photo : {...photo, id:'exhibit:' + name}
}

export function buildJourney(source?: ReturnType<typeof createArchive>): readonly Beat[] {
  const archive = source ?? catalog
  const demo = !source && catalog.usingSampleContent
  const art = (id:string) => exhibit(id,demo)
  const defaults: Beat[] = [
    { id:'opening', label:'序章', title:'童年有光', line:'风从木廊外吹来。阿木举着红风车，跑进了阳光里。',
      image:art('pinwheel'), echo:art('prism'), foreground:art('stream'), href:'/teacher', action:'进入老师的展厅',
      mood:chapterMoods.opening, print:[.19,.005], echoAt:[.41,-.265], composition:'left' },
    { id:'perspectives', label:'两种目光', title:'水面有光', line:'周老师记得雨靴先落进水里。阿木在岸边，看着水纹慢慢散开。',
      image:art('stream'), echo:art('rain-boots'), href:'/teacher', action:'周老师的镜头',
      mood:chapterMoods.perspectives, print:[-.17,.06], echoAt:[.28,-.27], composition:'right', scale:1.06 },
    { id:'little-view', label:'小小摄影师', title:'把相机放低一点', line:'纸船的船头有一点歪。它还是出发了，我给它拍了第一张航海照片。',
      image:art('boat'), echo:art('cosmos'), href:'/young-photographers', action:'小小摄影师',
      mood:chapterMoods['little-view'], print:[.189,-.065], echoAt:[-.34,.26], composition:'left' },
    { id:'memories', label:'时光相册', title:'留在这一天', line:'台阶上还有半级空位。他们挨着坐下，等泡泡飞过来。',
      image:art('friends'), echo:art('bubbles'), href:demo ? archiveAlbumPath('2024-09-22') : '/albums', action:demo ? '打开这一天' : '查看时光相册',
      mood:archiveMoods.album, print:[-.19,-.055], echoAt:[.33,-.30], composition:'right' },
    { id:'growth-moments', label:'成长小册', title:'慢慢长大', line:'想记住每一种野花的名字。——小满',
      image:art('window'), echo:art('meadow'), href:demo ? archiveChildPath('xiaoman') : '/growth', action:demo ? '翻开小满的成长小册' : '打开成长小册',
      mood:archiveMoods.growth, print:[.11,-.11], echoAt:[.41,.17], composition:'low' },
    { id:'future', label:'写给未来', title:'再抬一次头吧。', line:'小时候等过的那朵云，也许正经过另一片天空。',
      image:art('clouds'), echo:art('kite'), href:demo ? archiveAlbumPath('2025-06-01') : '/albums', action:demo ? '打开拍云的那一天' : '查看时光相册',
      mood:chapterMoods.future, print:[.167,-.035], echoAt:[.42,-.325], composition:'sky', scale:1.16 },
  ]
  return defaults.map(beat => {
    const config = archive.chapters.find(chapter => chapter.id === beat.id)
    const page = beat.id === 'future' ? archive.pageSettings?.future : undefined
    const photo = (id?:string) => id ? archive.getHomePhoto(id) : undefined
    return {...beat, ...visualStyle(beat.mood,config,beat.id,archive.siteAppearance.background,archive.homeStyle),
      config, image:photo(config?.imageId ?? page?.coverId) ?? beat.image,
      echo:photo(config?.echoId ?? page?.featuredIds?.[0]) ?? beat.echo, foreground:photo(config?.foregroundId) ?? beat.foreground,
      background:photo(config?.backgroundId), title:config?.title ?? page?.title ?? beat.title, line:config?.line ?? page?.intro ?? beat.line,
      caption:config?.caption, echoCaption:config?.echoCaption, foregroundCaption:config?.foregroundCaption,
      href:config?.href ?? beat.href,
      action:config?.action ?? beat.action, customAction:Boolean(config?.href || config?.action)}
  })
}

export const galleryOptics = {
  speeds: [1.28, .78, 1.16, .83, 1.22, .91],
  desktopSettle: .42, mobileSettle: .24, flipTime: .61, flipEase: 'power3.inOut',
  desktopTravel: 86, mobileTravel: 29, desktopFocus: .72, mobileFocus: .51,
  mobileFlightRatio: .77, returnFlightRatio: .88,
  galleryColors: {
    'window': ['#867767', '#536970'],
    'pinwheel': ['#766244', '#49685e'],
    'prism': ['#947186', '#536977'],
    'hero': ['#5c744f', '#857a59'],
    'meadow': ['#85764e', '#687657'],
    'stream': ['#746f55', '#6c745c'],
    'kite': ['#677767', '#788891'],
    'rain-boots': ['#826e5a', '#837f71'],
    'painting': ['#78898a', '#8b815f'],
    'cardboard-bus': ['#9c7953', '#766754'],
    'friends': ['#79725c', '#586660'],
    'bubbles': ['#828274', '#646c4e'],
    'cosmos': ['#e5bdcd', '#b9cddd'],
    'clouds': ['#ccdce9', '#a7cfdf'],
    'boat': ['#bdc5a3', '#ced1bc'],
    'oranges': ['#e9c8a5', '#d8cebe'],
    'leaves': ['#becfbb', '#c7d6a4'],
  } as Record<string, [string, string]>,
  roomColors: {
    teacher: { background: '#192d2b', blob1: '#635f4c', blob2: '#4f746a' },
    young: { background: '#eee9d5', blob1: '#e7c0ce', blob2: '#bed7dd' },
  },
}
