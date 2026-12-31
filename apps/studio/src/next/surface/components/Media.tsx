// A verified artifact image of one version. This slice loads nothing and builds no address: the frame holds the
// alternative text and the caption, and says it is simulated. The checked-image path is a later goal.
import { frameName, MEDIA_NOTE } from './media-view.ts'

export interface MediaProps {
  alt: string
  caption: string | null
}

export function Media({ alt, caption }: MediaProps) {
  return (
    <figure className="vs-media" aria-label={frameName(alt)}>
      <div className="vs-media-frame">
        <p className="vs-media-alt">{alt}</p>
        <p className="vs-media-note">{MEDIA_NOTE}</p>
      </div>
      {caption !== null && <figcaption>{caption}</figcaption>}
    </figure>
  )
}
