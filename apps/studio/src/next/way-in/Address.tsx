// The first thing on the way in: where the email goes. Whoever this device remembers has theirs written already.
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { oauthProviders, passkeysOffered } from '../../app/auth.ts'
import { plausibleEmail } from '../../app/mail-home.ts'
import type { Remembered } from '../../app/remembered.ts'
import { useSlow } from '../../app/useSlow.ts'
import { useOnline } from '../../features/personal/online.ts'
import type { Trouble, useAddress } from './use-door.ts'
import { emailsTo, signInAs, WORDS } from './words.ts'

/** With a pointer the field is written in at once; by hand it waits, so no keyboard covers the page. */
export const finePointer = () => window.matchMedia('(pointer: fine)').matches

/** What went wrong, or is slow, or can't be now. */
export function Said({ id, wrong, note }: { id: string; wrong: string | null; note: string | null }) {
  return (
    <>
      {wrong !== null && (
        <p id={id} className="wi-said" data-tone="stop" role="alert">
          {wrong}
        </p>
      )}
      <p className="wi-said" role="status">
        {wrong === null ? note : null}
      </p>
    </>
  )
}

interface Props {
  address: ReturnType<typeof useAddress>
  who: Remembered | null
  /** Why they are here, when it wasn't their doing. */
  notice: ReactNode
  keeps: boolean
  onKeeps: (keeps: boolean) => void
  onWays: () => void
}

const HAS_WAYS = oauthProviders.length > 0 || passkeysOffered

function Keep({ keeps, onKeeps }: Pick<Props, 'keeps' | 'onKeeps'>) {
  return (
    <div className="wi-keep">
      <label>
        <input
          type="checkbox"
          checked={keeps}
          onChange={(e) => onKeeps(e.target.checked)}
          aria-describedby="wi-keeps"
        />
        <span>{WORDS.keep}</span>
      </label>
      <p id="wi-keeps" hidden={!keeps}>
        {WORDS.keeps}
      </p>
    </div>
  )
}

/** What is said under the title, by who it is said to. */
const saysTo = (who: Remembered | null) =>
  who ? { title: signInAs(who.name), how: emailsTo(who.email) } : { title: WORDS.title, how: WORDS.how }

function Field({ address, field }: Pick<Props, 'address'> & { field: RefObject<HTMLInputElement | null> }) {
  const { email, write, going, trouble } = address
  return (
    <input
      ref={field}
      className="hb-field"
      type="email"
      aria-label={WORDS.field}
      autoComplete={passkeysOffered ? 'username webauthn' : 'email'}
      placeholder="you@company.com"
      value={email}
      readOnly={going}
      aria-invalid={trouble?.field || undefined}
      aria-describedby={trouble ? 'wi-wrong' : undefined}
      onChange={(e) => write(e.target.value)}
    />
  )
}

/** Where they write, or with nothing to write what they press; and what was wrong is written again. */
function useBegins(known: boolean, trouble: Trouble | null) {
  const field = useRef<HTMLInputElement>(null)
  const press = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (finePointer()) (known ? press : field).current?.focus()
  }, [known])
  useEffect(() => {
    if (trouble) field.current?.focus()
  }, [trouble])
  return { field, press }
}

/** Why it can't go now, or that it is taking its time. */
function useNote(going: boolean) {
  const online = useOnline()
  const slow = useSlow(going)
  return { online, note: !online ? WORDS.offline : slow ? WORDS.late : null }
}

interface GoProps {
  press: RefObject<HTMLButtonElement | null>
  /** There is an address to send it to, and it is well written. */
  ready: boolean
  going: boolean
  online: boolean
}
const Go = ({ press, ready, going, online }: GoProps) => (
  <button
    ref={press}
    type="submit"
    className="hb-act wi-go"
    data-primary={ready || undefined}
    aria-disabled={going || !online || undefined}
    aria-busy={going || undefined}
  >
    {going ? WORDS.sending : WORDS.send}
  </button>
)

export function Address({ address, who, notice, keeps, onKeeps, onWays }: Props) {
  const { email, submit, going, trouble } = address
  const { field, press } = useBegins(who !== null, trouble)
  const { online, note } = useNote(going)
  const { title, how } = saysTo(who)
  // With their own name over it, that is the page's title.
  const Title = who ? 'h2' : 'h1'
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (online) void submit(who?.email)
      }}
    >
      <Title className="wi-title">{title}</Title>
      {notice}
      <p className="wi-how">{how}</p>
      {!who && <Field {...{ address, field }} />}
      <Said id="wi-wrong" wrong={online ? (trouble?.words ?? null) : null} note={note} />
      <Go {...{ press, going, online }} ready={plausibleEmail(who?.email ?? email)} />
      {!who && <Keep {...{ keeps, onKeeps }} />}
      {HAS_WAYS && (
        <button type="button" className="wi-quiet" onClick={onWays}>
          {WORDS.others}
        </button>
      )}
    </form>
  )
}
