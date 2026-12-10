import { useEffect, useRef, type ReactNode } from 'react'

export function ContentDialog({
  title,
  close,
  children,
  busy = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="cms-record-dialog"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) close()
      }}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" disabled={busy} onClick={close} aria-label="关闭窗口">
          关闭
        </button>
      </header>
      {children}
    </dialog>
  )
}
