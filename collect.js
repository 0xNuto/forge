export async function refresh(env,job,state){
async function mon(path,body){
 const key=env.MONID_KEY;if(!key)throw Error()
 let r=await fetch('https://api.monid.ai/v1/'+path,{method:'POST',redirect:'error',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(65000)})
 let a=await r.json()
 if(!r.ok)throw Error('Monid '+r.status+' '+String(a.code||a.error?.code||'').slice(0,40))
 return a
}

const clean=t=>String(t||'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/\s+/g,' ').trim()
const get=async(url,xml=false)=>{let r=await fetch(url,{signal:AbortSignal.timeout(18000)});if(!r.ok)throw Error();return xml?r.text():r.json()}
function make(site,title,url,date,text,extra={}){
 if(!title||!url||!/^https:\/\//.test(url))return []
 const name=clean(title).slice(0,180),key=site+':'+url,posted=Date.parse(date)||state.seen[key]||Date.now()
 state.seen[key]=posted
 return [{key,name,posted,group:site,count:1,at:Date.now(),first:!date,posts:[{site,url,title:clean(text||title).slice(0,550),posted,...extra}]}]
}
const sources={
 'Bluesky':async()=> (await get('https://public.api.bsky.app/xrpc/app.bsky.unspecced.getTrendingTopics?limit=25')).topics.flatMap(x=>make('Bluesky',x.displayName||x.topic,'https://bsky.app'+x.link,null,x.description)),
 'Mastodon':async()=> (await get('https://mastodon.social/api/v1/trends/statuses?limit=40')).flatMap(x=>make('Mastodon',clean(x.content).slice(0,95),x.url,x.created_at,x.content,{author:x.account.acct,likes:x.favourites_count,comments:x.replies_count})),
 'Hacker News':async()=> (await get('https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=100')).hits.flatMap(x=>make('Hacker News',x.title,'https://news.ycombinator.com/item?id='+x.objectID,x.created_at,null,{author:x.author,likes:x.points,comments:x.num_comments})),
 'Reddit':async()=>{
 const provider='sft',endpoint='/free/reddit/subreddit-posts'
 const spec=await mon('inspect',{provider,endpoint})
 if(spec.price?.amount?.value!==0||spec.price.type!=='PER_CALL')throw Error()
 let a=await mon('run',{provider,endpoint,input:{body:{subreddit:'popular',sort:'hot',limit:25}}})
 return a.output.posts.flatMap(x=>make('Reddit',x.title,x.url,x.postedAt,null,{author:x.subreddit,comments:x.comments,likes:x.likes}))
 }
}
for(let geo of ['US','GB','JP','IN','BR','PH']){
 const site='Google '+geo
 sources[site]=async()=> (await get('https://trends.google.com/trending/rss?geo='+geo,true)).split('<item>').slice(1).flatMap(x=>{
 let tag=(n,s=x)=>clean(s.split('<'+n+'>')[1]?.split('</'+n+'>')[0])
 let name=tag('title'),rows=make(site,name,'https://trends.google.com/trends/explore?geo='+geo+'&q='+encodeURIComponent(name),tag('pubDate'),name+' · '+tag('ht:approx_traffic')+' searches')
 if(rows.length)for(let item of x.split('<ht:news_item>').slice(1)){
 let url=tag('ht:news_item_url',item)
 if(url.startsWith('https://'))rows[0].posts.push({title:tag('ht:news_item_title',item),author:tag('ht:news_item_source',item),url,site,posted:rows[0].posted})
 }
 return rows
 })
}
const pretty=k=>({bsc:'BSC',avax:'Avalanche',xdai:'Gnosis',hyperliquid:'Hyperliquid L1',robinhood:'Robinhood Chain'}[k]||k[0].toUpperCase()+k.slice(1))
async function volumes(){
 const a=await get('https://api.llama.fi/overview/dexs?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true')
 const chains=new Map(),pads=[]
 for(let p of a.protocols){
 if(!['Dexs','Launchpad'].includes(p.category))continue
 let parts=[]
 for(let [chain,obj] of Object.entries(p.breakdown24h||{})){
 let vals=Object.values(obj).filter(Number.isFinite)
 if(!vals.length)continue
 let v=vals.reduce((a,b)=>a+b,0)
 parts.push({name:pretty(chain),v})
 if(p.category!=='Dexs')continue
 if(!chains.has(chain))chains.set(chain,{name:pretty(chain),v:0,parts:[]})
 let row=chains.get(chain);row.v+=v;row.parts.push({name:p.name,v})
 }
 if(p.category==='Launchpad')pads.push({name:p.name,v:p.total24h??null,parts,chains:p.chains})
 }
 if(!pads.length||!chains.size)throw Error()
 return {chains:[...chains.values()],pads}
}

if(job==='volume')return {at:Date.now(),rows:await volumes()}
if(job==='social'){
 for(let [name,fn] of Object.entries(sources)){
 const old=state.sources[name]||{}
 if(name==='Reddit'&&Date.now()-(old.tried||0)<840000)continue
 try{
 let rows=await fn()
 if(!rows.length)throw Error()
 state.sources[name]={at:Date.now(),tried:Date.now(),rows}
 }catch{state.sources[name]={...old,tried:Date.now(),error:true}}
 }
 state.seen=Object.fromEntries(Object.values(state.sources).flatMap(v=>(v.rows||[]).map(r=>[r.key,r.posted])))
 return state
}
let board=state
const chains={solana:['SOL','Solana','#a284ff'],eth:['ETH','Ethereum','#7ba1ff'],bsc:['BNB','BSC','#f4c444'],base:['BASE','Base','#387aff'],arbitrum:['ARB','Arbitrum','#53bdf8'],avax:['AVAX','Avalanche','#ff646c'],polygon_pos:['POL','Polygon','#b473ff'],'sui-network':['SUI','Sui','#63d6fa'],optimism:['OP','Optimism','#fa4576']}
 let rows=[]
 for(let [chain,[symbol,name,color]] of Object.entries(chains)){
 try{
 let a=await fetch('https://api.geckoterminal.com/api/v2/networks/'+chain+'/trending_pools?include=base_token',{signal:AbortSignal.timeout(8000)})
 if(!a.ok)throw Error()
 let {data,included=[]}=await a.json()
 if(!data.length)throw Error()
 let stats=['m5','h1','h6','h24'].map((key,i)=>{
 let v=0,b=0,s=0,t=0,n=0,ct=0
 for(let {attributes:p} of data){
 let x=p.transactions[key]
 v+=Number(p.volume_usd[key]||0);b+=x.buys;s+=x.sells
 if(x.unique_traders!=null){t+=x.unique_traders;ct++}
 if(Date.parse(p.pool_created_at)>Date.now()-[5,60,360,1440][i]*60000)n++
 }
 return {v,b,s,t:ct===data.length?t:null,n}
 })
 let pools=data.flatMap(p=>{
 const v=p.attributes,id=p.relationships?.base_token?.data?.id
 const t=included.find(x=>x.id===id)?.attributes
 const address=t?.address||id?.slice(chain.length+1)
 if(!address||!/^\w+$/.test(address)||!/^\w+$/.test(v.address))return []
 const ticker=t?.symbol||v.name.split(' / ')[0]
 return [{address,ticker,name:t?.name||ticker,pool:v.address,dex:p.relationships?.dex?.data?.id||'',depth:v.reserve_in_usd,cap:v.market_cap_usd,vol:v.volume_usd,change:v.price_change_percentage}]
 })
 rows.push({chain,symbol,name,color,pools,stats,size:data.length})
 }catch{console.log('Board unavailable',chain)}
 await new Promise(r=>setTimeout(r,4200))
 }
 if(rows.length)board={rows,at:Date.now(),older:board.prev,olderAt:board.prevAt,prev:board.rows.map(({symbol,stats,chain,name,pools})=>({symbol,stats,chain,name,pools:pools?.map(({address,pool,ticker,name,vol})=>({address,pool,ticker,name,vol}))})),prevAt:board.at}
 board.tried=Date.now()

return board
}
