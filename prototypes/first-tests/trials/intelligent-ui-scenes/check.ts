import { library } from '@openuidev/intelligent-ui-library'
import { createParser } from '@openuidev/lang-core'
import { scenes } from './scenes'
const p = createParser(library.toJSONSchema())
for (const s of scenes) {
  const r: any = p.parse(s.program)
  console.log(s.id, s.program.length, JSON.stringify(r.meta))
}
