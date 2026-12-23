import worker from './worker.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
test('public feed reads cached data only',async()=>{
 globalThis.caches={default:{async match(){},async put(){}}}
 const req=new Request('https://forge.alnuto.site/feeds')
 const env={FEEDS:{async get(k){return k==='social'?'{"sources":{},"seen":{"internal":true}}':null}}}
 const response=await worker.fetch(req,env,{waitUntil(){}})
 assert.deepEqual(await response.json(),{discovery:{sources:{},board:{rows:[]},volume:{}}})
 assert.equal((await worker.fetch(new Request(req,{method:'POST'}),env)).status,404)
})
test('static assets use same-origin data',()=>{
 const html=fs.readFileSync('public/index.html','utf8')
 assert.ok(html.includes("fetch('/feeds')"))
 assert.doesNotMatch(html,/127\.0\.0\.1|localhost|monid_live_/)
})
