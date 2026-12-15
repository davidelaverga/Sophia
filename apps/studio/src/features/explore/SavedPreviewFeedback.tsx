import { useId, type Ref } from 'react'
import type { ManagedExploreFeedback } from '@sophia/contracts'

type CheckTerms = (feedback: ManagedExploreFeedback, opener: HTMLButtonElement) => void

interface Props {
  number: number
  items: readonly ManagedExploreFeedback[]
  recent: ManagedExploreFeedback | undefined
  heading?: Ref<HTMLHeadingElement> | undefined
  revision?:
    | {
        check: CheckTerms
        selectedId: string | undefined
        disabled: (feedback: ManagedExploreFeedback) => boolean
      }
    | undefined
}

function SavedComment({
  item,
  featured,
  revision,
}: {
  item: ManagedExploreFeedback
  featured?: boolean
  revision: Props['revision']
}) {
  const textId = useId()
  const Words = featured ? 'blockquote' : 'span'
  return (
    <>
      <Words id={textId}>{item.text}</Words>
      {revision && (
        <button
          type="button"
          className="text-button preview-feedback-revision"
          aria-describedby={textId}
          aria-current={revision.selectedId === item.id || undefined}
          disabled={revision.disabled(item)}
          onClick={(event) => revision.check(item, event.currentTarget)}
        >
          Check revision terms
        </button>
      )}
    </>
  )
}

export function SavedPreviewFeedback({ number, items, recent, heading, revision }: Props) {
  if (!recent) return null
  const previous = items.filter(({ id }) => id !== recent.id)
  return (
    <section aria-label={`Saved feedback on v${String(number)}`}>
      <h4 ref={heading} tabIndex={heading ? -1 : undefined}>
        Saved on v{number}
      </h4>
      <SavedComment item={recent} featured revision={revision} />
      {previous.length > 0 && (
        <details>
          <summary>Earlier feedback on v{number}</summary>
          <ul>
            {previous.map((item) => (
              <li key={item.id}>
                <SavedComment item={item} revision={revision} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
