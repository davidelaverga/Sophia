// The finished card as an email: the picture above and the letter below it as text, one mail for each address, so that nobody sees the
// others. It goes out through Resend where this program was started with a key for it; without one it is only kept as a file, and says so.
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const RESEND = process.env.RESEND_URL ?? 'https://api.resend.com/emails'
/** Resend's own address for trying it out: from there it only delivers to the address of the account itself. */
const FROM = process.env.MAIL_FROM ?? 'onboarding@resend.dev'
const MOST = 20
const ADDRESS = /^[^\s@<>",;:()[\]\\]+@[^\s@<>",;:()[\]\\]+\.[a-z]{2,}$/iu
export const isAddress = (one) => typeof one === 'string' && one.length < 255 && ADDRESS.test(one)

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const safe = (text) => text.replaceAll(/[&<>"']/gu, (one) => ENTITIES[one])
const oneLine = (text, most) =>
  String(text ?? '')
    .replaceAll(/[\p{Cc}\s]+/gu, ' ')
    .trim()
    .slice(0, most)

/** Set as every mail program can read it: a table, and what it looks like in each line. */
export function mailOf({ name, subject, paragraphs, says }, picture) {
  const words = paragraphs.map((one) => oneLine(one, 4000)).filter(Boolean)
  const font = "font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif"
  const image = picture
    ? `<tr><td style="padding:0"><img src="${picture}" width="600" alt="${safe(oneLine(says, 300))}" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:18px 18px 0 0"></td></tr>`
    : ''
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(subject)}</title></head>
<body style="margin:0;padding:0;background:#efedf3"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efedf3"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:18px">
${image}<tr><td style="padding:34px 40px 30px;${font};font-size:17px;line-height:1.6;color:#17161c">
${words.map((one) => `<p style="margin:0 0 16px">${safe(one)}</p>`).join('\n')}
</td></tr></table>
<p style="margin:16px 0 0;${font};font-size:12px;color:#77747f">Sent by ${safe(name)} with Sophia</p>
</td></tr></table></body></html>`
  return { html, text: `${words.join('\n\n')}\n\nSent by ${name} with Sophia` }
}

/** Why it was refused, without the address in it. */
const REASON = {
  401: 'Resend didn’t accept the key.',
  403: 'Resend doesn’t send to this address from here: without a domain of your own it only delivers to the address of your Resend account.',
  422: 'Resend couldn’t read one of the addresses.',
  429: 'Resend is too busy just now.',
}

/** `folder`: where it is kept if there is no key. */
export function mailer({ key, folder }) {
  return async function sends({ to, subject, name, replyTo, paragraphs, picture, says }, signal) {
    const all = [...new Set((to ?? []).map((one) => String(one).trim().toLowerCase()))]
    if (all.length === 0 || !all.every(isAddress)) throw new Error('send: an address is missing or not whole')
    if (all.length > MOST) throw new Error('send: too many addresses at once')
    if (replyTo && !isAddress(replyTo)) throw new Error('send: the address for replies is not whole')
    const mail = {
      name: oneLine(name, 60) || 'Someone',
      subject: oneLine(subject, 150) || 'A letter',
      paragraphs,
      says,
    }
    if (!Array.isArray(paragraphs) || paragraphs.length === 0) throw new Error('send: there is no letter')
    if (!key) {
      const { html } = mailOf(mail, picture ? `data:image/jpeg;base64,${picture}` : null)
      const file = `${new Date().toISOString().slice(0, 19).replaceAll(/[:T]/gu, '-')}.html`
      mkdirSync(folder, { recursive: true })
      writeFileSync(join(folder, file), html)
      return { sent: 0, failed: [], file: join(folder, file) }
    }
    const { html, text } = mailOf(mail, picture ? 'cid:picture' : null)
    const results = await Promise.all(
      all.map(async (address) => {
        const body = JSON.stringify({
          // A name in quotes can't become another address.
          from: `"${mail.name.replaceAll(/["\\<>]/gu, '')} via Sophia" <${FROM}>`,
          to: [address],
          ...(replyTo && { reply_to: replyTo }),
          subject: mail.subject,
          html,
          text,
          ...(picture && {
            attachments: [
              { filename: 'picture.jpg', content: picture, content_type: 'image/jpeg', content_id: 'picture' },
            ],
          }),
        })
        // The same mail to the same person goes out once, however often it is asked for within a day.
        const once = `sophia-card-${createHash('sha256').update(body).digest('hex').slice(0, 40)}`
        const r = await fetch(RESEND, {
          method: 'POST',
          signal,
          headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'idempotency-key': once },
          body,
        }).catch(() => null)
        if (r?.ok) return null
        return { address, why: REASON[r?.status] ?? 'Resend didn’t answer.' }
      }),
    )
    const failed = results.filter(Boolean)
    return { sent: all.length - failed.length, failed, file: null }
  }
}

/** An address as it is said aloud: "davide at example dot com". */
const written = (text) =>
  text
    .toLowerCase()
    .replaceAll(/\s+(?:at|chiocciola)\s+/gu, '@')
    .replaceAll(/\s+(?:dot|punto)\s+/gu, '.')
/** Only what they said or wrote themselves: an address is never guessed. */
export const saidOf = (addresses, lines) => {
  const all = lines.filter(({ who }) => who === 'you').map(({ text }) => written(text))
  return addresses
    .map((one) => one.trim().toLowerCase())
    .filter((one) => isAddress(one) && all.some((text) => text.includes(one)))
}
