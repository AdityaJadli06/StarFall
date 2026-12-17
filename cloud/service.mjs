import {advance,emptyWorld,view} from './league.mjs'

let warmed=false
async function transport(request,env){
 const cold=!warmed
 warmed=true
 const edge=request.cf?.colo||'unknown'
 if(request.headers.get('upgrade')?.toLowerCase()==='websocket'){
   const [client,ws]=Object.values(new WebSocketPair())
   ws.accept()
   ws.addEventListener('message',event=>{
     if(typeof event.data==='string'&&/^ping [0-9.]{1,24}$/.test(event.data))ws.send('pong '+event.data.slice(5))
     else ws.close(1008,'Invalid probe')
   })
   ws.send(JSON.stringify({edge,cold}))
   return new Response(null,{status:101,webSocket:client})
 }
 if(request.method!=='GET')return bad()
 if(!new URL(request.url).searchParams.has('storage'))return json({edge,cold})
 const start=Date.now()
 const {meta}=await env.DB.prepare('SELECT revision FROM universe WHERE id=1').run()
 return json({edge,cold,storageMs:Date.now()-start,dbRegion:meta.served_by_region,dbExecMs:meta.duration})
}

const json=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}})
const hex=bytes=>Array.from(bytes,c=>c.toString(16).padStart(2,'0')).join('')
const hash=async s=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))))
const isKey=t=>typeof t==='string'&&/^[0-9a-f]{64}$/.test(t)
const pilotError=(message,code)=>json({error:{t:'error',message,code}})
const bad=()=>json({invalid:true},400)
async function pilot(db,b){
 const {sid}=b
 if(b.t==='register'){
   const name=typeof b.name==='string'?b.name.normalize('NFC').trim():''
   const user=typeof b.user==='string'?b.user.trim():''
   if(!/^[\p{L}\p{M}\p{N} ._-]{1,24}$/u.test(name))return pilotError('Choose a game name of 1–24 letters, numbers, spaces, dots, dashes or underscores.')
   if(!/^[a-zA-Z0-9_]{3,18}$/.test(user))return pilotError('Use 3–18 letters, numbers or underscores for the username.')
   const token=hex(crypto.getRandomValues(new Uint8Array(32)))
   const result=await db.prepare('INSERT OR IGNORE INTO pilots(id,username,name,hash,sid) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),user,name,await hash(token),sid).run()
   if(!result.meta.changes)return pilotError('Username taken. Choose another one or load your pilot file.','taken')
   return json({token})
 }
 if(b.t!=='resume'||!isKey(b.token))return pilotError('Load a pilot file saved from this game.','session')
 const result=await db.prepare("UPDATE pilots SET sid=?, packet='[]' WHERE hash=?").bind(sid,await hash(b.token)).run()
 return result.meta.changes?json({token:b.token}):pilotError('Pilot not found on the cloud server. Create a cloud profile or load your cloud pilot file.','session')
}
async function sync(db,b){
 if(!isKey(b.token)||!Array.isArray(b.commands)||b.commands.length>36||
    b.commands.some(o=>!Number.isSafeInteger(o?.n)||o.n<1||typeof o.msg?.t!=='string'))return bad()
 const now=Date.now(),after=Number.isSafeInteger(b.event)?b.event:0
 const digest=await hash(b.token)
 const q=(sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql)
 const active=q('SELECT id,name,username,sid,rating,gear,packet FROM pilots WHERE seen>? ORDER BY seen DESC LIMIT 32',now-30000)
 const read=q('SELECT revision,snapshot FROM universe WHERE id=1')
 const auth=q('UPDATE pilots SET seen=?,packet=? WHERE hash=? AND sid=? RETURNING id',now,JSON.stringify(b.commands),digest,b.sid)
 const [who,rows,previous]=await db.batch([auth,active,read])
 const id=who.results[0]?.id
 if(!id)return json({moved:true},409)
 let snap=previous.results[0],users=rows.results
 for(let attempt=0;attempt<3;attempt++){
   const world=snap?JSON.parse(snap.snapshot):emptyWorld()
   const changes=advance(world,users,now)
   const writer=crypto.randomUUID()
   // Compare-and-swap lets concurrent requests advance one shared simulation.
   // The writer nonce makes all profile changes conditional on winning this frame.
   const checkpoint=snap?q('UPDATE universe SET revision=revision+1,writer=?,snapshot=? WHERE id=1 AND revision=?',writer,JSON.stringify(world),snap.revision)
     :q('INSERT OR IGNORE INTO universe(id,revision,writer,snapshot) VALUES(1,1,?,?)',writer,JSON.stringify(world))
   const saved=await db.batch([checkpoint,...changes.map(p=>q('UPDATE pilots SET rating=?,gear=? WHERE id=? AND EXISTS(SELECT 1 FROM universe WHERE id=1 AND writer=?)',p.rating,JSON.stringify(p.loadout),p.id,writer))])
   if(saved[0].meta.changes){
     const data=view(world,id,after,now)
     return data?json(data):json({busy:true},503)
   }
   const [newer,participants]=await db.batch([read,active])
   snap=newer.results[0];users=participants.results
   const latest=JSON.parse(snap.snapshot)
   if(latest.people[id]?.sid===b.sid)return json(view(latest,id,after,now))
 }
 return json({busy:true},503)
}

export default {
 async fetch(request,env){
   const url=new URL(request.url)
   if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request)
   const origin=request.headers.get('origin')
   if(origin&&origin!==url.origin)return json({blocked:true},403)
   if(url.pathname==='/api/net')return transport(request,env)
   if(request.method!=='POST'||!request.headers.get('content-type')?.startsWith('application/json'))return bad()
   if(url.pathname==='/api/ready'){
     await env.DB.prepare('SELECT id FROM universe WHERE id=1').first()
     return json({online:true})
   }
   if(Number(request.headers.get('content-length'))>13500)return bad()
   const raw=await request.text()
   if(raw.length>13500)return bad()
   let b
   try{b=JSON.parse(raw)}catch{return bad()}
   if(url.pathname==='/api/claim'){
     if(typeof b?.ticket!=='string'||!/^join:\d{13}:[a-f0-9-]{36}$/.test(b.ticket)||Number(b.ticket.split(':')[1])<Date.now())return bad()
     const row=await env.DB.prepare("UPDATE pilots SET sid=? WHERE sid=? RETURNING id,name,username,rating,gear").bind(crypto.randomUUID(),b.ticket).first()
     if(!row)return bad()
     return json({id:row.id,name:row.name,user:row.username,rating:row.rating,loadout:JSON.parse(row.gear)})
   }
   if(url.pathname==='/api/ticket'){
     const ticket='join:'+(Date.now()+30000)+':'+crypto.randomUUID()
     const result=await (await pilot(env.DB,{...b,sid:ticket})).json()
     return json(result.token?{...result,ticket}:result)
   }
   if(typeof b?.sid!=='string'||!/^[a-f0-9-]{36}$/.test(b.sid))return bad()
   if(url.pathname==='/api/pilot')return pilot(env.DB,b)
   if(url.pathname==='/api/sync')return sync(env.DB,b)
   return json({missing:true},404)
 }
}
