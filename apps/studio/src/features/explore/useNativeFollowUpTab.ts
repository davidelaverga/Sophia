import { useEffect, useState } from 'react'
import type { HeldAt } from '../../app/held-in-tab.ts'
import {
  beginDesignTabWrite,
  changeNativeTab,
  designTabIsSubmitting,
  observeDesignTab,
  readNativeTab,
  type NativeTab,
} from './native-design-tab.ts'

const same = <T>(a: NativeTab<T>, b: NativeTab<T>, decode: (value: unknown) => T | null) =>
  JSON.stringify(decode(a) ?? a) === JSON.stringify(decode(b) ?? b)

export function useNativeFollowUpTab<T>(
  { account, part, project, path }: HeldAt,
  visible: boolean,
  decode: (value: unknown) => T | null,
) {
  const at = { account, part, project, ...(path ? { path } : {}) }
  const [record, setRecord] = useState(() => readNativeTab(at, decode))
  const [sending, setSending] = useState(() => designTabIsSubmitting(at))
  useEffect(() => {
    if (!visible) return undefined
    const scope = { account, part, project, ...(path ? { path } : {}) }
    const sync = () => {
      const current = readNativeTab(scope, decode)
      setRecord((cached) => (same(cached, current, decode) ? cached : current))
      setSending(designTabIsSubmitting(scope))
    }
    const stop = observeDesignTab(scope, sync)
    sync()
    return stop
  }, [account, part, project, path, visible, decode])
  const begin = (intent: T) => {
    if (!visible) return null
    const current = readNativeTab(at, decode)
    if (!same(record, current, decode)) {
      setRecord(current)
      return null
    }
    const finish = beginDesignTabWrite(at)
    if (!finish) return null
    if (!changeNativeTab(at, record, intent, decode)) {
      finish()
      setRecord({ kind: 'blocked' })
      return null
    }
    setRecord(intent)
    return finish
  }
  return { record, setRecord, sending, begin }
}
