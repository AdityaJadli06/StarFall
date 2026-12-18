import {MAPS,HEROES,WEAPONS,CALLOUTS,move,predictPosition,canEquip,predictShot,stepGrenade,dir,eye} from '/shared.js'
import {$,config,keyName,icon,btn,mini,portrait,reticle,modes,toast} from './ui.js'
import * as sound from './audio.js'
import {Drill} from './range.js'
import {Timeline} from './wire.js'
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const median=a=>{if(!a.length)return null;const s=a.slice().sort((x,y)=>x-y);return s[Math.floor(s.length/2)]}
const pushStat=(a,v)=>{a.push(v);if(a.length>32)a.shift()}
const time=s=>Math.floor(Math.ceil(s)/60)+':'+String(Math.ceil(s)%60).padStart(2,'0')
const key=k=>`<kbd>${keyName(k)}</kbd>`
const mark=(id,html)=>{const el=document.getElementById(id);if(el._html!==html){el.innerHTML=html;el._html=html}}
const goals=(s,p)=>s.bomb?(s.attack===p.team?'Protect the nuke':'Defuse the nuke'):(s.attack===p.team?'Plant the nuke':'Defend your base')
const killName=(s,id)=>s.players.find(p=>p.id===id)?.name||'Pilot'
function board(s,me){
 const dm=s.mode==='dm'||s.rules==='dm'
 let rows=s.players.slice().sort((a,b)=>(dm?0:(a.team!==me.team)-(b.team!==me.team))||b.kills-a.kills||a.deaths-b.deaths)
 return `<div class="board">
 <div class="row between"><h3>${modes[s.mode][0]}</h3><span class="mono">${MAPS[s.map].name} · ${s.mode==='training'?'Practice':s.ot?'Overtime '+s.ot:'First to '+s.goal}</span></div>
 <div class="tr mono dim"><span>Pilot</span><span>Suit</span><span>K</span><span>D</span></div>
 ${rows.map(p=>`<div class="tr ${p.id===me.id?'self':''} ${p.team!==me.team||dm&&p.id!==me.id?'enemy':'ally'}">
 <span>${p.name} ${p.bot?'<small>BOT</small>':''}${p.hp?'':icon('skull')}</span><span>${HEROES[p.hero].name}</span><b>${p.kills}</b><b>${p.deaths}</b></div>`).join('')}</div>`
}
export class Game{
 constructor(id,send,panel){
   Object.assign(this,{id,send,panel,seq:0,keys:{},shots:0,hits:0,prevTime:performance.now(),lastMove:0,lastFrame:0,frames:0,fps:0,feed:[],canvas:$('#world'),killTimer:0})
   this.events=new AbortController()
   this.pending=[]
   this.timeline=new Timeline()
   this.gaps=0
   this.actions=[];this.action=0
   this.effects=[]
   this.delays=[]
   this.localShots=[]
   this.pendingShotIds=[]
   this.localGrenades=[]
   this.shotSeq=0
   this.nextShot=0
   this.lastTransmit=0
   this.bloom=0
   this.commsUntil=0
   this.metrics={ping:0,spawn:[],server:[],hitConfirm:[],shotsPredicted:0,shotsReconciled:0,duplicatesAvoided:0}
   window.__starfallMetrics=this.metrics
   const on=(el,t,fn)=>el.addEventListener(t,fn,{signal:this.events.signal})
   $('#hud').innerHTML=`<div id="scope" hidden></div><div id="damage"></div><div id="dmgDir"></div><div id="pulse"></div>
    <div id="aim"></div><div id="hitmark"></div>
    <div id="matchbar"></div><div id="brief"></div>
    <div class="radar"><canvas width="260" height="260" id="miniMap"></canvas><div id="where"></div></div>
    <div id="fps" class="mono"></div><div id="feed"></div><div id="killtext"></div><div id="tutorial"></div>
    <div id="interact"></div><div id="health"></div><div id="utility"></div><div id="equipment"></div><div id="tab"></div><div id="flash"></div>
    <div id="comms"></div><div id="controls"></div><div id="subtitle"></div><div id="scoreDrill"></div><div id="readyDrill"></div>`
   $('#results').innerHTML='<div class="loading over">Loading arena</div>'
   this.refresh()
   on(document,'pointerlockchange',()=>{
     if(this.disposed)return
     const was=this.captured
     this.captured=document.pointerLockElement===this.canvas
     if(this.captured){
       if(!this.hasPlayed)this.startTime=performance.now()
       this.hasPlayed=true
     }
     else {
       this.resetKeys()
       if(was&&!this.releasing&&$('#modal').hidden&&this.playable())this.panel('pause')
     }
     this.releasing=false;this.prompt()
   })
   on(document,'pointerlockerror',()=>{if(!this.disposed){this.prompt();toast('Click to focus the game and try again.')}})
   on(window,'keydown',e=>this.input(e,e.code,true))
   on(window,'keyup',e=>this.input(e,e.code,false))
   on(window,'mousedown',e=>this.input(e,'Mouse'+e.button,true))
   on(window,'mouseup',e=>this.input(e,'Mouse'+e.button,false))
   on(window,'mousemove',e=>{
     if(!this.captured||!this.view||!this.view.hp)return
     this.inputTime??=e.timeStamp
     const factor=.002*config.sens*(this.keys.ads?config.adsSens:1)
     if(this.drill){
       const d=this.drill
       d.yaw=clamp(d.yaw-e.movementX*factor,Math.PI-.92,Math.PI+.92)
       d.pitch=clamp(d.pitch-e.movementY*factor*(config.invert?-1:1),-.38,.78)
       return
     }
     this.view.yaw-=e.movementX*factor
     this.view.pitch=clamp(this.view.pitch-e.movementY*factor*(config.invert?-1:1),-1.55,1.55)
   })
   on(window,'wheel',e=>{
     if(!this.captured)return
     e.preventDefault()
     this.inputTime??=e.timeStamp
     this.act(String((this.view.slot+(e.deltaY>0?1:2))%3))
   })
   on(window,'blur',()=>this.resetKeys())
   this.timer=setInterval(()=>this.transmit(),1000/30)
   this.load()
 }
 async load(){
   try{
     const {World}=await import('./world.js')
     if(this.disposed)return
     this.world=new World(this.canvas)
     this.draw(performance.now())
     this.prompt()
   }catch(e){
     console.error(e);this.failed=true
     $('#results').innerHTML=`<div class="center"><h2>Graphics unavailable</h2><p>Open the game in a desktop browser with WebGL and hardware acceleration enabled.</p>${btn('leave','Leave match')}</div>`
   }
 }
 playable(){return ['buy','live','round'].includes(this.state?.phase)}
 refresh(){mark('aim',reticle())}
 async capture(){
   if(!this.playable()||this.disposed||this.captured||!this.world)return
   try{await this.canvas.requestPointerLock()}catch{this.prompt()}
 }
 release(){
   this.resetKeys()
   if(document.pointerLockElement===this.canvas){
     this.releasing=true;document.exitPointerLock()
   }
 }
 resetKeys(){this.keys={};this.transmit()}
 spectating(){
   const s=this.state
   if(this.me.hp||!(s.rules==='tactical'||['ranked','unranked'].includes(s.mode))||s.phase!=='live')return null
   const allies=s.players.filter(p=>p.hp&&p.team===this.me.team)
   return allies.find(p=>p.id===this.watching)||allies[0]
 }
 prompt(){
   if(this.disposed||!this.world||this.failed||!this.playable())return
   const el=$('#results')
   if(this.captured){el.innerHTML='';return}
   el.innerHTML=`<div class="deploy"><div class="over">${this.tutorial?'Interactive Tutorial':modes[this.state.mode][0]} / ${MAPS[this.state.map].name}</div>
     ${btn('capture',this.hasPlayed?'Resume':'Click to deploy','mouse')}
     <div class="row">${mini('pause','Menu','settings')}${this.tutorial?mini('skiptutorial','Skip tutorial','skip-forward'):canEquip(this.state)?mini('loadout','Loadout','crosshair'):''}${!this.tutorial&&this.state.mode==='training'?mini('drills','Aim drills','target'):''}</div></div>`
 }
 startTutorial(){
   this.tutorial={step:0,moveTime:0,shots:0,dashed:false,jet:false,reloaded:false,gadget:false,doneAt:0}
   this.renderTutorial()
   if(!this.captured)this.prompt()
 }
 skipTutorial(){
   this.tutorial=null
   mark('tutorial','')
   if(!this.captured)this.prompt()
 }
 renderTutorial(){
   const t=this.tutorial
   if(!t){mark('tutorial','');return}
   const steps=[
     ['Move & Look',`Hold ${key('forward')} ${key('left')} ${key('back')} ${key('right')} and aim with the mouse`],
     ['Sprint & Dash',`Hold ${key('run')} to sprint, tap ${key('dash')} to Dash`],
     ['Jetpack Thrust',`Hold ${key('jump')} to fly into the air`],
     ['Fire Weapon',`Click ${key('fire')} twice (${Math.min(2,t.shots)}/2) · Hold ${key('ads')} to zoom`],
     ['Reload & Gear',`Press ${key('reload')} to reload or ${key('primary')}/${key('secondary')}/${key('melee')} to switch`],
     ['Throw Gadget',`Press ${key('grenade')} Grenade or ${key('flash')} Flash`]
   ]
   if(t.step>=steps.length){
     mark('tutorial',`<div class="tutBox done"><div class="over pos">Tutorial complete</div><strong>You are ready for live matches!</strong><small>Keep practicing here or press <kbd>Esc</kbd> → Leave match to join Unranked, Ranked, or Custom.</small></div>`)
     return
   }
   const [title,hint]=steps[t.step]
   mark('tutorial',`<div class="tutBox"><div class="row between"><span class="over">Step ${t.step+1} / ${steps.length}</span><small class="dim"><kbd>Esc</kbd> Skip / Menu</small></div><strong>${title}</strong><div class="tutHint">${hint}</div><div class="tutBars">${steps.map((_,i)=>`<i class="${i<t.step?'done':i===t.step?'on':''}"></i>`).join('')}</div></div>`)
 }
 act(action){
   const p=this.view,at=performance.now(),num=++this.action
   if(this.tutorial){
     if(['reload','0','1','2'].includes(action))this.tutorial.reloaded=true
     if(['grenade','flash'].includes(action))this.tutorial.gadget=true
   }
   if(p.hp&&['live','buy'].includes(this.state.phase)){
     const a={action,num,at}
     this.actions.push(a)
     if(this.actions.length>64)this.actions.shift()
     this.applyAction(p,a,at,true)
     this.dirty=true
   }
   this.send({t:'act',action,num})
 }
 applyAction(p,{action,at},now,first=false){
   if(['0','1','2'].includes(action)){
     if(p.slot===+action)return
     p.slot=+action
     p.ammo=this.magazines[p.slot]
     p.reload=0
     if(first)this.nextShot=Math.max(this.nextShot,at+180)
     return
   }
   if(this.state.phase!=='live')return
   const gun=WEAPONS[p.loadout[p.slot]]
   if(action==='reload'&&!p.reload&&p.slot!==2&&p.ammo<gun.mag){
     p.reload=Math.max(0,gun.reload-(now-at)/1000)
   }else if(action==='heal'&&p.heal&&p.hp<100)p.heal=false
   else if((action==='grenade'||action==='flash')&&p[action]){
     p[action]=false
     if(first){
       const d=dir(p.yaw,p.pitch)
       this.localGrenades.push({owner:this.id,num:this.action,type:action,at,x:p.x,y:(p.y||0)+eye(p),z:p.z,vx:15*d.x,vy:15*d.y+4.5,vz:15*d.z,time:action==='flash'?1.25:1.8})
     }
     return
   }
   else return
   if(first){
     const e={type:action,id:this.id,duration:gun.reload}
     this.effects.push({type:action,at})
     this.world?.event(e);sound.effect(e,true)
   }
 }
 course(index,level,seconds){
   this.resetKeys()
   this.drill=index===null?null:new Drill(index,level,seconds)
   $('#hud').classList.toggle('timed',!!this.drill)
   $('#scoreDrill').innerHTML=$('#readyDrill').textContent=''
   this.pending.length=0
   if(!this.drill)this.view={...this.me}
 }
 practiceShot=(hit,point,weapon)=>{
   const e={type:'shot',weapon,id:this.id,hit:hit?'drill':null,...point}
   this.world.event(e)
   sound.effect(e,true)
   if(hit)this.animate('hitmark',.21)
 }
 practiceWeapon(){return this.view.loadout[this.view.slot===2?0:this.view.slot]}
 // Play the local action without waiting for a cloud round trip. Only the
 // authoritative impact is allowed to show a hit marker or alter the score.
 localFire(now,held=false,inputAt=now){
   const p=this.view
   if(!this.captured||this.drill||this.state.phase!=='live'||!p.hp||p.progress||p.reload||now<this.nextShot)return
   const weapon=p.loadout[p.slot],gun=WEAPONS[weapon]
   if(held&&!gun.auto)return
   this.localShots=this.localShots.filter(x=>now-x.at<2200)
   const pendingAmmo=p.slot===2?0:this.localShots.filter(x=>x.slot===p.slot).length
   if(p.slot!==2&&pendingAmmo>=p.ammo)return
   if(p.slot!==2&&!p.ammo)return
   this.nextShot=now+gun.delay*1000
   if(this.tutorial)this.tutorial.shots++
   this.bloom=Math.min(.58,this.bloom+Math.max(.08,(gun.spread||.01)*12))
   const shotId=++this.shotSeq
   const hit=predictShot(p,weapon,MAPS[this.state.map],this.timelinePlayers||this.state.players,this.state.mode)
   this.localShots.push({shotId,at:now,inputAt,weapon,slot:p.slot,seq:this.seq+(held?0:1),x:hit.x,y:hit.y,z:hit.z,hitTarget:hit.hitTarget})
   this.pendingShotIds.push(shotId)
   this.metrics.shotsPredicted++
   this.spawnTime??=inputAt
   this.dirty=true
   const e={type:'shot',id:p.id,weapon,shotId,predicted:true,x:hit.x,y:hit.y,z:hit.z,pellets:hit.pellets,skipMark:hit.hitTarget}
   this.world?.event(e)
   sound.effect(e,true)
   if(!held||now-this.lastTransmit>=15)this.transmit(true)
 }
 input(e,code,on){
   if(!this.captured||!$('#modal').hidden)return
   if(code==='Escape'){
     if(on)this.panel('pause')
     return
   }
   if(on&&!e.repeat&&this.commsUntil>performance.now()&&/^Digit[1-5]$/.test(code)){
     e.preventDefault()
     this.commsUntil=0;mark('comms','')
     this.send({t:'callout',code:Number(code.slice(5))-1})
     return
   }
   const a=Object.keys(config.keys).find(k=>config.keys[k]===code)
   if(!a)return
   e.preventDefault()
   if(e.repeat)return
   this.inputTime??=e.timeStamp||performance.now()
   if(on&&a==='drills'&&this.state.mode==='training'){this.panel('drills');return}
   if(on&&a==='callout'&&!this.drill){
     this.commsUntil=this.commsUntil>performance.now()?0:performance.now()+3600
     mark('comms',this.commsUntil?CALLOUTS.map((t,i)=>`<span><kbd>${i+1}</kbd> ${t}</span>`).join(''):'')
     return
   }
   if(this.drill&&!['ads','fire','loadout','primary','secondary','drills'].includes(a))return
   this.keys[a]=on
   if(this.drill&&a==='fire'){
     if(on)this.drill.fire(this.practiceWeapon(),this.practiceShot)
     return
   }
   if(on){
     if(a==='fire'&&this.spectating()){
       const allies=this.state.players.filter(p=>p.hp&&p.team===this.me.team)
       this.watching=allies[(allies.indexOf(this.spectating())+1)%allies.length].id
       return
     }
     if(a==='loadout'){if(canEquip(this.state))this.panel('loadout');else toast('Loadout locked for this round');return}
     if(a==='fire')this.localFire(performance.now(),false,this.inputTime)
     if(['primary','secondary','melee'].includes(a))this.act(String(['primary','secondary','melee'].indexOf(a)))
     if(['heal','reload','flash','grenade'].includes(a)){
       if(a==='heal'&&this.me.hp===100)toast('Health full')
       else if(a!=='reload'&&!this.me[a])toast('Already used')
       else{this.transmit();this.act(a)}
     }
     if(a==='dash'&&!this.me.dash){this.burst=true;this.predictDash=true}
   }
   this.transmit()
 }
 intent(){
   const k=this.keys
   return {yaw:this.view.yaw,pitch:this.view.pitch,f:(+!!k.forward)-(+!!k.back),r:(+!!k.right)-(+!!k.left),jump:k.jump,run:k.run,sneak:k.sneak,fire:k.fire,ads:k.ads,use:k.use}
 }
 transmit(force=false){
   if(this.drill)return
   if(!this.view||!this.playable()||!this.me.hp||this.disposed)return
   if(!this.captured&&!this.lastSent)return
   const now=performance.now()
   const intent=this.intent()
   const same=this.lastIntent&&this.lastSent===this.captured&&Object.keys(intent).every(k=>intent[k]===this.lastIntent[k])
   if(!force&&same&&!this.burst&&!this.pendingShotIds.length&&now-this.lastTransmit<220)return
   this.lastSent=this.captured
   this.lastIntent=intent
   this.lastTransmit=now
   const input={t:'input',seq:++this.seq,...intent,dash:this.burst}
   if(this.pendingShotIds.length)input.shots=this.pendingShotIds.splice(0,8)
   if(this.captured&&this.state.phase==='live'){
     this.pending.push({at:now,input})
     if(this.pending.length>64)this.pending.shift()
   }
   this.send(input)
   this.burst=false
 }
 update(s,ping){
   const old=this.state,p=s.players.find(q=>q.id===this.id),prev=this.me
   if(!p)return
   const now=performance.now()
   if(old?.frame!=null&&s.frame>old.frame+1)this.gaps+=s.frame-old.frame-1
   this.timeline.push(s,now)
   this.state=s;this.me=p;this.ping=ping;this.received=now
   this.metrics.ping=ping
   this.seq=Math.max(this.seq,p.seq||0)
   this.action=Math.max(this.action,p.action||0)
   const reset=!prev||p.life!==prev.life||!p.hp||old.round!==s.round
   if(!this.captured||s.phase!=='live'||old?.phase!=='live'||reset){
     this.pending.length=0
   }else{
     while(this.pending.length&&(this.pending[0].input.seq<=p.seq||this.pending[0].at<now-1050))this.pending.shift()
   }
   if(reset||p.loadout.some((w,i)=>w!==prev.loadout[i])){
     this.magazines=p.loadout.map(n=>WEAPONS[n].mag)
     this.actions=[];this.effects=[];this.localShots=[];this.pendingShotIds=[];this.localGrenades=[]
   }
   this.magazines[p.slot]=p.ammo
   if(reset){
     this.localShots=[];this.nextShot=0
     this.view={...p};this.adjust=null;this.predictDash=false
     if(!prev||old.round!==s.round){this.feed=[];this.ballot='';this.killTimer=0;this.watching=null}
   }else{
     if(p.hp<prev.hp)this.animate('damage',.52)
     if(p.hp>prev.hp)this.animate('pulse',.65)
     const {x,y,z,yaw,pitch}=this.view
     const target=predictPosition(p,this.pending,MAPS[s.map],now,1050)
     this.view={...target,yaw,pitch}
     if(!this.captured||s.phase!=='live'||Math.hypot(target.x-x,target.z-z,target.y-y)>1.9){
       this.adjust=null
     }else{
       Object.assign(this.view,{x,y,z})
       this.adjust={x:target.x-x,y:target.y-y,z:target.z-z}
     }
   }
   this.effects=this.effects.filter(e=>now-e.at<1800)
   this.actions=this.actions.filter(a=>a.num>p.action&&now-a.at<1600)
   for(const a of this.actions)this.applyAction(this.view,a,now)
   this.localShots=this.localShots.filter(x=>now-x.at<Math.max(1500,ping+450))
   this.localGrenades=this.localGrenades.filter(g=>now-g.at<2200&&!(s.grenades||[]).some(sg=>sg.owner===this.id&&sg.num===g.num))
   if(old?.phase!==s.phase){
     if(['end','vote'].includes(s.phase)){this.release();this.ballot=''}
     else if(this.playable()&&!this.captured)this.prompt()
     if(['round','end'].includes(s.phase))sound.chime(s.winner===p.team||s.winner===p.id)
   }
   if(s.bomb&&Math.ceil(old?.left)!==Math.ceil(s.left))sound.tick()
   this.dirty=true
 }
 event(e){
   if(!this.me||this.drill)return
   const own=e.id===this.id,me=this.view,now=performance.now()
   if(own&&(e.type==='heal'||e.type==='reload')){
     const i=this.effects.findIndex(a=>a.type===e.type&&now-a.at<1800)
     if(i>=0){this.effects.splice(i,1);return}
   }
   let predicted=-1
   if(own&&e.type==='shot'){
     if(Number.isFinite(e.procMs))pushStat(this.metrics.server,e.procMs)
     predicted=e.shotId!=null
       ?this.localShots.findIndex(x=>x.shotId===e.shotId)
       :this.localShots.findIndex(x=>x.weapon===e.weapon&&x.seq<=(e.seq??Infinity)&&now-x.at<2200)
   }
   if(predicted>=0){
     const pred=this.localShots.splice(predicted,1)[0]
     this.metrics.shotsReconciled++
     this.metrics.duplicatesAvoided++
     pushStat(this.metrics.hitConfirm,Math.max(0,now-pred.at))
     if(e.hit){
       sound.confirmHit(!!e.crit)
       this.world?.event({...e,impactOnly:true,noTracer:true})
     }
   }else{
     this.world?.event(e)
   }
   const src=this.state.players.find(q=>q.id===e.id)||e
   const dx=src.x-me.x,dz=src.z-me.z,d=Math.hypot(dx,dz)||1
   if(predicted<0)sound.effect(e,own,d,clamp((dx*Math.cos(me.yaw)-dz*Math.sin(me.yaw))/d||0,-1,1))
   if(own&&e.type==='blind'){
     $('#flash').style.background=config.flashDim?'#8191a4':'white'
     this.animate('flash',e.duration)
   }
   if(own&&e.type==='hit'&&Number.isFinite(e.x)&&Number.isFinite(e.z)){
     const fx=-Math.sin(me.yaw),fz=-Math.cos(me.yaw),rx=Math.cos(me.yaw),rz=-Math.sin(me.yaw)
     const tx=e.x-me.x,tz=e.z-me.z
     const deg=Math.atan2(tx*rx+tz*rz,tx*fx+tz*fz)*180/Math.PI
     const el=$('#dmgDir')
     if(el){el.style.transform=`rotate(${deg.toFixed(1)}deg)`;this.animate('dmgDir',.62)}
   }
   if(e.type==='shot'&&own){
     this.shots++
     if(e.hit){
       this.hits++
       $('#hitmark')?.classList.toggle('crit',!!e.crit)
       this.animate('hitmark',e.crit?.28:.21)
     }
   }
   if(e.type==='callout'){
     const dm=this.state.mode==='dm'||this.state.rules==='dm'
     if(dm||e.team===me.team){
       if(!own)sound.calloutPing()
       this.feed.unshift({until:now+4000,html:`<div class="${own?'mine':''}"><strong>${e.name}</strong> <span>RADIO</span> ${e.text}</div>`})
       this.feed=this.feed.slice(0,4)
       this.dirty=true
     }
   }
   if(e.type==='kill'){
     this.feed.unshift({until:now+4300,html:`<div class="${own?'mine':''}"><strong>${killName(this.state,e.id)}</strong> <span>${e.crit?'<b class="hs">HS</b> ':''}${WEAPONS[e.weapon]?.name||'Grenade'}</span> ${killName(this.state,e.victim)}</div>`})
     this.feed=this.feed.slice(0,4)
     if(own&&e.victim!==this.id){
       this.killTimer=now+1450
       mark('killtext',icon('skull')+(e.crit?' Headshot · ':' Eliminated ')+killName(this.state,e.victim))
     }
   }
 }
 animate(id,t){
   const el=document.getElementById(id)
   for(const anim of el.getAnimations())anim.cancel()
   el.animate([{opacity:1},{opacity:.95,offset:.22},{opacity:0}],t*1000)
 }
 hud(){
   const s=this.state,p=this.view,now=performance.now(),t=s.mode==='training',dm=s.mode==='dm'||s.rules==='dm',round=['ranked','unranked'].includes(s.mode)||s.rules==='tactical'
   const won=s.winner===(dm?p.id:p.team),team=p.team,noPlay=!this.playable()
   const friends=s.players.filter(q=>q.team===team),enemies=s.players.filter(q=>q.team!==team)
   const bar=(team)=>team.map(u=>`<span class="${u.hp?'':'dead'}">${portrait(u.hero)}</span>`).join('')
   const clock=t?'∞':time(s.left),a=dm||t?p.kills:s.score[team],b=t?this.shots?Math.round(this.hits/this.shots*100)+'%':'—':dm?Math.max(...s.players.filter(q=>q.id!==this.id).map(q=>q.kills)):s.score[1-team]
   const caption=t?'Training · Hits / accuracy':round?(s.ot?'Overtime '+s.ot+' · Win two in a row':'Round '+s.round+' / '+(s.goal===14?27:28))+' · '+(s.attack===team?'Attack':'Defense'):modes[s.mode][0]+' · First to '+s.goal
   mark('matchbar',`<div class="row">${!t&&!dm?bar(friends):''}<b class="ally">${t?this.hits:a}</b><strong class="${s.bomb?'accent':''}">${clock}</strong><b class="${t?'ally':'enemy'}">${b}</b>${!t&&!dm?bar(enemies):''}</div><div class="mono">${caption}</div>`)
   const brief=s.phase==='round'?`<h2>Round ${won?'won':'lost'}</h2>${s.reason}`:s.phase==='buy'?`<h3>${round?goals(s,p):'Prepare for launch'}</h3>${key('loadout')} Loadout · ${Math.ceil(s.left)}s`:!p.hp?`<h3>Eliminated</h3>${round?'Awaiting next round':'Respawning in '+Math.ceil(p.respawn)}`:s.bomb?`<b class="accent">Nuke active</b> · ${goals(s,p)}`:''
   const watch=this.spectating()
   mark('brief',watch?`<h3>Spectating · ${watch.name}</h3>${key('fire')} Next teammate`:brief)
   let action=''
   if(round&&p.hp&&s.phase==='live'&&(team===s.attack)!==!!s.bomb){
     const target=s.bomb||MAPS[s.map].sites[1-s.attack]
     if(Math.hypot(target.x-p.x,target.z-p.z)<=3.5)action=`Hold ${key('use')} · ${goals(s,p)}<div class="meter"><i style="width:${p.progress*100}%"></i></div>`
   }
   if(p.reload>0)action='Reloading · '+p.reload.toFixed(1)
   mark('interact',action)
   mark('health',`${portrait(p.hero)}<div class="suit"><div class="row"><b class="${p.hp<35?'enemy':''}">${icon('plus')} ${p.hp}</b><span class="mono">${HEROES[p.hero].name}</span></div>
     <div class="meter"><i style="width:${p.hp}%"></i></div>
     <div class="row fuel">${icon('rocket')}<div class="meter"><i style="width:${Math.round(p.jet)}%"></i></div>${Math.ceil(p.jet)}</div></div>`)
   mark('utility',[['dash','wind'],['heal','syringe'],['grenade','bomb'],['flash','sun']].map(([k,i])=>`<div class="ability ${(k==='dash'?!p.dash:p[k])?'':'used'}">${k==='dash'&&p.dash?Math.ceil(p.dash)+'s':icon(i)}${key(k)}</div>`).join(''))
   let gun=WEAPONS[p.loadout[p.slot]]
   const pendingAmmo=p.slot===2?0:this.localShots.filter(x=>x.slot===p.slot).length
   const shownAmmo=p.slot===2?'∞':Math.max(0,p.ammo-pendingAmmo)
   mark('equipment',`<div class="row slotsHUD">${p.loadout.map((w,i)=>`<span class="${i===p.slot?'equipped':''}">${key(['primary','secondary','melee'][i])} ${WEAPONS[w].name}</span>`).join('')}</div>
     <div class="row ammo"><img alt="" src="gear/${p.loadout[p.slot]}.webp"><b>${shownAmmo}</b>${p.slot===2?'':' / '+gun.mag}</div>`)
   mark('where',MAPS[s.map].name)
   mark('controls',watch?'':t||this.startTime&&now-this.startTime<14000?`${this.drill?'':key('jump')+' Jetpack　'}${canEquip(s)?key('loadout')+' Loadout　':''}${t?key('drills')+' Aim drills　':''}<kbd>Esc</kbd> Menu`:'')
   const hero=HEROES[p.hero]
   mark('subtitle',this.captured&&now-this.startTime<4200&&p.hp&&s.phase!=='end'?`<b>${hero.name}</b>　<span lang="${hero.lang}">${hero.line}</span>${hero.lang==='en-US'?'':'<br><small>'+hero.translation+'</small>'}`:'')
   this.feed=this.feed.filter(q=>q.until>now);mark('feed',this.feed.map(q=>q.html).join(''))
   if(now>this.killTimer)mark('killtext','')
   $('#aim').hidden=!p.hp||noPlay
   mark('tab',this.keys.board&&!noPlay?board(s,p):'')
   if(noPlay&&!this.failed){
     const el=$('#results')
     if(el.dataset.phase!==s.phase||!$('#remaining')){
       el.dataset.phase=s.phase
       el.innerHTML=s.phase==='vote'?`<div class="center"><div class="over">Overtime ${s.ot} · ${s.score.join(' – ')}</div><h2>Call a draw?</h2>
        <p>Every human pilot must agree. Otherwise, play continues until one team wins two consecutive overtime rounds.</p>
        <div id="remaining" class="mono"></div><div class="row">${btn('vote/yes','Call a draw')}${btn('vote/no','Keep playing')}</div></div>`:
        `<div class="center result"><h2>${s.winner===null?'Draw':won?'Victory':'Defeat'}</h2>
        <p>${s.reason} · ${dm?p.kills+' eliminations':s.score[team]+' – '+s.score[1-team]}${s.mode==='ranked'?' · '+(s.winner===null?'±0':won?'+20':'−20')+' RP':''}</p>${board(s,p)}<div id="remaining" class="mono"></div></div>`
     }
     $('#remaining').textContent=s.phase==='vote'?s.votes+' of '+s.players.filter(p=>!p.bot).length+' agree  /  '+Math.ceil(s.left)+'s'+(this.ballot?'  ·  Vote saved':''):'Returning to lobby · '+Math.ceil(s.left)+'s'
   }
 }
 minimap(){
   const c=$('#miniMap').getContext('2d'),m=MAPS[this.state.map],p=this.spectating()||this.view,s=this.state
   const dm=s.mode==='dm'||s.rules==='dm',round=['ranked','unranked'].includes(s.mode)||s.rules==='tactical'
   c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,260,260)
   c.translate(130,130);c.scale(125/m.size,125/m.size)
   c.fillStyle='#71859c91'
   for(const b of m.boxes)c.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d)
   if(round){
     let dest=s.bomb||m.sites[1-s.attack]
     c.fillStyle='#ffb853bd';c.beginPath();c.arc(dest.x,dest.z,3.5,0,7);c.fill()
   }
   for(const u of s.players){
     if(!u.hp||u.id===p.id||s.mode!=='training'&&(dm||u.team!==p.team))continue
     c.fillStyle=u.team===p.team?'#44ebfc':'#ff6637';c.beginPath();c.arc(u.x,u.z,.98,0,7);c.fill()
   }
   c.translate(p.x,p.z);c.rotate(-p.yaw);c.fillStyle='white'
   c.beginPath();c.moveTo(0,-2.25);c.lineTo(-1.6,1.4);c.lineTo(0,.75);c.lineTo(1.6,1.4);c.fill()
 }
 rendered(){
   const end=performance.now()
   if(this.inputTime!=null){
     pushStat(this.delays,Math.max(0,end-this.inputTime))
     this.inputTime=null
   }
   if(this.spawnTime!=null){
     pushStat(this.metrics.spawn,Math.max(0,end-this.spawnTime))
     this.spawnTime=null
   }
   if(!this.statTime||end-this.statTime>240){
     this.statTime=end
     const fmt=v=>v==null?'—':v.toFixed(1)+' ms'
     const latency=fmt(median(this.delays))
     const spawnMs=fmt(median(this.metrics.spawn))
     const procMs=fmt(median(this.metrics.server))
     const confirmMs=fmt(median(this.metrics.hitConfirm))
     mark('fps',config.stats?`${this.fps} FPS · Ping ${this.ping} ms · Server ${this.state.hz} Hz<br>Spawn ${spawnMs} · Server proc ${procMs}<br>Hit confirm ${confirmMs} · Input → render ${latency}<br>Snapshot gaps ${this.gaps}`:'')
   }
   this.frame=requestAnimationFrame(n=>this.draw(n))
 }
 draw(now){
   if(this.disposed)return
   const elapsed=clamp((now-this.prevTime)/1000,0,.5)
   const dt=Math.min(elapsed,.085)
   this.prevTime=now
   this.frames++
   if(now-this.lastFrame>=1000){this.fps=Math.round(this.frames*1000/(now-this.lastFrame));this.frames=0;this.lastFrame=now}
   const p=this.view,s=this.state
   if(this.dirty){this.dirty=false;this.hud()}
   if(this.drill){
     const d=this.drill,weapon=this.practiceWeapon()
     if(this.captured&&!d.done){
       d.advance(elapsed,!!this.keys.fire,weapon,this.practiceShot)
       if(d.done){sound.chime(true);this.panel('summary')}
     }
     if(!this.lastStat||now-this.lastStat>65){
       $('#scoreDrill').innerHTML=d.status()
       $('#readyDrill').textContent=d.clock<0?'Ready · '+Math.ceil(-d.clock):d.id===2?'Follow the light':''
       this.lastStat=now
     }
     const pilot={...p,x:0,y:0,z:-32,vy:0,pitch:d.pitch,yaw:d.yaw,grounded:true,sneak:false,
       slot:p.slot===2?0:p.slot,reload:0,ads:!!this.keys.ads}
     $('#scope').hidden=!(pilot.ads&&WEAPONS[weapon].type==='sniper')
     this.world.render({...s,drill:d,players:[pilot],grenades:[]},pilot,config,dt)
     this.rendered()
     return
   }
   if(this.commsUntil&&now>this.commsUntil){this.commsUntil=0;mark('comms','')}
   p.ads=!!(this.captured&&s.phase==='live'&&p.hp&&this.keys.ads&&p.slot!==2&&!p.reload)
   this.bloom=Math.max(0,this.bloom*Math.exp(-dt*11))
   if(this.captured&&s.phase==='live'&&p.hp){
     const input=this.intent()
     if(input.fire)this.localFire(now,true)
     const moveSpread=(input.f||input.r)?(input.run?.22:input.sneak?.02:.10):0
     const ret=$('#aim .reticle')
     if(ret)ret.style.transform=`translate(-50%,-50%) scale(${(1+Math.max(this.bloom,p.ads?0:moveSpread)*(p.ads?.35:1)).toFixed(3)})`
     input.dash=this.predictDash;this.predictDash=false
     if(input.dash||input.jump&&p.jet>0&&now-this.lastMove>150){sound.thrust();this.lastMove=now}
     else if((input.f||input.r)&&!input.sneak&&p.grounded&&now-this.lastMove>(input.run?240:360)){sound.foot();this.lastMove=now}
     if(this.adjust){
       const f=1-Math.exp(-dt*17)
       for(const k of ['x','y','z']){p[k]+=this.adjust[k]*f;this.adjust[k]*=1-f}
     }
     move(p,input,MAPS[s.map],dt)
     if(this.tutorial){
       const t=this.tutorial
       if(t.step===0&&(input.f||input.r)){t.moveTime+=dt;if(t.moveTime>=.55){t.step=1;sound.tick();this.renderTutorial()}}
       else if(t.step===1&&(input.dash||p.dash>0)){t.step=2;sound.tick();this.renderTutorial()}
       else if(t.step===2&&input.jump&&!p.grounded){t.step=3;sound.tick();this.renderTutorial()}
       else if(t.step===3&&t.shots>=2){t.step=4;sound.tick();this.renderTutorial()}
       else if(t.step===4&&t.reloaded){t.step=5;sound.tick();this.renderTutorial()}
       else if(t.step===5&&t.gadget){t.step=6;t.doneAt=now;sound.chime(true);localStorage.sfTutorialDone='1';this.renderTutorial()}
       else if(t.step===6&&now-t.doneAt>5000)this.skipTutorial()
     }
   }
   const players=this.timeline.sample(now,p)
   this.timelinePlayers=players
   for(let i=this.localGrenades.length-1;i>=0;i--){
     const g=this.localGrenades[i]
     stepGrenade(g,MAPS[s.map],dt)
     g.time-=dt
     if(g.time<=0||now-g.at>2200)this.localGrenades.splice(i,1)
   }
   const grenades=[...(s.grenades||[]),...this.localGrenades]
   const watch=this.spectating()
   const camera=watch?players.find(q=>q.id===watch.id):p
   $('#scope').hidden=!(camera.ads&&WEAPONS[camera.loadout[camera.slot]].type==='sniper'&&camera.hp)
   this.world.render({...s,players,grenades},camera,config,dt);this.minimap()
   this.rendered()
 }
 dispose(){
   this.disposed=true;this.events.abort();this.release();$('#hud').classList.remove('timed')
   cancelAnimationFrame(this.frame);clearInterval(this.timer)
   if(window.__starfallMetrics===this.metrics)window.__starfallMetrics=null
   this.world?.dispose();$('#hud').innerHTML='';$('#results').innerHTML=''
 }
}
