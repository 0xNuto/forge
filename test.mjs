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
test('token grouping ranks volume and separates contracts by chain',()=>{
 const html=fs.readFileSync('public/index.html','utf8')
 const fn=Function('board','period','cat',html.slice(html.indexOf('const themes='),html.indexOf('function tokenDetail'))+';return tokenGroups()')
 const pool={name:'Pocket AI',ticker:'PAI',address:'test',vol:{m5:'21',h24:'100'}}
 const b={rows:[{name:'Solana',chain:'solana',pools:[pool,pool]},{name:'Base',chain:'base',pools:[pool]}]}
 const [theme]=fn(b,0,'All')
 assert.equal(theme.v,63)
 assert.equal(theme.tokens.length,2)
 assert.equal(fn(b,3,'Base')[0].v,100)
 assert.equal(fn(b,1,'All').length,0)
})
