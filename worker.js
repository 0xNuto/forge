import {prepareIndex} from './indexes.js'
import {agent,scan} from './agent.js'
import {saveDiscovery} from './dexscreener.js'
import {refresh,chains} from './collect.js'
export default {
 async fetch(req,env,ctx){
  const url=new URL(req.url)
  if(url.pathname==='/agent')return agent(req,env)
  if(url.pathname!=='/feeds'||req.method!=='GET')return new Response('Not found',{status:404})
  const key=new Request(url.origin+'/feeds')
  let cached=await caches.default.match(key)
  if(cached)return cached
  let [social,volume,board]=await Promise.all(['social','volume','board'].map(k=>env.FEEDS.get(k)))
  let sources=JSON.parse(social||'{}').sources||{}
  const market=board&&JSON.parse(board)
  const missingBoard=!market?.rows?.some(r=>r.pools?.length)&&!market?.dex?.rows?.length
  let fallback=[]
  if(env.ASSETS&&(!Object.values(sources).some(s=>s.at)||!volume||missingBoard)){
    const asset=await env.ASSETS.fetch(new URL('/startup.json',url).href)
    if(asset.ok){
      const initial=await asset.json()
      if(!Object.values(sources).some(s=>s.at)){sources=initial.sources;fallback.push('topics')}
      if(!volume){volume=JSON.stringify(initial.volume);fallback.push('directory')}
      if(missingBoard){board=JSON.stringify(initial.board);fallback.push('market')}
    }
  }
  let out=new Response('{"discovery":{'+(fallback.length?'"startup":'+JSON.stringify(fallback)+',':'')+'"sources":'+JSON.stringify(sources)+',"volume":'+(volume||'{}')+',"board":'+(board||'{"rows":[]}')+'}}',{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=45','X-Content-Type-Options':'nosniff'}})
  if(social&&volume&&board)ctx.waitUntil(caches.default.put(key,out.clone()))
  return out
 },
 async scheduled(event,env){
  if(event.cron==='* * * * *'){
   const phase=Math.floor(event.scheduledTime/60000)%3
   if(phase===1)return saveDiscovery(env.MEMORY,chains,fetch,env.GMGN_API_KEY)
   if(phase===2)return prepareIndex(env)
   return
  }
  if(event.cron==='1-59/10 * * * *')return scan(env)
  const job=event.cron.startsWith('*/3')?'board':event.cron.startsWith('*/5')?'social':'volume'
  const state=job==='volume'?{}:await env.FEEDS.get(job,'json')||{rows:[],sources:{},seen:{}}
  let value=await refresh(env,job,state)
  if(job==='board')value.concepts=await env.FEEDS.get('concepts','json')||undefined
  await env.FEEDS.put(job,JSON.stringify(value))
 }
}
