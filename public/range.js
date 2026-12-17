// Local practice lanes score against the same moving target shown that frame.
// Every member of a training party can run their own timed exercise.
import {dir,WEAPONS} from '/shared.js'
import {btn,mini} from './ui.js'
const courses=[
 ['Burst grid','Hit three lit targets in any order. Each hit moves one target.'],
 ['Reaction','Snap to each new light before it disappears.'],
 ['Tracking','Keep the crosshair on the moving light. No firing required.'],
 ['Pinpoint','Pick off the small targets. Misses cost points.']
]
const levels=['Rookie','Pilot','Ace']
const key=(id,level,seconds)=>'sf-range-v1-'+id+'-'+level+'-'+seconds
const pct=n=>Math.round(n*100)+'%'
export function rangeMenu(level,seconds){
 return `<div class="rangeHead"><div><div class="over">Luna Range</div><h3>Choose your drill</h3></div>${mini('free','Free practice','users')}</div>
 <div class="rangeOptions"><div>${levels.map((s,i)=>mini('level/'+i,s,null,false).replace('class="mini','class="mini '+(i===level?'active':''))).join('')}</div>
 <div>${[30,60].map(s=>mini('length/'+s,s+'s',null,false).replace('class="mini','class="mini '+(s===seconds?'active':''))).join('')}</div></div>
 <div class="courseList">${courses.map(([name,tip],i)=>`<button data-do="course/${i}">
 <div class="mono">0${i+1} · Best ${Number(localStorage.getItem(key(i,level,seconds)))||0}</div>
 <h3>${name}</h3><p>${tip}</p></button>`).join('')}</div>
 <p>Timed drills use a private shooting lane with unlimited ammunition. Free practice returns you to the moving astronauts, your party and the jetpack course.</p>`
}
export class Drill {
 constructor(id,level,seconds){
   Object.assign(this,{id,level,seconds,clock:-2.5,hits:0,tries:0,expired:0,response:0,score:0,streak:0,longest:0,
     locked:0,on:false,nextShot:0,targets:[],yaw:Math.PI,pitch:.164,done:false})
   this.radius=[.54,.4,.29][level]*(id===3?.58:1)
   for(let n=0;n<(id===0?3:id===3?2:1);n++)this.place(n)
 }
 place(i){
   let x,y
   for(let k=0;k<70;k++){
     x=(Math.floor(Math.random()*9)-4)*1.48
     y=1.74+Math.floor(Math.random()*4)*1.38
     if(!this.targets.some(t=>Math.hypot(t.x-x,t.y-y)<1.37))break
   }
   this.targets[i]={x,y,z:-20,r:this.radius,at:Math.max(this.clock,0)}
 }
 get point(){
   const d=dir(this.yaw,this.pitch)
   if(d.z<.05)return null
   return {x:12*d.x/d.z,y:1.62+12*d.y/d.z,z:-20}
 }
 index(){
   const p=this.point
   return p?this.targets.findIndex(t=>Math.hypot(t.x-p.x,t.y-p.y)<=t.r):-1
 }
 advance(dt,held,weapon,shoot){
   if(this.done)return
   this.clock+=dt
   if(this.clock>=this.seconds){
     this.done=true
     const k=key(this.id,this.level,this.seconds),best=Number(localStorage.getItem(k))||0
     this.record=this.score>best
     this.best=Math.max(best,this.score)
     localStorage.setItem(k,String(this.best))
     return
   }
   if(this.clock<0)return
   if(this.id===2){
     const t=this.clock*[.9,1.29,1.85][this.level],p=this.targets[0]
     p.x=4.1*Math.sin(t)+1.84*Math.sin(1.79*t)
     p.y=3.86+1.56*Math.sin(1.73*t)+.48*Math.cos(t*2.42)
     this.on=this.index()>=0
     if(this.on)this.locked+=dt
     this.score=Math.floor(this.locked*100)
     return
   }
   if(this.id===1&&this.clock-this.targets[0].at>[1.8,1.18,.78][this.level]){
     this.expired++;this.streak=0;this.place(0)
   }
   if(held&&WEAPONS[weapon].auto)this.fire(weapon,shoot)
 }
 fire(weapon,shoot){
   if(this.id===2||this.done||this.clock<0||this.clock<this.nextShot)return
   this.nextShot=this.clock+WEAPONS[weapon].delay
   this.tries++
   const i=this.index()
   if(i>=0){
     const reaction=this.clock-this.targets[i].at
     this.hits++;this.streak++;this.longest=Math.max(this.longest,this.streak)
     this.response+=reaction
     this.score+=this.id===1?100+Math.max(0,100-Math.round(reaction*100)):this.id===3?160:100
     this.place(i)
   }else{
     if(this.id===3)this.score=Math.max(0,this.score-45)
     this.streak=0
   }
   shoot(i>=0,this.point,weapon)
 }
 get metrics(){
   return this.id===2?pct(this.locked/Math.max(.01,this.clock))+' on target':this.hits+' hits · '+pct(this.hits/Math.max(1,this.tries))+' accuracy'
 }
 status(){
   const title=courses[this.id][0]
   return `<div class="over">${title} · ${levels[this.level]}</div><h3>${Math.ceil(this.seconds-Math.max(0,this.clock))}s　 ${this.score} pts</h3><div>${this.metrics}</div>`
 }
 results(){
   let detail=this.id===2?this.locked.toFixed(1)+' seconds on target':
   'Best streak '+this.longest+(this.id===1?' · '+this.expired+' expired'+(this.hits?' · '+Math.round(this.response*1000/this.hits)+' ms average':''):'')
   return `<div class="rangeHead"><div><div class="over">${levels[this.level]} · ${this.seconds}s</div><h3>${courses[this.id][0]}</h3></div></div>
   <h2 class="accent">${this.score} points</h2><p>${this.metrics}<br>${detail}</p>
   <p>${this.record?'New personal best':'Personal best · '+this.best}</p>
   ${btn('course/'+this.id,'Try again','rotate-ccw')}<div class="rangeHead">${mini('drills','All drills','target')}${mini('free','Free practice','users')}</div>`
 }
}
