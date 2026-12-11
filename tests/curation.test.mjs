import test from 'node:test'
import assert from 'node:assert/strict'
import { blendHomeEnvironment, buildJourney } from '../src/motion/journey.ts'
import { createArchive } from '../src/data/index.ts'
import { mockArchive } from '../src/data/mock.ts'
import { publicChapters } from '../src/data/chapters.ts'
import { moodBlend } from '../src/motion/atmosphere/mood.ts'

const live = (i) => ({
  ...mockArchive.photos[i % mockArchive.photos.length],
  id: 'cms-' + i,
  title: '未命名作品',
  story: '日常记录',
  home: true,
  homeRank: i,
})
const empty = { photos: [], children: [], albums: [] }

test('普通发布 0/1/3/10/100 张时，六章选片、文案和默认构图保持一致', () => {
  const baseline = buildJourney(createArchive(empty))
  assert.equal(baseline.length, 6)
  assert.ok(baseline.every((b) => b.image.exhibitionAsset && b.echo.exhibitionAsset))
  const planes = baseline.flatMap((b) => [b.image.id, b.echo.id])
  assert.equal(new Set(planes).size, 12)
  assert.equal(baseline[0].foreground.id, baseline[1].image.id)
  for (const size of [0, 1, 3, 10, 100]) {
    const archive = createArchive({ ...empty, photos: Array.from({ length: size }, (_, i) => live(i)) })
    assert.deepEqual(buildJourney(archive), baseline)
    assert.equal(archive.photos.length, size)
    assert.equal(archive.getPhoto(baseline[0].image.id), undefined)
  }
})

test('独立图位只读明确选片；一次撤回退回该图位的内置展材', () => {
  const chosen = live(0)
  const chapter = { id: 'opening', imageId: chosen.id, backgroundId: chosen.id, title: '晨光' }
  const drafts = [{ id: 'future', title: '不能公开', visibility: 'private' }]
  const archive = {
    ...empty,
    photos: [chosen],
    chapters: publicChapters([chapter, ...drafts], new Set([chosen.id])),
  }
  const [first] = buildJourney(createArchive(archive))
  assert.equal(first.image, chosen)
  assert.equal(first.background, chosen)
  assert.equal(first.title, '晨光')
  assert.equal(first.echo.id, 'exhibit:prism')
  assert.equal(first.foreground.id, 'exhibit:stream')
  const [withdrawn] = buildJourney(
    createArchive({ ...archive, photos: [], chapters: publicChapters([chapter], new Set()) }),
  )
  assert.equal(withdrawn.image.id, 'exhibit:pinwheel')
  assert.equal(withdrawn.background, undefined)
  assert.equal(withdrawn.title, '晨光')
})

test('桌面和手机策展参数分开校验，丢弃非公开资产与任意样式', () => {
  const [chapter] = publicChapters(
    [
      {
        id: 'opening',
        version: 2,
        backgroundId: 'secret',
        layers: {
          main: {
            desktop: { scale: 12, rotation: -80, css: 'url(secret)', opacity: -4 },
            mobile: { x: 12, scale: 0.8 },
          },
          url: 'about:blank',
        },
        typography: {
          title: { desktop: { color: 'red', size: 99, font: 'serif', hidden: false } },
          css: 'position:fixed',
        },
        environment: { brightness: 0.85, grain: -1, external: 'x' },
      },
    ],
    new Set(),
  )
  assert.equal(chapter.backgroundId, undefined)
  assert.deepEqual(chapter.layers, {
    main: { desktop: { scale: 1.5, rotation: -16, opacity: 0 }, mobile: { x: 12, scale: 0.8 } },
  })
  assert.deepEqual(chapter.typography, {
    title: { desktop: { size: 1.45, hidden: false, font: 'serif' } },
  })
  assert.deepEqual(chapter.environment, { brightness: 0.85, grain: 0 })
})

test('首页全局配色和环境应用六章，只有明确启用的章节可覆盖单项', () => {
  const mood = { background: '#202f34', blob1: '#836654', blob2: '#556583' }
  const environment = { warmth: .2, intensity: .75, brightness: .85, blur: .4, grain: .6 }
  const chapters = [
    { id: 'opening', mood: { background: '#303030' }, environment: { intensity: 1.4 } },
    { id: 'future', useOwnStyle: true, mood: { blob1: '#7e6f97' }, title: '未来的云' },
  ]
  const siteAppearance = { background: '#151818' }
  const homeStyle = { mood, environment }
  const journey = buildJourney(createArchive({ ...empty, chapters, siteAppearance, homeStyle }))
  assert.deepEqual(journey.map(beat => beat.mood.background), Array(6).fill(mood.background))
  assert.deepEqual(journey.map(beat => beat.environment), Array(6).fill(environment))
  assert.equal(journey[5].mood.blob1, '#7e6f97')
  assert.equal(journey[0].mood.blob1, mood.blob1)

  const restored = buildJourney(createArchive({ ...empty, chapters, siteAppearance, homeStyle: {
    mood, environment, overrides: {
      perspectives: { useOwnStyle: true, mood: { blob2: '#968673' }, environment: { brightness: .9 } },
      future: { useOwnStyle: false, mood: { blob1: '#7e6f97' } },
    },
  } }))
  assert.equal(restored[1].mood.blob2, '#968673')
  assert.equal(restored[1].environment.brightness, .9)
  assert.equal(restored[1].environment.grain, environment.grain)
  assert.equal(restored[5].mood.blob1, mood.blob1)
  for (const [i, beat] of restored.entries()) {
    assert.equal(beat.title, journey[i].title)
    assert.deepEqual(beat.image, journey[i].image)
    assert.deepEqual(beat.print, journey[i].print)
  }
  const inherited = buildJourney(createArchive({ ...empty, siteAppearance, homeStyle: { mood: { blob1: mood.blob1 } } }))
  assert.ok(inherited.every(beat => beat.mood.background === siteAppearance.background && beat.mood.blob1 === mood.blob1))
})

test('环境光沿镜头进度平滑插值，往返采用同一位置的样式', () => {
  const initial = { intensity: .4, blur: .2, grain: .3, brightness: .8, warmth: .3 }
  const own = { intensity: 1.2, blur: .6, grain: .7, brightness: 1.2, warmth: .7 }
  const styles = [initial, own, initial]
  const at = progress => {
    const {index, next, blend} = moodBlend(progress, styles.length)
    return blendHomeEnvironment(styles[index], styles[next], blend, 0)
  }
  assert.deepEqual(at(0), initial)
  assert.deepEqual(at(.5), own)
  assert.deepEqual(at(1), initial)
  assert.deepEqual(at(.25), at(.75))
  assert.equal(at(.25).blur, .4)
  for (const key of Object.keys(own)) {
    assert.ok(Math.abs(at(.5001)[key] - own[key]) < .001)
    assert.ok(Math.abs(at(.4999)[key] - own[key]) < .001)
  }
})
