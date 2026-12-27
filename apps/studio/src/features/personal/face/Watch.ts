// Her answer, for whoever isn't there when it comes (docs/plans/personal-face-to-face.md, «What can happen»): it is waited for wherever one is in
// the app, the tab's name says it came, and the browser too, to whoever asked to be told (tells.ts).
import { useEffect, useRef, useState } from 'react'
import type { Identity } from '../../../app/dev-identity.ts'
import { notifyHidden } from '../../../app/notify.ts'
import { useSpaceBehind } from '../usePersonal.ts'
import { useTells } from './tells.ts'
import { useShown } from './use-looked.ts'

/** Said beyond the page and in the tab's name, where whoever is near may read it: only that she did, never what. */
const NEWS = {
  answered: { title: 'Sophia answered · Personal', told: 'Sophia answered you' },
  failed: { title: 'Sophia couldn’t answer · Personal', told: 'Sophia couldn’t answer you' },
} as const

/** The tab's name for as long as it is given; then it is what it was. */
function useTabSays(title: string | null) {
  useEffect(() => {
    if (!title) return undefined
    const was = document.title
    document.title = title
    return () => {
      if (document.title === title) document.title = was
    }
  }, [title])
}

interface Watched {
  identity: Identity
  locked: boolean
  /** Their space is on screen. */
  here: boolean
  /** Pressed, the notification goes there. */
  onGo: () => void
}
/**
 * Wherever one is in the app, her answer is waited for; and to whoever isn't there the tab's name says it came, and the
 * browser too, to whoever asked to be told. It draws nothing.
 */
export default function Watch({ identity, locked, here, onGo }: Watched): null {
  const tells = useTells()
  const space = useSpaceBehind(identity, !locked, tells === 'does')
  const [news, setNews] = useState<keyof typeof NEWS | null>(null)
  const looks = useShown() && here && !locked
  const asked = useRef<string | null>(null)
  const go = useRef(onGo)
  go.current = onGo
  useEffect(() => {
    // Under the padlock the tab says nothing of it either.
    if (looks || locked) setNews(null)
  }, [looks, locked])
  useEffect(() => {
    const last = space?.turns.findLast((turn) => turn.author === 'person')
    if (last?.reply === 'pending') asked.current = last.id
    if (!last || last.reply === 'pending' || last.id !== asked.current) return
    asked.current = null
    if (looks) return
    const how = last.reply === 'failed' ? 'failed' : 'answered'
    setNews(how)
    if (tells === 'does') notifyHidden(NEWS[how].told, 'In your personal space', 'personal:answer', () => go.current())
  }, [space, looks, tells])
  useTabSays(news && NEWS[news].title)
  return null
}
