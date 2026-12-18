// Geometry, avatar data and prediction shared by the client and match simulation.
export const HEROES = [
 ['Arjun','India','hi-IN','सितारों के पार मिलते हैं।','See you beyond the stars.','#ff793f','Orbital pilot','m'],
 ['Rei','Japan','ja-JP','星の道を切り開こう。','Let’s blaze a trail through the stars.','#4cd6ee','Robotics specialist','f'],
 ['Nova','United States','en-US','Gravity never held us back.','Gravity never held us back.','#e7ebf8','Mission commander','f'],
 ['Caio','Brazil','pt-BR','O céu é só o começo.','The sky is just the beginning.','#ffcc32','Flight engineer','m'],
 ['Tara','India','hi-IN','हम साथ हैं, तो हर मंज़िल करीब है।','Together, every destination is within reach.','#b787ff','Aerospace engineer','f'],
 ['Luc','France','fr-FR','Ensemble, on ira plus loin.','Together we’ll go further.','#45db97','Test pilot','m'],
 ['Vera','Russia','ru-RU','Нас ждут звёзды.','The stars are waiting for us.','#ff4757','Spacewalk specialist','f']
].map(([name,country,lang,line,translation,color,role,gender])=>({name,country,lang,line,translation,color,role,gender}))

export const WEAPONS = [
 ['Helix','rifle',0,27,.105,30,1.9,.014,1,88,true,1.42],
 ['Argon','rifle',0,42,.21,20,2,.007,1,96,false,1.85],
 ['Tremor','shotgun',0,14,.78,7,2.3,.089,10,24,false,1.2],
 ['Quasar','smg',0,19,.069,36,1.7,.024,1,48,true,1.3],
 ['Titan','machinegun',0,23,.089,75,3.6,.023,1,85,true,1.4],
 ['Parallax','sniper',0,105,1.35,5,2.7,.032,1,110,false,3.8],
 ['Halo','pistol',1,29,.185,16,1.35,.014,1,52,false,1.28],
 ['Eclipse','pistol',1,54,.39,8,1.7,.009,1,69,false,1.45],
 ['Comet','knife',2,55,.36,1,0,0,1,2.6,true,1],
 ['Shard','knife',2,100,.83,1,0,0,1,2.2,true,1]
].map(([name,type,slot,damage,delay,mag,reload,spread,pellets,range,auto,zoom])=>({name,type,slot,damage,delay,mag,reload,spread,pellets,range,auto,zoom}))

// Match maps rotate 180 degrees around the origin. Each has five open
// crossings at midfield and five meeting points on the far side. The
// navigation layer mirrors these for the return leg after the side swap.
function arena(name,location,size,rows,mid,crossings,posts){
 const sites=[-1,1].map(sign=>({x:0,z:sign*(size-14)}))
 const spawns=[-1,1].map(sign=>[0,-5,5,-13,13].map(x=>({x:x*sign,z:sign*(size-4-Math.abs(x)*.08)})))
 const boxes=[...rows,...rows.map(([x,z,...rest])=>[-x,-z,...rest]),...mid]
   .map(([x,z,w,d,h])=>({x,z,w,d,h}))
 return {name,location,size,boxes,sites,spawns,crossings,posts}
}
// The five moving targets occupy three different distances. Reserve the
// outer decks for the jump course and the side hangars.
const range=arena('Luna Range','Training facility • Luna',36,[],[
  [-12,-18,6,2,1.1],[12,-18,6,2,1.1],[0,-23,9,2,1.05],
  [-4,-11,3,2,1.25],[4,-11,3,2,1.25],[-11,9,4,4,1.4],[11,9,4,4,1.4],
  [-7,20,3,4,3.6],[7,20,3,4,3.6],[0,27,12,4,5.2],
  [-21,-22,4,12,4.2],[-21,-4,4,9,6.4],[-20,15,4,12,4.2],
  [-28,-19,4,4,1.2],[-31,-12,4,4,2.6],[-27,-5,4,4,4.1],
  [-31,3,4,4,5.6],[-28,11,5,5,7.1],[-29,24,9,5,3.6],
  [21,-22,4,12,4.2],[21,-4,4,9,6.4],[20,15,4,12,4.2],
  [27,-14,4,3,2.7],[30,-7,5,3,1.25],[27,2,4,4,3.5],
  [30,9,5,3,1.25],[27,18,4,4,3.5],[25,26,14,4,5.6]
],[],[])
range.tracks=[[-14,-5,3.3],[-7,4,2.9],[0,16,3.5],[7,4,2.9],[14,-5,3.3]]
range.spawns[1]=range.tracks.map(([x,z])=>({x,z}))
export const MAPS=[
 // A tall central core, two parallel hangars and alternating service yards.
 arena('Permafrost','Cryo station • Europa',46,[
   [-10,-32,4,8,3.6],[10,-32,8,3,1.45],[-24,-37,11,3,3.4],[24,-36,6,5,5.8],
   [-37,-32,5,9,7.6],[36,-30,9,5,3.6],[0,-23,15,3,3.1],
   [-18,-22,5,13,6.6],[18,-21,5,13,5.9],[-30,-23,7,4,1.3],[30,-20,4,6,1.4],
   [40,-17,5,7,6.7],[-40,-15,6,5,2.9],[-5,-15,5,4,1.4],[8,-14,4,6,3.3],
   [-13,-9,8,4,2.6],[20,-8,8,3,1.3],[-28,-10,5,10,4.5],[33,-8,9,4,3.9],
   [-1,-8,4,3,1.1],[10,-4,5,3,1.4]
 ],[[0,0,6,5,7.2],[-19,0,6,5,3.7],[19,0,6,5,3.7],[-35,0,4,4,1.4],[35,0,4,4,1.4]],
 [-25,-10,6,13,27],[[-22,14],[-5,19],[13,24],[7,11],[24,22]]),
 // Ore processing. The two main furnace banks face an open floor, with
 // staggered connectors to the long, uninterrupted outside courtyards.
 arena('Sunforge','Ore refinery • Io',50,[
   [-11,-36,11,4,3.4],[9,-36,3,10,4.9],[-25,-40,5,9,1.4],[26,-40,12,5,3.2],
   [-41,-36,7,10,7.4],[41,-33,7,6,5.2],[-3,-27,15,3,2.5],
   [-28,-28,13,5,4.6],[27,-28,6,12,6.7],[-15,-23,4,11,5.5],[13,-25,9,4,3.2],
   [-42,-20,7,3,1.3],[37,-18,14,4,3.7],[-5,-17,6,4,3.2],[6,-16,5,4,1.2],
   [-25,-14,7,7,1.45],[21,-15,11,4,1.4],[-35,-9,5,8,3.7],[42,-8,4,4,1.4],
   [-8,-6,4,11,6.8],[0,-9,3,3,2.7]
 ],[[-23,0,14,5,5.3],[23,0,14,5,5.3],[0,0,5,4,1.1]],
 [-39,-13,-4,13,35],[[-31,10],[-12,18],[19,34],[12,12],[25,21]]),
 // The relay's inner court has four spaced openings into a second ring.
 // Side towers and the low center pads give extra vertical connections.
 arena('Veil','Relay ring • Andromeda',43,[
   [9,-29,4,9,3.3],[-10,-29,5,5,5.6],[-21,-34,10,4,1.4],[22,-34,8,5,3.4],
   [-35,-29,5,9,6.7],[34,-26,7,5,1.3],[0,-21,13,3,3.4],
   [-19,-23,4,10,3.8],[19,-22,4,10,6.1],[-28,-19,7,4,1.3],[29,-16,9,4,3.7],
   [-37,-13,5,7,4.2],[36,-7,4,8,7.5],[-13,-13,8,4,5.6],[12,-12,5,6,1.4],
   [-25,-7,5,9,3.3],[25,-7,5,5,1.3],[0,-11,6,3,1.25],[-8,-4,3,7,4.3],[3,-4,3,3,1.1]
 ],[[-16,0,6,10,5.3],[16,0,6,10,5.3]],
 [-29,-11,0,11,23],[[-21,11],[-9,18],[15,30],[6,15],[23,18]]),
 range,
 // Split coolant spine. The two central wells leave a fast path up the middle.
 arena('Breakwater','Tidal docks • Triton',51,[
   [0,-27,28,4,3.6],[-13,-36,6,6,4.7],[12,-37,7,4,1.2],
   [-27,-42,15,4,2.4],[29,-40,6,10,4.5],[42,-36,7,6,7.7],
   [-43,-32,5,14,1.3],[-24,-28,6,15,6.5],[27,-28,13,5,3.6],
   [40,-20,11,5,2.9],[-38,-16,10,6,4.9],[-16,-16,6,8,1.25],
   [12,-17,4,10,6.4],[-4,-14,5,5,3.3],[26,-14,10,6,4.8],
   [-29,-8,5,6,3.4],[39,-7,7,6,1.25],[2,-7,6,3,1.25]
 ],[[-12,0,8,12,6.2],[12,0,8,12,6.2],[-33,0,7,4,1.25],[33,0,7,4,1.25]],
 [-40,-23,0,23,40],[[-19,8],[-6,17],[18,21],[5,6],[30,22]]),
 // Martian transit station. Low center, tall bunkers and long flanking trenches.
 arena('Caldera','Dust terminal • Mars',54,[
   [0,-31,31,3,3.7],[-10,-39,5,6,4],[12,-43,6,5,1.4],
   [-25,-42,10,8,7.3],[28,-42,15,4,4.6],[44,-38,8,13,5.5],
   [-42,-39,6,9,3.2],[-39,-25,15,5,1.1],[26,-29,6,15,6.7],
   [-22,-25,8,9,3.9],[40,-21,11,4,1.4],[-10,-18,6,13,6.5],
   [11,-19,15,6,3.4],[-32,-12,4,12,5.5],[33,-11,7,8,5.3],
   [45,-9,5,6,2.8],[-45,-13,6,7,1.3],[0,-9,6,3,1.2],[19,-8,6,4,1.3]
 ],[[-19,0,6,5,4.5],[19,0,6,5,4.5],[0,0,15,4,1.3],[-40,0,8,3,2.6],[40,0,8,3,2.6]],
 [-30,-12,12,30,47],[[-25,15],[0,18],[16,23],[8,6],[31,33]]),
 // A radar tower surrounded by a segmented ring of staggered low shields.
 arena('Umbra','Night observatory • Titan',48,[
   [0,-25,28,3,4.3],[-10,-33,4,7,6.8],[13,-33,7,6,2.9],
   [-24,-38,10,5,1.3],[27,-38,12,4,5.2],[-39,-31,7,14,4.6],
   [39,-31,5,11,1.4],[-24,-24,10,9,3.8],[24,-25,4,12,6.8],
   [-39,-16,6,6,1.2],[37,-16,11,6,4.7],[0,-16,6,4,1.25],
   [-12,-13,5,8,5.8],[12,-12,6,6,1.4],[-25,-10,9,4,1.2],[25,-9,6,6,3.1]
 ],[[0,0,11,16,8.3],[-20,0,11,5,3.3],[20,0,11,5,3.3],[-37,0,6,5,1.3],[37,0,6,5,1.3]],
 [-31,-10,10,31,43],[[-32,9],[-6,17],[17,19],[9,6],[32,21]])
]
export const ROTATION=MAPS.map((_,i)=>i).filter(i=>i!==3)
export const CALLOUTS=['Need backup','Attacking','Defending','On objective','Nice shot']
export const chooseMap=(mode,random=Math.random)=>mode==='training'?3:ROTATION[Math.floor(random()*ROTATION.length)]
export const canEquip=s=>s?.phase==='buy'||s?.mode==='training'&&s.phase==='live'
export const eye=p=>p.sneak?1.15:1.62
export const dir=(yaw,pitch=0)=>({x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)})
// Slab intersection is used by both rendering and simulation. Check horizontal
// bounds first and avoid allocating per-axis arrays for every panel in a ray.
export function rayBox(o,v,b){
 let near=0,far=Infinity
 for(let i=0;i<3;i++){
   const offset=i===0?b.x-o.x:i===1?b.z-o.z:b.h*.5-o.y
   const extent=(i===0?b.w:i===1?b.d:b.h)*.5
   const delta=i===0?v.x:i===1?v.z:v.y
   if(Math.abs(delta)<1e-8){ if(Math.abs(offset)>extent)return Infinity; continue }
   const a=(offset-extent)/delta,c=(offset+extent)/delta
   near=Math.max(near,Math.min(a,c)); far=Math.min(far,Math.max(a,c))
   if(far<near)return Infinity
 }
 return near
}
export function occlusion(solids,o,d){
 let closest=Infinity
 for(const b of solids)closest=Math.min(closest,rayBox(o,d,b))
 return closest
}
// The suit is approximated with overlapping spheres for the helmet and torso.
export function raySuit(o,d,p,extra=0){
 const x=p.x-o.x,z=p.z-o.z,h=eye(p)
 let nearest=Infinity,head=false
 for(let i=0;i<5;i++){
   const y=p.y+h-i*(h-.28)/4-o.y
   const r=(i===0?.275:.345)+extra
   const projection=x*d.x+y*d.y+z*d.z
   const det=r*r-x*x-y*y-z*z+projection*projection
   if(det>=0&&projection>-r){
     const t=Math.max(0,projection-Math.sqrt(det))
     if(t<nearest){nearest=t;head=i===0}
   }
 }
 return {nearest,head}
}
export function predictShot(shooter,weapon,map,players,mode){
 const gun=WEAPONS[weapon]
 const o={x:shooter.x,y:(shooter.y||0)+eye(shooter),z:shooter.z}
 const enemy=q=>q.hp>0&&q.id!==shooter.id&&(mode==='dm'||q.team!==shooter.team)
 const trace=(d,extra=0)=>{
   let t=Math.min(gun.range,occlusion(map.boxes,o,d),d.y<0?-o.y/d.y:Infinity)
   let hitTarget=false
   for(const q of players){
     if(!enemy(q)||!Number.isFinite(q.x))continue
     const {nearest}=raySuit(o,d,q,extra)
     if(nearest<t){t=nearest;hitTarget=true}
   }
   return {x:o.x+d.x*t,y:o.y+d.y*t,z:o.z+d.z*t,hitTarget}
 }
 if(gun.slot===2)return trace(dir(shooter.yaw,shooter.pitch),.28)
 if(gun.pellets===1)return trace(dir(shooter.yaw,shooter.pitch))
 const cone=shooter.ads?gun.spread*.62:gun.spread
 const pellets=[]
 let primary=null
 for(let i=0;i<gun.pellets;i++){
   const a=i*2.399963229728653,r=Math.sqrt((i+.5)/gun.pellets)*cone
   const pt=trace(dir(shooter.yaw+Math.cos(a)*r,shooter.pitch+Math.sin(a)*r))
   pellets.push(pt)
   if(!primary||pt.hitTarget)primary=pt
 }
 return {...primary,pellets}
}
export function stepGrenade(g,level,dt){
 g.vy-=14*dt
 const limit=level.size-.1
 for(const axis of ['x','z','y']){
   const velocity='v'+axis
   const old=g[axis]
   g[axis]+=g[velocity]*dt
   if((axis==='y'?g.y<.09:Math.abs(g[axis])>limit)||
      level.boxes.some(b=>g.y<b.h+.08&&Math.abs(g.x-b.x)<b.w/2+.08&&Math.abs(g.z-b.z)<b.d/2+.08)){
     g[axis]=old
     g[velocity]*=-.44
     if(axis==='y'){g.vx*=.72;g.vz*=.72}
   }
 }
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
export function move(p,i,m,dt){
 const rad=.35,lim=m.size-rad
 p.yaw=i.yaw; p.pitch=i.pitch; p.sneak=!!i.sneak
 p.dash=Math.max(0,(p.dash||0)-dt)
 const speed=i.sneak?2.35:i.ads?3.6:i.run?8.3:5.5
 const c=Math.cos(i.yaw),s=Math.sin(i.yaw)
 let f=i.f||0,r=i.r||0
 const burst=i.dash&&!p.dash
 if(burst){p.dash=3;if(!f&&!r)f=1}
 const dist=(speed*dt+(burst?4.1:0))/Math.max(1,Math.hypot(f,r))
 const dx=(r*c-f*s)*dist,dz=(-f*c-r*s)*dist
 const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.25))
 for(let n=0;n<steps;n++){
   p.x=clamp(p.x+dx/steps,-lim,lim)
   for(const b of m.boxes)if(p.y<b.h-.001&&Math.abs(p.z-b.z)<b.d/2+rad&&Math.abs(p.x-b.x)<b.w/2+rad)
     p.x=b.x+(p.x<b.x?-1:1)*(b.w/2+rad)
   p.z=clamp(p.z+dz/steps,-lim,lim)
   for(const b of m.boxes)if(p.y<b.h-.001&&Math.abs(p.z-b.z)<b.d/2+rad&&Math.abs(p.x-b.x)<b.w/2+rad)
     p.z=b.z+(p.z<b.z?-1:1)*(b.d/2+rad)
 }
 let floor=0
 for(const b of m.boxes)if(Math.abs(p.x-b.x)<b.w/2+rad-.0001&&Math.abs(p.z-b.z)<b.d/2+rad-.0001) floor=Math.max(floor,b.h)
 if(i.jump&&p.grounded&&p.jet>0)p.vy=6.8
 if(i.jump&&p.jet>0){
   p.jet=Math.max(0,p.jet-34*dt); p.vy=Math.min(6.8,p.vy+24*dt)
 }else{
   p.vy=Math.max(-19,p.vy-18*dt)
   if(!i.jump&&p.grounded)p.jet=Math.min(100,p.jet+26*dt)
 }
 p.y=Math.min(9,p.y+p.vy*dt)
 if(p.y>=9)p.vy=0
 p.grounded=p.y<=floor
 if(p.grounded){p.y=floor;p.vy=0}
}

// Advance a received position by just the outstanding control inputs.
// The server still owns the actual position, health and match outcomes.
export function predictPosition(player,history,map,now,maxAge=500){
 const result={...player}
 for(let n=0;n<history.length;n++){
   const {at,input}=history[n]
   if(input.seq<=player.seq||at<now-maxAge)continue
   const end=history[n+1]?.at??now
   let seconds=(end-at)/1000
   while(seconds>1e-6){
     const dt=Math.min(1/60,seconds)
     move(result,input,map,dt)
     seconds-=dt
   }
 }
 return result
}
