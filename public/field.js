import * as T from '/vendor/three.module.js'
import {canvasTexture} from './station.js'
import {random} from './cosmos.js'
const V=T.Vector3,pi=Math.PI,clamp=T.MathUtils.clamp
function plumeMap(rnd){
 return canvasTexture(192,192,(c,w,h)=>{
   for(let n=0;n<650;n++){
     const a=rnd()*2*pi,r=Math.pow(rnd(),.64)*65,x=96+Math.sin(a)*r,y=96+Math.cos(a)*r
     const size=4+rnd()**2*27,v=135+Math.round(rnd()*120)
     const g=c.createRadialGradient(x,y,1,x,y,size)
     g.addColorStop(0,'rgba('+[v,v,v,(1-r/80)*.21].join(',')+')')
     g.addColorStop(1,'rgba(255,255,255,0)')
     c.fillStyle=g;c.fillRect(x-size,y-size,size*2,size*2)
   }
 })
}
function scarMap(rnd){
 return canvasTexture(128,128,c=>{
   const g=c.createRadialGradient(64,64,2,64,64,60)
   g.addColorStop(0,'#050609');g.addColorStop(.25,'#171312')
   g.addColorStop(.34,'#73645b');g.addColorStop(.49,'#282322a8');g.addColorStop(1,'#17151200')
   c.fillStyle=g;c.fillRect(0,0,128,128)
   for(let n=0;n<85;n++){
     c.save();c.translate(64,64);c.rotate(rnd()*pi*2)
     c.fillStyle=n%3?'#110c09af':'#e2d6bc90';c.fillRect(rnd()*24,0,rnd()**3*40,1+rnd()*3);c.restore()
   }
 })
}
const steel=0x38414d
export class Field {
 constructor(scene,hands,map,id,low,glow){
   this.scene=scene;this.map=map;this.low=low;this.time=0
   this.dust=[];this.puffs=[];this.tracks=[];this.vents=[]
   this.turn=0;this.roll=0;this.jolt=0;this.boost=0
   const rnd=random(1193+id*234)
   this.smoke=plumeMap(rnd)
   this.muzzle=new T.PointLight(0xff9b54,0,2.65,1.82)
   hands.add(this.muzzle)
   this.muzzle.position.set(.11,.043,-.92)
   this.flare=new T.PointLight(0xffa349,0,11,1.55)
   scene.add(this.flare)
   const make=(geometry,material,count)=>{
     const m=new T.InstancedMesh(geometry,material,count)
     m.frustumCulled=false;m.count=0;scene.add(m);return m
   }
   this.scars=make(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
     map:scarMap(rnd),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
   }),100)
   this.cases=make(new T.CylinderGeometry(.014,.016,.064,8),new T.MeshStandardMaterial({color:0xbf8443,roughness:.33,metalness:.77}),32)
   this.casings=[]
   this.temp=new T.Object3D()
   this.glow=glow
   if(low||id===3)return
   const S=map.size
   // Scatter small chips around structural joints. None affect movement.
   const scraps=make(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({metalness:.36,roughness:.79,flatShading:true}),900)
   scraps.receiveShadow=true
   const o=this.temp
   for(const b of map.boxes){
     for(let i=0;i<14;i++){
       const s=rnd()>.5?1:-1,dim=.035+rnd()**3*.15
       o.position.set(b.x+(rnd()-.5)*(b.w+1),.008,b.z+s*(b.d*.5+.13+rnd()**3*1.46))
       o.scale.set(dim,dim*.28,dim*.56);o.rotation.set(rnd()*.24,rnd()*pi,.13);o.updateMatrix()
       scraps.setMatrixAt(scraps.count,o.matrix)
       scraps.setColorAt(scraps.count++,new T.Color([steel,0x7b716b,0x272828,0x665646][i%4]))
     }
   }
   // Animated exhaust vents and light scattered through distant dust.
   for(let n=0;n<5;n++){
     const center=new V((n%3-1)*S*.72+(rnd()-.5)*9,3+rnd()*8,(S+7)*(n%2?-1:1))
     const steam=(id===0||id===4||n===4)
     for(let k=0;k<6;k++){
       const m=new T.Sprite(new T.SpriteMaterial({map:this.smoke,color:steam?0xcbd6df:0x4d3d34,depthWrite:false,transparent:true}))
       scene.add(m)
       this.vents.push({m,center,angle:rnd()*pi,age:k/6,speed:.049+rnd()*.022})
     }
     if(!steam){
       const m=new T.Sprite(new T.SpriteMaterial({map:glow,color:0xff6330,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
       m.position.copy(center);m.scale.set(15,11,1);scene.add(m)
       this.tracks.push(m)
     }
   }
   const points=new Float32Array(520*3)
   for(let i=0;i<points.length;i+=3){
     points[i]=(rnd()-.5)*S*2;points[i+1]=rnd()*15;points[i+2]=(rnd()-.5)*S*2
   }
   const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(points,3))
   this.drift=new T.Points(g,new T.PointsMaterial({map:glow,opacity:.49,color:id===5||id===1?0xffba68:0xbcddff,
     blending:T.AdditiveBlending,size:.093,depthWrite:false,transparent:true}))
   scene.add(this.drift)
 }
 mark(point,blast){
   const n=new V()
   if(point.y<.026)n.y=1
   else{
     for(const b of this.map.boxes){
       const x=point.x-b.x,z=point.z-b.z
       if(Math.abs(x)>b.w/2+.02||Math.abs(z)>b.d/2+.02||point.y>b.h+.02)continue
       if(Math.abs(point.y-b.h)<.02)n.y=1
       else if(Math.abs(Math.abs(x)-b.w/2)<.02)n.x=Math.sign(x)
       else if(Math.abs(Math.abs(z)-b.d/2)<.02)n.z=Math.sign(z)
       if(n.lengthSq())break
     }
   }
   if(!n.lengthSq())return
   const o=this.temp
   o.position.copy(point).addScaledVector(n,.011)
   o.quaternion.setFromUnitVectors(new V(0,0,1),n);o.rotateZ(Math.random()*6.28)
   o.scale.setScalar(blast?2.8:.12+Math.random()*.11);o.updateMatrix()
   this.scars.setMatrixAt(this.turn++%100,o.matrix)
   this.scars.count=Math.min(100,this.turn)
   this.scars.instanceMatrix.needsUpdate=true
 }
 puff(at,scale,life,color,wind){
   if(this.low)return
   let p=this.puffs.find(p=>!p.m.visible)
   if(!p){
     if(this.puffs.length>=22)return
     p={m:new T.Sprite(new T.SpriteMaterial({map:this.smoke,transparent:true,depthWrite:false}))}
     this.scene.add(p.m);this.puffs.push(p)
   }
   p.m.visible=true;p.m.position.copy(at)
   p.m.material.color.setHex(color);p.m.material.rotation=Math.random()*6.28
   Object.assign(p,{age:0,life,scale,wind})
 }
 event(e,me,camera){
   if(e.type==='shot'&&!e.impactOnly&&e.weapon<8&&e.id===me.id){
     this.muzzle.intensity=1.75
     const mass=[.85,1.22,1.5,.52,.83,1.8,.73,1.13][e.weapon]
     this.roll=(Math.random()-.5)*mass*.018;this.jolt=mass*.008
     if(!this.low){
       const at=new V(.205,-.109,-.5).applyQuaternion(camera.quaternion).add(camera.position)
       const v=new V(1.3+Math.random()*1.45,1+Math.random(),.55).applyQuaternion(camera.quaternion)
       if(this.casings.length===32)this.casings.shift()
       this.casings.push({at,v,age:0,roll:Math.random()*5})
     }
   }
   if(!Number.isFinite(e.x)||e.skipMark||e.noTracer)return
   const at=new V(e.x,e.y,e.z),d=at.distanceTo(camera.position)
   if(e.type==='shot'&&!e.hit&&d<45){
     this.mark(at,false)
     this.puff(at,.47,.49,0xafa694,new V(.21,.46,-.12))
   }
   if(e.type==='grenade'){
     if(at.y<.4)this.mark(at.clone().setY(0),true)
     this.flare.position.copy(at);this.flare.position.y+=.9;this.flare.intensity=65
     this.boost=Math.max(this.boost,Math.max(0,(20-d)/20))
     for(let i=0;i<7;i++)this.puff(at,2.4+Math.random()*2.7,1.9+Math.random(),i===0?0xffc88c:0x615855,new V(Math.random()*2-1,.86+Math.random()*1.64,Math.random()*2-1))
   }
 }
 update(dt,camera,bob){
   this.time+=dt
   const t=this.time
   this.muzzle.intensity*=Math.exp(-dt*26)
   this.flare.intensity*=Math.exp(-dt*8)
   if(bob){
     camera.rotateX(this.jolt+.013*this.boost*Math.cos(t*77))
     camera.rotateZ(this.roll+.019*this.boost*Math.sin(t*59))
   }
   this.jolt*=Math.exp(-dt*26);this.roll*=Math.exp(-dt*18);this.boost*=Math.exp(-dt*5)
   for(const v of this.vents){
     v.age=(v.age+dt*v.speed)%1
     const a=v.age
     v.m.position.copy(v.center)
     v.m.position.x+=a*13+Math.sin(v.angle+a*6)*1.22
     v.m.position.y+=a*30
     v.m.scale.setScalar(7+a*29)
     v.m.material.rotation=v.angle+a*1.5
     v.m.material.opacity=.51*Math.pow(1-a,.62)*Math.min(a*8,1)
   }
   if(this.drift){
     this.drift.position.set(Math.sin(t*.38)*4,Math.cos(t*.6)*1.5,Math.cos(t*.32)*4)
     for(const m of this.tracks)m.material.opacity=.52+Math.sin(t*16)*.075+Math.sin(t*37)*.067
   }
   for(const p of this.puffs)if(p.m.visible){
     p.age+=dt
     const a=p.age/p.life
     p.m.position.addScaledVector(p.wind,dt)
     p.m.scale.setScalar(p.scale*(.23+Math.min(1,a*1.68)))
     p.m.material.opacity=Math.max(0,(1-a)*.62)
     p.m.material.rotation+=dt*.74
     if(a>=1)p.m.visible=false
   }
   const o=this.temp
   this.cases.count=0
   for(const c of this.casings){
     if((c.age+=dt)>2)continue
     c.v.y-=dt*13;c.at.addScaledVector(c.v,dt)
     if(c.at.y<.025){c.at.y=.025;c.v.y*=-.32;c.v.x*=.63;c.v.z*=.63}
     o.position.copy(c.at)
     o.rotation.set(c.at.y>.035?c.age*23:c.roll,c.roll+c.age*1.1,c.at.y>.035?c.age*16:pi/2)
     o.scale.setScalar(1);o.updateMatrix()
     this.cases.setMatrixAt(this.cases.count++,o.matrix)
   }
   if(this.cases.count)this.cases.instanceMatrix.needsUpdate=true
 }
}
