import * as catalog from '../data'
import { archiveAlbumPath, archiveChildPath, type createArchive, type Photo } from '../data'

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

export interface Beat {
  id: string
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
  print: readonly [number, number]
  echoAt: readonly [number, number]
  composition: 'left' | 'right' | 'low' | 'sky'
  scale?: number
}

export function buildJourney(source?: ReturnType<typeof createArchive>): readonly Beat[] {
  const {albums, chapters, children, futurePhoto, getPhoto, homeExhibits, homePerspectives, photos, photosForAlbum} = source ?? catalog
  const leads = homeExhibits(8)
  const opening = leads[0]
  if (!opening) return []
  const perspectives = homePerspectives()
  const demo = !source && catalog.usingSampleContent
  const sample = (id: string) => demo ? getPhoto(id) : undefined
  const teacher = perspectives?.teacher ?? sample('stream') ?? photos.find(photo => photo.photographerType === 'teacher') ?? opening
  const childPhoto = perspectives?.child ?? sample('boat') ?? photos.find(photo => photo.photographerType === 'child') ?? opening
  const book = children.find(child => child.homeStory) ?? children[0]
  const date = demo ? albums.find(album => album.id === '2024-09-22') : albums.find(album => album.homeStory) ?? albums[0]
  const dayPhotos = date ? photosForAlbum(date.id) : []
  const memory = sample('friends') ?? (date && getPhoto(date.coverId)) ?? dayPhotos[0] ?? opening
  const growth = sample('window') ?? (book && getPhoto(book.coverId)) ?? teacher
  const future = futurePhoto() ?? childPhoto
  const line = (sampleText: string, text: string) => demo ? sampleText : text
  const caption = (sampleTitle: string, image: Photo) => demo ? sampleTitle : image.title
  const defaults: Beat[] = [
    { id: 'opening', label: '序章', title: '童年有光', line: line('风从木廊外吹来。阿木举着红风车，跑进了阳光里。', opening.story),
      image: opening, echo: sample('prism') ?? leads[1] ?? opening, href: '/teacher', action: '进入老师的展厅',
      mood: chapterMoods['opening'], print: [.19,.005], echoAt: [.41,-.265], composition:'left' },
    { id: 'perspectives', label: '两种目光', title: caption('水面有光', teacher), line: line('周老师记得雨靴先落进水里。阿木在岸边，看着水纹慢慢散开。', teacher.story),
      image: teacher, echo: sample('rain-boots') ?? leads[2] ?? opening, href: '/teacher', action: '周老师的镜头',
      mood: chapterMoods['perspectives'], print: [-.17,.06], echoAt: [.28,-.27], composition:'right', scale:1.06 },
    { id: 'little-view', label: '小小摄影师', title: caption('把相机放低一点', childPhoto), line: line('纸船的船头有一点歪。它还是出发了，我给它拍了第一张航海照片。', childPhoto.story),
      image: childPhoto, echo: sample('cosmos') ?? leads[3] ?? teacher, href: '/young-photographers', action: '小小摄影师',
      mood: chapterMoods['little-view'], print: [.189,-.065], echoAt: [-.34,.26], composition:'left' },
    { id: 'memories', label: '时光相册', title: line('留在这一天', date?.title ?? '留在这一天'), line: line('台阶上还有半级空位。他们挨着坐下，等泡泡飞过来。', date?.story ?? memory.story),
      image: memory, echo: sample('bubbles') ?? dayPhotos[1] ?? opening, href: date ? archiveAlbumPath(date.id) : '/albums', action: date ? '打开这一天' : '时光相册',
      mood: archiveMoods.album, print: [-.19,-.055], echoAt: [.33,-.30], composition:'right' },
    { id: 'growth-moments', label: '成长小册', title: '慢慢长大', line: book?.wish ? `${book.wish}——${book.name}` : growth.story,
      image: growth, echo: sample('meadow') ?? leads[4] ?? childPhoto, href: book ? archiveChildPath(book.id) : '/growth',
      action: book ? `翻开${book.name}的成长小册` : '打开成长小册',
      mood: archiveMoods.growth, print: [.11,-.11], echoAt: [.41,.17], composition:'low' },
    { id: 'future', label: '写给未来', title: '再抬一次头吧。', line: '小时候等过的那朵云，也许正经过另一片天空。',
      image: future, echo: sample('kite') ?? leads[5] ?? growth, href: archiveAlbumPath(future.albumId), action: demo ? '打开拍云的那一天' : '打开这一天',
      mood: chapterMoods['future'], print: [.167,-.035], echoAt: [.42,-.325], composition:'sky', scale:1.16 },
  ]
  return defaults.map(beat => {
    const chapter = chapters.find(row => row.id === beat.id)
    if (!chapter) return beat
    return {
      ...beat,
      image: (chapter.imageId && getPhoto(chapter.imageId)) || beat.image,
      echo: (chapter.echoId && getPhoto(chapter.echoId)) || beat.echo,
      foreground: chapter.foregroundId ? getPhoto(chapter.foregroundId) : undefined,
      title: chapter.title ?? beat.title, line: chapter.line ?? beat.line,
      caption: chapter.caption, echoCaption: chapter.echoCaption, foregroundCaption: chapter.foregroundCaption,
      mood: chapter.mood ?? beat.mood, href: chapter.href ?? beat.href,
      action: chapter.action ?? beat.action, customAction: Boolean(chapter.href || chapter.action),
    }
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
