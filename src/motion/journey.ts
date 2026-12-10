import { futurePhoto, getPhoto, getAlbum, homeExhibits, homePerspectives, type Photo } from '../data'

const leads = homeExhibits()
const perspectives = homePerspectives()
const photo = (id: string) => getPhoto(id) ?? leads[0]
const light = (background: string, blob1: string, blob2: string) => ({ background, blob1, blob2 })

interface Beat {
  id: string
  label: string
  title: string
  line: string
  image: Photo
  echo: Photo
  href: string
  action: string
  mood: ReturnType<typeof light>
  print: readonly [number, number]
  echoAt: readonly [number, number]
  composition: "left" | "right" | "low" | "sky"
  scale?: number
}
const date = getAlbum('2024-09-22')
export const beats = [
  { id: 'opening', label: '序章', title: '童年有光', line: '风从木廊外吹来。阿木举着红风车，跑进了阳光里。',
    image: leads[0], echo: photo('prism'), href: '/teacher', action: '进入老师的展厅',
    mood: light('#101c1d','#645336','#24434a'), print: [.19,.005], echoAt: [.41,-.265], composition:'left' },
  { id: 'perspectives', label: '两种目光', title: '水面有光', line: '周老师记得雨靴先落进水里。阿木在岸边，看着水纹慢慢散开。',
    image: perspectives?.teacher ?? photo('stream'), echo: photo('rain-boots'), href: '/teacher', action: '周老师的镜头',
    mood: light('#142625','#465c46','#86704d'), print: [-.17,.06], echoAt: [.28,-.27], composition:'right', scale:1.06 },
  { id: 'little-view', label: '小小摄影师', title: '把相机放低一点', line: '纸船的船头有一点歪。它还是出发了，我给它拍了第一张航海照片。',
    image: perspectives?.child ?? photo('boat'), echo: photo('cosmos'), href: '/young-photographers', action: '小小摄影师',
    mood: light('#1d2b24','#68744f','#3a6180'), print: [.189,-.065], echoAt: [-.34,.26], composition:'left' },
  { id: 'memories', label: '时光相册', title: '留在这一天', line: '台阶上还有半级空位。他们挨着坐下，等泡泡飞过来。',
    image: photo('friends'), echo: photo('bubbles'), href: date ? '/albums/' + date.id : '/albums', action: date ? '打开这一天' : '时光相册',
    mood: light('#242824','#8c6349','#526956'), print: [-.19,-.055], echoAt: [.33,-.30], composition:'right' },
  { id: 'growth-moments', label: '成长小册', title: '慢慢长大', line: '想记住每一种野花的名字。——小满',
    image: photo('window'), echo: photo('meadow'), href: '/growth/xiaoman', action: '翻开小满的成长小册',
    mood: light('#39372b','#b28c69','#7a8790'), print: [.11,-.11], echoAt: [.41,.17], composition:'low' },
  { id: 'future', label: '写给未来', title: '再抬一次头吧。', line: '小时候等过的那朵云，也许正经过另一片天空。',
    image: futurePhoto() ?? photo('clouds'), echo: photo('kite'), href: '/albums/' + (futurePhoto() ?? photo('clouds')).albumId, action: '打开拍云的那一天',
    mood: light('#395365','#adbdcb','#9b87a2'), print: [.167,-.035], echoAt: [.42,-.325], composition:'sky', scale:1.16 },
] as readonly Beat[]

export const moods = beats.map(beat => beat.mood)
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
