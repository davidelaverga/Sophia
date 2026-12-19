// One Idempotency-Key per user intent (api/README): kept for an explicit retry after an unknown
// outcome, discarded as soon as the server answers definitively. Never retries on its own.
import { useRef, useState } from 'react'
import { ApiError } from './client.ts'

export type AdmissionState<A, R> =
  | { status: 'idle' }
  | { status: 'sending'; args: A }
  | { status: 'done'; args: A; result: R }
  /** No reply: the request may have been recorded. Retry reuses the same key. */
  | { status: 'unknown'; args: A }
  | { status: 'rejected'; args: A; error: ApiError }

export interface Admission<A, R> {
  state: AdmissionState<A, R>
  /** New intent, new key. Resolves to the result, or undefined when not admitted. */
  submit: (args: A) => Promise<R | undefined>
  /** Same intent, same key, after an unknown outcome. */
  retry: () => Promise<R | undefined>
  /**
   * A form's one press (pressFor): while an outcome is unknown, the open intent again, with its own arguments and key,
   * so pressing the form's button can never make a second record; otherwise a new intent.
   */
  send: (args: A) => Promise<R | undefined>
  reset: () => void
}

/** What a form's press does: after no reply, only the open intent may go again. */
export const pressFor = (status: AdmissionState<unknown, unknown>['status']): 'retry' | 'submit' =>
  status === 'unknown' ? 'retry' : 'submit'

const noReply = () => new ApiError(0, 'outcome_unknown', 'No reply from Sophia', 'same_admission_key')

/** An intent sent with no reply before this page (a reload, held-in-tab.ts): its key and its arguments. */
export interface Resumed<A> {
  key: string
  args: A
}

/** `resumed`: the intent this page starts with as unknown, so the press sends it again under its key. */
export function useAdmission<A, R>(
  send: (key: string, args: A) => Promise<R>,
  resumed: Resumed<A> | null = null,
  beforeSubmit?: (intent: Resumed<A>) => boolean,
): Admission<A, R> {
  const [state, setState] = useState<AdmissionState<A, R>>(() =>
    resumed ? { status: 'unknown', args: resumed.args } : { status: 'idle' },
  )
  const key = useRef<string | null>(resumed?.key ?? null)

  const run = async (args: A, intentKey: string): Promise<R | undefined> => {
    key.current = intentKey
    setState({ status: 'sending', args })
    try {
      const result = await send(intentKey, args)
      key.current = null
      setState({ status: 'done', args, result })
      return result
    } catch (err: unknown) {
      const error = err instanceof ApiError ? err : noReply()
      if (error.retry === 'same_admission_key') {
        setState({ status: 'unknown', args })
      } else {
        key.current = null
        setState({ status: 'rejected', args, error })
      }
      return undefined
    }
  }

  const submit = async (args: A) => {
    const intent = { key: crypto.randomUUID(), args }
    if (beforeSubmit && !beforeSubmit(intent)) return undefined
    return run(args, intent.key)
  }
  const retry = () =>
    state.status === 'unknown' && key.current ? run(state.args, key.current) : Promise.resolve(undefined)
  return {
    state,
    submit,
    retry,
    send: (args) => (pressFor(state.status) === 'retry' ? retry() : submit(args)),
    reset: () => setState({ status: 'idle' }),
  }
}
