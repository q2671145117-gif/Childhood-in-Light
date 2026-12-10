import type { Album, ArchiveData, Child, Photo } from './types.ts'

// 全部昵称、拍摄归属、日期、故事均为虚构样例。图片是独立创作的示意图像。
export const themes = ['人物与表情', '奔跑与游戏', '朋友与陪伴', '日常生活', '四季与校园', '小小创作'] as const

const albums: Album[] = [
  { id: '2025-06-01', date: '2025-06-01', title: '和夏天一起奔跑', coverId: 'kite', story: '风把草地吹出一道道波纹。我们带上风筝、小飞机和相机，一直走到鞋尖沾满草籽。' },
  { id: '2025-04-19', date: '2025-04-19', title: '春水上的纸船', coverId: 'boat', story: '雨后的水面托起第一只纸船。岸边有人画下今天的天气，有人蹲下来替小船留影。', homeStory: true },
  { id: '2025-02-23', date: '2025-02-23', title: '窗边的慢时光', coverId: 'window', story: '午后的光慢慢挪过窗沿，停在书页上，又落进了一碗橘子里。' },
  { id: '2024-09-22', date: '2024-09-22', title: '一起数泡泡', coverId: 'friends', story: '树叶还是绿的。台阶上并排坐下的两个人，都想知道泡泡究竟能飞到哪里。' },
]

const children: Child[] = [
  {
    id: 'xiaoman', name: '小满', coverId: 'meadow', wish: '想记住每一种野花的名字。', homeStory: true,
    letter: '长大以后，走路也可以慢一点，好看清草丛里的小东西。',
    entries: [
      { date: '2024-09-22', text: '给身边的小伙伴腾出半级台阶，一起等泡泡飞过来。' },
      { date: '2025-02-23', text: '今天读完一页，又翻回去，给喜欢的那幅插画多留了一会儿。' },
      { date: '2025-06-01', text: '第一次把镜头放到花朵下面。原来一片花瓣也可以遮住太阳。' },
    ],
  },
  {
    id: 'amu', name: '阿木', coverId: 'kite', wish: '希望我的小飞机能乘上真正的风。',
    letter: '要是以后走得很远，请记得那条可以放纸船的小溪。',
    entries: [
      { date: '2024-09-22', text: '吹出一串小泡泡，还招呼朋友过来一起数。' },
      { date: '2025-04-19', text: '把自己折的小船轻轻放在水面，蹲在岸边，一直看它漂到弯道。' },
      { date: '2025-06-01', text: '跑累了就躺在草地上，把一大团云收进了相机。' },
    ],
  },
]

// 日期相册以拍摄日为 ID。封面、人物和摄影者都通过 ID 引用同一张照片。
type Shot = Omit<Photo, 'src' | 'albumId' | 'width' | 'height'> & {
  dimensions?: readonly [width: number, height: number]
  thumbnailWidth?: number
  atmosphere?: boolean
}

const base = import.meta.env?.BASE_URL ?? '/'

function photo({ dimensions: [width, height] = [768, 512], thumbnailWidth, atmosphere, ...shot }: Shot): Photo {
  const src = `${base}photos/${shot.id}.webp`
  const preview = `${base}exhibit/thumbs/${shot.id}.webp`
  const previewWidth = thumbnailWidth ?? 320
  const srcSet = shot.srcSet ?? `${preview} ${previewWidth}w, ${src} ${width}w`
  const atmosphereSources = atmosphere ? {
    ambientSrc: `${base}exhibit/atmosphere/${shot.id}-ambient.webp`,
    focusSrc: `${base}exhibit/atmosphere/${shot.id}-focus.webp`,
  } : {}
  const album = albums.find(row => row.date === shot.takenAt)
  return { visibility: 'public', publishedAt: `${shot.takenAt}T10:00:00+08:00`,
    activity: album?.title, ...shot, ...atmosphereSources, width, height, src, srcSet, thumbSrc: preview, albumId: shot.takenAt }
}

const photos: Photo[] = [
  photo({
    id: 'prism', atmosphere: true, dimensions: [1024, 1536], thumbnailWidth: 544, takenAt: '2025-06-01', publishedAt: '2026-12-10T09:30:00+08:00',
    photographerType: 'teacher', photographerId: 'zhou', subjectIds: [],
    theme: '日常生活', teacherGroup: 'daily', featured: false, home: true, homeRank: 8, title: '把光捧一会儿',
    story: '风把薄布吹得鼓起来。两只手伸过去，阳光透过布面，落在指尖。',
    alt: '两只小手伸向随风飘动的淡紫色薄布，暖色阳光照亮布纹和指尖。',
  }),
  photo({
    id: 'pinwheel', openingCrop: { x: 80, y: 50 }, atmosphere: true, dimensions: [1672, 941], thumbnailWidth: 768, takenAt: '2025-06-01',
    photographerType: 'teacher', photographerId: 'zhou', subjectIds: ['amu'],
    theme: '奔跑与游戏', teacherGroup: 'activity', featured: true, home: true, homeRank: 1, title: '追风的下午',
    story: '木廊下没有风。阿木举着红风车跑进阳光，纸叶一下子转了起来。',
    alt: '木廊外的阳光里，阿木举着红色纸风车向前奔跑，身后拖着长长的影子。',
  }),
  photo({
    id: 'hero', atmosphere: true, dimensions: [1942, 809], thumbnailWidth: 144, takenAt: '2025-06-01', photographerType: 'teacher', photographerId: 'zhou', subjectIds: ['amu'],
    theme: '奔跑与游戏', teacherGroup: 'activity', featured: true, home: true, homeRank: 2, title: '把风装进翅膀',
    story: '小飞机还在手里，风已经从翅膀下穿了过去。这一刻，比起飞还要令人期待。', alt: '阳光照过草地，孩子举起一架模型飞机。',
  }),
  photo({
    id: 'meadow', atmosphere: true, thumbnailWidth: 138, takenAt: '2025-06-01', photographerType: 'teacher', photographerId: 'zhou', subjectIds: ['xiaoman'],
    theme: '四季与校园', teacherGroup: 'portrait', featured: true, home: true, homeRank: 4, title: '草地里的悄悄话',
    story: '小满蹲在一圈小白花中间，听到呼唤就抬头笑起来。风从花丛那头跑过来，吹起了她的头发。', alt: '穿嫩黄色上衣的孩子在小白花间抬头笑起来。',
  }),
  photo({
    id: 'cosmos', atmosphere: true, thumbnailWidth: 138, takenAt: '2025-06-01', galleryCover: true, photographerType: 'child', photographerId: 'xiaoman', subjectIds: [],
    theme: '花草', featured: true, home: true, homeRank: 5, title: '小花也有一片天',
    story: '我把相机放低了一点，才看到，花瓣里面也有光。', alt: '从低处望向迎着光的粉色波斯菊。',
  }),
  photo({
    id: 'kite', atmosphere: true, takenAt: '2025-06-01', photographerType: 'teacher', photographerId: 'zhou', subjectIds: ['amu'],
    theme: '奔跑与游戏', teacherGroup: 'activity', featured: true, home: true, title: '风筝拉了我一下',
    story: '等了好一会儿，手里的线终于轻轻绷紧。阿木往前迈了一步，就跟着风跑了起来。', alt: '孩子在开阔的草地上放风筝。',
  }),
  photo({
    id: 'clouds', atmosphere: true, takenAt: '2025-06-01', photographerType: 'child', photographerId: 'amu', subjectIds: [],
    theme: '天空', featured: false, home: false, title: '一团慢吞吞的云',
    story: '我等它变成一只小熊。按下去的时候，它又像一条鱼了。', alt: '湛蓝天空中漂着软绵绵的白云。',
  }),
  photo({
    id: 'stream', atmosphere: true, takenAt: '2025-04-19', photographerType: 'teacher', photographerId: 'zhou', subjectIds: ['amu'],
    theme: '奔跑与游戏', teacherGroup: 'activity', featured: true, home: true, homePerspective: true, title: '往水里迈一步',
    story: '靴子试探着落下去，水纹从脚边一圈圈荡开。阿木回头说，原来这条小溪这么浅。', alt: '孩子穿着雨靴站在浅浅的溪水里。',
  }),
  photo({
    id: 'rain-boots', atmosphere: true, dimensions: [768, 1152], thumbnailWidth: 61, takenAt: '2025-04-19', photographerType: 'teacher', photographerId: 'zhou', subjectIds: [],
    theme: '日常生活', teacherGroup: 'daily', featured: false, home: true, homeRank: 3, title: '雨停以后',
    story: '雨停了，门边的两只小靴子还沾着水。地上的光晃了一下，又安静下来。',
    alt: '一双砖红色雨靴和一把合拢的米色雨伞靠在墙边，湿地面映着门外的光。',
  }),
  photo({
    id: 'boat', atmosphere: true, takenAt: '2025-04-19', photographerType: 'child', photographerId: 'amu', creatorId: 'amu', subjectIds: [],
    theme: '小发现', featured: true, home: false, homePerspective: true, title: '我当了一回船长',
    story: '纸船的船头有一点歪。它还是出发了，我给它拍了第一张航海照片。', alt: '折好的纸船浮在有细小涟漪的水面。',
  }),
  photo({
    id: 'painting', atmosphere: true, takenAt: '2025-04-19', publishedAt: '2026-12-10T08:30:00+08:00', photographerType: 'teacher', photographerId: 'zhou', creatorId: 'xiaoman', subjectIds: [],
    theme: '小小创作', teacherGroup: 'painting', featured: true, home: false, title: '画一个晴天',
    story: '小满给画里的草地添上了太阳。等水彩干透，我们一起把这张晴天留下来。', alt: '窗边的木桌上铺着一幅草地水彩画，旁边放着画笔和颜料。',
  }),
  photo({
    id: 'cardboard-bus', atmosphere: true, originalSrc: `${base}photos/originals/cardboard-bus.webp`, takenAt: '2025-04-19', downloadAllowed: true,
    photographerType: 'teacher', photographerId: 'zhou', creatorId: 'amu', subjectIds: [],
    theme: '小小创作', teacherGroup: 'handcraft', featured: true, home: false, title: '红顶小巴士',
    story: '阿木给纸盒剪了几扇小窗，又贴上红纸当车顶。巴士还没开，阳光先坐了进去。',
    alt: '一辆顶着红纸车顶的纸板小巴士停在阳光照亮的木桌上。',
  }),
  photo({
    id: 'window', atmosphere: true, takenAt: '2025-02-23', galleryCover: true, photographerType: 'teacher', photographerId: 'zhou', subjectIds: ['xiaoman'],
    theme: '日常生活', teacherGroup: 'daily', featured: true, home: true, title: '再读一页',
    story: '窗边的光刚好照到书页的一角。小满翻得很慢，像给故事里的每一个人都留了说话的时间。', alt: '一个孩子在窗边低头读书。',
  }),
  photo({
    id: 'oranges', atmosphere: true, takenAt: '2025-02-23', photographerType: 'child', photographerId: 'xiaoman', subjectIds: [],
    theme: '小发现', featured: false, home: false, title: '一碗小太阳',
    story: '今天的太阳有好多个，挤在碗里。拍完以后，我分了一个给你。', alt: '一只碗里装着暖橙色的橘子。',
  }),
  photo({
    id: 'friends', atmosphere: true, takenAt: '2024-09-22', photographerType: 'teacher', photographerId: 'zhou', subjectIds: ['xiaoman', 'amu'],
    theme: '朋友与陪伴', teacherGroup: 'portrait', featured: true, home: true, title: '这里给你坐',
    story: '台阶上正好还有一个位置。两个人挨着坐下，把今天看到的事情从头讲起。', alt: '两个孩子肩并肩坐在户外的台阶上。',
  }),
  photo({
    id: 'bubbles', atmosphere: true, takenAt: '2024-09-22', photographerType: 'teacher', photographerId: 'zhou', subjectIds: ['amu'],
    theme: '人物与表情', teacherGroup: 'portrait', featured: true, home: false, title: '屏住呼吸的一秒',
    story: '嘴巴轻轻一吹，透明的泡泡接连跑出来。阿木盯着最小的那一个，舍不得眨眼。', alt: '孩子正在户外轻轻吹出肥皂泡。',
  }),
  photo({
    id: 'leaves', atmosphere: true, takenAt: '2024-09-22', photographerType: 'child', photographerId: 'amu', subjectIds: [],
    theme: '花草', featured: false, home: false, title: '叶子的小路',
    story: '太阳穿过来的时候，每一片叶子上都有好多条路。小蚂蚁会选哪一条呢？', alt: '阳光从绿叶背面透过来，叶脉清晰可见。',
  }),
]

export const mockArchive: ArchiveData = {
  photos,
  albums: albums.map(album => ({ ...album, visibility: 'public', publishedAt: `${album.date}T12:00:00+08:00` })),
  children: children.map(child => ({ ...child, visibility: 'public', searchable: true,
    publishedAt: '2025-06-01T12:00:00+08:00', updatedAt: child.homeStory ? '2026-12-10T09:00:00+08:00' : undefined })),
  futurePhotoId: 'clouds',
}
