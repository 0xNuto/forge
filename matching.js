const filler=new Set('and for from the this that of on by to with in is it an a our your you my its com www org io app token tokens coin coins official real original new version protocol finance network wrapped bridged bridge exchange governance blockchain smart chain mainnet erc20 bep20 spl test inc corporation pbc ltd usd'.split(' '))
export function tokenize(text){
 return String(text||'').normalize('NFKC').slice(0,150)
  .replace(/['’]s\b/gi,'').replace(/(\p{Ll})(\p{Lu})/gu,'$1 $2')
  .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu,'$1 $2')
  .match(/[\p{L}\p{M}\p{N}]+/gu)||[]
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
function extractTokens(rows,field){
 const contracts=new Map(),seen=new Set()
 for(const chain of rows){

  for(const p of chain.pools||[]){
   const v=Number(p.vol?.[field]),pool=chain.chain+':'+p.pool
   if(!Number.isFinite(v)||v<=0||!p.address||!p.pool||seen.has(pool))continue
   seen.add(pool)
   const id=chain.chain+':'+p.address
   let t=contracts.get(id)||{id,chain:chain.name,network:chain.chain,v:0,top:0,pairs:0}
   if(v>t.top)Object.assign(t,p,{top:v,move:p.change?.[field]})
   t.pairs++;t.v+=v
   contracts.set(id,t)
  }
 }
 return [...contracts.values()].sort((a,b)=>b.v-a.v)
}
export function discover(rows,field,ideas=[]){
 const contracts=extractTokens(rows,field),index=new Map()
 for(const t of contracts){
  t.identity=tokenize(t.name||t.ticker).join('').toLowerCase().replace(/(token|coin)$/,'')
  t.matches=new Map()
  for(const text of [t.name,t.ticker]){
   const parts=tokenize(text)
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
 for(const c of [...index.values()].sort((a,b)=>b.members.size-a.members.size||b.key.length-a.key.length)){
  if(new Set([...c.members].map(t=>t.identity)).size<2)continue
  if(results.some(g=>g.tokens.length===c.members.size&&g.tokens.every(t=>c.members.has(t))))continue
  const tokens=contracts.filter(t=>c.members.has(t)),v=tokens.reduce((s,t)=>s+t.v,0)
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
 return results.sort((a,b)=>b.v-a.v)
}

export function narratives(board,field,split=false,cat='All'){
 const ideas=board.concepts&&board.at-board.concepts.at<28800000?board.concepts.groups:[]
 function build(rows){
  const selected=rows.filter(c=>cat==='All'||c.name===cat)
  if(!split)return discover(selected,field,ideas)
  return selected.flatMap(c=>discover([c],field,ideas)).sort((a,b)=>b.v-a.v)
 }
 const groups=build(board.rows)
 const valid=(a,b)=>a>b&&a-b<900000
 const before=valid(board.at,board.prevAt)?board.prev||[]:[]
 const old=valid(board.prevAt,board.olderAt)?board.older||[]:[]
 const identity=g=>split?g.tokens[0].network+':'+g.key:g.key
 const index=rows=>new Map(build(rows).map(g=>[identity(g),g]))
 const prior=index(before),earlier=index(old)
 const covered=(rows,name)=>rows.some(c=>c.name===name&&c.pools?.length)
 const complete=(a,b)=>a.length===b.length&&a.every(c=>b.some(r=>r.chain===c.chain&&!!r.pools?.length===!!c.pools?.length))
 const comparable=(g,a,b)=>split||cat!=='All'?covered(a,g.parts[0].name)&&covered(b,g.parts[0].name):complete(a,b)
 const changes=new Map()
 if(before.length){
  const reuse=!split&&cat==='All'
  const current=reuse?groups:discover(board.rows,field,ideas),previous=reuse?prior:new Map(discover(before,field,ideas).map(g=>[g.key,g]))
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
  const ok=comparable(g,board.rows,before)
  g.rotation=changes.get(g.key)||''
  g.group=g.parts.length===1?p.name+' · '+p.count+' tokens':g.parts.length+' chains · '+(g.parts.some(x=>x.distinct>=2)?p.name+' leads':'Cross-chain only')
  if(!last&&!g.semantic&&g.tokens.every(t=>before.some(c=>c.chain===t.network&&c.pools)))g.group+=' · New this scan'
  if(ok&&last){
   g.delta=(g.v/last.v-1)*100
   g.perToken=(g.v/g.tokens.length/(last.v/last.tokens.length)-1)*100
   g.added=g.tokens.length-last.tokens.length
   g.direction=g.delta>0?'Rising':g.delta<0?'Falling':'Flat'
   if(base&&comparable(g,before,old)){
    const priorRate=(last.v-base.v)/(board.prevAt-board.olderAt)
    const rate=(g.v-last.v)/(board.at-board.prevAt)
    if(rate>priorRate&&priorRate>0)g.direction='Accelerating'
    if(rate<priorRate&&priorRate<0)g.direction='Declining faster'
   }
  }
  const crowded=ok&&last&&g.tokens.length>=4&&g.added>0&&g.v/g.tokens.length<last.v/last.tokens.length
  g.crowded=!!crowded
  g.crowding=crowded?'Possible saturation':g.tokens.length>=4?'Broad participation':'Limited sample'
  g.concentrated=g.tokens[0].v/g.v>.7
  if(g.concentrated)g.group+=' · Top token '+Math.round(100*g.tokens[0].v/g.v)+'%'
 }
 return groups
}
