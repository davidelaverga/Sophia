// One sentence, its strong words in weight 600 (design 02 section 8: emphasis is weight, never colour alone). The icon is
// a quiet mark inside the sentence; its name rides along as data until the pilot has drawn icons.
export interface SentenceProps {
  parts: readonly { text: string; strong?: true | undefined }[]
  icon: string | null
}

export function Sentence({ parts, icon }: SentenceProps) {
  return (
    <p className="vs-sentence">
      {icon !== null && <span className="vs-icon" data-icon={icon} aria-hidden />}
      <span>
        {parts.map((part, i) =>
          part.strong ? <strong key={i}>{part.text}</strong> : <span key={i}>{part.text}</span>,
        )}
      </span>
    </p>
  )
}
