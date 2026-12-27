// Says before the start whether Google takes the key (start.command), in words anyone can act on (google-key.mjs). The key comes in by the
// environment and is never printed. It ends with 0 where all of it answers, 2 where the key itself is wrong, and 3 where a part is refused.
import { triesKey } from './google-key.mjs'

const { takes, says } = await triesKey((process.env.GOOGLE_MAPS_API_KEY ?? '').trim())
console.log(says)
process.exit({ yes: 0, no: 2, part: 3 }[takes])
