import { refresh } from './collect.js'
import fs from 'node:fs'
const initial={sources:{},board:{rows:[]},volume:{}}
await Promise.all(['social','board','volume'].map(async job=>{
  try {
    const data=await refresh({},job,{rows:[],sources:{},seen:{}})
    if(job==='social')initial.sources=data.sources
    else initial[job]=data
  } catch { console.warn('No initial data for',job) }
}))
fs.writeFileSync('public/startup.json',JSON.stringify(initial))
