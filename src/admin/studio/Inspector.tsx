import { useId } from 'react'
import type { HomeChapter, LayerStyle, TextStyle, ChapterEnvironment } from '../../data/chapters'
import { chapterMoods } from '../../motion/journey'
import { type ElementKey, type Device, isSlot, slotName, textNames, photoFields } from './model'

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
const envAxes: Axis<ChapterEnvironment>[] = [
  ['warmth', '暖金光晕', 0, 1, 0.01, 0],
  ['brightness', '背景亮度', 0.5, 1.45, 0.01, 1],
  ['grain', '胶片颗粒', 0, 1, 0.01, 0],
  ['blur', '背景虚化', 0, 1, 0.01, 0],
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
  selected?: ElementKey
  device: Device
  patch: (value: Partial<HomeChapter>) => void
  choose: () => void
  selectedName?: string
}
export default function Inspector({ chapter: c, selected, device, patch, choose, selectedName }: Props) {
  const profile = device === 'mobile' ? 'mobile' : 'desktop'
  const mood = c.mood ?? chapterMoods[c.id]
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
  const valueKey = text === 'action' ? 'action' : text
  const captionField =
    slot === 'echo' ? 'echoCaption' : slot === 'foreground' ? 'foregroundCaption' : 'caption'
  return (
    <aside className="studio-inspector" aria-label="选中元素属性">
      <div className="studio-inspector-head">
        <h3>{slot ? slotName(slot, c.id) : text ? textNames[text] : '章节属性'}</h3>

        <span>{profile === 'mobile' ? '手机构图' : '电脑构图'}</span>
      </div>
      {!selected && <p className="studio-hint">在画布或图层面板选择照片、文字，即可编辑。</p>}
      {slot && (
        <>
          <label className="studio-image-name">
            当前图源
            <strong>{selectedName || (c[photoFields[slot]] ? '素材不可用' : '默认展览素材')}</strong>
          </label>
          <div className="studio-row">
            <button type="button" onClick={choose}>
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
              value={valueKey ? (c[valueKey] ?? '') : ''}
              maxLength={text === 'line' ? 360 : text === 'action' ? 40 : text === 'caption' ? 120 : 80}
              placeholder="沿用策展默认文字"
              onChange={(e) => patch({ [valueKey!]: e.target.value })}
            />
          </label>
          {text === 'action' && (
            <label>
              站内链接
              <input
                value={c.href ?? ''}
                placeholder="/teacher"
                onChange={(e) => patch({ href: e.target.value })}
              />
            </label>
          )}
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
            <label className="studio-color">
              文字颜色
              <input
                type="color"
                value={type.color ?? '#fcfcfa'}
                onChange={(e) => setType({ color: e.target.value })}
              />
            </label>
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
      <details open={slot === 'background' || undefined}>
        <summary>背景与环境光</summary>
        {(['background', 'blob1', 'blob2'] as const).map((k, i) => (
          <label className="studio-color" key={k}>
            {['主背景色', '环境色一', '环境色二'][i]}
            <input
              type="color"
              value={mood[k]}
              onChange={(e) => patch({ mood: { ...mood, [k]: e.target.value } })}
            />
          </label>
        ))}
        <details>
          <summary>高级光线与虚化</summary>
          <Sliders
            axes={envAxes}
            value={c.environment ?? {}}
            change={(k, v) => patch({ environment: { ...c.environment, [k]: v } })}
          />
        </details>
        <button onClick={() => patch({ environment: undefined, mood: undefined })}>恢复默认环境</button>
      </details>
    </aside>
  )
}
