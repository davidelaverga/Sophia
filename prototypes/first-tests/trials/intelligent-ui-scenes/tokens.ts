import { encode } from 'gpt-tokenizer/encoding/o200k_base'
import { scenes } from './scenes'
console.log(JSON.stringify(Object.fromEntries(scenes.map((s) => [s.id, encode(s.program).length]))))
