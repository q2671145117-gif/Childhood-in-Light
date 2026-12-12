/**
 * Build a network-free HTML proof from the existing synthetic archive.
 * node /path/to/build.mjs /path/to/Childhood-in-Light /path/to/output
 * Requires npm ci in the source tree. No remote or .env configuration is loaded.
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, cpSync } from 'node:fs'
import { join, resolve, relative } from 'node:path'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'

const root = resolve(process.argv[2] || process.cwd())
const here = resolve(process.argv[3] || join(root, 'test-results/offline'))
const out = join(here, 'edition')
const read = path => readFileSync(join(root, path), 'utf8')
const sourceRequire = createRequire(join(root, 'package.json'))
const { build } = sourceRequire('esbuild')
const { zipSync } = sourceRequire('fflate')
mkdirSync(out, { recursive: true })
// Verify the known demonstration set from 8ade29f even in a shallow or ZIP checkout.
// Never scan the developer's working tree or include extra photographs.
const ids = 'boat bubbles cardboard-bus clouds cosmos friends hero kite leaves meadow oranges painting pinwheel prism rain-boots stream window'.split(' ')
const assetPaths = ids.flatMap(id => [
  'photos/' + id + '.webp', 'exhibit/thumbs/' + id + '.webp',
  'exhibit/atmosphere/' + id + '-ambient.webp', 'exhibit/atmosphere/' + id + '-focus.webp',
]).concat('photos/originals/cardboard-bus.webp').sort()
const photos = {}
const digest = createHash('sha256')
for (const path of assetPaths) {
  const bytes = readFileSync(join(root, 'public', path))
  digest.update(path).update(bytes)
  photos[path] = bytes.toString('base64')
}
if (digest.digest('hex') !== '2c05c99c82078a79abd7fdab3feaad66295ef99af85c6ea5db325c442ebc97e1' ||
  createHash('sha256').update(read('src/data/mock.ts').replaceAll('\r\n', '\n')).digest('hex') !==
    '14713e9171321c8f6a83a1e96372ba05f22ce9325c84d4f65ee42a0ace9cf419') {
  throw Error('Unreviewed change to sample photos or mock data. Refusing to package.')
}
const escScript = js => js.replace(/<\/script/gi, '<\\/script')
const escStyle = css => css.replace(/<\/style/gi, '<\\/style')
const must = (input, before, after) => {
  const result = input.replace(before, () => after)
  if (result === input) throw Error('Check offline adapter ' + before)
  return result
}
const gallerySlot = join(here, 'frame')
function adapt(file, source) {
  if (file === 'src/main.tsx') {
    source = source.replaceAll('BrowserRouter','HashRouter').replace(/^import .*CatalogGate.*$/m,'')
    source = must(source, '<CatalogGate render={() => <App/>}/>', '<OfflineAnchors/><App/>')
    source += `
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
function OfflineAnchors() {
  const current = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    function follow(event) {
      const hash = event.target.closest?.('a[href^="#"]')?.getAttribute('href')
      if (!hash || hash.startsWith('#/') || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      if (hash === current.hash) document.getElementById(hash.slice(1))?.scrollIntoView()
      else navigate({pathname:current.pathname, search:current.search, hash}, {state:current.state})
    }
    document.addEventListener('click',follow)
    return () => document.removeEventListener('click',follow)
  }, [current, navigate])
  return null
}`
  }
  if (file === 'src/data/mock.ts') {
    source += `
for (const photo of mockArchive.photos) {
  for (const field of ['src','thumbSrc','originalSrc','ambientSrc','focusSrc']) {
    if (photo[field]) photo[field] = window.__webp(photo[field])
  }
  if (photo.srcSet) photo.srcSet = photo.srcSet.split(', ').map(item => {
    const [path,width] = item.split(' ')
    return window.__webp(path)+' '+width
  }).join(', ')
}`
  }
  if (file === 'src/data/index.ts') {
    source = must(source, /const configuredEndpoint = .*/, 'const configuredEndpoint = undefined')
  }
  if (file === 'src/pages/gallery-original/OriginalRoom.tsx') {
    source = must(source, /src=\{import.meta.env.BASE_URL \+ 'gallery\/index.html'\}/, 'srcDoc={window.__gallery}')
  }
  if (file === 'src/pages/gallery-original/formations/index.ts') {
    source = must(source, /const indexUrl = new URL\(import.meta.env.BASE_URL, location.origin\)/, 'const indexUrl = new URL(parent.location.href)')
    source = must(source, /link.href = new URL\(mode === 'home'.+/, "link.href = new URL(mode === 'home' ? '#/' : '#/teacher/?view=' + mode, indexUrl).href")
  }
  if (file === 'src/pages/gallery-original/frame.ts') {
    source = must(source, /const base = new URL\(import.meta.env.BASE_URL, window.location.origin\)/, "const base = new URL('#/',parent.location.href)")
    source = must(source, /const room = new URL\(input.kind === 'teacher'.+/, "const room = new URL(input.kind === 'teacher' ? '#/teacher/' : '#/young-photographers/', base)")
  }
  if (file === 'src/components/PhotoNotes.tsx') {
    source = must(source, /const shareUrl = new URL\(publicPhotoPath.+/, "const shareUrl = new URL('#' + publicPhotoPath(photo.id), window.location.href)")
    source = source.replaceAll('复制作品链接','复制本机链接')
  }
  if (file === 'src/components/MotionRoutes.tsx') {
    source = source.replace("location.hash === '#' + id", "location.hash.endsWith('#' + id)")
  }
  source = source.replaceAll('new URLSearchParams(window.location.search)', 'new URLSearchParams(window.__query())')
  if (file === 'src/pages/Find.tsx') source = source.replaceAll('new URLSearchParams(location.search)', 'new URLSearchParams(window.__query())')
  return source
}
const proof = {
  name:'offline-preview',
  setup(api) {
    api.onResolve({filter:/\?raw$/}, args => ({ path: resolve(args.resolveDir,args.path.slice(0,-4)), namespace:'raw' }))
    api.onLoad({filter:/.*/,namespace:'raw'}, args => ({ contents:readFileSync(args.path,'utf8'),loader:'text' }))
    api.onLoad({filter:/[\\/]src[\\/].*\.tsx?$/}, args => {
      const file = relative(root,args.path).replaceAll('\\','/')
      if (!file.startsWith('src/')) return
      const contents = adapt(file, read(file))
      return { contents, loader:file.endsWith('.tsx') ? 'tsx' : 'ts' }
    })
  }
}
async function bundle(entry) {
  const result = await build({
    absWorkingDir:root, entryPoints:[entry], write:false, bundle:true, minify:true, jsx:'automatic',
    target:['chrome120','safari17.4'], format:'iife', charset:'utf8', loader:{'.woff2':'dataurl'}, legalComments:'inline',
    outfile:gallerySlot+'.js', plugins:[proof], metafile:true,
    define: { 'process.env.NODE_ENV':'"production"', 'import.meta.env':JSON.stringify({BASE_URL:'/',MODE:'production',DEV:false,PROD:true}) }
  })
  for (const name of Object.keys(result.metafile.inputs)) {
    if (name.includes('src/admin/') || name.includes('@supabase/')) throw Error('Admin dependency in preview: '+name)
  }
  return Object.fromEntries(result.outputFiles.map(f=>[f.path.endsWith('.js')?'js':'css',f.text]))
}
const [front,frame] = await Promise.all([bundle('src/main.tsx'),bundle('src/pages/gallery-original/frame.ts')])
const gallery = must(read('gallery/index.html'), /<script type="module".+<\/script>/, '<script>'+escScript(frame.js)+'</script>')
  .replace('</head>',()=>'<style>'+escStyle(frame.css)+'</style></head>')
const startup = `
(() => {
  const files = ${JSON.stringify(photos)}
  const urls = new Map()
  window.__webp = name => {
    const path = name.replace(/^\\//,'')
    if (!Object.hasOwn(files,path)) throw Error('Missing exhibition sample '+path)
    if (!urls.has(path)) {
      const bytes = Uint8Array.from(atob(files[path]), ch => ch.charCodeAt(0))
      urls.set(path, URL.createObjectURL(new Blob([bytes],{type:'image/webp'})))
      files[path] = null
    }
    return urls.get(path)
  }
  window.__query = () => new URL(location.hash.slice(1) || '/',location.href).search
  window.__gallery = ${JSON.stringify(gallery)}
})()
`
const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; font-src data:; frame-src 'self' about:; connect-src 'none'; base-uri 'none'; form-action 'none'"
const titles = readdirSync(join(root,'public/licenses')).filter(path=>path.endsWith('.txt')).sort()
const notices = titles.map(path=>'\n'+path+'\n'+read('public/licenses/'+path)).join('\n')
const licenseBlock = '<script type="text/plain" id="licenses">'+escScript(notices)+'</script>'
let html = read('index.html')
html = must(html, '<meta charset="UTF-8" />', '<meta charset="UTF-8" />\n<meta http-equiv="Content-Security-Policy" content="'+csp+'"/>')
html = must(html, 'href="/folio.svg"', 'href="data:image/svg+xml;base64,'+Buffer.from(read('public/folio.svg')).toString('base64')+'"')
html = must(html, /if \(location.pathname.replace\(.+location.hash\) return/, "if (location.hash && location.hash !== '#/') return")
html = must(html, "const base = '%BASE_URL%'", "const base = '/'")
html = must(html, 'const find = path => base + path', 'const find = path => window.__webp(path)')
html = must(html, '<script>', '<style>'+escStyle(front.css)+'</style>\n<script>'+escScript(startup)+'</script>\n<script>')
html = must(html, /<script type="module".+<\/script>/, '<script>'+escScript(front.js)+'</script>\n'+licenseBlock)
const readme = [
  '童年有光　｜　离线体验版',
  '',
  '先解压，双击 index.html。建议使用最新的 Chrome 或 Edge。无需账号、网络或本地服务器。',
  '体验首页、双摄影展厅、时光相册、成长小册、搜索与作品详情。展厅开场后可选网格或列表。',
  '此文件只含项目自带的合成示例影像、虚构人物和日期。未接入后台、云端图库或正式网站。',
  '“复制本机链接”生成本机文件地址，移动文件后需要重新复制，请勿外发。',
  '开源许可见 licenses 文件夹，亦随 index.html 一起内嵌。',
].join('\r\n')+'\r\n'
writeFileSync(join(out,'index.html'),html)
writeFileSync(join(out,'README.txt'),'\uFEFF'+readme)
cpSync(join(root,'public/licenses'),join(out,'licenses'),{recursive:true})
const files = {}
for (const path of ['index.html','README.txt',...titles.map(s=>'licenses/'+s)]) {
  files[path] = readFileSync(join(out,path))
}
const zip = zipSync(files,{level:7,mtime:new Date(2025,5,1)})
writeFileSync(join(here,'Childhood-in-Light-offline.zip'),zip)
console.log('HTML', Buffer.byteLength(html), 'ZIP', zip.length, 'assets',assetPaths.length, 'hash', createHash('sha256').update(zip).digest('hex'))
