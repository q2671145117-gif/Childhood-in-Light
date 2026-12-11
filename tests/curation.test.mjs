import test from 'node:test'
import assert from 'node:assert/strict'
import { buildJourney } from '../src/motion/journey.ts'
import { createArchive } from '../src/data/index.ts'
import { mockArchive } from '../src/data/mock.ts'
import { publicChapters } from '../src/data/chapters.ts'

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
