import { useId, useState } from 'react'
import ColorField from '../ColorField'
import {
  chapterNames,
  type ChapterEnvironment,
  type HomeChapter,
  type HomeStyle,
  type HomeStyleConfig,
  type Mood,
} from '../../data/chapters'
import { chapterMoods, defaultHomeEnvironment } from '../../motion/journey'
import { colorFields, environmentFields, type ChapterStyle, type StyleField } from './homeStyleModel'

const environmentRanges: Record<keyof ChapterEnvironment, [number, number]> = {
  intensity: [0, 1.5],
  warmth: [0, 1],
  brightness: [0.5, 1.45],
  grain: [0, 1],
  blur: [0, 1],
}
const colorKeys = Object.keys(colorFields) as (keyof Mood)[]
const lightKeys = Object.keys(environmentFields) as (keyof ChapterEnvironment)[]
type Props = {
  config: HomeStyleConfig
  chapter: HomeChapter
  override: ChapterStyle
  inheritedBackground?: string
  update: (next: HomeStyle) => void
  updateOverride: (next: ChapterStyle) => void
  applyToAll: (field: StyleField) => void
  close: () => void
}
function StyleFields({
  value,
  inheritedMood,
  inheritedLight,
  labelPrefix,
  update,
}: {
  value: HomeStyle
  inheritedMood: Mood
  inheritedLight: ChapterEnvironment
  labelPrefix: string
  update: (value: HomeStyle) => void
}) {
  const id = useId()
  return (
    <>
      {colorKeys.map((key) => (
        <ColorField
          key={key}
          label={labelPrefix + colorFields[key]}
          value={value.mood?.[key]}
          fallback={inheritedMood[key]}
          onChange={(color) => update({ ...value, mood: { ...value.mood, [key]: color } })}
        />
      ))}
      <details>
        <summary>{labelPrefix}环境光与质感</summary>
        <div className="studio-sliders">
          {lightKeys.map((key) => {
            const [min, max] = environmentRanges[key]
            const amount = value.environment?.[key] ?? inheritedLight[key] ?? 0
            return (
              <div key={key}>
                <label htmlFor={id + key}>{labelPrefix + environmentFields[key]}</label>
                <output>{+amount.toFixed(2)}</output>
                <input
                  id={id + key}
                  type="range"
                  min={min}
                  max={max}
                  step={0.01}
                  value={amount}
                  onChange={(event) =>
                    update({
                      ...value,
                      environment: { ...value.environment, [key]: event.currentTarget.valueAsNumber },
                    })
                  }
                />
              </div>
            )
          })}
        </div>
      </details>
    </>
  )
}
export default function HomeStyleControls({
  config,
  chapter,
  override,
  inheritedBackground,
  update,
  updateOverride,
  applyToAll,
  close,
}: Props) {
  const [scope, setScope] = useState<StyleField>('all')
  const [applied, setApplied] = useState('')
  const commonMood = {
    ...chapterMoods.opening,
    ...(inheritedBackground && { background: inheritedBackground }),
  }
  const chapterMood = {
    ...chapterMoods[chapter.id],
    ...(inheritedBackground && { background: inheritedBackground }),
    ...config.mood,
  }
  return (
    <section className="studio-inspector studio-home-style" aria-label="首页全局样式">
      <div className="studio-inspector-head">
        <h3>首页全局样式</h3>
        <button type="button" onClick={close}>
          返回属性
        </button>
      </div>
      <p className="studio-hint">统一调整首页六章的背景与环境光。</p>
      <StyleFields
        value={config}
        inheritedMood={commonMood}
        inheritedLight={defaultHomeEnvironment}
        labelPrefix=""
        update={(next) => {
          setApplied('')
          update(next)
        }}
      />
      <div className="studio-style-actions">
        <button
          type="button"
          onClick={() => {
            setApplied('')
            update({ environment: config.environment })
          }}
        >
          恢复默认配色
        </button>
        {Object.keys(config.environment ?? {}).length > 0 && (
          <button
            type="button"
            onClick={() => {
              setApplied('')
              update({ mood: config.mood })
            }}
          >
            恢复默认环境参数
          </button>
        )}
      </div>
      <section className="studio-style-sync" aria-label="清除章节覆盖">
        <label>
          同步范围
          <select
            aria-label="同步范围"
            value={scope}
            onChange={(event) => {
              setScope(event.currentTarget.value as StyleField)
              setApplied('')
            }}
          >
            <option value="all">全部环境样式</option>
            {colorKeys.map((key) => (
              <option key={key} value={key}>
                {colorFields[key]}
              </option>
            ))}
            {lightKeys.map((key) => (
              <option key={key} value={key}>
                {environmentFields[key]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            applyToAll(scope)
            setApplied('已让全部章节继承所选全局样式。')
          }}
        >
          应用至全部章节
        </button>
        <p className="studio-hint">清除所选样式的章节覆盖，保留照片、文案和构图。</p>
        {applied && (
          <p className="studio-hint" role="status">
            {applied}
          </p>
        )}
      </section>
      <section className="studio-style-chapter" aria-label="本章节样式">
        <h4>{chapterNames[chapter.id]} · 章节样式</h4>
        <label className="studio-check">
          <input
            type="checkbox"
            checked={override.useOwnStyle}
            onChange={(event) => {
              setApplied('')
              updateOverride({ ...override, useOwnStyle: event.currentTarget.checked })
            }}
          />
          本章节使用独立样式
        </label>
        {override.useOwnStyle && (
          <StyleFields
            value={override}
            inheritedMood={chapterMood}
            inheritedLight={{ ...defaultHomeEnvironment, ...config.environment }}
            labelPrefix="本章"
            update={(value) => updateOverride({ ...value, useOwnStyle: true })}
          />
        )}
        {(override.useOwnStyle || override.mood || override.environment) && (
          <button
            type="button"
            onClick={() => {
              setApplied('')
              updateOverride({ useOwnStyle: false })
            }}
          >
            恢复全局样式
          </button>
        )}
      </section>
    </section>
  )
}
