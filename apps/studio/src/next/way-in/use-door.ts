// The sign-in's own state (docs/plans/one-moment.md): the address, its email on the way, and what went wrong. It asks the same of
// Auth as ever (app/auth.ts): one email with a link and a code, and that code checked.
import { useCallback, useRef, useState } from 'react'
import { CODE_NOT_CONFIRMED, FIRST_EMAIL_NOT_CONFIRMED } from '../../app/auth-words.ts'
import { endsWithin } from '../../app/deadline.ts'
import { NOT_AN_ADDRESS, plausibleEmail } from '../../app/mail-home.ts'
import { AUTH_LIMIT_MS, sendInTime } from '../../app/send-again.ts'
import { says } from './her.ts'
import { WORDS } from './words.ts'

export interface Ports {
  send: (email: string) => Promise<void>
  verify: (email: string, code: string) => Promise<void>
}
export interface Trouble {
  words: string
  /** What was written is wrong, and not the way it went. */
  field: boolean
}
const wordsOf = (error: unknown, otherwise: string) => (error instanceof Error ? error.message : otherwise)

/** Something that goes and comes back: what went wrong is said, and she says no. */
function useGoing() {
  const [going, setGoing] = useState(false)
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const out = useRef(false)
  const wrong = useCallback((words: string, field: boolean) => {
    setTrouble({ words, field })
    says('no')
  }, [])
  const go = useCallback(
    async (what: () => Promise<void>, otherwise: string, field: (words: string) => boolean): Promise<boolean> => {
      if (out.current) return false
      out.current = true
      setGoing(true)
      setTrouble(null)
      try {
        await what()
        says('yes')
        return true
      } catch (error: unknown) {
        const words = wordsOf(error, otherwise)
        wrong(words, field(words))
        return false
      } finally {
        out.current = false
        setGoing(false)
      }
    },
    [wrong],
  )
  return { going, trouble, setTrouble, wrong, go }
}

export function useAddress({ send }: Pick<Ports, 'send'>, onSent: () => void) {
  const [email, setEmail] = useState('')
  const { going, trouble, setTrouble, wrong, go } = useGoing()
  const write = (text: string) => {
    says('key')
    setEmail(text)
    if (trouble?.field) setTrouble(null)
  }
  const submit = async (to = email) => {
    if (!plausibleEmail(to)) {
      wrong(to.trim() === '' ? WORDS.empty : NOT_AN_ADDRESS, true)
      return
    }
    setEmail(to.trim())
    const sent = await go(
      () => sendInTime(send(to.trim()), FIRST_EMAIL_NOT_CONFIRMED),
      'Couldn’t send the email.',
      () => false,
    )
    if (sent) onSent()
  }
  return { email, setEmail, write, submit, going, trouble, wrong }
}

/** As short as a code can be: how long is a setting of the project's. */
export const LEAST = 6
export const MOST = 10

export function useCode({ verify }: Pick<Ports, 'verify'>, email: string) {
  const [code, setCode] = useState('')
  const { going, trouble, setTrouble, go } = useGoing()
  const check = (is = code) => {
    if (is.length < LEAST) return
    // Not confirmed in time, it may still sign them in: the code isn't what is wrong.
    void go(
      () => endsWithin(verify(email, is), AUTH_LIMIT_MS, CODE_NOT_CONFIRMED),
      'That code did not work.',
      (words) => words !== CODE_NOT_CONFIRMED,
    )
  }
  const write = (text: string, whole = false) => {
    const is = text.replace(/\D/gu, '').slice(0, MOST)
    says('key')
    setCode(is)
    if (trouble?.field) setTrouble(null)
    // Pasted, or filled in by the phone: all of it is there.
    if (whole) check(is)
  }
  return { code, write, check, going, trouble }
}
