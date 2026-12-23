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
