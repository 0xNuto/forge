import {refresh} from './collect.js'
export default {
 async fetch(req,env,ctx){
  const url=new URL(req.url)
  if(url.pathname!=='/feeds'||req.method!=='GET')return new Response('Not found',{status:404})
  const key=new Request(url.origin+'/feeds')
  let cached=await caches.default.match(key)
  if(cached)return cached
  let [social,volume,board]=await Promise.all(['social','volume','board'].map(k=>env.FEEDS.get(k)))
  let sources=JSON.parse(social||'{}').sources||{}
  let out=new Response('{"discovery":{"sources":'+JSON.stringify(sources)+',"volume":'+(volume||'{}')+',"board":'+(board||'{"rows":[]}')+'}}',{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=45','X-Content-Type-Options':'nosniff'}})
  if(social&&volume&&board)ctx.waitUntil(caches.default.put(key,out.clone()))
  return out
 },
 async scheduled(event,env){
  const job=event.cron.startsWith('*/3')?'board':event.cron.startsWith('*/5')?'social':'volume'
  const state=job==='volume'?{}:await env.FEEDS.get(job,'json')||{rows:[],sources:{},seen:{}}
  let value=await refresh(env,job,state)
  await env.FEEDS.put(job,JSON.stringify(value))
 }
}
