// A one-page ASCII PDF rendition of the fixture's first report version, with real PDF bytes and a checked hash.
import type { ArtifactRendition, SourceContent } from '@sophia/contracts'

function pdf(): string {
  const lines = 'BT /F1 19 Tf 48 744 Td (Fixture report - Version 1) Tj 0 -32 Td (Conclusion: The fixture holds.) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${String(lines.length)} >>\nstream\n${lines}\nendstream`,
  ]
  let body = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = String(body.length).padStart(10, '0')
    body += `${String(index + 1)} 0 obj\n${object}\nendobj\n`
    return `${offset} 00000 n \n`
  })
  return `${body}xref\n0 6\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${String(body.length)}\n%%EOF\n`
}

const text = pdf()

export const revisionPdf: ArtifactRendition = {
  sourceId: '00000000-0000-4000-8000-0000000000e9',
  sha256: '2929c1c8a749c2d5539a7c520a70c7effa450ce47f71603df9472a130b0732c6',
  format: 'pdf',
  mime: 'application/pdf',
  byteLength: text.length,
  pageCount: 1,
}

export const revisionPdfSource: SourceContent = {
  sourceId: revisionPdf.sourceId,
  sha256: revisionPdf.sha256,
  mime: revisionPdf.mime,
  byteLength: revisionPdf.byteLength,
  filename: 'fixture-report-v1.pdf',
  disposition: 'inline',
  text,
  downloadUrl: null,
  expiresAt: null,
}
