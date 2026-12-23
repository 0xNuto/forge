import {gmgnTrending} from './gmgn.js'
const networks={solana:'solana',eth:'ethereum',bsc:'bsc',base:'base',arbitrum:'arbitrum',avax:'avalanche',polygon_pos:'polygon','sui-network':'sui',optimism:'optimism'}
const windows=['m5','h1','h6','h24']
const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0

// A pool can appear with its quote and base assets reversed on the other feed.
export async function crossCheck(row,request=fetch){
 const network=networks[row.chain]
 const normalize=x=>typeof x==='string'&&network!=='solana'&&/^0x[0-9a-f]+$/i.test(x)?x.toLowerCase():x
 const targets=new Map()
 for(const p of row.pools){
  delete p.screener
  if(p.pool&&p.address&&/^\w+$/.test(p.pool))targets.set(normalize(p.pool),p)
 }
 const ids=[...targets.keys()].slice(0,20)
 row.validation={network,status:'unavailable',requested:ids.length,matched:0}
 if(!network||!ids.length)return
 try{
  const res=await request('https://api.dexscreener.com/latest/dex/pairs/'+network+'/'+ids.join(','),{redirect:'error',signal:AbortSignal.timeout(6000)})
  if(!res.ok){row.validation.status=res.status===429?'rate limited':'unavailable';return}
  const data=await res.json()
  if(!Array.isArray(data?.pairs))return
  for(const pair of data.pairs){
   if(pair?.chainId!==network)continue
   const p=targets.get(normalize(pair.pairAddress))
   if(!p||p.screener||![pair.baseToken?.address,pair.quoteToken?.address].some(a=>normalize(a)===normalize(p.address)))continue
   const volume={}
   for(const field of windows)if(valid(pair.volume?.[field]))volume[field]=pair.volume[field]
   const base=normalize(pair.baseToken?.address)===normalize(p.address)
   p.screener={volume,created:pair.pairCreatedAt,tx:trades(pair),change:base?pair.priceChange:undefined,depth:pair.liquidity?.usd,cap:base?pair.marketCap:undefined}
   row.validation.matched++
  }
  row.validation.status='checked'
  row.validation.at=Date.now()
 }catch{ /* Preserve the independent GeckoTerminal snapshot. */ }
}

const feeds=[
 ['token-profiles/latest','New profile'],
 ['token-profiles/recent-updates','Updated profile'],
 ['community-takeovers/latest','Community takeover'],
 ['token-boosts/latest','Latest boost'],
 ['token-boosts/top','Top boost']
]
const extraNetworks={ink:['INK','Ink'],monad:['MON','Monad'],robinhood:['HOOD','Robinhood']}
const dexChains=new Map(Object.entries(networks).map(([k,v])=>[v,k]))
for(const id of Object.keys(extraNetworks))dexChains.set(id,id)
const keyFor=(network,id)=>network!=='solana'&&/^0x[0-9a-f]+$/i.test(id)?id.toLowerCase():id
const addressOK=id=>typeof id==='string'&&/^[a-zA-Z0-9_]{1,150}$/.test(id)
async function list(path,request){
 try{
  const res=await request('https://api.dexscreener.com/'+path,{redirect:'error',signal:AbortSignal.timeout(6000)})
  if(!res.ok)return null
  const rows=await res.json()
  return Array.isArray(rows)?rows:null
 }catch{return null}
}

// Discovery does not depend on GeckoTerminal responding. Each candidate must
// resolve to a real base-token pair. Use just its most liquid active pool.
export async function dexDiscovery(chains,request=fetch,gmgnKey){
 const gmgn=gmgnTrending(gmgnKey,request)
 const pages=await Promise.all(feeds.map(([path])=>list(path+'/v1',request)))
 const {items,status}=await gmgn
 const candidates=new Map()
 for(const [i,page] of [...pages,items].entries()){
  for(const item of (page||[]).slice(0,i===feeds.length?105:30)){
   const net=item?.chainId,address=item?.tokenAddress
   if(!dexChains.has(net)||!addressOK(address))continue
   if(!candidates.has(net))candidates.set(net,new Map())
   const tokens=candidates.get(net),id=keyFor(net,address)
   if(!tokens.has(id))tokens.set(id,new Set())
   tokens.get(id).add(feeds[i]?.[1]||'GMGN trending · 1h')
  }
 }
 const tasks=[]
 for(const [net,tokens] of candidates){
  const ids=[...tokens.keys()]
  for(let start=0;start<ids.length;start+=30)tasks.push({net,tokens,ids:ids.slice(start,start+30)})
 }
 const rows=new Map()
 let batches=0
 // Limit simultaneous provider requests and Worker subrequests.
 for(let i=0;i<tasks.length;i+=3){
  await Promise.all(tasks.slice(i,i+3).map(async({net,tokens,ids})=>{
   const pairs=await list('tokens/v1/'+net+'/'+ids.join(','),request)
   if(!pairs)return
   batches++
   const best=new Map()
   for(const pair of pairs){
    const base=pair?.baseToken
    if(pair?.chainId!==net||!addressOK(base?.address)||!addressOK(pair.pairAddress))continue
    const id=keyFor(net,base.address)
    if(!ids.includes(id)||!valid(pair.volume?.h24)||pair.volume.h24<=0)continue
    const old=best.get(id)
    if(old&&((old.liquidity?.usd||0)>(pair.liquidity?.usd||0)||
      (old.liquidity?.usd||0)===(pair.liquidity?.usd||0)&&old.volume.h24>=pair.volume.h24))continue
    best.set(id,pair)
   }
   const chain=dexChains.get(net),[symbol,name]=chains[chain]||extraNetworks[net]||[net,net]
   if(!rows.has(net))rows.set(net,{chain,symbol,name,pools:[]})
   for(const [address,p] of best){
    const vol={},change={}
    for(const w of windows){
     if(valid(p.volume[w]))vol[w]=p.volume[w]
     if(Number.isFinite(p.priceChange?.[w]))change[w]=p.priceChange[w]
    }
    rows.get(net).pools.push({address,pool:keyFor(net,p.pairAddress),name:String(p.baseToken.name||p.baseToken.symbol||address).slice(0,120),
     ticker:String(p.baseToken.symbol||address).slice(0,40),dex:String(p.dexId||net).slice(0,40),vol,change,
     depth:valid(p.liquidity?.usd)?p.liquidity.usd:null,cap:valid(p.marketCap)?p.marketCap:null,
     tx:trades(p),created:p.pairCreatedAt,dexSource:net,origins:[...tokens.get(address)],boosted:!!p.boosts?.active||[...tokens.get(address)].some(s=>s.endsWith('boost'))})
   }
  }))
 }
 return {at:Date.now(),gmgn:status,feeds:pages.filter(Boolean).length,batches,requested:tasks.length,rows:[...rows.values()].filter(r=>r.pools.length)}
}

// Keep the original volume board isolated. Never add another pool for an
// already sampled contract, even when the providers prefer different pairs.
export function dedupeDiscovery(dex,rows){
 for(const row of dex.rows){
  const original=rows.find(r=>r.chain===row.chain)?.pools||[]
  const key=x=>keyFor(row.chain,x)
  const contracts=new Map(original.map(p=>[key(p.address),p]))
  const pools=new Set(original.map(p=>key(p.pool)))
  row.pools=row.pools.filter(p=>{
   const existing=contracts.get(key(p.address))
   if(existing){existing.origins=p.origins;existing.boosted=p.boosted;return false}
   if(pools.has(key(p.pool)))return false
   pools.add(key(p.pool));contracts.set(key(p.address),p)
   return true
  }).sort((a,b)=>b.vol.h24-a.vol.h24)
 }
 dex.rows=dex.rows.filter(r=>r.pools.length)
 return dex
}

export async function saveDiscovery(db,chains,request=fetch,gmgnKey){
 const snapshot=await dexDiscovery(chains,request,gmgnKey)
 if(!snapshot.feeds&&!snapshot.gmgn.count||snapshot.requested&&!snapshot.batches)return
 await db.prepare('CREATE TABLE IF NOT EXISTS dex_snapshot(id INTEGER PRIMARY KEY, body TEXT NOT NULL)').run()
 await db.prepare('INSERT OR REPLACE INTO dex_snapshot VALUES(1,?)').bind(JSON.stringify(snapshot)).run()
}
export async function loadDiscovery(db){
 try{
  const item=await db.prepare('SELECT body FROM dex_snapshot WHERE id=1').first()
  if(item)return JSON.parse(item.body)
 }catch{ /* The first independent collection may still be pending. */ }
}

function trades(pair){
 const tx={}
 for(const w of windows){
  const t=pair.txns?.[w]
  if(valid(t?.buys)&&valid(t?.sells))tx[w]={buys:t.buys,sells:t.sells}
 }
 return tx
}
export function applyPrimary(rows,dex,now=Date.now()){
 for(const row of [...rows,...(dex?.rows||[])]){
  for(const p of row.pools){
   if(p.screener){
    const s=p.screener
    p.geckoVol=p.geckoVol||p.vol
    p.vol={...p.geckoVol,...s.volume}
    for(const w of windows)if(Number.isFinite(s.change?.[w]))(p.change??={})[w]=s.change[w]
    if(valid(s.depth)){p.depth=s.depth;p.dexDepth=true}
    if(valid(s.created)&&s.created>0&&s.created<=now)p.created=s.created
    if(valid(s.cap))p.cap=s.cap
    p.tx={...p.tx,...s.tx}
    p.screener={volume:s.volume}
   }
  }
  row.stats=windows.map((w,i)=>{
   let v=0,b=0,s=0,n=0,ds=0
   for(const p of row.pools){
    const value=Number(p.vol?.[w])
    if(valid(value)){
     v+=value
     if(p.dexSource||valid(p.screener?.volume?.[w]))ds++
    }
    const tx=p.tx?.[w]
    if(valid(tx?.buys)&&valid(tx?.sells)){b+=tx.buys;s+=tx.sells}
    if(p.created<=now&&p.created>now-[5,60,360,1440][i]*60000)n++
   }
   return {v,b,s,n,ds,t:row.stats?.[i]?.t??null}
  })
  for(const p of row.pools){delete p.tx}
 }
}
