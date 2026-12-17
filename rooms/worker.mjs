import {DurableObject} from 'cloudflare:workers'
import {Match} from '../match.mjs'
import {WEAPONS,MAPS,canEquip,chooseMap} from '../shared.js'
import {encode} from '../public/wire.js'

const customDefaults=()=>({active:false,rules:'tactical',map:-1,bots:true,goal:15})
const sanitizeCustom=(c={})=>({
 active:!!c.active,
 rules:['tactical','tdm','dm'].includes(c.rules)?c.rules:'tactical',
 map:Number.isInteger(c.map)&&MAPS[c.map]?c.map:-1,
 bots:c.bots!==false,
 goal:Number.isInteger(c.goal)&&c.goal>=1&&c.goal<=100?c.goal:(c.rules==='tdm'?60:c.rules==='dm'?30:15)
})

const uuid=()=>crypto.randomUUID()
const hex=bytes=>Array.from(bytes,c=>c.toString(16).padStart(2,'0')).join('')
const hash=async s=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))))
const isKey=t=>typeof t==='string'&&/^[0-9a-f]{64}$/.test(t)
const allowedOrigin=(origin,env)=>{
 if(!origin)return false
 if(origin===env.SITE)return true
 if(/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin))return true
 if(env.ALLOWED_ORIGINS&&env.ALLOWED_ORIGINS.split(',').map(s=>s.trim()).includes(origin))return true
 return false
}
const corsHeaders=origin=>({'access-control-allow-origin':origin,'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type','vary':'Origin','cache-control':'private, no-store','x-content-type-options':'nosniff'})
const lobby=env=>env.LOBBY.getByName('public-v1',{locationHint:'apac'})
const room=(env,id,locationHint='apac')=>env.ROOM.getByName(id,{locationHint})
const regionHint=req=>({NA:'enam',SA:'sam',EU:'weur',AF:'afr',OC:'oc',AS:'apac'}[req.cf?.continent]||'apac')
const send=(ws,msg,onSend)=>{
 if(ws?.readyState===1)try{ws.send(typeof msg==='string'?msg:JSON.stringify(msg));onSend?.()}catch{ws.close(1011,'Send failed')}
}
const error=(ws,message)=>send(ws,{t:'error',message})
const upgrade=(message,closed,onRx)=>{
 const [client,ws]=Object.values(new WebSocketPair())
 ws.accept()
 let budget=160,start=Date.now(),done=false
 const finish=()=>{if(!done){done=true;clearTimeout(timeout);closed(ws)}}
 const timeout=setTimeout(()=>{if(!ws.p)ws.close(4000,'Sign in again')},45000)
 ws.addEventListener('close',finish)
 ws.addEventListener('error',finish)
 ws.addEventListener('message',async e=>{
   if(done)return
   onRx?.()
   if(Date.now()-start>=1000){budget=160;start=Date.now()}
   if(--budget<0||typeof e.data!=='string'||e.data.length>3000){ws.close(1008,'Message limit');return}
   let m
   try{m=JSON.parse(e.data)}catch{return}
   if(typeof m?.t!=='string')return
   if(m.t==='ping'&&Number.isFinite(m.time)){send(ws,{t:'pong',time:m.time});return}
   try{await message(ws,m)}catch(err){console.error(err.message);ws.close(1011,'Reconnect')}
 })
 return new Response(null,{status:101,webSocket:client})
}
export default {
 async fetch(req,env){
   const {pathname}=new URL(req.url)
   const origin=req.headers.get('Origin')
   if(req.method==='GET'&&pathname==='/health'){
     return Response.json({ok:true,service:'starfall-rooms',colo:req.cf?.colo||'unknown'},{headers:{'cache-control':'no-store'}})
   }
   if(req.method==='GET'&&pathname==='/usage'){
     const stats=await lobby(env).usage()
     return Response.json(stats,{headers:{'cache-control':'no-store'}})
   }
   if(pathname==='/api/ticket'){
     if(!allowedOrigin(origin,env))return Response.json({blocked:true},{status:403})
     if(req.method==='OPTIONS')return new Response(null,{status:204,headers:corsHeaders(origin)})
     if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))
       return Response.json({invalid:true},{status:400,headers:corsHeaders(origin)})
     const raw=await req.text()
     if(raw.length>2048)return Response.json({invalid:true},{status:400,headers:corsHeaders(origin)})
     let body
     try{body=JSON.parse(raw)}catch{return Response.json({invalid:true},{status:400,headers:corsHeaders(origin)})}
     const result=await lobby(env).issueTicket(body)
     return Response.json(result,{status:result.invalid?400:200,headers:corsHeaders(origin)})
   }
   if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket'||!allowedOrigin(origin,env))
     return new Response('Starfall multiplayer',{status:403})
   if(pathname==='/lobby')return lobby(env).fetch(req)
   if(/^\/room\/[a-f0-9-]{36}$/.test(pathname))return room(env,pathname.slice(6),regionHint(req)).fetch(req)
   return new Response(null,{status:404})
 }
}

const rating=g=>g.members.reduce((n,p)=>n+p.me.rating,0)/g.members.length
// One control connection per pilot. All gameplay goes directly to its own
// arena. Only match admission, equipment and the final result cross this actor.
export class Lobby extends DurableObject{
 users=new Map()
 groups=new Map()
 rooms=new Map()
 tickets=new Map()
 daily=null
 async ensureDaily(){
   const day=new Date().toISOString().slice(0,10)
   if(this.daily?.date===day)return this.daily
   const stored=await this.ctx.storage.get('usage:'+day)
   this.daily=stored||{date:day,roomsStarted:0,wsIn:0,wsOut:0,sqlReads:0,sqlWrites:0}
   return this.daily
 }
 bump(k,n=1){
   const day=new Date().toISOString().slice(0,10)
   if(!this.daily||this.daily.date!==day)this.daily={date:day,roomsStarted:0,wsIn:0,wsOut:0,sqlReads:0,sqlWrites:0}
   this.daily[k]=(this.daily[k]||0)+n
   this.dailyDirty=true
 }
 flushDaily(){
   if(!this.dailyDirty||!this.daily)return
   this.dailyDirty=false
   this.ctx.waitUntil(this.ctx.storage.put('usage:'+this.daily.date,this.daily).catch(()=>{}))
 }
 async usage(){
   const d=await this.ensureDaily()
   return {...d,activeUsers:this.users.size,activeGroups:this.groups.size,activeRooms:this.rooms.size}
 }
 meter(wsIn=0,wsOut=0){if(wsIn)this.bump('wsIn',wsIn);if(wsOut)this.bump('wsOut',wsOut);this.flushDaily()}
 fetch(req){
   const hint=regionHint(req)
   return upgrade((ws,m)=>this.handle(ws,m,hint),ws=>{
     const p=ws.p
     if(!p||p.ws!==ws)return
     p.ws=null
     p.group.queue=null
     this.display(p.group)
     p.expiry=setTimeout(()=>{if(!p.ws){this.leave(p);this.users.delete(p.me.id)}},25000)
   },()=>this.bump('wsIn'))
 }
 profile(p){send(p.ws,{t:'profile',me:p.me},()=>this.bump('wsOut'))}
 display(g){
   if(g.room||!g.members.length)return
   const state={t:'lobby',code:g.code,leader:g.members[0].me.id,
     members:g.members.map(p=>({...p.me,team:p.team||0})),
     custom:g.custom,
     queue:g.queue&&{...g.queue,left:Math.max(0,(g.queue.until-Date.now())/1000)}}
   for(const p of g.members)send(p.ws,state,()=>this.bump('wsOut'))
 }
 attach(p,g){
   if(!g){
     let code
     do{code=Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('')}while(this.groups.has(code))
     g={code,members:[],queue:null,custom:customDefaults()}
     this.groups.set(code,g)
   }
   p.group=g
   const c0=g.members.filter(m=>!m.team).length,c1=g.members.length-c0
   p.team=g.custom?.active&&c1<c0?1:0
   g.members.push(p);this.display(g)
 }
 save(p){
   const {id,rating,loadout,wins=0,kills=0,deaths=0}=p.me
   this.bump('sqlWrites')
   this.ctx.waitUntil(this.ctx.storage.put('pilot:'+id,{rating,loadout,wins,kills,deaths}))
   this.profile(p)
 }
 leave(p){
   const g=p.group,r=g?.room
   if(!g)return
   if(r){
     r.players.delete(p)
     this.ctx.waitUntil(room(this.env,r.id,r.hint).drop(p.me.id).catch(()=>{}))
     if(r.mode==='ranked'&&!r.settled){p.me.rating=Math.max(0,p.me.rating-20);this.save(p)}
     if(!r.players.size)this.rooms.delete(r.id)
   }
   g.members.splice(g.members.indexOf(p),1)
   if(!g.members.length)this.groups.delete(g.code)
   else{g.queue=null;this.display(g)}
   p.group=null
 }
 redirect(p){
   const r=p.group.room
   if(!r?.ready)return
   p.key=uuid()
   send(p.ws,{t:'route',room:r.id,id:p.me.id,key:p.key},()=>this.bump('wsOut'))
 }
 // These methods are only reachable via private Durable Object bindings.
 admit(rid,id,key){
   const p=this.users.get(id)
   if(!p?.ws||!p.key||p.key!==key||p.group.room?.id!==rid)return false
   p.key=null
   return true
 }
 equipment(rid,id,loadout){
   const p=this.users.get(id)
   if(p?.group.room?.id===rid){p.me.loadout=loadout;this.save(p)}
 }
 async result(rid,winner,stats=[]){
   const r=this.rooms.get(rid)
   if(!r||r.settled)return
   r.settled=true
   if(r.mode==='training'||r.mode==='custom')return
   const byId=new Map(stats.map(s=>[s.id,s]))
   const updated=[]
   for(const p of r.players){
     const st=byId.get(p.me.id)
     if(st){
       p.me.kills=(p.me.kills||0)+st.kills
       p.me.deaths=(p.me.deaths||0)+st.deaths
       const won=r.mode==='dm'?winner===p.me.id:winner===st.team
       if(won)p.me.wins=(p.me.wins||0)+1
     }
     if(r.mode==='ranked'&&winner!==null){
       p.me.rating=Math.max(0,p.me.rating+(p.team===winner?20:-20))
     }
     this.save(p)
     updated.push({id:p.me.id,name:p.me.name,user:p.me.user,rating:p.me.rating,wins:p.me.wins||0,kills:p.me.kills||0,deaths:p.me.deaths||0})
   }
   if(updated.length){
     this.bump('sqlReads')
     const cur=(await this.ctx.storage.get('leaderboard'))||[]
     const merged=new Map(cur.map(x=>[x.id,x]))
     for(const u of updated)merged.set(u.id,u)
     const top=[...merged.values()].sort((a,b)=>b.rating-a.rating||b.wins-a.wins||b.kills-a.kills).slice(0,20)
     this.bump('sqlWrites')
     await this.ctx.storage.put('leaderboard',top)
   }
 }
 finish(rid){
   const r=this.rooms.get(rid)
   if(!r)return
   this.rooms.delete(rid)
   this.flushDaily()
   for(const g of r.parties)if(g.room===r){g.room=null;this.display(g)}
 }
 async launch(first){
   const {mode,first14,custom}=first.queue
   const options=(mode==='training'||mode==='custom')?[]:[...this.groups.values()].filter(g=>g!==first&&g.queue?.mode===mode&&g.queue.first14===first14&&
     (mode!=='ranked'||Math.abs(rating(g)-rating(first))<=250))
   options.sort((a,b)=>b.members.length-a.members.length||a.queue.until-b.queue.until)
   const teams=mode==='custom'
     ?[first.members.filter(m=>!m.team),first.members.filter(m=>m.team===1)]
     :[[...first.members],[]]
   const parties=[first]
   for(const g of options){
     const team=teams[teams[0].length<teams[1].length?0:1]
     if(team.length+g.members.length<=5){team.push(...g.members);parties.push(g)}
   }
   const id=uuid(),hint=first.members[0]?.hint||'apac',r={id,mode,hint,parties,players:new Set(teams.flat())}
   this.rooms.set(id,r)
   await this.ensureDaily()
   this.bump('roomsStarted')
   this.flushDaily()
   for(const g of parties){g.queue=null;g.room=r}
   try{
     const rosters=teams.map((a,i)=>a.map(p=>{p.team=i;return p.me}))
     const map=mode==='custom'&&custom?.map>=0?custom.map:chooseMap(mode==='custom'?(custom.rules==='tactical'?'unranked':custom.rules):mode)
     await room(this.env,id,hint).start(id,mode,map,rosters,first14,custom)
     r.ready=true
     for(const p of r.players)this.redirect(p)
   }catch{
     for(const p of r.players)error(p.ws,'Room unavailable. Try matchmaking again.')
     this.finish(id)
   }
 }
 async issueTicket(b){
   const pilotErr=(message,code)=>({error:{t:'error',message,code}})
   if(!b||typeof b.t!=='string')return {invalid:true}
   const now=Date.now()
   for(const [k,v] of this.tickets)if(v.until<now)this.tickets.delete(k)
   await this.ensureDaily()
   let me,token
   if(b.t==='register'){
     const name=typeof b.name==='string'?b.name.normalize('NFC').trim():''
     const user=typeof b.user==='string'?b.user.trim():''
     if(!/^[\p{L}\p{M}\p{N} ._-]{1,24}$/u.test(name))return pilotErr('Choose a game name of 1–24 letters, numbers, spaces, dots, dashes or underscores.')
     if(!/^[a-zA-Z0-9_]{3,18}$/.test(user))return pilotErr('Use 3–18 letters, numbers or underscores for the username.')
     const userKey='account:'+user.toLowerCase()
     this.bump('sqlReads')
     if(await this.ctx.storage.get(userKey))return pilotErr('Username taken. Choose another one or load your pilot file.','taken')
     token=hex(crypto.getRandomValues(new Uint8Array(32)))
     const digest=await hash(token)
     me={id:uuid(),name,user,rating:1000,loadout:[0,6,8],wins:0,kills:0,deaths:0}
     this.bump('sqlWrites',2)
     await this.ctx.storage.put({[userKey]:me.id,['token:'+digest]:me})
     this.flushDaily()
   }else if(b.t==='resume'&&isKey(b.token)){
     token=b.token
     const digest=await hash(token)
     this.bump('sqlReads')
     me=await this.ctx.storage.get('token:'+digest)
     this.flushDaily()
     if(!me)return pilotErr('Pilot not found on the cloud server. Create a cloud profile or load your cloud pilot file.','session')
   }else{
     return pilotErr('Load a pilot file saved from this game.','session')
   }
   const ticket='cf:'+(now+30000)+':'+uuid()
   this.tickets.set(ticket,{me,until:now+30000})
   return {token,ticket}
 }
 async login(ws,m,hint='apac'){
   if(ws.busy||typeof m.ticket!=='string'||!/^(?:join|cf):\d{13}:[a-f0-9-]{36}$/.test(m.ticket))return
   ws.busy=true
   let me
   if(m.ticket.startsWith('cf:')){
     const entry=this.tickets.get(m.ticket)
     this.tickets.delete(m.ticket)
     if(!entry||entry.until<Date.now()){ws.close(4000,'Ticket expired');return}
     me=entry.me
   }else{
     const res=await fetch(this.env.SITE+'/api/claim',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ticket:m.ticket}),redirect:'manual'})
     if(res.status!==200){ws.close(4000,'Ticket expired');return}
     me=await res.json()
   }
   await this.ensureDaily()
   this.bump('sqlReads')
   const saved=await this.ctx.storage.get('pilot:'+me.id)
   if(ws.readyState!==1)return
   let p=this.users.get(me.id)
   if(!p){p={me:Object.assign(me,saved),hint};this.users.set(me.id,p)}
   else p.hint=hint
   clearTimeout(p.expiry)
   const old=p.ws
   ws.p=p;p.ws=ws
   old?.close(4001,'Session moved')
   this.profile(p)
   if(!p.group)this.attach(p)
   else if(p.group.room)this.redirect(p)
   else this.display(p.group)
 }
 async handle(ws,m,hint){
   const p=ws.p
   if(!p){if(m.t==='claim')return this.login(ws,m,hint);return}
   if(p.ws!==ws)return
   const g=p.group
   if(m.t==='leaderboard'){
     this.bump('sqlReads')
     const top=(await this.ctx.storage.get('leaderboard'))||[]
     send(ws,{t:'leaderboard',top},()=>this.bump('wsOut'))
     return
   }
   if(m.t==='leave'){this.leave(p);this.attach(p);return}
   if(g.room)return
   if(m.t==='join'){
     const h=this.groups.get(String(m.code).trim().toUpperCase())
     if(!h)return error(ws,'Party closed. Ask for the current party code.')
     if(h===g)return
     const limit=h.custom?.active?10:5
     if(h.members.length>=limit)return error(ws,limit===10?'That custom lobby already has ten players.':'That party already has five players.')
     if(h.room||h.queue||g.queue)return error(ws,'Party already playing or searching.')
     this.leave(p);this.attach(p,h);return
   }
   if(m.t==='team'){
     if(!g.custom?.active||g.queue)return
     const target=p.team?0:1
     if(g.members.filter(u=>u.team===target).length>=5)return error(ws,'That team already has five players.')
     p.team=target;this.display(g);return
   }
   if(m.t==='custom'){
     if(g.members[0]!==p)return error(ws,'Only the party leader can configure custom matches.')
     if(g.queue)return
     g.custom=sanitizeCustom(m)
     if(!g.custom.active&&g.members.length>5){
       g.custom.active=true
       return error(ws,'Custom mode stays active while more than 5 players are in the party.')
     }
     if(g.custom.active){
       if(g.members.filter(u=>!u.team).length>5)g.members.slice(5).forEach(u=>{u.team=1})
     }else g.members.forEach(u=>{u.team=0})
     this.display(g);return
   }
   if(!['queue','fill','cancel'].includes(m.t))return
   if(g.members[0]!==p)return error(ws,'Only the party leader can start matchmaking.')
   if(m.t==='queue'&&!g.queue){
     if(!['ranked','unranked','training','dm','tdm','custom'].includes(m.mode))return error(ws,'Unknown mode.')
     if(g.members.some(u=>!u.ws))return error(ws,'Waiting for a player to reconnect.')
     if(m.mode==='custom'){
       const custom=sanitizeCustom({...g.custom,...(m.custom||{}),active:true})
       g.custom=custom
       const t0=g.members.filter(u=>!u.team).length,t1=g.members.length-t0
       if(!custom.bots&&custom.rules!=='dm'&&(!t0||!t1))return error(ws,'Place at least one pilot on each team or enable bots.')
       if(!custom.bots&&custom.rules==='dm'&&g.members.length<2)return error(ws,'Add another pilot or enable bots for Deathmatch.')
       g.queue={mode:'custom',first14:false,custom,until:Date.now()}
       return this.launch(g)
     }
     if(g.members.length>5)return error(ws,'Standard modes allow up to five players in a party.')
     const q=g.queue={mode:m.mode,first14:['ranked','unranked'].includes(m.mode)&&m.first14===true,until:Date.now()+6000}
     const wait=()=>{
       if(g.queue!==q)return
       if(Date.now()>=q.until)this.ctx.waitUntil(this.launch(g))
       else{this.display(g);setTimeout(wait,250)}
     }
     if(m.mode==='training')return this.launch(g)
     wait()
   }else if(m.t==='fill'&&g.queue)return this.launch(g)
   else if(m.t==='cancel'){g.queue=null;this.display(g)}
 }
}

export class Arena extends DurableObject{
 sockets=new Map()
 rxCount=0
 txCount=0
 start(id,mode,map,teams,first14,custom=null){
   if(this.game)throw Error('Already running')
   this.id=id
   this.accounts=new Map(teams.flat().map(p=>[p.id,p]))
   this.game=new Match(mode,map,teams,e=>this.broadcast(JSON.stringify(e)),first14,custom)
   this.last=this.measure=this.created=this.lastInput=Date.now()
   this.clock=this.frames=this.count=0
   this.timer=setInterval(()=>this.step(),16)
 }
 drop(id){
   const ws=this.sockets.get(id)
   this.sockets.delete(id)
   ws?.close(1000,'Left')
   if(!this.accounts?.delete(id))return
   this.game.replace(id)
   if(!this.accounts.size)this.stop()
 }
 flushUsage(){
   if(this.rxCount||this.txCount){
     const rx=this.rxCount,tx=this.txCount
     this.rxCount=this.txCount=0
     this.ctx.waitUntil(lobby(this.env).meter(rx,tx).catch(()=>{}))
   }
 }
 stop(){
   clearInterval(this.timer)
   this.flushUsage()
   for(const ws of this.sockets.values())ws.close(1000,'Room closed')
   this.sockets.clear()
   this.game=null
   this.ctx.waitUntil(lobby(this.env).finish(this.id))
 }
 broadcast(raw){
   if(!this.sockets.size)return
   for(const ws of this.sockets.values())send(ws,raw,()=>this.txCount++)
 }
 probe(ws){
   ws.nonce=uuid();ws.at=Date.now()
   send(ws,{t:'probe',nonce:ws.nonce},()=>this.txCount++)
 }
 step(){
   const now=Date.now(),g=this.game
   if(!g)return
   if(this.sockets.size)this.active=now
   else if(g.phase==='end'||now-(this.active||this.created)>30000){this.stop();return}
   if(now-this.lastInput>900000){this.stop();return}
   this.clock+=Math.max(0,Math.min(200,now-this.last))*60
   this.last=now
   const prevPhase=g.phase
   let changed=false
   while(this.clock>=1000){
     this.clock-=1000
     g.tick(1/60);this.count++
     const stride=g.phase==='live'?3:g.phase==='buy'?6:15
     if(g.tickId%stride===0||g.phase!==prevPhase)changed=true
   }
   if(now-this.measure>=1000){
     g.hz=Math.round(this.count*1000/(now-this.measure));this.measure=now;this.count=0
     for(const ws of this.sockets.values())if(now-ws.at>=2500)this.probe(ws)
     this.flushUsage()
   }
   if(g.phase==='end'){
     if(!this.settled){
       this.settled=true
       const stats=g.players.filter(p=>!p.bot).map(({id,team,kills,deaths})=>({id,team,kills,deaths}))
       this.ctx.waitUntil(lobby(this.env).result(this.id,g.winner,stats))
     }
     if(!g.left||!this.sockets.size){this.stop();return}
   }
   if((changed||g.phase!==prevPhase)&&this.sockets.size)this.broadcast(encode({...g.state(),frame:++this.frames}))
 }
 fetch(){
   return upgrade((ws,m)=>this.handle(ws,m),ws=>{
     if(this.sockets.get(ws.p)===ws)this.sockets.delete(ws.p)
   },()=>this.rxCount++)
 }
 async handle(ws,m){
   const g=this.game
   if(!g){ws.close(4003,'Room ended');return}
   if(!ws.p){
     if(m.t!=='admit'||ws.busy||!this.accounts.has(m.id))return
     ws.busy=true
     if(!await lobby(this.env).admit(this.id,m.id,m.key)||ws.readyState!==1||!this.game||!this.accounts.has(m.id)){
       ws.close(4000,'Invalid admission');return
     }
     const prev=this.sockets.get(m.id)
     ws.p=m.id
     this.sockets.set(m.id,ws)
     prev?.close(4001,'Session moved')
     this.lastInput=Date.now()
     this.probe(ws)
     send(ws,encode({...g.state(),frame:this.frames}),()=>this.txCount++)
     return
   }
   if(this.sockets.get(ws.p)!==ws)return
   if(m.t==='echo'&&ws.nonce&&m.nonce===ws.nonce){
     ws.nonce=null
     const rtt=Math.min(1000,Math.max(0,Date.now()-ws.at))
     ws.rtt=ws.rtt===undefined?rtt:ws.rtt*.7+rtt*.3
     return
   }
   if(m.t!=='input'||m.f||m.r||m.jump||m.dash||m.fire||m.ads||m.use)this.lastInput=Date.now()
   if(m.t==='loadout'){
     const a=m.loadout
     if(!canEquip(g))return error(ws,'Loadout is locked until preparation.')
     if(!Array.isArray(a)||a.length!==3||a.some((n,i)=>!Number.isInteger(n)||WEAPONS[n]?.slot!==i))return error(ws,'Invalid equipment.')
     this.accounts.get(ws.p).loadout=a
     g.equip(ws.p)
     this.ctx.waitUntil(lobby(this.env).equipment(this.id,ws.p,a))
     this.broadcast(encode({...g.state(),frame:++this.frames}))
     return
   }
   const beforePhase=g.phase
   const err=g.command(ws.p,m,ws.rtt)
   if(err)error(ws,err)
   else if(m.t==='lock'||m.t==='vote'||g.phase!==beforePhase)this.broadcast(encode({...g.state(),frame:++this.frames}))
 }
}
