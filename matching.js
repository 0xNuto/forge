const filler=new Set('and for from the this that of on by to with in is it an a our your you my its com www org io app token tokens coin coins official real original new version protocol finance network wrapped bridged bridge exchange governance blockchain smart chain mainnet erc20 bep20 spl test inc corporation pbc ltd usd'.split(' '))
export function tokenize(text){
 const value=String(text||'').normalize('NFKC').slice(0,150)
 if(/^[\x00-\x7f]*$/.test(value))return value.replace(/'s\b/gi,'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/([A-Z])([A-Z][a-z])/g,'$1 $2').match(/[a-zA-Z0-9]+/g)||[]
 // Common Latin + Han/Kana tickers need no Unicode case-boundary scan.
 if(/^[\x00-\x7f\u2000-\u206f\u2300-\u23ff\u3041-\u3096\u30a1-\u30fa\u30fc\u3400-\u4dbf\u4e00-\u9fff\ufe00-\ufe0f\u{1f300}-\u{1faff}]*$/u.test(value)){
  return value.replace(/['’]s\b/gi,'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/([A-Z])([A-Z][a-z])/g,'$1 $2').match(/[a-zA-Z0-9\u3041-\u3096\u30a1-\u30fa\u30fc\u3400-\u4dbf\u4e00-\u9fff\ufe00-\ufe0f]+/g)||[]
 }
 return value
  .replace(/['’]s\b/gi,'').replace(/(\p{Ll})(\p{Lu})/gu,'$1 $2')
  .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu,'$1 $2')
  .match(/[\p{L}\p{M}\p{N}]+/gu)||[]
}
// Merge already deduplicated pools into the sampled market and prior windows.
export function researchBoard(board){
 if(!board?.dex)return board
 function merge(rows=[],extras=[]){
  const byChain=new Map(rows.map(r=>[r.chain,r]))
  for(const r of extras){
   const base=byChain.get(r.chain)
   const stats=base?.stats&&r.stats?base.stats.map((a,i)=>{
    const b=r.stats[i]
    return {v:a.v+b.v,b:a.b+b.b,s:a.s+b.s,n:a.n+b.n,t:null,ds:(a.ds||0)+(b.ds||0)}
   }):r.stats||base?.stats
   byChain.set(r.chain,{...(base||r),stats,color:base?.color||'#82baff',pools:[...(base?.pools||[]),...r.pools]})
  }
  return [...byChain.values()]
 }
 return {...board,rows:merge(board.rows,board.dex.rows),prev:merge(board.prev,board.prevDex),older:merge(board.older,board.olderDex)}
}
function chainParts(tokens){
 const parts=new Map()
 for(const t of tokens){
  const p=parts.get(t.network)||{name:t.chain,v:0,count:0,largest:0,ticker:'',names:new Set()}
  p.v+=t.v;p.count++;p.names.add(t.identity)
  if(t.v>p.largest){p.largest=t.v;p.ticker=t.ticker}
  parts.set(t.network,p)
 }
 return [...parts.values()].map(({names,...p})=>({...p,distinct:names.size,share:p.largest/p.v})).sort((a,b)=>b.v-a.v)
}
function validatePool(p,field){
 const a=(p.geckoVol||p.vol)?.[field],b=p.screener?.volume?.[field]
 const gecko=typeof a==='number'||(typeof a==='string'&&a.trim())?Number(a):NaN
 if(!Number.isFinite(gecko)||gecko<0||!Number.isFinite(b)||b<0)return null
 return {gecko,screener:b,divergent:Math.abs(gecko-b)>gecko*.1}
}
function validationSummary(items){
 const summary={total:0,checked:0,divergent:0,gecko:0,screener:0}
 for(const v of items){
  summary.total+=v?.total??1
  if(!v)continue
  summary.checked+=v.checked??1
  summary.divergent+=Number(v.divergent)
  summary.gecko+=v.gecko
  summary.screener+=v.screener
 }
 return summary
}
function extractTokens(rows,field,indexOnly=false){
 const contracts=new Map(),seen=new Set()
 for(const chain of rows){

  for(const p of chain.pools||[]){
   const v=Number(p.vol?.[field]),pool=chain.chain+':'+p.pool
   if(!Number.isFinite(v)||v<=0||!p.address||!p.pool||seen.has(pool))continue
   seen.add(pool)
   const id=chain.chain+':'+p.address
   if(indexOnly){
    let item=contracts.get(id)
    if(!item)contracts.set(id,item={id,network:chain.chain,chain:chain.name,v:0,top:0})
    if(v>item.top){item.top=v;item.name=p.name;item.ticker=p.ticker}
    item.v+=v
    continue
   }
   let t=contracts.get(id)||{id,chain:chain.name,network:chain.chain,v:0,top:0,pairs:0,dsCount:0,checks:[]}
   if(p.created>0){
    t.oldestPool=Math.min(t.oldestPool||Infinity,p.created)
    if(p.depth>0&&p.vol?.m5>0&&p.created>(t.youngCandidate?.created||0))t.youngCandidate=p
   }
   if(Number(p.vol?.m5)>0)t.recent=true
   if(v>t.top)Object.assign(t,p,{top:v,move:p.change?.[field]})
   if(p.dexSource||Number.isFinite(p.screener?.volume?.[field]))t.dsCount++
   if(p.screener)t.checks.push(validatePool(p,field))
   t.pairs++;t.v+=v
   contracts.set(id,t)
  }
 }
 if(!indexOnly)for(const t of contracts.values()){
  t.validation=validationSummary(t.checks)
  t.validation.total=t.pairs
  delete t.checks
 }
 return [...contracts.values()].sort((a,b)=>b.v-a.v)
}
export function discover(rows,field,ideas=[],words=new Map(),indexOnly=false){
 function partsFor(text){
  if(!words.has(text))words.set(text,tokenize(text))
  return words.get(text)
 }
 const contracts=extractTokens(rows,field,indexOnly),index=new Map()
 for(const t of contracts){
  t.identity=partsFor(t.name||t.ticker).join('').toLowerCase().replace(/(token|coin)$/,'')
  t.matches=new Map()
  for(const text of t.name===t.ticker?[t.name]:[t.name,t.ticker]){
   const parts=partsFor(text)
   for(let i=0;i<parts.length;i++){
    for(let j=i;j<Math.min(parts.length,i+4);j++){
     let word=parts[j],phrase=parts.slice(i,j+1).join(' '),key=phrase.toLowerCase()
     if(filler.has(word.toLowerCase())||/^v?\d+$/i.test(word))break
     if(word.length<2||phrase.length>48)continue
     if(i===j&&word.length<3&&!/^[A-Z]{2}$|\p{Script=Han}/u.test(word))continue
     if(!index.has(key))index.set(key,{name:phrase,key,members:new Set()})
     index.get(key).members.add(t)
     t.matches.set(key,phrase)
    }
   }
  }
 }
 // Match joined tickers only against roots already seen as a standalone term.
 for(const t of contracts){
  const ticker=String(t.ticker).normalize('NFKC').replace(/^\$/,'').toLowerCase()
  for(let n=4;n<=Math.min(48,ticker.length-2);n++){
   for(const key of [ticker.slice(0,n),ticker.slice(-n)]){
    const c=index.get(key)
    if(c&&!key.includes(' ')&&!c.members.has(t)){c.members.add(t);t.matches.set(key,t.ticker)}
   }
  }
 }
 const results=[]
 for(const c of [...index.values()].filter(c=>c.members.size>1).sort((a,b)=>b.members.size-a.members.size||b.key.length-a.key.length)){
  if(new Set([...c.members].map(t=>t.identity)).size<2)continue
  if(results.some(g=>g.tokens.length===c.members.size&&g.tokens.every(t=>c.members.has(t))))continue
  const tokens=[...c.members].sort((a,b)=>b.v-a.v),v=tokens.reduce((s,t)=>s+t.v,0)
  const count=new Set(tokens.map(t=>t.chain)).size
  results.push({name:c.name,key:c.key,tokens,v,parts:chainParts(tokens),group:tokens.length+' tokens · '+count+' chain'+(count===1?'':'s'),posts:tokens.map(t=>({title:t.ticker+' '+t.name+' '+t.address}))})
 }
 for(const idea of ideas){
  const tokens=contracts.filter(t=>idea.ids.includes(t.id))
  const key='concept:'+idea.name.toLowerCase()
  if(new Set(tokens.map(t=>t.identity)).size<2||results.some(g=>g.key===key||g.tokens.length===tokens.length&&g.tokens.every(t=>tokens.includes(t))))continue
  for(const t of tokens)t.matches.set(key,idea.name)
  results.push({name:idea.name,key,tokens,v:tokens.reduce((s,t)=>s+t.v,0),parts:chainParts(tokens),semantic:idea.why,posts:tokens.map(t=>({title:t.ticker+' '+t.name}))})
 }
 if(!indexOnly)for(const g of results)g.validation=validationSummary(g.tokens.map(t=>t.validation))
 return results.sort((a,b)=>b.v-a.v)
}

export function youngPool(pool,at){
 return Number.isFinite(pool.created)&&pool.created>0&&at>=pool.created&&at-pool.created<3600000
}
function evidence(g,at,prior){
 // One representative per contract. The newest pool is not necessarily
 // the busiest, so use the actual qualifying pool for launch evidence.
 const recent=[]
 let depth=0,previous=0,checked=0
 for(const t of g.tokens){
  const p=t.youngCandidate
  if(p&&youngPool(p,at))recent.push({t,p})
  if(Number.isFinite(t.depthDelta)&&Number.isFinite(t.depth)){
   depth+=t.depth;previous+=t.depth-t.depthDelta;checked++
  }
 }
 if(checked)g.liquidity={checked,delta:Math.round(depth-previous),pct:previous>0?Math.round(1000*(depth/previous-1))/10:null}
 const distinct=new Set(recent.map(x=>x.t.identity)).size
 if(distinct<2)return
 const established=g.tokens.some(t=>t.oldestPool>0&&at-t.oldestPool>=3600000)
 g.early={names:distinct,contracts:recent.length,chains:[...new Set(recent.map(x=>x.t.chain))],
  volume5m:Math.round(recent.reduce((s,x)=>s+Number(x.p.vol.m5),0)),
  depth:Math.round(recent.reduce((s,x)=>s+Number(x.p.depth),0)),
  label:established?'Fresh activity':prior?'Early cluster':'Emerging'}
}
// Snapshot summaries keep the scheduled scan from rebuilding old 24h groups.
// Interactive filters still have the full pool history for all four windows.
export function snapshotIndex(board){
 const groups=discover(board.rows,'h24',board.concepts?.groups||[],new Map(),true)
 return {at:board.at,concepts:board.concepts?.at,groups:groups.map(g=>({
  name:g.name,key:g.key,semantic:g.semantic,v:g.v,count:g.tokens.length,parts:g.parts,
  members:g.tokens.map(t=>[t.id,t.identity,t.matches.get(g.key)])
 }))}
}
export function priorIndex(index){
 if(index)return {...index,groups:index.groups.map(({key,v,count,parts})=>({key,v,count,parts}))}
}
function restoreGroups(rows,cache){
 const tokens=new Map(extractTokens(rows,'h24').map(t=>[t.id,t]))
 return cache.groups.map(g=>{
  const members=g.members.map(([id,identity,match])=>{
   const t=tokens.get(id)
   t.identity=identity
   if(!t.matches)t.matches=new Map()
   t.matches.set(g.key,match)
   return t
  })
  return {...g,tokens:members,validation:validationSummary(members.map(t=>t.validation))}
 })
}
export function narratives(board,field,split=false,cat='All'){
 const ideas=board.concepts&&board.at-board.concepts.at<28800000?board.concepts.groups:[]
 const words=new Map()
 function build(rows){
  const selected=rows.filter(c=>cat==='All'||c.name===cat)
  if(!split)return discover(selected,field,ideas,words)
  return selected.flatMap(c=>discover([c],field,ideas,words)).sort((a,b)=>b.v-a.v)
 }
 const reusable=!split&&cat==='All'&&field==='h24'
 const groups=reusable&&board.currentIndex&&board.currentIndex.at===board.at&&board.currentIndex.concepts===board.concepts?.at
  ?restoreGroups(board.rows,board.currentIndex):build(board.rows)
 const valid=(a,b)=>a>b&&a-b<900000
 const before=valid(board.at,board.prevAt)?board.prev||[]:[]
 const old=valid(board.prevAt,board.olderAt)?board.older||[]:[]
 const identity=g=>split?g.tokens[0].network+':'+g.key:g.key
 const index=rows=>new Map(build(rows).map(g=>[identity(g),g]))
 function history(rows,cache,at){
  if(!rows.length)return new Map()
  if(reusable&&cache&&cache.at===at&&cache.concepts===board.concepts?.at)
   return new Map(cache.groups.map(g=>[g.key,g]))
  return index(rows)
 }
 const prior=history(before,board.prevIndex,board.prevAt),earlier=history(old,board.olderIndex,board.olderAt)
 const covered=(rows,name)=>rows.some(c=>c.name===name&&c.pools?.length)
 const complete=(a,b)=>a.length===b.length&&a.every(c=>b.some(r=>r.chain===c.chain&&!!r.pools?.length===!!c.pools?.length))
 const comparable=(g,a,b)=>split||cat!=='All'?covered(a,g.parts[0].name)&&covered(b,g.parts[0].name):complete(a,b)
 const changes=new Map()
 if(before.length){
  const reuse=!split&&cat==='All'
  const current=reuse?groups:discover(board.rows,field,ideas,words),previous=reuse?prior:new Map(discover(before,field,ideas,words).map(g=>[g.key,g]))
  for(const g of current){
   const prev=previous.get(g.key)
   if(!prev)continue
   const local=p=>p.distinct>=2&&covered(before,p.name)&&covered(board.rows,p.name)
   const from=prev.parts.filter(local),to=g.parts.filter(local)
   if(!from.length||!to.length)continue
   const newChains=to.filter(p=>!from.some(x=>x.name===p.name))
   const notes=[]
   if(newChains.length)notes.push('New local match on '+newChains.map(x=>x.name).join(', ')+' · previously on '+from.map(x=>x.name).join(', '))
   if(from[0].name!==to[0].name&&complete(board.rows,before)&&from[0].v>(from[1]?.v||0)&&to[0].v>(to[1]?.v||0))notes.push('Volume lead moved from '+from[0].name+' to '+to[0].name)
   if(notes.length)changes.set(g.key,notes.join('. '))
  }
 }
 for(const g of groups){
  g.rowKey=identity(g)
  const p=g.parts[0],last=prior.get(g.rowKey),base=earlier.get(g.rowKey)
  evidence(g,board.at,last)
  const ok=comparable(g,board.rows,before)
  g.rotation=changes.get(g.key)||''
  g.group=g.parts.length===1?p.name+' · '+p.count+' tokens':g.parts.length+' chains · '+(g.parts.some(x=>x.distinct>=2)?p.name+' leads':'Cross-chain only')
  if(!last&&!g.semantic&&g.tokens.every(t=>before.some(c=>c.chain===t.network&&c.pools)))g.group+=' · New this scan'
  if(ok&&last){
   g.delta=(g.v/last.v-1)*100
   g.perToken=(g.v/g.tokens.length/(last.v/(last.count??last.tokens.length))-1)*100
   g.added=g.tokens.length-(last.count??last.tokens.length)
   g.direction=g.delta>0?'Rising':g.delta<0?'Falling':'Flat'
   if(base&&comparable(g,before,old)){
    const priorRate=(last.v-base.v)/(board.prevAt-board.olderAt)
    const rate=(g.v-last.v)/(board.at-board.prevAt)
    if(rate>priorRate&&priorRate>0)g.direction='Accelerating'
    if(rate<priorRate&&priorRate<0)g.direction='Declining faster'
   }
  }
  const crowded=ok&&last&&g.tokens.length>=4&&g.added>0&&g.v/g.tokens.length<last.v/(last.count??last.tokens.length)
  g.crowded=!!crowded
  g.crowding=crowded?'Possible saturation':g.tokens.length>=4?'Broad participation':'Limited sample'
  g.concentrated=g.tokens[0].v/g.v>.7
  if(g.concentrated)g.group+=' · Top token '+Math.round(100*g.tokens[0].v/g.v)+'%'
 }
 return groups
}
