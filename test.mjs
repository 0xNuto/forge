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
const html=fs.readFileSync('public/index.html','utf8')
const groups=Function('board','period','cat',html.slice(html.indexOf('const filler='),html.indexOf('function tokenDetail'))+';return tokenGroups()')
const token=(name,id,v=10)=>({name,ticker:name,address:id,pool:id,vol:{m5:v,h24:100}})
const chain=(name,pools)=>({name,chain:name,symbol:name,pools})
test('discovers unseen multiword themes, sums distinct pools and filters by chain and window',()=>{
 const a=token('Jade Comet Rabbit','a'),b=token('Jade Comet Dust','b',30)
 const board={rows:[chain('Solana',[a,a,{...a,pool:'another'}]),chain('Base',[b])]}
 const [g]=groups(board,0,'All')
 assert.equal(g.name,'Jade Comet')
 assert.equal(g.v,50)
 assert.equal(g.tokens.length,2)
 assert.equal(groups(board,1,'All').length,0)
 assert.equal(groups(board,3,'Base').length,0)
 assert.equal(groups(board,3,'All')[0].v,300)
})
test('duplicate identities and generic metadata do not form themes',()=>{
 const a=token('Jade Comet','a')
 const board={rows:[chain('A',[a,token('Something Token','b')]),chain('B',[a,token('Other Token','c')])]}
 assert.deepEqual(groups(board,0,'All'),[])
})
test('new matches depend on a prior scan of the same network',()=>{
 const row=chain('SOL',[token('FrostKite','a'),token('Frost Beacon','b')])
 const b={rows:[row],prev:[chain('SOL',[])],prevAt:100,at:200}
 assert.match(groups(b,0,'All')[0].group,/New this scan/)
 b.prev=[row]
 assert.doesNotMatch(groups(b,0,'All')[0].group,/New this scan/)
})
