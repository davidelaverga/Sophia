import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export function B2Panel({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const close = () => setOpen(false)
    window.addEventListener('pagehide', close)
    return () => window.removeEventListener('pagehide', close)
  }, [])
  return (
    <details
      className="retained-b2"
      open={open}
      onToggle={(event) => {
        if (event.target === event.currentTarget) setOpen(event.currentTarget.open)
      }}
    >
      <summary>{title}</summary>
      {open && children}
    </details>
  )
}

type Issue = 'file' | 'download' | 'verify' | null

export function useOperation(current: () => boolean) {
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState<Issue>(null)
  const active = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => active.current?.abort(), [])
  const run = async (failure: Issue, operation: (signal: AbortSignal) => Promise<() => void>) => {
    if (active.current || !current()) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setIssue(null)
    try {
      const finish = await operation(controller.signal)
      if (!controller.signal.aborted && current()) finish()
    } catch {
      if (!controller.signal.aborted) setIssue(failure)
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  return { run, busy, issue }
}

export function B2File({ busy, select, label }: { busy: boolean; select: (file: File) => void; label: string }) {
  const inputId = useId()
  return (
    <>
      <label htmlFor={inputId}>{label}</label>
      <input
        id={inputId}
        className="b2-packet"
        type="file"
        accept=".json,application/json"
        disabled={busy}
        onChange={(event) => {
          const { files } = event.currentTarget
          const file = files?.length === 1 ? files.item(0) : null
          event.currentTarget.value = ''
          if (file) select(file)
        }}
      />
    </>
  )
}
