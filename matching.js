const filler=new Set('and for from the this that of on by to with in is it an a our your you my its com www org io app token tokens coin coins official real original new version protocol finance network wrapped bridged bridge exchange governance blockchain smart chain mainnet erc20 bep20 spl test inc corporation pbc ltd usd'.split(' '))
export function tokenize(text){
 return String(text||'').normalize('NFKC').slice(0,150)
  .replace(/['’]s\b/gi,'').replace(/(\p{Ll})(\p{Lu})/gu,'$1 $2')
  .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu,'$1 $2')
  .match(/[\p{L}\p{M}\p{N}]+/gu)||[]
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
export function discover(rows,field){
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
  for(const [key,c] of index){
   if(key.length<4||key.includes(' ')||ticker.length<key.length+2||c.members.has(t))continue
   if(ticker.startsWith(key)||ticker.endsWith(key)){
    c.members.add(t);t.matches.set(key,t.ticker)
   }
  }
 }
 const results=[]
 for(const c of [...index.values()].sort((a,b)=>b.members.size-a.members.size||b.key.length-a.key.length)){
  if(new Set([...c.members].map(t=>t.identity)).size<2)continue
  if(results.some(g=>g.tokens.length===c.members.size&&g.tokens.every(t=>c.members.has(t))))continue
  const tokens=contracts.filter(t=>c.members.has(t)),v=tokens.reduce((s,t)=>s+t.v,0)
  const count=new Set(tokens.map(t=>t.chain)).size
  results.push({name:c.name,key:c.key,tokens,v,group:tokens.length+' tokens · '+count+' chain'+(count===1?'':'s'),posts:tokens.map(t=>({title:t.ticker+' '+t.name+' '+t.address}))})
 }
 return results.sort((a,b)=>b.v-a.v)
}
