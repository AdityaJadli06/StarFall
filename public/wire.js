// Self-contained frames: a late client can start on any snapshot. The physics
// engine keeps full precision. Rounding is confined to the network boundary.
const fields='id name user team bot hero kills deaths seq action life loadout slot ammo reload hp x y z vy yaw pitch heal grenade flash respawn progress jet dash grounded sneak ads'.split(' ')
export function encode(state){
 const players=state.players.map(p=>fields.map(k=>{
   const value=p[k]
   return typeof value==='number'&&!Number.isInteger(value)?Math.round(value*10000)/10000:value
 }))
 return JSON.stringify({...state,t:'frame',left:+state.left.toFixed(3),players})
}
export function decode(m){
 if(m.t!=='frame')return m
 m.t='state'
 m.players=m.players.map(a=>{
   const p={}
   for(let i=0;i<fields.length;i++)p[fields[i]]=a[i]
   return p
 })
 return m
}
// Sample on a continuous simulation clock, independent of packet arrival jitter.
export class Timeline{
 frames=[]
 push(s,now){
   const last=this.frames.at(-1)
   if(last&&(s.tick<=last.tick||s.round!==last.round||s.phase!==last.phase||s.tick-last.tick>18))this.frames=[]
   if(!this.frames.length){this.cursor=s.tick-4.5;this.at=now}
   this.frames.push(s)
   if(this.frames.length>9)this.frames.shift()
 }
 sample(now,local){
   const f=this.frames,last=f.at(-1)
   const error=last.tick-4.5-this.cursor
   const speed=1+Math.min(.12,Math.max(-.12,error*.025))
   this.cursor=Math.min(last.tick,Math.max(last.tick-10,this.cursor+Math.max(0,now-this.at)*.06*speed))
   this.at=now
   const i=f.findIndex(s=>s.tick>=this.cursor)
   const a=f[Math.max(0,i-1)],b=f[i]||last
   const t=Math.max(0,Math.min(1,(this.cursor-a.tick)/(b.tick-a.tick||1)))
   return last.players.map((p,n)=>{
     if(p.id===local.id)return local
     const u=a.players[n],v=b.players[n]
     if(!p.hp||!u?.hp||!v?.hp||u.id!==p.id||v.id!==p.id||u.life!==p.life||v.life!==p.life)return p
     const q={...p}
     for(const k of ['x','y','z','pitch'])q[k]=u[k]+(v[k]-u[k])*t
     q.yaw=u.yaw+Math.atan2(Math.sin(v.yaw-u.yaw),Math.cos(v.yaw-u.yaw))*t
     return q
   })
 }
}
