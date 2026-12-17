// Game rendering owns no simulation. Everything here interpolates visuals from
// snapshots, so server-side movement and hit tests remain the source of truth.
import * as T from '/vendor/three.module.js';
import {MAPS,WEAPONS,eye,rayBox} from '/shared.js';
import {createViewModel,createAstronaut} from './models.js';
import {cosmos} from './cosmos.js';
import {station,lighting,canvasTexture} from './station.js';
import {Field} from './field.js';

const V=T.Vector3, PI=Math.PI;
const vec=p=>new V(p.x,p.y||0,p.z);
const clamp=T.MathUtils.clamp;
const friendlyColor='#64f4fa', enemyColor='#ff6448', targetColor='#ffb346';
const quad=(geometry,material)=>new T.Mesh(geometry,material);
function bloomTexture(){
  return canvasTexture(96,96,c=>{
    const grad=c.createRadialGradient(48,48,0,48,48,48);
    grad.addColorStop(0,'#fff');grad.addColorStop(.19,'#ffffffc0');
    grad.addColorStop(.50,'#ffffff54');grad.addColorStop(1,'#ffffff00');
    c.fillStyle=grad;c.fillRect(0,0,96,96);
  });
}

function marker(text,color,goal=false){
  const map=canvasTexture(384,96,(c,w,h)=>{
    c.textAlign='center';c.textBaseline='middle';
    c.font=(goal?'bold 44px':'bold 38px')+' Arial, sans-serif';
    const half=Math.min(186,c.measureText(text).width/2+19);
    c.beginPath();c.moveTo(192-half+9,4);c.lineTo(192+half,4);
    c.lineTo(192+half-9,62);c.lineTo(192-half,62);c.closePath();
    c.fillStyle=goal?color:'#061326df';c.fill();
    c.fillStyle=goal?'#0e1222':color;
    c.fillText(text,192,35,332);
    c.fillStyle=color;
    c.beginPath();c.moveTo(172,70);c.lineTo(212,70);c.lineTo(192,90);c.closePath();c.fill();
  });
  const sprite=new T.Sprite(new T.SpriteMaterial({
    map,toneMapped:false,depthWrite:false,depthTest:!goal,fog:false
  }));
  sprite.renderOrder=goal?5:3;
  sprite.center.set(.5,0);
  return sprite;
}

function disposeTree(parent) {
  const done=new Set();
  function release(obj){
    if(!obj||done.has(obj))return;
    done.add(obj);obj.dispose?.();
  }
  parent.traverse(obj=>{
    if(obj.shadow)release(obj.shadow);
    if(obj.isInstancedMesh)release(obj);
    // THREE.Sprite shares its geometry across instances.
    if(!obj.isSprite)release(obj.geometry);
    for(const mat of (Array.isArray(obj.material)?obj.material:[obj.material])) {
      release(mat?.map);release(mat?.normalMap);release(mat?.roughnessMap);
      release(mat?.metalnessMap);release(mat?.bumpMap);release(mat);
    }
  });
  parent.removeFromParent();
}

// Visual cue for the objective and its exact interaction area.
function beacon(scene,glow) {
  const group=new T.Group();
  scene.add(group);
  const line=new T.MeshBasicMaterial({toneMapped:false,transparent:true,opacity:.9,depthWrite:false});
  const area=quad(new T.RingGeometry(3.41,3.50,96),line);
  area.rotation.x=-PI/2;area.position.y=.024;group.add(area);
  const tickGeo=new T.RingGeometry(3.2,3.29,10,1,0,.30);
  const ticks=new T.InstancedMesh(tickGeo,line,16);
  ticks.position.y=.023;group.add(ticks);
  for(let k=0;k<16;k++){
    ticks.setMatrixAt(k,new T.Matrix4().makeRotationFromEuler(new T.Euler(-PI/2,k*PI/8,0,'YXZ')));
  }
  const shield=quad(new T.CylinderGeometry(3.5,3.5,.16,64,1,true),
    new T.MeshBasicMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,opacity:.23}));
  shield.position.y=.08;group.add(shield);
  const labels={};
  for(const name of ['PLANT','DEFEND','DEFUSE','PROTECT']){
    const label=marker(name,name==='DEFEND'||name==='PROTECT'?friendlyColor:targetColor,true);
    group.add(label);labels[name]=label;
  }
  const core=new T.Group();group.add(core);
  const caseMat=new T.MeshStandardMaterial({color:0x404657,roughness:.32,metalness:.5});
  for(const h of [.10,.55]){
    const dome=quad(new T.CylinderGeometry(.27,.33,.13,8),caseMat);
    dome.position.y=h;core.add(dome);
  }
  const energy=new T.MeshBasicMaterial({color:0xff5039,toneMapped:false});
  const cell=quad(new T.CylinderGeometry(.20,.20,.39,14),energy);
  cell.position.y=.325;core.add(cell);
  const lamp=new T.Sprite(new T.SpriteMaterial({map:glow,color:0xff471d,blending:T.AdditiveBlending,depthWrite:false}));
  lamp.position.y=.40;core.add(lamp);
  for(let i=0;i<4;i++){
    const strut=quad(new T.BoxGeometry(.06,.48,.06),caseMat);
    strut.position.set(.236*Math.cos(i*PI/2),.31,.236*Math.sin(i*PI/2));core.add(strut);
  }
  return (state,me,camera,time)=>{
    group.visible=['ranked','unranked'].includes(state.mode)&&state.phase!=='end';
    if(!group.visible)return;
    const o=state.bomb || MAPS[state.map].sites[1-state.attack];
    const attack=me.team===state.attack;
    const text=state.bomb?(attack?'PROTECT':'DEFUSE'):(attack?'PLANT':'DEFEND');
    const color=attack===!!state.bomb?friendlyColor:targetColor;
    group.position.copy(vec(o));
    line.color.set(color);shield.material.color.set(color);
    line.opacity=.72+.21*Math.sin(time*3);
    ticks.rotation.y=time*.18;
    core.visible=!!state.bomb;
    lamp.scale.setScalar(1.9+.4*Math.sin(15*time));
    for(const name in labels)labels[name].visible=name===text;
    const label=labels[text],dist=camera.position.distanceTo(group.position);
    const scale=clamp(dist*.070/camera.zoom,.34,4);
    label.position.y=clamp(2.43+dist*.065,2.5,5.3);
    label.scale.set(4*scale,scale,1);
    label.material.opacity=clamp((dist-2)*.4,.25,.95);
  };
}

class Effects {
  constructor(scene,glow){
    this.time=0;
    this.events=new Map();
    this.lines=[];
    this.sprites=[];
    this.boxes=[];
    this.glow=glow;
    this.scene=scene;
    this.batch=new T.InstancedMesh(new T.BoxGeometry(1,1,1),
      new T.MeshBasicMaterial({blending:T.AdditiveBlending,depthWrite:false,transparent:true,toneMapped:false}),
      380);
    this.batch.count=0;this.batch.renderOrder=2;
    this.batch.frustumCulled=false;
    this.batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(this.batch);
    this.temp=new T.Object3D();this.tempColor=new T.Color();
  }
  pose(p){
    const e=this.events.get(p.id);
    return {
      firing:this.time-(e?.shot??-99),healing:this.time-(e?.heal??-99),reloading:p.reload>0
    };
  }
  event(e,players,me,camera) {
    const type=e.type;
    if(e.id!=null&&!e.impactOnly) {
      if(!this.events.has(e.id))this.events.set(e.id,{});
      this.events.get(e.id)[type]=this.time;
    }
    if(!['shot','flash','grenade','kill'].includes(type))return;
    const point=type==='kill'?players.find(p=>p.id===e.victim):e;
    if(!point||!Number.isFinite(point.x))return;
    const pos=vec(point);
    if(type==='kill')pos.y+=.94;
    const burst=type==='grenade'||type==='flash';
    const tint=type==='flash'?0x97edff:burst?0xff8a2b:(e.crit&&e.hit)?0xffdf59:(e.hit||type==='kill')?0xff5142:0xffbb55;
    if(type==='shot'){
      const p=e.id===me.id?me:players.find(p=>p.id===e.id);
      if(!p)return;
      if(WEAPONS[e.weapon]?.slot!==2&&!e.noTracer) {
        const start=e.id===me.id?
          new V(me.ads?.028:.19,me.ads?-.065:-.15,-.92).applyQuaternion(camera.quaternion).add(camera.position)
          :new V(.10,-.23,-.54).applyEuler(new T.Euler(p.pitch,p.yaw,0,'YXZ')).add(vec(p)).add(new V(0,eye(p),0));
        const color=new T.Color(p.team===me.team?0x98ebff:0xff9b62);
        if(Array.isArray(e.pellets)&&e.pellets.length){
          for(const pt of e.pellets)this.lines.push({start:start.clone(),end:vec(pt),color:color.clone(),t:0,life:.078,width:.011});
        }else{
          this.lines.push({start,end:pos,color,t:0,life:.078,width:.011});
        }
      }
    }
    if(type==='shot'&&pos.distanceTo(camera.position)>70)return;
    const size=burst?7:type==='kill'?1.3:.48;
    let sprite=this.sprites.find(item=>!item.visible);
    if(!sprite&&this.sprites.length<22){
      sprite=new T.Sprite(new T.SpriteMaterial({map:this.glow,transparent:true,toneMapped:false,
        depthWrite:false,blending:T.AdditiveBlending}));
      this.sprites.push(sprite);this.scene.add(sprite);
    }
    if(sprite){
      sprite.visible=true;sprite.position.copy(pos);
      if(type==='shot')sprite.position.lerp(camera.position,.004);
      sprite.material.color.set(tint);sprite.userData={t:0,life:burst?.45:.18,size};
    }
    for(let i=0;i<(burst?66:type==='kill'?22:5);i++){
      const v=new V(Math.random()-.5,Math.random()-.29,Math.random()-.5)
        .normalize().multiplyScalar((burst?13:4)*(.3+.9*Math.random()));
      this.lines.push({start:pos.clone(),v,color:new T.Color(i%4?tint:0xffffff),t:0,
        life:(burst?.6:.25)*(.50+.60*Math.random()),width:burst?.038:.027});
    }
    if(this.lines.length>380)this.lines.splice(0,this.lines.length-380);
  }
  update(dt,grenades) {
    this.time+=dt;
    for(let i=0;i<Math.max(this.boxes.length,grenades.length);i++){
      const p=grenades[i];
      let obj=this.boxes[i];
      if(!obj){
        obj=quad(new T.IcosahedronGeometry(.143,0),new T.MeshStandardMaterial({color:0x272d3d,metalness:.43}));
        const rim=quad(new T.TorusGeometry(.13,.032,5,10),new T.MeshBasicMaterial({toneMapped:false}));
        const flare=new T.Sprite(new T.SpriteMaterial({map:this.glow,blending:T.AdditiveBlending,depthWrite:false}));
        flare.scale.setScalar(.80);
        obj.add(rim,flare);this.scene.add(obj);this.boxes.push(obj);
      }
      obj.visible=!!p;
      if(!p)continue;
      obj.position.copy(vec(p));
      obj.rotation.set(this.time*12,this.time*4,0);
      for(const part of obj.children)part.material.color.setHex(p.type==='flash'?0xaffeef:0xff9039);
    }
    for(const sprite of this.sprites) {
      if(!sprite.visible)continue;
      const d=sprite.userData, k=d.t/d.life;
      if(k>1){sprite.visible=false;continue}
      sprite.material.opacity=1-k;
      sprite.scale.setScalar(d.size*(.70+.92*k));
      d.t+=dt;
    }
    const batch=this.batch;
    let live=0;
    for(let i=0;i<this.lines.length;i++) {
      const ray=this.lines[i];
      if(ray.t>=ray.life)continue;
      const k=1-ray.t/ray.life;
      const o=this.temp;
      if(ray.v) {
        ray.v.y-=dt*8;
        ray.start.addScaledVector(ray.v,dt);
        o.position.copy(ray.start);o.lookAt(o.position.clone().add(ray.v));
        o.scale.set(ray.width*k,ray.width*k,.035+ray.v.length()*.025*k);
      } else {
        o.position.lerpVectors(ray.start,ray.end,.5);
        o.lookAt(ray.end);o.scale.set(ray.width,ray.width,ray.start.distanceTo(ray.end));
      }
      o.updateMatrix();
      batch.setMatrixAt(live,o.matrix);
      batch.setColorAt(live,this.tempColor.copy(ray.color).multiplyScalar(k));
      ray.t+=dt;this.lines[live++]=ray;
    }
    this.lines.length=live;batch.count=live;
    if(live){batch.instanceMatrix.needsUpdate=true;batch.instanceColor.needsUpdate=true}
  }
}

export class World {
  constructor(canvas) {
    this.canvas=canvas;
    const r=this.renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
    r.toneMapping=T.ACESFilmicToneMapping;
    r.toneMappingExposure=1.10;
    r.shadowMap.type=T.PCFSoftShadowMap;
    r.autoClear=false;
    this.camera=new T.PerspectiveCamera(80,1,.048,550);
    this.handCamera=new T.PerspectiveCamera(60,1,.012,6);
    this.actors=new Map();
    this.frustum=new T.Frustum();
    this.bounds=new T.Sphere(new V(),1.34);
    this.projection=new T.Matrix4();
    this.aim=0;
  }

  build(mapId,low){
    this.reset();
    this.mapId=mapId;
    this.map=MAPS[mapId];
    this.scene=new T.Scene();
    this.hands=new T.Scene();
    this.sky=cosmos(this.renderer,this.scene,mapId,low);
    station(this.scene,this.map,mapId);
    this.sun=lighting(this.scene,mapId);
    this.hands.environment=this.scene.environment;
    this.handKey=lighting(this.hands,mapId,true);
    this.sunDir=this.sun.position.clone().normalize();
    this.inverseCamera=new T.Quaternion();
    this.view=createViewModel();
    this.hands.add(this.view);
    this.glow=bloomTexture();
    this.objective=beacon(this.scene,this.glow);
    this.fx=new Effects(this.scene,this.glow);
    this.field=new Field(this.scene,this.hands,this.map,mapId,low,this.glow);
    this.lastGround=true;this.sink=0;this.oldSpeed=0;this.tilt=0;
  }

  event(e) {
    if(this.last&&this.me){
      this.fx.event(e,this.last.players,this.me,this.camera);
      this.field.event(e,this.me,this.camera);
    }
  }

  removeActor(id,a){
    a.model.dispose();disposeTree(a.label);
    a.shadow.removeFromParent();a.shadow.material.dispose();a.shadow.geometry.dispose();
    this.actors.delete(id);
  }

  practice(drill){
    if(!drill){if(this.range)this.range.visible=false;return}
    if(!this.range){
      const root=this.range=new T.Group()
      this.scene.add(root)
      const pattern=canvasTexture(1536,768,(g,w,h)=>{
        g.fillStyle='#0b1c29';g.fillRect(0,0,w,h)
        for(let x=0;x<w;x+=32)for(let y=0;y<h;y+=32){
          g.strokeStyle='#779db324';g.strokeRect(x+.5,y+.5,32,32)
          if(x%128===0&&y%128===0){g.fillStyle='#9ed5eb';g.fillRect(x-2,y-2,4,4)}
        }
        g.strokeStyle='#73fbea';g.lineWidth=5;g.strokeRect(8,8,w-16,h-16)
        g.font='700 21px monospace';g.fillStyle='#b5ece8'
        g.fillText('LUNA   /   TARGET ARRAY      12 M',42,51)
        g.fillStyle='#ff955b';g.fillText('TRAINING',w-156,51)
      })
      const board=quad(new T.PlaneGeometry(16.4,8.2),new T.MeshBasicMaterial({map:pattern,transparent:true,opacity:.9,toneMapped:false}))
      board.position.set(0,4.15,-19.72);board.rotation.y=PI;root.add(board)
      this.dots=Array.from({length:3},()=>{
        const m=quad(new T.SphereGeometry(1,28,18),new T.MeshStandardMaterial({color:0xff5c27,emissive:0xb33100,roughness:.32}))
        const ring=quad(new T.RingGeometry(1.08,1.15,44),new T.MeshBasicMaterial({color:0xe4fbff,side:T.DoubleSide,toneMapped:false}))
        m.add(ring);root.add(m);return m
      })
    }
    this.range.visible=true
    this.dots.forEach((m,i)=>{
      const p=drill.targets[i]
      m.visible=!!p&&drill.clock>=0
      if(!p)return
      m.position.set(p.x,p.y,p.z)
      m.scale.set(p.r,p.r,p.r*.4)
      m.material.color.setHex(drill.on?0x7bffed:0xff5929)
      m.material.emissive.setHex(drill.on?0x28bf98:0xba3710)
    })
  }

  people(state,me,dt) {
    const cam=this.camera;
    cam.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    for(const [id,a] of this.actors){
      if(!state.players.some(p=>p.id===id))this.removeActor(id,a);
      else a.model.visible=a.label.visible=a.shadow.visible=false;
    }
    for(const p of state.players){
      if(p.id===me.id||p.hp<=0||!Number.isFinite(p.x))continue;
      this.bounds.center.set(p.x,p.y+.9,p.z);
      if(!this.frustum.intersectsSphere(this.bounds))continue;
      const ally=state.mode!=='dm'&&me.team===p.team;
      let a=this.actors.get(p.id);
      if(a&&(a.ally!==ally||a.hero!==p.hero)){this.removeActor(p.id,a);a=null}
      if(!a){
        const model=createAstronaut(p.hero,ally);
        const label=marker(p.name,ally?friendlyColor:enemyColor);
        const shadow=quad(new T.PlaneGeometry(1.47,1.1),
          new T.MeshBasicMaterial({map:this.glow,color:0x030712,transparent:true,depthWrite:false}));
        shadow.rotation.x=-PI/2;
        this.actors.set(p.id,a={model,label,shadow,ally,hero:p.hero});
        this.scene.add(model,label,shadow);
      }
      const {model,label,shadow}=a;
      const base=vec(p);
      model.visible=true;model.position.copy(base);model.rotation.y=p.yaw||0;
      model.update(p,dt,this.fx.pose(p));
      let ground=0;
      for(const b of this.map.boxes)if(b.h<=p.y+.05&&Math.abs(b.x-p.x)<b.w/2&&Math.abs(b.z-p.z)<b.d/2)ground=Math.max(ground,b.h);
      shadow.visible=true;
      shadow.position.set(p.x,ground+.013,p.z);
      shadow.material.opacity=.82/(1+Math.max(0,p.y-ground));
      const head=base.y+eye(p);
      const ray=new V(p.x,head,p.z).sub(cam.position);
      const d=ray.length();ray.normalize();
      label.visible=d>1.1&&(ally||d<27*cam.zoom)&&!this.map.boxes.some(b=>rayBox(cam.position,ray,b)<d-.13);
      if(label.visible){
        label.position.set(p.x,head+.32,p.z);
        const size=clamp(d*.058/cam.zoom,.12,1.92);
        label.scale.set(4*size,size,1);
        label.material.opacity=clamp((d-1)*.65,.14,.92);
      }
    }
  }

  render(state,me,settings={},dt=1/60){
    if(!me||!Number.isFinite(me.x))return;
    dt=clamp(dt,0,.1);
    const canvas=this.canvas,renderer=this.renderer;
    const width=canvas.clientWidth||window.innerWidth,height=canvas.clientHeight||window.innerHeight;
    const level=settings.quality||'medium';
    const maxPixels=level==='low'?900000:level==='high'?3600000:1900000;
    const desired=level==='low' ? .68 : level==='high' ? clamp(window.devicePixelRatio||1,1.18,1.45) : 1;
    const scale=Math.min(Math.sqrt(maxPixels/(width*height)),desired);
    const W=Math.round(width*scale),H=Math.round(height*scale);
    if(canvas.width!==W||canvas.height!==H)renderer.setSize(W,H,false);
    const shadows=settings.shadows!==false;
    renderer.shadowMap.enabled=shadows;
    if(this.mapId!==state.map)this.build(state.map,level==='low');
    this.sun.castShadow=shadows;
    this.last=state;this.me=me;
    const cam=this.camera;
    const zoom=WEAPONS[me.loadout?.[me.slot]]?.zoom||1;
    this.aim=T.MathUtils.damp(this.aim,me.ads&&me.hp>0?1:0,23,dt);
    const aspect=width/height;
    cam.fov=settings.fov||80;
    cam.zoom=1+(zoom-1)*this.aim;
    cam.aspect=aspect;cam.updateProjectionMatrix();
    this.handCamera.aspect=aspect;this.handCamera.updateProjectionMatrix();
    cam.position.set(me.x,(me.y||0)+(me.hp>0?eye(me):.47),me.z);
    cam.rotation.set(me.pitch||0,me.yaw||0,0,'YXZ');
    const motion=settings.bob!==false&&!state.drill&&me.hp>0;
    if(motion){
      if(!this.lastGround&&me.grounded)this.sink=Math.min(.13,Math.max(0,-this.oldSpeed*.008));
      const side=this.oldPos?((me.x-this.oldPos.x)*Math.cos(me.yaw)-(me.z-this.oldPos.z)*Math.sin(me.yaw))/Math.max(.01,dt):0;
      this.tilt=T.MathUtils.damp(this.tilt,clamp(-side*.0021,-.018,.018)*(1-this.aim),11,dt);
      cam.rotateZ(this.tilt);
      cam.position.y-=this.sink;
      this.sink*=Math.exp(-dt*11);
    }
    this.oldSpeed=me.vy||0;this.lastGround=me.grounded;this.oldPos={x:me.x,z:me.z};
    this.field.update(dt,cam,motion);
    // Rotate direct illumination into the camera space of the separate glove rig.
    const key=this.handKey;
    key.position.copy(this.sunDir).applyQuaternion(this.inverseCamera.copy(cam.quaternion).invert());
    const covered=shadows&&this.map.boxes.some(b=>rayBox(cam.position,this.sunDir,b)<Infinity);
    key.intensity=T.MathUtils.damp(key.intensity,covered?.35:2.6,14,dt);
    this.sky.stars.position.copy(cam.position);
    this.practice(state.drill);
    this.people(state,me,dt);
    this.objective(state,me,cam,this.fx.time);
    if(me.hp>0)this.view.update(me,dt,{...this.fx.pose(me),aim:this.aim,bob:settings.bob!==false});
    this.fx.update(dt,state.grenades||[]);
    renderer.clear();
    renderer.render(this.scene,cam);
    if(me.hp>0) {
      renderer.clearDepth();
      renderer.render(this.hands,this.handCamera);
    }
  }

  reset(){
    if(!this.scene)return;
    for(const [id,a] of this.actors)this.removeActor(id,a);
    this.view.dispose();this.sky.dispose();
    disposeTree(this.scene);disposeTree(this.hands);
    this.scene=this.hands=this.last=this.me=null;
    this.mapId=undefined;
    this.field=this.range=this.dots=null;
  }

  dispose(){
    this.reset();
    // The next match uses the same canvas. Clear upload flags left by sprites.
    const gl=this.renderer.getContext();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    this.renderer.resetState();
    this.renderer.dispose();
  }
}
