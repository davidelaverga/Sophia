// The email is on its way: the same piece, now for its code. There is one thing to press at a time: their inbox while there is no
// code, and the code once it is written.
import { useEffect, useRef } from 'react'
import { mailHome } from '../../app/mail-home.ts'
import { veiled } from '../../app/remembered.ts'
import { useSendAgain } from '../../app/send-again.ts'
import { useSlow } from '../../app/useSlow.ts'
import { finePointer, Said } from './Address.tsx'
import { LEAST, MOST, useCode, type Ports } from './use-door.ts'
import { againIn, opensMail, sentTo, WORDS } from './words.ts'

interface Props extends Ports {
  email: string
  /** The device knew it, and nobody wrote it now: it is said only in part. */
  known: boolean
  onOther: () => void
}

/** The digits, each in its own place: one field under them all. */
function Digits({ code, wrong }: { code: string; wrong: boolean }) {
  return (
    <span className="wi-digits" data-wrong={wrong || undefined} aria-hidden>
      {Array.from({ length: Math.max(LEAST, code.length) }, (_, i) => (
        <i key={i} data-on={i < code.length || undefined} data-turn={i === code.length || undefined}>
          {code[i] !== undefined && <b>{code[i]}</b>}
        </i>
      ))}
    </span>
  )
}

function Again({ email, send }: Pick<Props, 'email' | 'send'>) {
  const { left, waiting, said, slow, again } = useSendAgain(email, send)
  return (
    <>
      <button type="button" className="wi-quiet" aria-disabled={waiting || undefined} onClick={() => void again()}>
        {againIn(left)}
      </button>
      <span className="wi-said" role="status" data-tone={said.failed ? 'stop' : undefined}>
        {said.text}
        {slow && ` ${WORDS.late}`}
      </span>
    </>
  )
}

type Checking = ReturnType<typeof useCode>

function Code({ code, write, going, trouble }: Checking) {
  const field = useRef<HTMLInputElement>(null)
  const wrong = trouble?.field ?? false
  useEffect(() => {
    if (finePointer()) field.current?.focus()
  }, [])
  // The next digits take the place of the wrong ones.
  useEffect(() => {
    if (!wrong) return
    field.current?.focus()
    field.current?.select()
  }, [wrong])
  return (
    <div className="wi-code" data-busy={going || undefined}>
      <input
        ref={field}
        className="wi-code-in"
        aria-label={WORDS.code}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={MOST}
        value={code}
        readOnly={going}
        aria-invalid={wrong || undefined}
        aria-describedby={trouble ? 'wi-wrong-code' : undefined}
        onPaste={(e) => {
          e.preventDefault()
          write(e.clipboardData.getData('text'), true)
        }}
        onChange={(e) => write(e.target.value, e.target.value.length - code.length > 1)}
      />
      <Digits code={code} wrong={wrong} />
    </div>
  )
}

/** One thing to press: their inbox, and from the first digit on, the code. */
function Go({ email, code, going }: { email: string } & Pick<Checking, 'code' | 'going'>) {
  const home = mailHome(email)
  const whole = code.length >= LEAST
  if (code !== '')
    return (
      <button
        type="submit"
        className="hb-act wi-go"
        data-primary={whole || undefined}
        aria-disabled={going || !whole || undefined}
        aria-busy={going || undefined}
      >
        {going ? WORDS.entering : WORDS.enter}
      </button>
    )
  if (!home) return null
  return (
    <a className="hb-act wi-go" data-primary href={home.url} target="_blank" rel="noreferrer">
      {opensMail(home.name)}
    </a>
  )
}

export function Sent({ email, known, send, verify, onOther }: Props) {
  const checking = useCode({ verify }, email)
  const { going, trouble, check } = checking
  const slow = useSlow(going)
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        check()
      }}
    >
      <p className="wi-to">{sentTo(known ? veiled(email) : email)}</p>
      <h1 className="wi-title">{WORDS.check}</h1>
      <p className="wi-how">{WORDS.checkHow}</p>
      <Code {...checking} />
      <Said id="wi-wrong-code" wrong={trouble?.words ?? null} note={slow ? WORDS.late : null} />
      <Go {...{ email, going }} code={checking.code} />
      <div className="wi-row">
        <Again {...{ email, send }} />
        <button type="button" className="wi-quiet" onClick={onOther}>
          {WORDS.another}
        </button>
      </div>
    </form>
  )
}
