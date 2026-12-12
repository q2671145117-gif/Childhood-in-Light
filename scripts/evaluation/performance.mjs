// Supply one or two local production builds. Keep this run separate from screen capture.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const bases = process.argv.slice(2).map(base => new URL(base.replace(/\/?$/, '/')))
assert.ok(bases.length > 0 && bases.every(url => ['localhost', '127.0.0.1','[::1]'].includes(url.hostname)))
const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium' })
try {
  for (const route of ['albums/', 'growth/', 'growth/xiaoman/', 'search/', 'photo/?id=pinwheel']) {
    for (const base of bases) {
      const page = await browser.newPage({viewport:{width:1280,height:800},locale:'zh-CN'})
      await page.goto(new URL(route,base).href, {waitUntil:'networkidle'})
      await page.locator('main h1').first().waitFor({state:'attached'})
      await page.waitForTimeout(650)
      const sample = await page.evaluate(async () => {
        const media = performance.getEntriesByType('resource').filter(r => /\.webp(\?|$)/.test(r.name))
        const result = { images:media.length, KiB:Math.round(media.reduce((s,r) => s + r.encodedBodySize,0)/1024) }
        const distance = document.documentElement.scrollHeight - innerHeight
        if (distance < 150) return result
        const frames = []
        await new Promise(resolve => {
          function frame(now) {
            frames.push(now)
            const progress = (now - frames[0])/3000
            window.scrollTo(0,distance * (1 - Math.cos(2 * Math.PI * progress))/2)
            if (progress < 1) requestAnimationFrame(frame)
            else resolve()
          }
          requestAnimationFrame(frame)
        })
        const intervals = frames.slice(1).map((v,i) => v - frames[i]).sort((a,b) => a-b)
        return {
          ...result, frames:intervals.length,
          p95ms:intervals[Math.floor(.95 * intervals.length)].toFixed(1),
          over50ms:intervals.filter(ms => ms > 50.1).length,
        }
      })
      console.log(base.port, route, sample)
      await page.close()
    }
  }
} finally {
  await browser.close()
}
