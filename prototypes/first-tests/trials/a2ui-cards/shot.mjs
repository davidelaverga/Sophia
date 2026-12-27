import { chromium } from '/tmp/vp/apps/studio/node_modules/@playwright/test/index.mjs'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'}
const s=http.createServer((q,r)=>{const p='/tmp/look/dist'+new URL(q.url,'http://x').pathname;if(!fs.existsSync(p)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':T[path.extname(p)]??'application/octet-stream'});r.end(fs.readFileSync(p))}).listen(5333)
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
const pg=await b.newPage({viewport:{width:1900,height:900},deviceScaleFactor:2})
pg.on('console',m=>console.log(m.type(),m.text().slice(0,400)));pg.on('pageerror',e=>console.log('ERR',String(e).slice(0,500)))
for(const v of ['look','four']){await pg.goto('http://localhost:5333/zz-look.html?v='+v);await pg.waitForTimeout(900);const e=await pg.$('.zz');if(e)await e.screenshot({path:`/tmp/look/${v}.png`});if(v==='look'){console.log(JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('.own-look .vs-card')].map(c=>{const r=c.getBoundingClientRect();return [r.width,r.height,c.querySelectorAll('*').length]}))))
 const cs=await pg.$$('.own-look .vs-card');for(let i=0;i<cs.length;i++)await cs[i].screenshot({path:`/tmp/look/c${i}.png`})}}
await b.close();s.close()
