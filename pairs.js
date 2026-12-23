import {crossCheck} from './dexscreener.js'

const id=x=>/^0x[0-9a-f]+$/i.test(x)?x.toLowerCase():x
const positive=x=>x!=null&&x!==''&&Number.isFinite(+x)&&+x>=0

export async function readPools(chain,feed,request=fetch){
 const response=await request('https://api.geckoterminal.com/api/v2/networks/'+chain+'/'+feed+'?include=base_token',{signal:AbortSignal.timeout(6500)})
 if(!response.ok)throw Error('Market feed '+response.status)
 const {data,included=[]}=await response.json()
 const tokens=new Map(included.map(x=>[x.id,x.attributes]))
 const seen=new Set(),pools=[]
 for(const item of data.slice(0,20)){
  const v=item.attributes,ref=item.relationships?.base_token?.data?.id
  const token=tokens.get(ref),address=token?.address||ref?.slice(chain.length+1)
  if(!address||!v?.address||!/^\w+$/.test(address)||!/^\w+$/.test(v.address)||seen.has(id(v.address)))continue
  seen.add(id(v.address))
  const ticker=token?.symbol||String(v.name).split(' / ')[0]
  pools.push({address,ticker,name:token?.name||ticker,pool:v.address,dex:item.relationships?.dex?.data?.id||'',
   tx:v.transactions,created:Date.parse(v.pool_created_at),depth:positive(v.reserve_in_usd)?Number(v.reserve_in_usd):null,
   cap:v.market_cap_usd,vol:v.volume_usd||{},change:v.price_change_percentage||{},freshFeed:feed==='new_pools'})
 }
 return pools
}

// Refresh recently seen pools by their exact pair address as they roll off the first page.
export async function collectPairs(chain,trend,fresh,previous,now,request=fetch){
 const seen=new Set(trend.map(p=>id(p.pool)))
 const batch=[]
 for(const p of fresh){
  if(seen.has(id(p.pool)))continue
  seen.add(id(p.pool))
  batch.push(p)
 }
 const carry=(previous?.pools||[]).filter(p=>p.freshFeed&&!seen.has(id(p.pool))&&p.created<=now&&now-p.created<3600000)
  .sort((a,b)=>Number(b.vol.m5||0)-Number(a.vol.m5||0))
 for(const p of carry.slice(0,12)){
  batch.push({pool:p.pool,address:p.address,name:p.name,ticker:p.ticker,dex:p.dex,created:p.created,vol:{},freshFeed:true,followUp:true})
 }
 if(!batch.length)return []
 for(let i=0;i<batch.length;i+=20)await crossCheck({chain,pools:batch.slice(i,i+20)},request)
 return batch.filter(p=>!p.followUp||Object.keys(p.screener?.volume||{}).length)
}

export function trackDepth(rows,dex,previous,now){
 const index=new Map()
 const key=(r,p)=>[r.chain,id(p.pool),id(p.address)].join(':')
 for(const row of [...(previous.rows||[]),...(previous.dex?.rows||[])]){
  for(const p of row.pools||[])index.set(key(row,p),p)
 }
 for(const row of [...rows,...(dex?.rows||[])]){
  for(const p of row.pools){
   if(!positive(p.depth))continue
   p.depth=Number(p.depth)
   p.depthAt=p.dexSource?dex.at:row.sampledAt||now
   p.depthProvider=p.dexSource||p.dexDepth?'DEX Screener':'GeckoTerminal'
   const last=index.get(key(row,p))
   if(!last||last.depthProvider!==p.depthProvider||!positive(last.depth))continue
   const elapsed=p.depthAt-last.depthAt
   if(elapsed>0&&elapsed<900000){
    p.depthDelta=p.depth-last.depth
    p.depthElapsed=elapsed
    if(last.depth>0)p.depthPct=p.depthDelta/last.depth*100
   }else if(elapsed===0&&last.depth===p.depth){
    p.depthDelta=last.depthDelta;p.depthElapsed=last.depthElapsed;p.depthPct=last.depthPct
   }
  }
 }
}
