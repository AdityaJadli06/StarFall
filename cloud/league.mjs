import {Match} from '../match.mjs'
import {WEAPONS,chooseMap,canEquip} from '../shared.js'

// Save frame state separately from the public snapshot. Resolve object references
// after loading, so AI aim, thrown equipment and account changes survive requests.
function pack(game){
 const {graph,level,players,grenades,ballots,broadcast,...state}=game
 return {...state,ballots:[...ballots],
   grenades:grenades.map(g=>({...g,source:g.source.id})),
   players:players.map(p=>({...p,s:{...p.server,account:undefined,engagement:p.server.engagement?.id}}))}
}
function unpack(data,people,emit){
 const game=new Match(data.mode,data.map,[[],[]],emit)
 Object.assign(game,data)
 game.ballots=new Map(data.ballots)
 const get=id=>game.players.find(p=>p.id===id)
 for(const p of game.players){
   const s=p.s
   delete p.s
   s.account=p.bot?null:people[p.id]?.me
   s.engagement=get(s.engagement)||null
   Object.defineProperty(p,'server',{value:s})
 }
 game.grenades=game.grenades.filter(g=>get(g.source))
 for(const g of game.grenades)g.source=get(g.source)
 return game
}

const randomCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('')
export const emptyWorld=()=>({people:{},groups:{},rooms:{},seq:0})
export function advance(world,connected,now){
 const {people,groups,rooms}=world
 const changes=new Set()
 const change=p=>{changes.add(p.me)}
 function attach(p,group){
   if(!group){
     let code=randomCode()
     while(groups[code])code=randomCode()
     group=groups[code]={code,members:[]}
   }
   p.code=group.code
   group.members.push(p.me.id)
 }
 function detach(p){
   const group=groups[p.code],id=p.me.id
   const room=rooms[group.room]
   if(room){
     room.game.replace(id)
     if(room.game.mode==='ranked'&&!room.settled){
       p.me.rating=Math.max(0,p.me.rating-20);change(p)
     }
   }
   group.members=group.members.filter(v=>v!==id)
   group.queue=null
   if(!group.members.length)delete groups[group.code]
   if(room&&!room.groups.some(c=>groups[c]?.room===room.id))delete rooms[room.id]
 }
 function emit(room){
   return data=>{
     room.events.push({n:++world.seq,data,at:now})
     if(room.events.length>160)room.events.shift()
   }
 }
 for(const room of Object.values(rooms)){
   room.game=unpack(room.data,people,emit(room))
   room.events=room.events.filter(e=>now-e.at<3200)
   delete room.data
 }
 const present=new Set(connected.map(a=>a.id))
 for(const [id,p] of Object.entries(people))if(!present.has(id)){detach(p);delete people[id]}
 for(const a of connected){
   let p=people[a.id]
   if(!p){
     const me={id:a.id,name:a.name,user:a.username,rating:a.rating,loadout:JSON.parse(a.gear)}
     p=people[a.id]={me}
     attach(p)
   }
   if(p.sid!==a.sid){p.sid=a.sid;p.ack=0;p.error=null}
 }
 const rating=g=>g.members.reduce((s,id)=>s+people[id].me.rating,0)/g.members.length
 function launch(g){
   const {mode,first14}=g.queue
   const candidates=mode==='training'?[]:Object.values(groups).filter(h=>
     h!==g&&h.queue?.mode===mode&&h.queue.first14===first14&&
     (mode!=='ranked'||Math.abs(rating(g)-rating(h))<=250))
   candidates.sort((a,b)=>b.members.length-a.members.length||a.queue.until-b.queue.until)
   const squads=[[...g.members],[]],parties=[g]
   for(const h of candidates){
     const team=squads[squads[0].length<squads[1].length?0:1]
     if(team.length+h.members.length<=5){team.push(...h.members);parties.push(h)}
   }
   const id=crypto.randomUUID()
   const room=rooms[id]={id,groups:parties.map(h=>h.code),events:[],clock:now}
   room.game=new Match(mode,chooseMap(mode),squads.map(s=>s.map(i=>people[i].me)),emit(room),first14)
   for(const h of parties){h.room=id;h.queue=null}
 }
 function command(p,m){
   const id=p.me.id,g=groups[p.code],r=rooms[g.room]
   if(m.t==='leave'){detach(p);attach(p);return}
   if(m.t==='loadout'){
     if(!canEquip(r?.game))return 'Loadout is locked until preparation.'
     if(!Array.isArray(m.loadout)||m.loadout.length!==3||m.loadout.some((n,i)=>!Number.isInteger(n)||WEAPONS[n]?.slot!==i))return 'Invalid equipment.'
     p.me.loadout=[...m.loadout];change(p)
     r.game.equip(id)
     return
   }
   if(r)return r.game.command(id,m)
   if(m.t==='join'){
     const code=String(m.code).trim().toUpperCase(),h=groups[code]
     if(!/^[A-Z2-9]{6}$/.test(code)||!h)return 'Party closed. Ask for the current party code.'
     if(h===g)return
     if(h.members.length>=5)return 'That party already has five players.'
     if(h.room||h.queue||g.queue)return 'Party already playing or searching.'
     detach(p);attach(p,h);return
   }
   if(!['queue','fill','cancel'].includes(m.t))return
   if(g.members[0]!==id)return 'Only the party leader can start matchmaking.'
   if(m.t==='queue'&&!g.queue){
     if(!['training','ranked','unranked','tdm','dm'].includes(m.mode))return 'Unknown mode.'
     g.queue={mode:m.mode,first14:['ranked','unranked'].includes(m.mode)&&m.first14===true,until:now+6000}
     if(m.mode==='training')launch(g)
   }else if(m.t==='fill'&&g.queue)launch(g)
   else if(m.t==='cancel')g.queue=null
 }
 // Preserve press/release timing inside each packet. A short movement or tap
 // can start and finish between two network updates, especially on Wi-Fi.
 const controls=new Map()
 for(const a of connected){
   const p=people[a.id]
   for(const {n,msg,age} of JSON.parse(a.packet)){
     if(n<=p.ack)continue
     p.ack=n
     const r=rooms[groups[p.code].room]
     if(r?.game.phase==='live'&&Number.isFinite(age)&&(msg.t==='input'||msg.t==='act')){
       if(!controls.has(r.id))controls.set(r.id,[])
       controls.get(r.id).push({age:Math.max(0,Math.min(750,age)),msg,id:a.id})
       continue
     }
     const message=command(p,msg)
     if(message)p.error={n,message}
   }
 }
 for(const g of Object.values(groups))if(g.queue&&now>=g.queue.until)launch(g)
 for(const r of Object.values(rooms)){
   const game=r.game
   const steps=Math.max(0,Math.min(45,Math.floor((now-r.clock)*.06)))
   const actions=(controls.get(r.id)||[]).sort((a,b)=>b.age-a.age)
   let cursor=0
   const replay=ms=>{
     while(cursor<actions.length&&actions[cursor].age>=ms){
       const action=actions[cursor++]
       game.command(action.id,action.msg)
     }
   }
   for(let i=0;i<steps;i++){
     replay((steps-1-i)*1000/60)
     game.tick(1/60)
   }
   replay(0)
   r.clock=Math.max(now-17,r.clock+steps*1000/60)
   if(game.phase==='end'&&!r.settled){
     r.settled=true
     if(game.mode==='ranked'&&game.winner!==null){
       for(const u of game.players)if(!u.bot&&people[u.id]){
         const p=people[u.id]
         p.me.rating=Math.max(0,p.me.rating+(game.winner===u.team?20:-20));change(p)
       }
     }
   }
   if(game.phase==='end'&&game.left<=0){
     for(const c of r.groups)if(groups[c]?.room===r.id)delete groups[c].room
     delete rooms[r.id]
   }else{
     r.data=pack(game)
     delete r.game
   }
 }
 return [...changes]
}

export function view(world,id,after,now){
 const p=world.people[id]
 if(!p)return null
 const {me,ack,error}=p,g=world.groups[p.code],r=world.rooms[g.room]
 if(r){
   const game=unpack(structuredClone(r.data),world.people,()=>{})
   return {me,ack,error,state:game.state(),events:r.events.filter(x=>x.n>after)}
 }
 const queue=g.queue?{...g.queue,left:Math.max(0,(g.queue.until-now)/1000)}:null
 return {me,ack,error,state:{t:'lobby',code:g.code,leader:g.members[0],members:g.members.map(k=>world.people[k].me),queue},events:[]}
}
