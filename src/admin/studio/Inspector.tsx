import { useId } from 'react'
import { chapterNames, type HomeChapter, type LayerStyle, type TextStyle } from '../../data/chapters'
import type { Beat } from '../../motion/journey'
import ColorField from '../ColorField'
import { type ElementKey, type Device, type Slot, isSlot, slotName, slots, textNames, photoFields } from './model'

const destinations = new Map([
  ['/teacher', '周老师的镜头'],
  ['/young-photographers', '小小摄影师'],
  ['/albums', '时光相册'],
  ['/growth', '成长小册'],
  ['/updates', '最近更新'],
  ['/search', '全站搜索'],
  ['/', '首页'],
])

type NumericKey<T> = { [K in keyof T]-?: NonNullable<T[K]> extends number ? K : never }[keyof T]
type Axis<T> = [NumericKey<T>, string, number, number, number, number]
const geometry: Axis<LayerStyle>[] = [
  ['x', '水平位置', -30, 30, 0.1, 0],
  ['y', '垂直位置', -30, 30, 0.1, 0],
  ['scale', '大小', 0.5, 1.5, 0.01, 1],
  ['rotation', '倾斜角度', -16, 16, 0.5, 0],
  ['opacity', '透明度', 0, 1, 0.01, 1],
  ['depth', '空间深度', -0.4, 0.4, 0.01, 0],
  ['blur', '景深虚化', 0, 1, 0.01, 0],
  ['focusX', '焦点横坐标', 0, 100, 1, 50],
  ['focusY', '焦点纵坐标', 0, 100, 1, 50],
  ['zoom', '取景放大', 1, 2, 0.01, 1],
  ['z', '显示层级', -5, 5, 1, 0],
]
const typeAxes: Axis<TextStyle>[] = [
  ['x', '文字水平位置', -30, 30, 0.1, 0],
  ['y', '文字垂直位置', -30, 30, 0.1, 0],
  ['size', '字号倍率', 0.65, 1.45, 0.01, 1],
  ['weight', '字重', 300, 700, 50, 400],
  ['tracking', '字间距', -0.05, 0.25, 0.01, 0],
  ['leading', '行高', 0.95, 2, 0.05, 1.3],
]
function Sliders<T extends object>({
  axes,
  value,
  change,
}: {
  axes: Axis<T>[]
  value: T
  change: (key: keyof T, v: number) => void
}) {
  const prefix = useId()
  return (
    <div className="studio-sliders">
      {axes.map(([key, label, min, max, step, fallback]) => {
        const v = typeof value[key] === 'number' ? Number(value[key]) : fallback
        return (
          <div key={String(key)}>
            <label htmlFor={prefix + String(key)}>{label}</label>
            <output>{+v.toFixed(2)}</output>
            <input
              id={prefix + String(key)}
              type="range"
              min={min}
              max={max}
              step={step}
              value={v}
              onChange={(e) => change(key, e.currentTarget.valueAsNumber)}
            />
          </div>
        )
      })}
    </div>
  )
}
type Props = {
  chapter: HomeChapter
  defaults: Beat
  scene: Beat
  selected?: ElementKey
  device: Device
  patch: (value: Partial<HomeChapter>) => void
  choose: (slot?: Slot) => void
  deselect: () => void
  showStyle: () => void
  selectedName?: string
}
export default function Inspector({
  chapter: c,
  defaults,
  scene,
  selected,
  device,
  patch,
  choose,
  deselect,
  showStyle,
  selectedName,
}: Props) {
  const profile = device === 'mobile' ? 'mobile' : 'desktop'
  const slot = selected && isSlot(selected) ? selected : undefined,
    text = selected && !isSlot(selected) ? selected : undefined
  const layers = c.layers ?? {},
    typography = c.typography ?? {}
  const layer = slot ? (layers[slot]?.[profile] ?? {}) : {},
    type = text ? (typography[text]?.[profile] ?? {}) : {}
  function setLayer(change: Partial<LayerStyle>) {
    if (slot)
      patch({ layers: { ...layers, [slot]: { ...layers[slot], [profile]: { ...layer, ...change } } } })
  }
  function setType(change: Partial<TextStyle>) {
    if (text)
      patch({
        typography: {
          ...typography,
          [text]: { ...typography[text], [profile]: { ...type, ...change } },
        },
      })
  }
  const opening = c.id === 'opening' && !c.action?.trim() && !c.href
  const fallback = {
    title: defaults.title,
    subtitle: c.id === 'opening' ? '摄影与成长' : defaults.label,
    line: defaults.line,
    action: opening ? '沿着光走' : defaults.action,
    caption: '使用照片标题',
  }
  const target = c.href || (opening ? '/#perspectives' : defaults.href)
  const custom = !destinations.has(target) && !Object.hasOwn(chapterNames, target.slice(2))
  function editAction(action: string) {
    // The cinematic opening scrolls to the next chapter unless a link is explicitly set.
    patch(opening && action.trim() ? { action, href: target } : { action })
  }
  const destination = (
    <div className="studio-link">
      <label>
        按钮去向
        <select value={custom ? 'custom' : target} onChange={(event) => patch({ href: event.target.value })}>
          {[...destinations].map(([href, name]) => <option value={href} key={href}>{name}</option>)}
          <optgroup label="首页章节">
            {Object.entries(chapterNames).map(([id, name]) => (
              <option value={'/#' + id} key={id}>{'首页 · ' + name}</option>
            ))}
          </optgroup>
          {custom && <option value="custom">自定义站内链接</option>}
        </select>
      </label>
      <details open={custom || undefined}>
        <summary>指定档案链接</summary>
        <label>
          站内链接
          <input
            value={c.href ?? ''}
            placeholder={target}
            onChange={(e) => patch({ href: e.target.value })}
          />
        </label>
      </details>
      {(c.action || c.href) && <button type="button" onClick={() => patch({ action: undefined, href: undefined })}>恢复默认按钮</button>}
    </div>
  )
  const captionField =
    slot === 'echo' ? 'echoCaption' : slot === 'foreground' ? 'foregroundCaption' : 'caption'
  return (
    <aside className="studio-inspector" aria-label="选中元素属性">
      <div className="studio-inspector-head">
        <h3>{slot ? slotName(slot, c.id) : text ? textNames[text] : chapterNames[c.id]}</h3>

        <span>{profile === 'mobile' ? '手机构图' : '电脑构图'}</span>
      </div>
      {selected ? (
        <button type="button" className="studio-show-chapter" onClick={deselect}>返回章节内容</button>
      ) : (
        <>
          <div className="studio-replace" role="group" aria-label="直接换图">
            {slots(c.id).map((key) => {
              const photo = key === 'main' ? scene.image : scene[key]
              return (
                <button key={key} type="button" onClick={() => choose(key)}>
                  {photo ? (
                    <img src={photo.thumbSrc || photo.src} alt="" />
                  ) : (
                    <i style={{ background: 'linear-gradient(140deg,' + scene.mood.blob1 + ',' + scene.mood.background + ',' + scene.mood.blob2 + ')' }} />
                  )}
                  {key === 'background' ? '换背景' : '换' + slotName(key, c.id)}
                </button>
              )
            })}
          </div>
          <label>
            标题
            <input value={c.title ?? ''} maxLength={80} placeholder={fallback.title} onChange={(e) => patch({ title: e.target.value })} />
          </label>
          <label>
            副标题
            <input value={c.subtitle ?? ''} maxLength={80} placeholder={fallback.subtitle} onChange={(e) => patch({ subtitle: e.target.value })} />
          </label>
          <label>
            章节说明
            <textarea value={c.line ?? ''} rows={4} maxLength={360} placeholder={fallback.line} onChange={(e) => patch({ line: e.target.value })} />
          </label>
          <label>
            按钮文字
            <input value={c.action ?? ''} maxLength={40} placeholder={fallback.action} onChange={(e) => editAction(e.target.value)} />
          </label>
          {destination}
          <p className="studio-hint">留空沿用默认文案。选中画布上的照片或文字可调整构图。</p>
        </>
      )}
      {slot && (
        <>
          <label className="studio-image-name">
            当前图源
            <strong>{selectedName || (c[photoFields[slot]] ? '素材不可用' : '默认展览素材')}</strong>
          </label>
          <div className="studio-row">
            <button type="button" onClick={() => choose(slot)}>
              更换照片
            </button>
            {c[photoFields[slot]] && (
              <button type="button" onClick={() => patch({ [photoFields[slot]]: undefined })}>
                默认图源
              </button>
            )}
          </div>
          <label className="studio-check">
            <input
              type="checkbox"
              checked={!layer.hidden}
              onChange={(e) => setLayer({ hidden: !e.target.checked })}
            />
            显示图层
          </label>
          <Sliders axes={geometry.slice(0, 3)} value={layer} change={(k, v) => setLayer({ [k]: v })} />
          <details>
            <summary>高级空间与取景</summary>
            <Sliders axes={geometry.slice(3)} value={layer} change={(k, v) => setLayer({ [k]: v })} />
          </details>
          {slot !== 'background' && (
            <label>
              图注
              <input
                value={c[captionField] ?? ''}
                maxLength={120}
                onChange={(e) => patch({ [captionField]: e.target.value })}
                placeholder="使用默认图注"
              />
            </label>
          )}
          <button
            type="button"
            onClick={() =>
              patch({ layers: { ...layers, [slot]: { ...layers[slot], [profile]: undefined } } })
            }
          >
            恢复本图层构图
          </button>
        </>
      )}
      {text && (
        <>
          <label>
            {textNames[text]}文字
            <textarea
              data-studio-text-entry
              rows={text === 'line' ? 4 : 2}
              value={c[text] ?? ''}
              maxLength={text === 'line' ? 360 : text === 'action' ? 40 : text === 'caption' ? 120 : 80}
              placeholder={fallback[text]}
              onChange={(e) => text === 'action' ? editAction(e.target.value) : patch({ [text]: e.target.value })}
            />
          </label>
          {text === 'action' && destination}
          <label className="studio-check">
            <input
              type="checkbox"
              checked={!type.hidden}
              onChange={(e) => setType({ hidden: !e.target.checked })}
            />
            显示文字
          </label>
          <details>
            <summary>高级排版</summary>
            <label>
              字体
              <select
                value={type.font ?? ''}
                onChange={(e) => setType({ font: (e.target.value || undefined) as TextStyle['font'] })}
              >
                <option value="">章节默认</option>
                <option value="sans">无衬线</option>
                <option value="serif">衬线</option>
                <option value="system">系统字体</option>
              </select>
            </label>
            <label>
              对齐
              <select
                value={type.align ?? ''}
                onChange={(e) => setType({ align: (e.target.value || undefined) as TextStyle['align'] })}
              >
                <option value="">章节默认</option>
                <option value="left">左对齐</option>
                <option value="center">居中</option>
                <option value="right">右对齐</option>
              </select>
            </label>
            <ColorField
              label="文字颜色"
              value={type.color}
              fallback="#fcfcfa"
              onChange={(color) => setType({ color })}
            />
            <Sliders axes={typeAxes} value={type} change={(k, v) => setType({ [k]: v })} />
          </details>
          <button
            type="button"
            onClick={() =>
              patch({
                typography: { ...typography, [text]: { ...typography[text], [profile]: undefined } },
              })
            }
          >
            恢复文字排版
          </button>
        </>
      )}
      {(!selected || slot === 'background') && (
        <button type="button" onClick={showStyle}>
          背景与环境光
        </button>
      )}
    </aside>
  )
}
