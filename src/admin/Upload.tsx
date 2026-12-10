import { useEffect, useRef, useState } from 'react'
import { newUploadIdentity, photoAccept, supportedPhotoName, uploadPhoto } from './media'
import './upload.css'

type State = 'waiting' | 'running' | 'saved' | 'duplicate' | 'failed'
type Entry = { identity: ReturnType<typeof newUploadIdentity>; file: File; state: State; percent: number; message?: string }
const stateText: Record<State, string> = { waiting: '待导入', running: '处理中', saved: '已存为草稿', duplicate: '已跳过重复照片', failed: '需要重试' }
const pageSize = 25

export default function Upload({ onDone, defaults }: {
  onDone: () => void
  defaults?: { photographerLabel?: string; activity?: string }
}) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [running, setRunning] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [date, setDate] = useState('')
  const [activity, setActivity] = useState<string | undefined>()
  const [overrideDate, setOverrideDate] = useState(false)
  const [notice, setNotice] = useState('')
  const [page, setPage] = useState(0)
  const busy = useRef(false), mounted = useRef(true), folderInput = useRef<HTMLInputElement>(null)
  const finished = useRef(onDone)
  finished.current = onDone
  useEffect(() => {
    mounted.current = true
    folderInput.current?.setAttribute('webkitdirectory', '')
    function warn(event: BeforeUnloadEvent) { if (busy.current) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => { mounted.current = false; window.removeEventListener('beforeunload', warn) }
  }, [])

  function addFiles(files: FileList | null) {
    if (!files || busy.current) return
    const list = Array.from(files)
    const accepted = list.filter(file => supportedPhotoName(file.name) || /^image\/(jpeg|png|webp)$/.test(file.type))
    const additions: Entry[] = accepted.map(file => ({ file, identity: newUploadIdentity(), state: 'waiting', percent: 0 }))
    setEntries(previous => [...previous, ...additions])
    setNotice(`已加入 ${accepted.length} 张${list.length > accepted.length ? `，已略过 ${list.length - accepted.length} 个不支持的文件` : ''}。`)
  }
  function update(entry: Entry, patch: Partial<Entry>) {
    if (mounted.current) setEntries(items => items.map(item => item.identity.id === entry.identity.id ? { ...item, ...patch } : item))
  }
  async function run(batch: Entry[]) {
    if (busy.current || !batch.length) return
    if (overrideDate && !date) { setNotice('请先选择统一使用的拍摄日期。'); return }
    busy.current = true; setRunning(true); setNotice('正在导入，请保持此页面打开。')
    const settings = { date, activity: activity ?? defaults?.activity ?? '', photographerLabel: defaults?.photographerLabel, overrideDate }
    let cursor = 0, saved = 0, duplicates = 0, failed = 0
    async function worker() {
      while (mounted.current && cursor < batch.length) {
        const entry = batch[cursor++]
        update(entry, { state: 'running', percent: 1, message: undefined })
        try {
          const result = await uploadPhoto(entry.file, entry.identity, settings, percent => update(entry, { percent }))
          if (result === 'duplicate') duplicates++; else saved++
          update(entry, { state: result === 'duplicate' ? 'duplicate' : 'saved', percent: 100 })
        } catch (error) {
          failed++; update(entry, { state: 'failed', message: error instanceof Error ? error.message : '无法导入，请重试。' })
        }
      }
    }
    // Limit simultaneous image decodes on smaller screens and bound memory use on desktops.
    await Promise.all(Array.from({length: Math.min(batch.length, matchMedia('(max-width: 700px)').matches ? 1 : 3)}, worker))
    busy.current = false
    if (mounted.current) {
      setRunning(false); setNotice(`本次导入完成。已保存 ${saved} 张，重复 ${duplicates} 张，失败 ${failed} 张。`)
      if (saved) finished.current()
    }
  }
  const waiting = entries.filter(item => item.state === 'waiting'), failed = entries.filter(item => item.state === 'failed')
  const pages = Math.max(1, Math.ceil(entries.length / pageSize)), current = Math.min(page, pages - 1)
  const visible = entries.slice(current * pageSize, (current + 1) * pageSize)
  return <section className="cms-upload" aria-label="照片批量导入">
    <div className={`cms-drop${dragging ? ' dragging' : ''}`} onDragOver={e => {e.preventDefault(); if (!busy.current) setDragging(true)}}
      onDragLeave={() => setDragging(false)} onDrop={e => {e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files)}}>
      <h2>把照片拖到这里</h2><p>支持 JPG、PNG、WebP，可一次选择整个活动的照片。每张最大 64 MB。</p>
      <div className="cms-upload-actions"><label className="cms-upload-picker">选择照片<input type="file" aria-label="选择照片" multiple accept={photoAccept} disabled={running}
        onChange={e => {addFiles(e.currentTarget.files); e.currentTarget.value = ''}} /></label>
      <label className="cms-upload-picker alternate">选择文件夹<input type="file" aria-label="选择文件夹" multiple ref={folderInput} disabled={running}
        onChange={e => {addFiles(e.currentTarget.files); e.currentTarget.value = ''}} /></label></div>
    </div>
    <fieldset disabled={running} className="cms-import-options"><legend>本批照片</legend>
      <label>批量拍摄日期<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
      <label>活动名称<input value={activity ?? defaults?.activity ?? ''} maxLength={160} placeholder="选填" onChange={e => setActivity(e.target.value)} /></label>
      <label className="cms-upload-check"><input type="checkbox" checked={overrideDate} onChange={e => setOverrideDate(e.target.checked)}/>所有照片统一使用此日期</label>
      <p>默认读取照片中的拍摄日期。缺少日期的照片使用批量拍摄日期。导入后可在「全部照片」统一编辑摄影来源与分类。</p>
    </fieldset>
    <div className="cms-queue-title"><h2>导入队列 <small>{entries.length} 张</small></h2><div className="cms-upload-actions">
      <button type="button" disabled={running || !waiting.length} onClick={() => void run(waiting)}>开始导入{waiting.length ? `（${waiting.length}）` : ''}</button>
      {failed.length > 0 && <button type="button" disabled={running} onClick={() => void run(failed)}>重试失败项（{failed.length}）</button>}
      {entries.length > 0 && <button type="button" disabled={running} onClick={() => {setEntries([]); setPage(0); setNotice('已清空本页队列。')}}>清空队列</button>}
    </div></div>
    <p role="status">{notice || '上传的照片先保存为私密草稿。'}</p>
    {visible.length > 0 && <ul className="cms-upload-list">{visible.map(item => <li key={item.identity.id}>
      <span className="cms-file-name">{item.file.name}</span>
      <span className="cms-file-state">{item.state === 'running' ? `${stateText.running} ${item.percent}%` : stateText[item.state]}</span>
      {item.state === 'running' && <progress aria-label={`${item.file.name} 导入进度`} max={100} value={item.percent} />}
      {item.message && <span className="cms-file-error">{item.message}</span>}
      {item.state === 'failed' && <button type="button" disabled={running} onClick={() => void run([item])}>重试此项</button>}
    </li>)}</ul>}
    {pages > 1 && <nav className="cms-upload-pages" aria-label="导入队列分页"><button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>上一页</button>
      <span>第 {current + 1} / {pages} 页</span><button type="button" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>下一页</button></nav>}
  </section>
}
