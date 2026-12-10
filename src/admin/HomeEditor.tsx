import { chapterMoods as defaultMoods } from '../motion/journey'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ArchiveData } from '../data'
import { chapterHref, chapterNames, publicChapters, type ChapterId, type HomeChapter, type Mood } from '../data/chapters'
import { client, type CmsItem } from './client'
import { privateStorage } from './privateStorage'
import { ContentDialog } from './ContentDialog'
import { labelOf, errorText, runContentAction } from './contentActions'
import { previewArchive } from './previewArchive'
import './home-editor.css'

type Props = {section:'home'|'future'; items:CmsItem[]; onDone:()=>void}
type Slot = 'imageId'|'echoId'|'foregroundId'
const names: Record<Slot,string> = {imageId:'主图',echoId:'副图',foregroundId:'左侧副图（雨靴位置）'}
const colors: [keyof Mood,string][] = [['background','底色'],['blob1','环境光一'],['blob2','环境光二']]
const pageSize = 18

function useThumbnails(rows:CmsItem[]) {
  const [links,setLinks] = useState(new Map<string,string>())
  const [error,setError] = useState('')
  useEffect(() => {
    let current = true
    const paths = rows.map(row => row.media_key + '/thumb.webp')
    setLinks(new Map())
    setError('')
    if (paths.length) void privateStorage.createSignedUrls(paths,180).then(({data,error}) => {
      if (!current) return
      if (error || !data) setError('缩略图暂时无法读取，仍可按标题选择。')
      else setLinks(new Map(data.filter(row => row.signedUrl && row.path).map(row => [row.path!,row.signedUrl!])))
    }).catch(() => { if (current) setError('缩略图暂时无法读取，仍可按标题选择。') })
    return () => { current = false }
  },[rows])
  return {links,error}
}

function PhotoPicker({rows, choose, close}: {rows:CmsItem[]; choose:(id:string)=>void; close:()=>void}) {
  const [query,setQuery] = useState('')
  const [page,setPage] = useState(0)
  const filtered = useMemo(() => {
    const key = query.trim().toLocaleLowerCase()
    return rows.filter(row => !key || [row.id,row.data.title,row.data.activity,row.data.takenAt].some(value => String(value ?? '').toLocaleLowerCase().includes(key)))
  },[rows,query])
  const visible = useMemo(() => filtered.slice(page * pageSize, (page + 1) * pageSize),[filtered,page])
  const {links:thumbnails,error} = useThumbnails(visible)
  return <ContentDialog title="选择章节照片" close={close}>
    <label>查找照片<input type="search" autoFocus placeholder="作品名、活动、拍摄日或照片编号" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label>
    {error && <p role="status">{error}</p>}
    <div className="cms-photo-choices">{visible.map(row => {
      const src = thumbnails.get(row.media_key + '/thumb.webp')
      return <button type="button" key={row.id} onClick={()=>choose(row.id)}>{src && <img src={src} alt="" referrerPolicy="no-referrer"/>}<strong>{labelOf(row)}</strong><small>{row.data.takenAt} · {row.status === 'published' ? '已发布' : '草稿'}</small></button>
    })}</div>
    {!visible.length && <p>没有符合条件的照片。</p>}
    <div className="cms-editor-actions"><button disabled={!page} onClick={()=>setPage(page-1)}>上一页</button>
      <span>{page + 1} / {Math.max(1,Math.ceil(filtered.length/pageSize))}</span>
      <button disabled={(page+1)*pageSize>=filtered.length} onClick={()=>setPage(page+1)}>下一页</button></div>
  </ContentDialog>
}

function Preview({archive,chapter,close}:{archive:ArchiveData;chapter:ChapterId;close:()=>void}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [token] = useState(() => crypto.randomUUID())
  useEffect(() => {
    function receive(e:MessageEvent) {
      const viewer = frame.current?.contentWindow
      if (!viewer || e.origin !== location.origin || e.source !== viewer || e.data?.type !== 'cms:preview-ready' || e.data.token !== token) return
      viewer.postMessage({type:'cms:draft', token, archive, chapter},location.origin)
    }
    window.addEventListener('message',receive)
    return () => window.removeEventListener('message',receive)
  },[archive,chapter,token])
  return <ContentDialog title="首页草稿预览" close={close}><p>可在画面内滚动查看各章节。私密预览图的签名有效期为五分钟。</p>
    <iframe className="cms-draft-frame" ref={frame} referrerPolicy="no-referrer" title="实际摄影空间预览"
      src={import.meta.env.BASE_URL + 'admin/?draftPreview=' + token}/></ContentDialog>
}

function ChapterForm({id,entry,items,onDone,notice}:{id:ChapterId;entry?:CmsItem;items:CmsItem[];onDone:()=>void;notice:(s:string)=>void}) {
  const [draft,setDraft] = useState<HomeChapter>(() => ({...entry?.data,id}))
  const [slot,setSlot] = useState<Slot|null>(null)
  const [archive,setArchive] = useState<ArchiveData|null>(null)
  const [consent,setConsent] = useState(false)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const rows = useMemo(()=>items.filter(row=>!row.deleted_at && row.kind==='photo' && row.media_key),[items])
  const byId = useMemo(()=>new Map(rows.map(row=>[row.id,row])),[rows])
  const selectedRows = useMemo(() => [draft.imageId,draft.echoId,draft.foregroundId].flatMap(value => {
    const row = value && byId.get(value)
    return row ? [row] : []
  }),[byId,draft.imageId,draft.echoId,draft.foregroundId])
  const {links:thumbnails} = useThumbnails(selectedRows)
  const slots: Slot[] = id === 'opening' ? ['imageId','foregroundId','echoId'] : ['imageId','echoId']
  const mood = draft.mood ?? defaultMoods[id]
  const change = (patch:Partial<HomeChapter>) => { setDraft(previous=>({...previous,...patch})); setConsent(false); notice(''); setError('') }
  function normalized(value:HomeChapter = draft) {
    const photoIds = new Set(byId.keys())
    const albumIds = new Set(items.filter(row=>!row.deleted_at && row.kind==='album').map(row=>row.id))
    const childIds = new Set(items.filter(row=>!row.deleted_at && row.kind==='child').map(row=>row.id))
    if (value.href?.trim() && !chapterHref(value.href.trim(),photoIds,albumIds,childIds)) {
      throw new Error('请输入有效的站内页面或已存在的档案链接。')
    }
    for (const key of slots) if (value[key] && !byId.has(value[key]!)) throw new Error('所选照片已移入回收站，请重新选择。')
    return publicChapters([{...value,visibility:undefined,href:value.href?.trim()}],photoIds,albumIds,childIds)[0]
  }
  async function submit(mode:'preview'|'draft'|'publish') {
    if (busy) return
    setBusy(true); setError(''); notice('')
    let saved = false
    try {
      const clean = normalized()
      if (mode === 'preview') { setArchive(await previewArchive(items,clean)); return }
      if (mode === 'publish') {
        if (!consent) throw new Error('请先确认公开授权。')
        const unready = slots.find(key => clean[key] && byId.get(clean[key]!)?.status !== 'published')
        if (unready) throw new Error('请先在全部照片中发布选中的照片，再发布章节。')
        if (clean.href) {
          const liveIds = (kind:CmsItem['kind']) => new Set(items.filter(row =>
            row.kind === kind && !row.deleted_at && row.status === 'published' && (kind !== 'child' || row.data.searchable === true)
          ).map(row => row.id))
          if (!chapterHref(clean.href,liveIds('photo'),liveIds('album'),liveIds('child'))) {
            throw new Error('链接所指的档案还未公开，请先发布或更换链接。')
          }
        }
      }
      const {id:chapter,...fields} = clean
      await runContentAction('cms_save_items',{p_items:[{id:chapter,kind:'chapter',expected_updated_at:entry?.updated_at ?? null,
        data:{...fields,visibility:mode === 'publish' ? 'public' : entry?.data.visibility ?? 'private'}}]})
      saved = true
      if (mode === 'publish') {
        const latest = await client.from('cms_items').select('data,updated_at').eq('kind','chapter').eq('id',chapter).single()
        if (latest.error) throw latest.error
        if (JSON.stringify(normalized({...latest.data.data,id:chapter})) !== JSON.stringify(clean)) {
          throw new Error('本章已在另一处修改，请刷新并重新审核后发布。')
        }
        await runContentAction('cms_change',{p_action:'publish',p_targets:[{kind:'chapter',id:chapter,expected_updated_at:latest.data.updated_at}],p_consent:true})
      }
      notice(mode === 'publish' ? '本章已发布。访客下次读取公开档案时即可看到更新。' : '本章草稿已保存。')
    } catch (e) {
      const message = errorText(e)
      if (saved) notice('草稿已保存，发布未完成。' + message)
      else setError(message)
    } finally {
      setBusy(false)
      if (saved) onDone()
    }
  }
  return <section className="cms-panel cms-chapter-form"><header><h2>{chapterNames[id]}</h2><small>{entry?.status==='published' ? '已发布' : entry ? '已存草稿' : '沿用策展配置'}</small></header>
    <div className="cms-chapter-images">{slots.map(key => {
      const selected = draft[key] ? byId.get(draft[key]!) : undefined
      const thumb = selected && thumbnails.get(selected.media_key + '/thumb.webp')
      const name = id==='opening' && key==='echoId' ? '右上副图（纱幔位置）' : names[key]
      const caption = key==='imageId' ? 'caption' : key==='echoId' ? 'echoCaption' : 'foregroundCaption'
      return <fieldset key={key} disabled={busy}><legend>{name}</legend>{thumb && <img className="cms-chapter-thumb" src={thumb} alt="" referrerPolicy="no-referrer"/>}<strong>{selected ? labelOf(selected) : '自动选片'}</strong>
        <div className="cms-editor-actions"><button type="button" disabled={busy} onClick={()=>setSlot(key)}>选择{name}</button>
          {draft[key] && <button type="button" onClick={()=>change({[key]:undefined})}>恢复自动</button>}</div>
        <label>{name}图注<input maxLength={120} placeholder="沿用作品标题" value={draft[caption] ?? ''} onChange={e=>change({[caption]:e.target.value})}/></label>
      </fieldset>
    })}</div>
    <fieldset disabled={busy} className="cms-chapter-words"><legend>文字与跳转</legend>
      <label>章节标题<input maxLength={80} value={draft.title ?? ''} placeholder="沿用策展标题" onChange={e=>change({title:e.target.value})}/></label>
      <label>章节文案<textarea rows={3} maxLength={360} value={draft.line ?? ''} placeholder="沿用策展文案" onChange={e=>change({line:e.target.value})}/></label>
      <label>跳转链接<input placeholder="例如 /teacher 或 /albums/?date=2025-06-01" value={draft.href ?? ''} onChange={e=>change({href:e.target.value})}/></label>
      <label>按钮文字<input maxLength={40} value={draft.action ?? ''} placeholder="沿用策展按钮" onChange={e=>change({action:e.target.value})}/></label></fieldset>
    <fieldset className="cms-chapter-colors" disabled={busy}><legend>背景环境色</legend>{colors.map(([key,name])=>
      <label key={key}>{name}<input type="color" value={mood[key]} onChange={e=>change({mood:{...mood,[key]:e.target.value}})}/></label>)}
      {draft.mood && <button onClick={()=>change({mood:undefined})}>还原章节配色</button>}</fieldset>
    <label className="cms-check"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/>已核实本章文字、影像与公开展示范围的授权</label>
    {error && <p role="alert" className="cms-error">{error}</p>}
    <div className="cms-editor-actions"><button disabled={busy} onClick={()=>void submit('preview')}>预览实际首页</button>
      <button disabled={busy} onClick={()=>void submit('draft')}>保存章节草稿</button>
      <button className="primary" disabled={busy || !consent} onClick={()=>void submit('publish')}>发布本章</button></div>
    {slot && <PhotoPicker rows={rows} close={()=>setSlot(null)} choose={value=>{change({[slot]:value});setSlot(null)}}/>}
    {archive && <Preview archive={archive} chapter={id} close={()=>setArchive(null)}/>}
  </section>
}

export default function HomeEditor({section,items,onDone}:Props) {
  const [selected,setSelected] = useState<ChapterId>(section==='future'?'future':'opening')
  const [message,setMessage] = useState('')
  const entry = items.find(row=>row.kind==='chapter' && row.id===selected && !row.deleted_at)
  return <div className="cms-home-editor">{section==='home' && <label className="cms-chapter-select">选择首页章节<select value={selected} onChange={e=>{setSelected(e.target.value as ChapterId);setMessage('')}}>
    {Object.entries(chapterNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>}
    {message && <p role="status">{message}</p>}
    <ChapterForm key={selected + ':' + (entry?.updated_at ?? '')} id={selected} entry={entry} items={items} onDone={onDone} notice={setMessage}/>
  </div>
}
