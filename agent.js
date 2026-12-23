import {cachedBoard} from './indexes.js'
import {review,reports} from "./reports.js"
import {chat} from "./chat.js"
import {semanticScan} from './semantic.js'
import {narratives,tokenize,researchBoard} from './matching.js'
const interval=600000
export function parse(text){
 if(typeof text!=='string'||text.length>800)throw Error('Limit instructions to 800 characters.')
 let r={prefer:[],exclude:[],chains:[],minimum:0,coverage:false}
 for(let line of text.split('\n').map(x=>x.trim()).filter(Boolean)){
  let [key,...rest]=line.split(':')
  key=key.trim().toLowerCase()
  let val=rest.join(':').trim().toLowerCase()
  if(['prefer','exclude','chains'].includes(key)&&val){
   let list=val.split(',').map(x=>x.trim())
   if(list.some(x=>!x||!tokenize(x).length))throw Error('Enter comma-separated words or names.')
   r[key].push(...list)
  }else if(key==='min volume'&&/^\d{1,12}$/.test(val))r.minimum=Number(val)
  else if(key==='require coverage'&&['yes','no'].includes(val))r.coverage=val==='yes'
  else throw Error('Unsupported rule: '+line.slice(0,70))
 }
 return r
}
function phrase(x){return ' '+tokenize(x).join(' ').toLowerCase()+' '}
export function analyze(board,sources,r,at){
 const stories=Object.values(sources).filter(s=>!s.error&&at-s.at<1800000).flatMap(s=>s.rows||[]).filter(x=>at-x.posted<86400000)
 const words=stories.map(s=>s.normal||phrase(s.name))
 const active=board?.at&&at-board.at<1800000?board.rows:[]
 const allowed=x=>!r.chains.length||[x.symbol,x.chain,x.name].some(n=>String(n).toLowerCase()&&r.chains.includes(String(n).toLowerCase()))
 const rows=active.filter(allowed)
 const groups=narratives({...board,...(r.chains.length||!active.length?{currentIndex:null,prevIndex:null,olderIndex:null}:{}),rows,prev:board?.prev?.filter(allowed),older:board?.older?.filter(allowed)},'h24')
 const findings=[]
 for(let g of groups){
  if(g.v<r.minimum)continue
  const needle=g.semantic?phrase(g.name):' '+g.key+' '
  let hits=stories.filter((s,i)=>words[i].includes(needle))
  if(r.coverage&&!hits.length)continue
  let content=(r.exclude.length||r.prefer.length)&&phrase([g.name,...g.tokens.map(t=>t.name+' '+t.ticker),...hits.map(h=>h.name)].join(' '))
  if(r.exclude.some(x=>content.includes(phrase(x))))continue
  let priority=r.prefer.some(x=>content.includes(phrase(x)))
  findings.push({name:g.name,key:g.key,signals:{early:g.early,liquidity:g.liquidity,gmgn:g.tokens.filter(t=>t.origins?.some(o=>o.startsWith('GMGN'))).length,dexPools:g.tokens.reduce((a,t)=>a+t.dsCount,0),dexOnly:g.tokens.filter(t=>t.dexSource).length,boosted:g.tokens.filter(t=>t.boosted).length,poolChecks:{checked:g.validation.checked,total:g.validation.total,over10pct:g.validation.divergent},concept:g.semantic,changePct:g.delta==null?null:+g.delta.toFixed(2),trend:g.direction,rotation:g.rotation,crowding:g.crowding},parts:g.parts,priority,v:g.v,total:g.tokens.length,coverage:hits.length,hits:hits.slice(0,3).map(h=>({posts:h.posts.slice(0,1)})),tokens:g.tokens.slice(0,6).map(({ticker,name,chain,address,v,dex,network,pool,move,depth,matches})=>({ticker,name,chain,address,v,dex,network,pool,move,depth,match:matches.get(g.key)}))})
 }
 findings.sort((a,b)=>b.priority-a.priority||Number(!!b.signals.early)-Number(!!a.signals.early)||Number(b.parts.some(p=>p.distinct>=2))-Number(a.parts.some(p=>p.distinct>=2))||b.coverage-a.coverage||b.v-a.v)
 const top=findings.slice(0,12)
 while(JSON.stringify(top).length>46000)top.pop()
 return {at,market:board?.at,stories:stories.length,count:findings.length,covered:findings.filter(g=>g.coverage).length,top:top[0]?.name||'',warning:!active.length?'Waiting for fresh market data':!rows.length?'No selected chains reporting':!stories.length?'No fresh social data':'',findings:top}
}
const defaults={instructions:'',paused:0}
async function settings(db){
 try{return await db.prepare('SELECT instructions,paused FROM settings WHERE id=1').first()||defaults}
 catch(error){
  if(!String(error).includes('no such table'))throw error
  await db.batch(["CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY, instructions TEXT NOT NULL, paused INTEGER NOT NULL)","CREATE TABLE IF NOT EXISTS scans(at INTEGER PRIMARY KEY, summary TEXT NOT NULL, detail TEXT NOT NULL)"].map(sql=>db.prepare(sql)))
  return defaults
 }
}
export async function scan(env,manual=false,now=Date.now()){
 const db=env.MEMORY,s=await settings(db)
 if(!manual&&s.paused)return
 const last=await db.prepare('SELECT at FROM scans ORDER BY at DESC LIMIT 1').first()
 if(last&&now-last.at<(manual?30000:interval-30000))return
 const rules=parse(s.instructions)
 const cached=!manual&&!rules.chains.length?await cachedBoard(env,now):null
 const board=cached||researchBoard(await env.FEEDS.get('board','json'))
 const social=await env.FEEDS.get('social','json')
 const b=analyze(board,social?.sources||{},rules,now)
 const {findings,...summary}=b
 await db.batch([db.prepare('INSERT OR IGNORE INTO scans VALUES(?,?,?)').bind(now,JSON.stringify(summary),JSON.stringify(findings)),db.prepare('DELETE FROM scans WHERE at < ?').bind(now-14*86400000)])
 if(!manual&&env.AI&&!board?.error){
  if(board?.rows?.length&&now-board.at<900000)await semanticScan(env,board).catch(()=>console.warn('Concept discovery unavailable'))
  await review(env,b)
 }
}
export async function agent(req,env,local=false){
 const db=env.MEMORY,url=new URL(req.url)
 const result=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}})
 if(req.method==='POST'){
  if(req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')!=='application/json')return result({error:'Expected a same-origin JSON request.'},403)
  await settings(db)
  let data=await req.json().catch(()=>null)
  if(!data)return result({error:'Invalid request'},400)
  if(data.action==="chat")return chat(data,env)
  if(data.action==='save'){
   try{parse(data.instructions)}catch(e){return result({error:e.message},400)}
   await db.prepare('INSERT OR REPLACE INTO settings VALUES(1,?,?)').bind(data.instructions,data.paused===true?1:0).run()
  }else if(data.action==='scan'){
   const last=await db.prepare('SELECT at FROM scans ORDER BY at DESC LIMIT 1').first()
   if(last&&Date.now()-last.at<30000)return result({error:'Wait 30 seconds between scans.'},429)
   await scan(env,true)
  }else return result({error:'Invalid action'},400)
 }else if(req.method!=='GET')return result({},405)
 const s=await settings(db)
 const history=(await db.prepare('SELECT summary FROM scans ORDER BY at DESC LIMIT 30').all()).results.map(x=>JSON.parse(x.summary))
 const at=Number(url.searchParams.get('at'))||history[0]?.at
 const row=at?await db.prepare('SELECT summary,detail FROM scans WHERE at=?').bind(at).first():null
 return result({reports:env.AI?await reports(db):[],local,ai:!!env.AI,paused:!!s.paused,instructions:s.instructions,history,brief:row?{...JSON.parse(row.summary),findings:JSON.parse(row.detail)}:null})
}
