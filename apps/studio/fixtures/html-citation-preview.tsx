import { createRoot } from 'react-dom/client'
import { HtmlView } from '../src/features/artifacts/HtmlView.tsx'

export function showUnavailableCitationPreview() {
  const host = document.createElement('div')
  document.body.append(host)
  createRoot(host).render(
    <HtmlView
      html='<style>a[href^="#"] { color: red }</style><a href="#source">Source</a><p id="source">A source</p>'
      full={false}
      title="Fixture report"
      rendition={{
        sourceId: '00000000-0000-4000-8000-000000000001',
        sha256: '0'.repeat(64),
        format: 'html',
        mime: 'text/html',
        byteLength: 0,
        pageCount: null,
        reviewState: 'review_unresolved',
        limitations: ['Fixture limitation'],
      }}
      revise={<button type="button">Revise with Sophia…</button>}
      hasPdf={false}
      onReadAs={() => undefined}
    />,
  )
}
