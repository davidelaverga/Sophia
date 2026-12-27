// What the one piece holds at each step (Piece.tsx): the address, another way than it, how Sophia works, its code, a link's question,
// or that what they came for is opening.
import { parseRoute, type Place } from '../../app/route.ts'
import { useCallback, useLayoutEffect, useState, type ReactNode } from 'react'
import type { AuthState } from '../../app/auth.ts'
import { PasskeyLink, usePasskeySignIn } from '../../app/PasskeySignIn.tsx'
import { ProviderButtons } from '../../app/ProviderButtons.tsx'
import type { Remembered } from '../../app/remembered.ts'
import { useSlow } from '../../app/useSlow.ts'
import { Address } from './Address.tsx'
import { Works } from './Scene.tsx'
import { Sent } from './Sent.tsx'
import type { Ports, useAddress } from './use-door.ts'
import { forgotten, offers, opening, stillOpening, WORDS, type At, type Step } from './words.ts'

/** Where the address goes. */
function goesTo(home: boolean): Place | 'project' {
  if (home) return 'home'
  const { projectId, place } = parseRoute(window.location.pathname)
  return projectId === null ? place : 'project'
}

interface Props {
  auth: AuthState
  home: boolean
  ended: string | null | undefined
  onAccept: () => Promise<void>
  onDecline: () => void
  ports: Ports
}

function Offer({
  account,
  slow,
  onAccept,
  onDecline,
}: Pick<Props, 'onAccept' | 'onDecline'> & { account: string; slow: boolean }) {
  const [going, setGoing] = useState(false)
  if (going || slow) return <Opens words={opening('loading', 'home')} />
  return (
    <>
      <h1 className="wi-title">{WORDS.offer}</h1>
      <p className="wi-how">{offers(account)}</p>
      <button
        type="button"
        className="hb-act wi-go"
        data-primary
        onClick={() => {
          setGoing(true)
          void onAccept().finally(() => setGoing(false))
        }}
      >
        {WORDS.yes}
      </button>
      <button type="button" className="hb-act wi-go" onClick={onDecline}>
        {WORDS.no}
      </button>
    </>
  )
}

/** Nothing is left for the person to do: what is being done is said, and once it is late, what they can do. */
function Opens({ words }: { words: string }) {
  const slow = useSlow(true)
  // It goes on being said on Home, without a pause (features/home/board.css).
  useLayoutEffect(() => {
    const root = document.documentElement
    root.setAttribute('data-said', '')
    return () => root.removeAttribute('data-said')
  }, [])
  return (
    <div className="hb-opening" role="status" aria-busy>
      <p className="hb-where" />
      <h2 key={words}>{slow ? stillOpening(words) : words}</h2>
      {slow && (
        <>
          <p className="hb-teach">{WORDS.slow}</p>
          <div className="hb-acts">
            <button type="button" className="hb-act" data-primary onClick={() => window.location.assign('/')}>
              {WORDS.over}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

interface WaysProps {
  passkey: ReturnType<typeof usePasskeySignIn>
  wrong: string | null
  onMine: () => void
}

function Ways({ passkey, wrong, onMine }: WaysProps) {
  return (
    <div className="wi-ways">
      <h1 className="wi-title">{WORDS.others}</h1>
      <ProviderButtons />
      <PasskeyLink {...passkey} />
      {wrong !== null && (
        <p className="wi-said" data-tone="stop" role="alert">
          {wrong}
        </p>
      )}
      <button type="button" className="wi-quiet" onClick={onMine}>
        {WORDS.mine}
      </button>
    </div>
  )
}

/** Why the last link didn't sign them in, or why they are here at all; and, as they say so, that nobody is remembered. */
export function Notice({ auth, ended, forgot }: Pick<Props, 'auth' | 'ended'> & { forgot: string | null }) {
  const wrong = auth.status === 'signed_out' ? auth.notice : undefined
  const words = forgot !== null ? forgotten(forgot) : ended
  return (
    <>
      {wrong && (
        <p className="wi-said" data-tone="stop" role="alert">
          {wrong}
        </p>
      )}
      <p className="wi-said" role="status">
        {words}
      </p>
    </>
  )
}

interface HoldsProps extends Props {
  step: Step
  /** It has been opening for long enough to be said. */
  said: boolean
  address: ReturnType<typeof useAddress>
  who: Remembered | null
  notice: ReactNode
  keeps: boolean
  onKeeps: (keeps: boolean) => void
  onAt: (at: At) => void
  /** How she works, from its beginning. */
  onAgain: () => void
}

export function Holds({
  step,
  said,
  address,
  who,
  notice,
  keeps,
  onKeeps,
  onAt,
  onAgain,
  ...props
}: HoldsProps): ReactNode {
  const { auth, home, ports, onAccept, onDecline } = props
  const { wrong } = address
  const passkey = usePasskeySignIn(useCallback((words: string) => wrong(words, false), [wrong]))
  const onBack = useCallback(() => onAt('address'), [onAt])
  if (step === 'address') return <Address {...{ address, who, notice, keeps, onKeeps }} onWays={() => onAt('ways')} />
  if (step === 'works') return <Works onBack={onBack} onAgain={onAgain} />
  if (step === 'ways') return <Ways passkey={passkey} wrong={address.trouble?.words ?? null} onMine={onBack} />
  if (step === 'sent')
    return <Sent {...ports} email={address.email} known={who?.email === address.email} onOther={onBack} />
  if (auth.status === 'link_offer')
    return <Offer account={auth.account} slow={auth.slow ?? false} {...{ onAccept, onDecline }} />
  return step === 'opening' && said ? <Opens words={opening(auth.status, goesTo(home))} /> : null
}
