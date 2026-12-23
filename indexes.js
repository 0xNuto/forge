import {researchBoard,snapshotIndex,priorIndex} from './matching.js'

// Build once, separately from collection. Keep three samples for rate changes.
export async function prepareIndex(env){
 const db=env.MEMORY
 const raw=await env.FEEDS.get('board','json')
 if(!raw?.at)return
 const board=researchBoard({at:raw.at,rows:raw.rows,dex:raw.dex,concepts:raw.concepts})
 const index=snapshotIndex(board)
 const data={at:board.at,rows:board.rows,concepts:board.concepts,currentIndex:index,prevAt:raw.prevAt,olderAt:raw.olderAt}
 const summary={index:priorIndex(index),rows:board.rows.map(r=>({chain:r.chain,name:r.name,pools:r.pools.length?[1]:[]}))}
 await db.prepare('CREATE TABLE IF NOT EXISTS narrative_cache(at INTEGER PRIMARY KEY, data TEXT, summary TEXT)').run()
 await db.batch([
  db.prepare('INSERT OR REPLACE INTO narrative_cache VALUES(?,?,?)').bind(board.at,JSON.stringify(data),JSON.stringify(summary)),
  db.prepare('DELETE FROM narrative_cache WHERE at < ?').bind(board.at-1200000)
 ])
}

export async function cachedBoard(env,now){
 try{
  const db=env.MEMORY
  const entry=await db.prepare('SELECT data FROM narrative_cache WHERE at>? ORDER BY at DESC LIMIT 1').bind(now-420000).first()
  if(!entry)return
  const data=JSON.parse(entry.data)
  const history=await db.prepare('SELECT at,summary FROM narrative_cache WHERE at IN (?,?)').bind(data.prevAt||0,data.olderAt||0).all()
  for(const {at,summary} of history.results){
   const key=at===data.prevAt?'prev':'older'
   const item=JSON.parse(summary)
   if(item.index.concepts!==data.concepts?.at)return
   data[key]=item.rows
   data[key+'Index']=item.index
  }
  if(data.prevAt&&!data.prev||data.olderAt&&!data.older)return
  return data
 }catch(error){
  if(!String(error).includes('no such table'))console.warn('Narrative cache unavailable')
 }
}
