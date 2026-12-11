import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { Copy, RotateCcw } from 'lucide-react'
import './color-field.css'

const presets = ['#111C1D', '#314749', '#61736A', '#8C6349', '#A8BAC5', '#D2AD70', '#EFE5D4', '#FCFCFA']
const toHex = (value: string) => {
  const hex = value.trim().replace(/^#/, '').toUpperCase()
  if (/^[0-9A-F]{6}$/.test(hex)) return '#' + hex
  if (/^[0-9A-F]{3}$/.test(hex)) return '#' + Array.from(hex, (digit) => digit + digit).join('')
}

export default function ColorField({ label, value, fallback, onChange }: {
  label: string
  value?: string
  fallback: string
  onChange: (hex?: string) => void
}) {
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const [entry, setEntry] = useState<string>()
  const [status, setStatus] = useState('')
  const [invalid, setInvalid] = useState(false)
  const saved = toHex(value ?? '')
  const effective = saved ?? toHex(fallback) ?? presets[0]

  function choose(color?: string) {
    setEntry(undefined)
    setInvalid(false)
    setStatus('')
    if (color !== saved) onChange(color)
  }

  function update(text: string) {
    setEntry(text)
    setInvalid(false)
    setStatus('')
    if (/^#?[0-9A-F]{6}$/i.test(text.trim())) {
      const color = toHex(text)
      if (color !== saved) onChange(color)
    }
  }

  function commit() {
    if (entry === undefined) return
    const color = toHex(entry)
    if (color) {
      choose(color)
    } else {
      setInvalid(true)
      setStatus('请输入 3 位或 6 位 HEX 颜色。')
    }
  }

  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      commit()
    }
    if (event.key === 'Escape' && entry !== undefined) {
      event.preventDefault()
      setEntry(undefined)
      setStatus('')
      setInvalid(false)
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(effective)
      setStatus('已复制 ' + effective)
    } catch {
      setEntry(undefined)
      requestAnimationFrame(() => {
        field.current?.focus()
        field.current?.select()
      })
      setStatus('已选中 HEX 值，可用系统快捷键复制。')
    }
  }

  return (
    <div className="cms-color-field" role="group" aria-labelledby={id + '-label'}>
      <label id={id + '-label'} htmlFor={id}>{label}</label>
      <div className="cms-color-row">
        <input
          className="cms-color-well"
          type="color"
          aria-label={label + '色块'}
          value={effective}
          onChange={(event) => choose(toHex(event.target.value))}
        />
        <input
          ref={field}
          id={id}
          className="cms-color-hex"
          type="text"
          value={entry ?? effective}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={12}
          aria-label={label + ' HEX'}
          aria-invalid={invalid || undefined}
          aria-describedby={status ? id + '-status' : undefined}
          onChange={(event) => update(event.target.value)}
          onBlur={commit}
          onKeyDown={keyboard}
        />
        <button type="button" title="复制颜色" aria-label={'复制' + label + '颜色'} onClick={() => void copy()}>
          <Copy size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          title="恢复默认配色"
          aria-label={'恢复' + label + '默认配色'}
          disabled={value === undefined}
          onClick={() => choose()}
        >
          <RotateCcw size={14} aria-hidden="true" />
        </button>
      </div>
      <details className="cms-color-presets">
        <summary>常用颜色</summary>
        <div aria-label={label + '常用颜色'}>
          {presets.map((color) => (
            <button
              key={color}
              type="button"
              title={color}
              aria-label={'使用 ' + color}
              aria-pressed={color === effective}
              onClick={() => choose(color)}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      </details>
      {status && <small id={id + '-status'} role="status" data-invalid={invalid || undefined}>{status}</small>}
    </div>
  )
}
