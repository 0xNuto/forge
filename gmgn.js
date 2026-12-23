// Read-only GMGN OpenAPI. No trading credentials or signing key required.
const markets={sol:'solana',bsc:'bsc',base:'base',eth:'ethereum',arbitrum:'arbitrum',avalanche:'avalanche',robinhood:'robinhood'}
export async function gmgnTrending(key,request=fetch,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 const items=[],status={state:'not configured',chains:[],interval:'1h',count:0}
 if(!key?.trim())return {items,status}
 status.state='unavailable'
 let first=true
 for(const [chain,network] of Object.entries(markets)){
  if(!first)await wait(1200)
  first=false
  const params=new URLSearchParams({chain,interval:'1h',limit:'15',timestamp:String(Math.floor(Date.now()/1000)),client_id:crypto.randomUUID()})
  try{
   const response=await request('https://openapi.gmgn.ai/v1/market/rank?'+params,{
    headers:{'X-APIKEY':key.trim(),accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(5000)
   })
   if([401,403,429].includes(response.status)){
    status.state=response.status===429?'rate limited':'access denied'
    break
   }
   if(!response.ok)continue
   const body=await response.json()
   if(body.code!=null&&String(body.code)!=='0'){
    status.state='API error'
    break
   }
   const data=body.data
   const rows=Array.isArray(data)?data:data?.rank??data?.list??data?.tokens
   if(!Array.isArray(rows))continue
   status.chains.push(network)
   for(const t of rows.slice(0,15)){
    const address=t?.address??t?.token_address??t?.base_address??t?.token?.address
    if(typeof address==='string'&&/^[a-zA-Z0-9_]{1,150}$/.test(address))items.push({chainId:network,tokenAddress:address})
   }
   status.state=status.chains.length===Object.keys(markets).length?'connected':'partial'
  }catch{ /* Never surface provider responses or secrets to clients. */ }
 }
 status.count=items.length
 return {items,status}
}
