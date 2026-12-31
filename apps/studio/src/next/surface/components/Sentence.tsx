// One sentence, its strong words in weight 600 (design 02 section 8: emphasis is weight, never colour alone). Its mark
// sits inside it and says where it comes from: Sophia, a person, the work.
import { Mark } from './Mark.tsx'

export interface SentenceProps {
  parts: readonly { text: string; strong?: true | undefined }[]
  icon: string | null
}

export function Sentence({ parts, icon }: SentenceProps) {
  return (
    <p className="vs-sentence">
      {icon !== null && <Mark icon={icon} />}
      <span className="vs-words">
        {parts.map((part, i) =>
          part.strong ? <strong key={i}>{part.text}</strong> : <span key={i}>{part.text}</span>,
        )}
      </span>
    </p>
  )
}
