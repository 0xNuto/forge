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
import {parse,analyze,scan,agent} from './agent.js'
import {DatabaseSync} from 'node:sqlite'
test('agent obeys instructions and refuses unsupported commands',()=>{
 const now=Date.now()
 const b={at:now,rows:[{...chain('SOL',[token('Space Axe','a'),token('Space Star','b')]),symbol:'SOL'}]}
 const s={x:{at:now,rows:[{name:'Space rocks',posted:now,posts:[]}]}}
 const run=text=>analyze(b,s,parse(text),now)
 assert.equal(run('Prefer: rocks\nChains: SOL\nRequire coverage: yes').findings[0].priority,true)
 for(let text of ['Min volume: 300','Exclude: rocks','Chains: ETH'])assert.equal(run(text).count,0)
 assert.throws(()=>parse('buy something'))
})
test('schedule, retention, origin checks and pause survive separate requests',async()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(fs.readFileSync('migrations/0001_agent.sql','utf8'))
 const env={MEMORY:{prepare(sql){const q=db.prepare(sql);let args=[];return {bind(...a){args=a;return this},first:()=>q.get(...args),run:()=>q.run(...args),all:()=>({results:q.all(...args)})}},batch:qs=>qs.map(q=>q.run())},FEEDS:{get:async()=>null}}
 const url='https://forge.alnuto.site/agent',now=Date.now()
 const save=(origin,paused)=>agent(new Request(url,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({action:'save',instructions:'Prefer: robots',paused})}),env)
 assert.equal((await save('bad',true)).status,403)
 await scan(env,false,now-16*86400000)
 await scan(env,false,now)
 await scan(env,false,now)
 await save(new URL(url).origin,true)
 await scan(env,false,now+600000)
 let a=await (await agent(new Request(url),env)).json()
 assert.equal(a.history.length,1);assert.equal(a.instructions,'Prefer: robots');assert.equal(a.paused,true)
 await save(new URL(url).origin,false)
 await scan(env,false,now+600000)
 assert.equal((await (await agent(new Request(url),env)).json()).history.length,2)
})

test('Market chat distinguishes DEX totals from sampled follow-ups and rejects stale data',()=>{
 const ask=Function('question','context','inputs',html.slice(html.indexOf('function answerMarket'),html.indexOf('let dialogTurns'))+';return answerMarket(question,context,inputs)')
 const now=Date.now()
 const inputs={now,volume:{at:now,rows:{chains:[{name:'Base',v:300},{name:'Solana',v:500}]}},board:{at:now,rows:[{name:'Base',stats:[{}, {v:30}]}]}}
 const first=ask('Which chain has the best volume?',{},inputs)
 assert.equal(first.context.lead,'Solana')
 const next=ask('what about the last hour?',first.context,inputs)
 assert.equal(next.context.lead,'Base')
 assert.match(next.text,/sampled/)
 inputs.now+=7200000
 assert.match(ask('volume today',{},inputs).text,/fresh/)
})
test('Market chat flags concentrated narrative volume and explains its filter',()=>{
 const ask=Function('question','context','inputs',html.slice(html.indexOf('function answerMarket'),html.indexOf('let dialogTurns'))+';return answerMarket(question,context,inputs)')
 const inputs={volume:{},board:{at:Date.now(),rows:[{name:'Solana'}]},discover:()=>[{name:'Robots',key:'robots',v:100,tokens:[{ticker:'BOT',v:90},{v:5},{v:5}]}]}
 const a=ask('which narra and chain would you advise me to launch on?',{},inputs)
 assert.match(a.text,/wait/)
 assert.match(a.text,/90%/)
 assert.match(ask('why?',a.context,inputs).text,/70%/)
})

test('Workers AI receives questions without an application login and bounded context only',async()=>{
 const origin='https://forge.alnuto.site'
 let calls=0
 const env={MEMORY:{prepare:()=>({first:()=>null})},AI:{run:async(model,{messages})=>{
   calls++

   assert.deepEqual(messages.map(m=>m.role),['system','user','assistant','user'])
   return {response:'Example answer'}
 }}}
 const ask=(origin,question='Why?')=>agent(new Request('https://forge.alnuto.site/agent',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({action:'chat',question,history:[{q:'Volume?',text:'Base'}],snapshot:'Sample'})}),env)
 assert.equal((await ask('wrong')).status,403)
 assert.equal((await ask(origin,'x'.repeat(501))).status,400)
 assert.equal((await (await ask(origin)).json()).text,'Example answer')
 assert.equal(calls,1)
 env.AI.run=async()=>{throw Error('Quota')}
 assert.equal((await ask(origin)).status,503)
})

import {review,reports,memory} from './reports.js'
test('offline reviews deduplicate, recall recommendations in reports and chat, and preserve scans on AI failure',async()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(fs.readFileSync('migrations/0001_agent.sql','utf8'))
 const prompts=[]
 let now=Math.floor(Date.now()/7200000)*7200000-7200000
 let board={at:now,rows:[chain('SOL',[token('Space Axe','a'),token('Space Star','b')])]}
 const env={MEMORY:{prepare(sql){const q=db.prepare(sql);let args=[];return {bind(...a){args=a;return this},first:()=>q.get(...args),run:()=>q.run(...args),all:()=>({results:q.all(...args)})}},batch:qs=>qs.map(q=>q.run())},FEEDS:{get:k=>k==='board'?board:null,put:async()=>{}},AI:{run:async(model,opts)=>{
   if(opts.messages[0].content.startsWith('Identify'))return {response:'[]'};prompts.push(JSON.parse(opts.messages.at(-1).content))
   return {response:'Watch Space on SOL'}
 }}}
 await scan(env,true,now-600000)
 assert.equal(prompts.length,0)
 await scan(env,false,now)
 const brief=analyze(board,{},parse(''),now)
 await review(env,brief)
 assert.equal(prompts.length,1)
 assert.equal(prompts[0].shortlist[0].largestPct,50)
 now+=7200000
 await scan(env,false,now)
 assert.equal(prompts.length,1)
 board.at=now+600000
 await Promise.all([review(env,analyze(board,{},parse(''),board.at)),review(env,analyze(board,{},parse(''),board.at))])
 assert.equal(prompts.length,2)
 assert.equal(prompts[1].prior[0].note,'Watch Space on SOL')
 const url='https://forge.alnuto.site/agent'
 await agent(new Request(url,{method:'POST',headers:{origin:new URL(url).origin,'Content-Type':'application/json'},body:JSON.stringify({action:'chat',question:'What did you recommend?',snapshot:''})}),env)
 assert.equal(prompts[2].previousResearch[0].note,'Watch Space on SOL')
 env.AI.run=async()=>{throw Error('quota')}
 board.at=now+7200000
 await scan(env,false,board.at)
 assert.equal((await reports(env.MEMORY,12,board.at))[0].state,'failed')
 assert.equal(db.prepare('SELECT max(at) AS at FROM scans').get().at,board.at)
 assert.equal((await memory(env.MEMORY,board.at)).length,2)
 assert.equal((await memory(env.MEMORY,board.at+15*86400000)).length,0)
 db.close()
})

test('local themes require two names per chain and track independent concentration',()=>{
 const build=Function('board','period','cat',html.slice(html.indexOf('const filler='),html.indexOf('function tokenDetail'))+';return tokenGroups(true)')
 const a=token('Jade Comet','a',90),b=token('Jade Wave','b',10)
 const board={at:200,prevAt:100,prev:[chain('SOL',[a,b]),chain('Base',[a])],rows:[chain('SOL',[a,b]),chain('Base',[a,token('Jade Spark','c',30)])]}
 const local=build(board,0,'All')
 assert.equal(local.length,2)
 assert.notEqual(local[0].rowKey,local[1].rowKey)
 assert.equal(local[0].parts[0].share,.75)
 assert.match(local[0].group,/New this scan/)
 assert.doesNotMatch(local[1].group,/New this scan/)
 assert.equal(groups(board,0,'All')[0].v,220)
 board.rows=[chain('SOL',[a]),chain('Base',[b])]
 assert.deepEqual(build(board,0,'All'),[])
 assert.match(groups(board,0,'All')[0].group,/Cross-chain only/)
})

import {narratives} from './matching.js'
import {semanticScan} from './semantic.js'
test('rotation, momentum, expansion and dilution use matching windows and complete chain data',()=>{
 const row=(name,v,n=2)=>chain(name,['Axe','Star','Rabbit','Plane'].slice(0,n).map((x,i)=>token('Frost '+x,String(i),v)))
 const b={at:900000,prevAt:600000,olderAt:300000,older:[row('SOL',90),row('Base',10)],prev:[row('SOL',100),row('Base',20)],rows:[row('SOL',55,4),row('Base',150)]}
 const [base,sol]=narratives(b,'m5',true)
 assert.equal(base.direction,'Accelerating')
 assert.match(base.rotation,/SOL to Base/)
 assert.ok(sol.crowded)
 assert.equal(Math.round(sol.perToken),-45)
 assert.equal(narratives(b,'h24',true)[0].crowded,false)
 b.prev[1]=row('Base',30,1)
 assert.match(narratives(b,'m5',true)[0].rotation,/New local match/)
 b.prev.pop()
 assert.equal(narratives(b,'m5')[0].delta,undefined)
 assert.equal(narratives(b,'m5',true)[0].rotation,'')
 b.prevAt=-999999
 assert.equal(narratives(b,'m5',true)[1].direction,undefined)
})
test('AI themes validate IDs, expire, and only spend once per four-hour slot',async()=>{
 const db=new DatabaseSync(':memory:')
 const board={at:Date.now(),rows:[chain('Base',[token('Copernicus','x'),token('Kepler','y')])]}
 let calls=0
 const env={MEMORY:{prepare(sql){const q=db.prepare(sql);let args=[];return {bind(...a){args=a;return this},first:()=>q.get(...args),run:()=>q.run(...args)}}},AI:{run:async()=>{
  calls++;return {response:JSON.stringify([{name:'Astronomers',ids:[0,1,765],why:'Historical astronomers'},{name:'Invalid',ids:[0,0,777],why:'Only one token'}])}
 }},FEEDS:{put:(k,v)=>{board.concepts=JSON.parse(v)}}}
 await semanticScan(env,board)
 await semanticScan(env,board)
 assert.equal(calls,1)
 assert.equal(board.concepts.groups.length,1)
 assert.equal(narratives(board,'m5')[0].semantic,'Historical astronomers')
 board.at+=28800000
 assert.equal(narratives(board,'m5').length,0)
 db.close()
})

import {crossCheck} from './dexscreener.js'
import {discover} from './matching.js'
test('DEX Screener checks pool, chain and either token with chain-specific casing',async()=>{
 const row={chain:'eth',pools:[{pool:'0xAb',address:'0xCD'},{pool:'0x12',address:'0x34'}]}
 const pair={chainId:'ethereum',pairAddress:'0xab',quoteToken:{address:'0xcd'},volume:{m5:0,h1:null,h6:-1,h24:88}}
 let url
 await crossCheck(row,async u=>{
  url=u
  return Response.json({pairs:[pair,{...pair,volume:{m5:500}},{...pair,pairAddress:'0x12'},{...pair,pairAddress:'0x12',chainId:'base',baseToken:{address:'0x34'}}]})
 })
 assert.equal(url,'https://api.dexscreener.com/latest/dex/pairs/ethereum/0xab,0x12')
 assert.equal(row.validation.matched,1)
 assert.deepEqual(row.pools[0].screener.volume,{m5:0,h24:88})
 row.chain='solana'
 await crossCheck(row,async()=>Response.json({pairs:[{...pair,chainId:'solana'}]}))
 assert.equal(row.validation.matched,0)
 assert.equal(row.pools[0].screener,undefined)
})
test('failed cross-checks preserve rankings and incomplete windows remain unverified',async()=>{
 const a=token('Mint Raven','aa',100),b=token('Mint Hawk','bb',50)
 const row=chain('solana',[a,b,{...a,pool:'cc',vol:{m5:15}}])
 const res=[a,b,row.pools[2]].map((p,i)=>({chainId:'solana',pairAddress:p.pool,baseToken:{address:p.address},volume:[{m5:110},{m5:0},{h1:10}][i]}))
 await crossCheck(row,async()=>Response.json({pairs:res}))
 const [g]=discover([row],'m5')
 assert.equal(g.v,165)
 assert.deepEqual(g.validation,{total:3,checked:2,gecko:150,screener:110,divergent:1})
 assert.deepEqual(groups({rows:[row]},0,'All')[0].validation,g.validation)
 await crossCheck(row,async()=>new Response('',{status:429}))
 assert.equal(row.validation.status,'rate limited')
 assert.equal(discover([row],'m5')[0].validation.checked,0)
 await crossCheck(row,async()=>{throw Error('timeout')})
 assert.equal(row.validation.status,'unavailable')
 assert.equal(discover([row],'m5')[0].v,165)
})

import {dexDiscovery,dedupeDiscovery,saveDiscovery,loadDiscovery} from './dexscreener.js'
import {researchBoard} from './matching.js'
import {chains} from './collect.js'
test('independent profiles, takeovers and paid boosts resolve active pairs without polluting chain totals',async()=>{
 const signal=(tokenAddress,chainId='solana')=>({chainId,tokenAddress})
 const pair=(address,pairAddress,depth,v,chainId='solana')=>({chainId,pairAddress,baseToken:{address,symbol:address,name:'Mint '+address},liquidity:{usd:depth},volume:{h24:v}})
 const api=async url=>{
  if(url.includes('recent-updates'))throw Error('timeout')
  if(url.includes('community-takeovers'))return Response.json([signal('0xCD','ethereum')])
  if(url.includes('token-boosts'))return Response.json([signal('Raven')])
  if(url.includes('token-profiles'))return Response.json(['Raven','Hawk','Cat','Zero'].map(a=>signal(a)))
  if(url.includes('ethereum'))return Response.json([pair('0xcd','0x12',1,20,'ethereum')])
  return Response.json([pair('Raven','a',9,20),pair('Raven','b',22,9),pair('Cat','c',1,5),pair('Hawk','d',1,6),pair('Zero','e',0,0),pair('unknown','x',1,20)])
 }
 const d=await dexDiscovery(chains,api)
 assert.equal(d.feeds,4)
 const rows=[chain('solana',[{...token('Mint Hawk','Hawk'),pool:'c'}]),chain('eth',[token('Mint Ether','0xCD')])]
 dedupeDiscovery(d,rows)
 assert.equal(d.rows.length,1)
 assert.equal(d.rows[0].pools.length,1)
 assert.equal(d.rows[0].pools[0].pool,'b')
 assert.equal(d.rows[0].pools[0].boosted,true)
 assert.ok(rows[1].pools[0].origins.includes('Community takeover'))
 const b=researchBoard({rows,dex:d})
 assert.equal(rows[0].pools.length,1)
 assert.equal(discover([b.rows[0]],'h24')[0].v,109)
 assert.equal(researchBoard({rows:[],dex:d}).rows[0].pools[0].ticker,'Raven')
})
test('discovery batches stay within 30 addresses and a failed refresh preserves D1 data',async()=>{
 const db=new DatabaseSync(':memory:')
 const memory={prepare(sql){const q=db.prepare(sql);let args=[];return {bind(...a){args=a;return this},first:()=>q.get(...args),run:()=>q.run(...args)}}}
 let feed=0
 const lengths=[]
 await saveDiscovery(memory,chains,async url=>{
  if(url.includes('/tokens/v1/')){
   lengths.push(url.split('/').pop().split(',').length)
   return Response.json([])
  }
  return Response.json(Array.from({length:30},()=>({chainId:'solana',tokenAddress:'test'+feed++})))
 })
 assert.deepEqual(lengths,[30,30,30,30,30])
 const previous=await loadDiscovery(memory)
 assert.equal(previous.requested,5)
 await saveDiscovery(memory,chains,async()=>{throw Error('offline')})
 assert.deepEqual(await loadDiscovery(memory),previous)
 db.close()
})
test('a DEX-only snapshot survives the public feed fallback and contributes to narrative research',async()=>{
 const now=Date.now()
 const extra=[chain('Base',[token('Ice Rocket','x'),token('Ice Cloud','y')])]
 const board={rows:[],at:now,dex:{at:now,rows:extra}}
 const env={FEEDS:{get:async k=>k==='board'?JSON.stringify(board):null},ASSETS:{fetch:async()=>Response.json({board:{rows:[]},sources:{},volume:{}})}}
 const res=await worker.fetch(new Request('https://forge.alnuto.site/feeds'),env,{})
 const {discovery}=await res.json()
 assert.deepEqual(discovery.board,board)
 assert.equal(groups(discovery.board,3,'Base')[0].v,200)
 assert.equal(analyze(researchBoard(board),{},parse(''),now).count,1)
 assert.equal(board.rows.length,0)
})

import {gmgnTrending} from './gmgn.js'
import {applyPrimary} from './dexscreener.js'
test('DEX Screener wins per metric, including zeroes, while GT remains comparable',async()=>{
 const p={...token('Blue Lake','aaa'),tx:{m5:{buys:1,sells:2}},depth:15,change:{m5:20}}
 const r=chain('solana',[p,token('Blue Star','bbb')])
 await crossCheck(r,async()=>Response.json({pairs:[{chainId:'solana',pairAddress:'aaa',baseToken:{address:'aaa'},priceChange:{m5:0},liquidity:{usd:100},txns:{m5:{buys:12,sells:3}},volume:{h24:70,m5:0}}]}))
 const extra={rows:[chain('solana',[{...token('Blue Leaf','ccc'),dexSource:'solana'}])]}
 applyPrimary([r],extra)
 assert.equal(p.vol.m5,0)
 assert.equal(p.change.m5,0)
 assert.equal(p.depth,100)
 assert.equal(r.stats[0].b,12)
 assert.equal(r.stats[0].v,10)
 assert.equal(r.stats[3].v,170)
 assert.equal(p.geckoVol.h24,100)
 const merged=researchBoard({rows:[r],dex:extra})
 assert.equal(merged.rows[0].stats[3].v,270)
 const [theme]=discover(merged.rows,'h24')
 assert.equal(theme.v,270)
 assert.deepEqual(theme.validation,{gecko:100,screener:70,total:3,checked:1,divergent:1})
})
test('GMGN read-only rankings use bounded requests and never leak keys',async()=>{
 const requests=[],secret='mock-key-value'
 const result=await gmgnTrending(secret,async(url,init)=>{
  const u=new URL(url)
  requests.push(u)
  assert.equal(init.headers['X-APIKEY'],secret)
  assert.equal(u.pathname,'/v1/market/rank')
  assert.equal(u.searchParams.get('interval'),'1h')
  assert.ok(u.searchParams.has('client_id'))
  if(requests.length===2)return new Response('',{status:429})
  return Response.json({code:0,data:{rank:[{address:'TestMint'}]}})
 },async()=>{})
 assert.equal(requests.length,2)
 assert.equal(result.status.state,'rate limited')
 assert.deepEqual(result.items,[{chainId:'solana',tokenAddress:'TestMint'}])
 assert.ok(!JSON.stringify(result).includes(secret))
 assert.equal((await gmgnTrending(null)).status.state,'not configured')
})
test('GMGN-only discovery resolves through DEX Screener and records provenance',async()=>{
 let calls=0
 const api=async url=>{
  if(url.startsWith('https://openapi.gmgn.ai/')){
   if(++calls===2)return new Response('',{status:403})
   return Response.json({code:0,data:{rank:[{address:'IceMint'}]}})
  }
  if(url.includes('tokens/v1/solana/IceMint'))return Response.json([{chainId:'solana',pairAddress:'First',baseToken:{address:'IceMint',name:'Ice King'},volume:{h24:9}}])
  return Response.json([])
 }
 const d=await dexDiscovery(chains,api,'dummy')
 assert.equal(d.gmgn.count,1)
 assert.deepEqual(d.rows[0].pools[0].origins,['GMGN trending · 1h'])
 assert.equal(d.rows[0].pools[0].vol.h24,9)
})

import {trackDepth,collectPairs,readPools} from './pairs.js'
test('new-pool feed deduplicates addresses, preserves pool time and refreshes prior pools without stale volume',async()=>{
 const now=Date.now()
 const item={attributes:{address:'0xAA',pool_created_at:new Date(now-60000).toISOString(),volume_usd:{m5:'90'},reserve_in_usd:'2000',name:'Mint / ETH'},relationships:{base_token:{data:{id:'eth_0x01'}}}}
 const list=await readPools('eth','new_pools',async u=>{
  assert.ok(u.includes('/eth/new_pools?'))
  return Response.json({data:[item,item]})
 })
 assert.equal(list.length,1)
 assert.equal(list[0].created,now-60000)
 const prior={pools:[{...list[0],pool:'0xFF',address:'0x02'}]}
 const refreshed=await collectPairs('eth',[{pool:'0xaa'}],list,prior,now,async()=>Response.json({pairs:[{chainId:'ethereum',pairAddress:'0xff',baseToken:{address:'0x02'},volume:{m5:3}}]}))
 const row=chain('eth',refreshed)
 applyPrimary([row],null,now)
 assert.equal(row.pools.length,1)
 assert.equal(row.pools[0].vol.m5,3)
 assert.equal(row.stats[0].n,1)
 assert.equal(row.pools[0].depth,undefined)
 assert.deepEqual(await collectPairs('eth',[],[],prior,now,async()=>new Response('',{status:429})),[])
})
test('liquidity deltas require matching chain, pool, asset, provider and consecutive time',()=>{
 const now=Date.now(),pool={...token('Moon Cat','x'),depth:200}
 const prev={rows:[chain('SOL',[{...pool,depthAt:now-180000,depthProvider:'DEX Screener'}])]}
 const check=(props={},net='SOL',at=now)=>{
  const t={...pool,dexDepth:true,depth:150,...props}
  trackDepth([chain(net,[t])],null,prev,at)
  return t
 }
 assert.equal(check().depthPct,-25)
 assert.equal(check({depth:0}).depthPct,-100)
 assert.equal(check({pool:'y'}).depthPct,undefined)
 assert.equal(check({address:'y'}).depthPct,undefined)
 assert.equal(check({dexDepth:false}).depthPct,undefined)
 assert.equal(check({},'Base').depthPct,undefined)
 assert.equal(check({},'SOL',now+1200000).depthPct,undefined)
})
test('early clusters require distinct names, recent dates, positive depth and recent volume',()=>{
 const at=Date.now()
 const fresh=(name,id)=>({...token(name,id),depth:3000,created:at-900000,depthDelta:1000})
 const a=fresh('Moon Cat','a'),b=fresh('Moon Fox','b')
 const theme=other=>narratives({at,rows:[chain('SOL',[a,other])]},'h24')[0]
 assert.equal(theme(b).early.names,2)
 assert.equal(theme(b).early.volume5m,20)
 assert.equal(theme(b).liquidity.pct,50)
 for(const change of [{created:at+1},{created:at-3600000},{created:null},{depth:0},{vol:{m5:0,h24:200}}])assert.equal(theme({...b,...change}).early,undefined)
 const board={at,rows:[chain('SOL',[a,b,{...fresh('Moon Sun','c'),created:at-7200000}])]}
 assert.equal(groups(board,3,'All')[0].early.label,'Fresh activity')
 assert.equal(analyze(board,{},parse(''),at).findings[0].signals.early.contracts,2)
})

import {prepareIndex,cachedBoard} from './indexes.js'
test('scheduled index preserves scan evidence and drops stale or incompatible snapshots',async()=>{
 const db=new DatabaseSync(':memory:')
 const memory={prepare(sql){const q=db.prepare(sql);let args=[];return {bind(...a){args=a;return this},first:()=>q.get(...args),run:()=>q.run(...args),all:()=>({results:q.all(...args)})}},batch:qs=>qs.map(q=>q.run())}
 const at=Date.now()
 const rows=n=>[chain('Solana',['Frost Kite','Frost Glow','Frost Star'].map((name,i)=>({...token(name,'p'+i),vol:{h24:n+i,m5:1},created:at-700000,depth:1800})))]
 let raw
 const env={MEMORY:memory,FEEDS:{get:()=>raw}}
 for(const [i,n] of [1,2,4].entries()){
  raw={at:at-(2-i)*180000,rows:rows(n),prev:raw?.rows,prevAt:raw?.at,older:raw?.prev,olderAt:raw?.prevAt}
  await prepareIndex(env)
 }
 const cached=await cachedBoard(env,at)
 assert.ok(cached.currentIndex)
 assert.deepEqual(analyze(cached,{},parse(''),at),analyze(raw,{},parse(''),at))
 assert.equal((await cachedBoard(env,at+600000)),undefined)
 raw.concepts={at,groups:[]}
 await prepareIndex(env)
 assert.equal(await cachedBoard(env,at),undefined)
 db.close()
})
