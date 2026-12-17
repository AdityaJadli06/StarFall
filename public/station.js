// Procedural deck plating, pressure doors and signage. Texture generation happens
// only on map entry. Repeated architectural pieces use instancing per surface.
import * as T from '/vendor/three.module.js';
import {random} from './cosmos.js';
import {plating} from './surfaces.js';
import {ridgeline} from './ridgeline.js';
const V=T.Vector3;
const pi=Math.PI;
const coatings=[
  // panel paint, feature panels, side lights, ground, distant haze
  [0xe5f0ff,0x5787a6,0x8bdeff,0xb2c0cf,0x62819c],
  [0xe4d6c6,0xd96a38,0xffb460,0xbdb5ac,0xac7759],
  [0xe2e5f5,0x8565a8,0xaeaeff,0xb2b4bb,0x81669a],
  [0xe5e3e2,0xda724c,0x96eaff,0xbdbec9,0x747e91],
  [0xbfcdd4,0x0b797d,0x5afee1,0x93aeb2,0x3e8fa6],
  [0xc7a891,0x993b20,0xffcd83,0xb89377,0xad6241],
  [0x8a8d9a,0x615286,0xffbe6c,0x767888,0x3c4161]
];

export function canvasTexture(w,h,draw) {
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  draw(canvas.getContext('2d'),w,h);
  const tex=new T.CanvasTexture(canvas);
  tex.colorSpace=T.SRGBColorSpace;
  tex.anisotropy=4;
  return tex;
}

function floorMarkings(map,id,rand) {
  // Paint lanes, stair markings and a contact occlusion pass in map coordinates.
  const S=map.size;
  return canvasTexture(2048,2048,(ctx,w,h)=>{
    const scale=w/(2*S);
    ctx.translate(w/2,h/2);
    ctx.scale(scale,scale);
    ctx.strokeStyle='#ecac45da';ctx.lineWidth=.115;
    for(let sign of [-1,1]){
      ctx.save();ctx.rotate(sign===1?0:pi);
      ctx.strokeRect(-S+1.08,-S+1.08,2*S-2.16,S-1.08);
      ctx.setLineDash([1.05,.54]);ctx.lineWidth=.052;
      ctx.beginPath();ctx.moveTo(-S+1.36,-S+1.36);ctx.lineTo(-S+1.36,0);ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle='#e8f3ffbd';
      ctx.font='900 1.42px Arial';ctx.textAlign='center';
      for(let x of [-S+4,S-4]){
        ctx.fillText(sign>0?'01':'02',x,-S+3.1);
        ctx.fillRect(x-1.2,-S+3.39,2.4,.085);
      }
      for(let x of [-S*.51,S*.51]) {
        ctx.fillStyle='#d1d6d88a';
        ctx.fillRect(x-.072,-S,.144,S);
        for(let k=2;k<S-2;k+=.5)ctx.fillRect(x-.38,-S+k,k%2===0?.26:.12,.06);
      }
      ctx.fillStyle='#d2d7daaa';
      for(let k=0;k<12;k++)ctx.fillRect(-S+1.25+k*.64,-.25,.41,.50);
      for(let x of [-1,1]){
        ctx.fillStyle='#d4d9de95';ctx.fillRect(x*2-.025,-S,.05,S);
        ctx.fillStyle='#e89f41af';ctx.fillRect(x*2.23-.075,-S,.15,S);
      }
      ctx.translate(0,-S+7);
      ctx.rotate(pi);
      ctx.font='900 1.1px Arial';
      ctx.fillStyle='#f5ece197';
      ctx.fillText(id===3?'TRAINING  /  LUNA':sign>0?'SOUTH    01':'NORTH    02',0,0,8.3);
      for(const x of [-1,1]){
        ctx.fillStyle='#f3a234b4';ctx.fillRect(x*5-.47,-.6,.94,.28);
      }
      ctx.restore();
    }
    if(id===3){
      for(const [z,range] of [[-5,'27 m'],[4,'36 m'],[16,'48 m']]){
        ctx.save();ctx.translate(0,z);ctx.rotate(pi);
        ctx.fillStyle='#a4e2df99';
        for(let k=-16;k<=16;k++)ctx.fillRect(k-.27,0,.54,.078);
        ctx.font='900 1.2px Arial';ctx.fillText(range,-1.4,1.45);
        ctx.restore();
      }
    }
    if(id!==3){
      // Wear follows traffic lanes and the prevailing dust colour of each moon.
      for(let i=0;i<150;i++){
        const x=(rand()*2-1)*S,z=(rand()*2-1)*S
        ctx.save();ctx.translate(x,z);ctx.rotate(rand()*pi)
        ctx.scale(.4+rand()*1.5,.31+rand()*.7)
        const r=rand()*3+.5,g=ctx.createRadialGradient(0,0,.1,0,0,r)
        g.addColorStop(0,id===5?'#7532159e':'#090f1893')
        g.addColorStop(.36,id===5?'#7c3e294d':'#17130b4d')
        g.addColorStop(1,'#22191700')
        ctx.fillStyle=g;ctx.fillRect(-r,-r,r*2,r*2)
        for(let k=0;k<16;k++){
          ctx.fillStyle=k%2?'#1d150e61':'#62635856'
          ctx.fillRect(rand()*2-.6,rand()*1.1-.43,.12+rand()*.75,.025+rand()*.05)
        }
        ctx.restore()
      }
    }
    for(const {x,z,w,d} of map.boxes) {
      ctx.save();ctx.translate(x,z);
      for(const a of [0,pi/2,pi,pi*1.5]){
        const [width,depth]=a%pi===0?[w,d]:[d,w];
        ctx.save();ctx.rotate(a);
        ctx.fillStyle='#ffd489bb';
        ctx.fillRect(width/2-.58,depth/2+.24,.84,.09);
        ctx.fillRect(width/2+.17,depth/2-.52,.09,.8);
        ctx.restore();
      }
      ctx.fillStyle='#0b0e12';
      ctx.shadowColor='#07101ad0';
      for(const blur of [.11,.5,1.5]) {
        ctx.shadowBlur=blur*scale;ctx.fillRect(-w/2,-d/2,w,d);
      }
      ctx.restore();
    }
    for(let j=0;j<1200;j++){
      ctx.fillStyle='#050b1114';
      ctx.fillRect((rand()*2-1)*S,(rand()*2-1)*S,.02+rand()*.12,.07+rand()*.4);
    }
  });
}

export function station(scene,map,id) {
  const rand=random(57+id);
  const [hull,accent,light,deck,fog]=coatings[id];
  const dark=0x263542, steel=0x5a6978, trim=0x909daa;
  const S=map.size;
  scene.fog=new T.FogExp2(fog,[.0072,.008,.0065,.0048,.011,.012,.009][id]);
  scene.userData.halfSize=S;
  const metal=new T.MeshStandardMaterial({metalness:.51,roughness:.46});
  const shell=new T.MeshStandardMaterial({metalness:.23,roughness:.7});
  const lit=new T.MeshBasicMaterial({toneMapped:false});
  const geo=new T.BoxGeometry(1,1,1);
  const tube=new T.CylinderGeometry(.5,.5,1,16);
  const duct=new T.CylinderGeometry(.5,.5,1,8,1,true);
  const dome=new T.SphereGeometry(.5,16,8,0,pi*2,0,pi*.5);
  const cap=new T.CylinderGeometry(.34,.5,1,16);
  const flat=new T.PlaneGeometry(1,1);
  const groups=[],matrix=new T.Matrix4(),quat=new T.Quaternion();
  function part(geometry,mat,x,y,z,w,h,d,color,yaw=0,roll=0,tilt=0){
    let group=groups.find(g=>g.geometry===geometry&&g.mat===mat);
    if(!group){group={geometry,mat,list:[]};groups.push(group)}
    quat.setFromEuler(new T.Euler(tilt,yaw,roll,'YXZ'));
    matrix.compose(new V(x,y,z),quat,new V(w,h,d));
    group.list.push({matrix:matrix.clone(),color:new T.Color(color)});
  }
  const box=(...args)=>part(geo,metal,...args);
  const lamp=(...args)=>part(geo,lit,...args);
  const pipe=(...args)=>part(tube,metal,...args);
  function finish(){
    for(const {geometry,mat,list} of groups){
      const inst=new T.InstancedMesh(geometry,mat,list.length);
      list.forEach(({matrix,color},i)=>{inst.setMatrixAt(i,matrix);inst.setColorAt(i,color)});
      inst.castShadow=mat===shell;
      inst.receiveShadow=mat!==lit;
      scene.add(inst);
    }
  }
  const deckMat=plating(3,0,'',Math.round(S/2));
  deckMat.color.setHex(deck);
  const floor=new T.Mesh(flat,deckMat);
  floor.scale.set(S*2,S*2,1);floor.rotation.x=-pi/2;
  floor.receiveShadow=true;scene.add(floor);
  const paint=new T.Mesh(flat,new T.MeshBasicMaterial({
    map:floorMarkings(map,id,rand),transparent:true,depthWrite:false,polygonOffset:true,
    polygonOffsetFactor:-1,polygonOffsetUnits:-1,toneMapped:false
  }));
  paint.rotation.copy(floor.rotation);
  paint.scale.copy(floor.scale);paint.renderOrder=-3;scene.add(paint);

  const faces=[plating(1),plating(1,1,map.name),plating(0),plating(2),
    plating(2,2),plating(3)];
  const glass=new T.MeshStandardMaterial({color:0x415467,roughness:.12,metalness:.84,envMapIntensity:1.95});
  const warn=0xffaf40;
  const keyline=0x171d27;
  const tubeDetail=(...args)=>part(duct,metal,...args);
  function rib(...args){part(geo,shell,...args)}
  map.boxes.forEach(({x,z,w,d,h},n)=>{
    const crate=h<=1.85, tall=h>=4.7;
    const course=id===3&&x< -23;
    const metalTone=crate?steel:hull;
    const paintColor=course?0xf7bd4d:crate?(n%3===0?0xd49445:accent):n%5===0?accent:hull;
    // Recessed exterior shell and raised deck caps. Every solid maintains
    // the same collision envelope as the server's movement simulation.
    rib(x,h/2,z,w-.086,h-.018,d-.086,dark);
    box(x,h-.09,z,w,.18,d,steel);
    const cols=Math.max(1,Math.round(w/3.6)),rows=Math.max(1,Math.round(d/3.6));
    for(let u=0;u<cols;u++)for(let v=0;v<rows;v++){
      const topColor=crate?0x939eac:0xa5afbc;
      part(flat,faces[(u+v+n)%3===0?3:5],x-w/2+(u+.5)*w/cols,h+.004,z-d/2+(v+.5)*d/rows,w/cols-.06,d/rows-.06,1,topColor,0,0,-pi/2);
    }
    rib(x,.146,z,w,.29,d,keyline);
    for(let i=0;i<4;i++){
      const a=i*pi/2,dx=Math.round(Math.sin(a)),dz=Math.round(Math.cos(a));
      const [W,D]=i%2?[d,w]:[w,d];
      const pos=(offset,y,out)=>[x+offset*dz+(D/2+out)*dx,y,z-offset*dx+(D/2+out)*dz];
      const count=Math.max(1,Math.round(W/(crate?2.35:3.7)));
      const sections=tall?2:1;
      const span=W/count,rise=(h-.32)/sections;
      const upperGlass=tall&&(n+i)%3!==1;
      for(let k=0;k<count;k++){
        const offset=(k+.5)*span-W/2;
        for(let j=0;j<sections;j++){
          const roll=(n+2*i+3*k+j*3)%11;
          const style=crate?(roll%4===0?3:0):span<2.25?3:
            roll===0&&span>2.5?1:roll===1||roll===7?2:roll===2||roll===4?3:roll===3?4:0;
          const yy=.19+(j+.5)*rise;
          const color=style>=3?0xd6dbe1:style===2?hull:k%4===0&&style===0&&tall?accent:paintColor;
          part(flat,faces[style],...pos(offset,yy,-.027),span-.095,rise-.042,1,color,a);
          if(j===1&&upperGlass){
            const top=yy+rise*.03;
            rib(...pos(offset,top,.015),span-.075,rise*.47,.148,dark,a);
            part(geo,glass,...pos(offset,top,.09),span-.19,rise*.35,.015,0xecf9ff,a);
            for(let v of [-1,1]){
              box(...pos(offset+v*span*.28,top,.098),.046,rise*.40,.115,steel,a);
              box(...pos(offset,top+v*rise*.22,.122),span-.07,.078,.21,trim,a);
            }
            lamp(...pos(offset,top+rise*.138,.10),span*.73,.019,.012,(n%2)?0xffdb86:light,a);
          }else if(!crate&&style===0&&roll%2===0&&span>2.32){
            // Raised cross braces in the exposed sections of the frame.
            const height=rise*.73,length=span*.69,angle=Math.atan2(height,length);
            const beam=Math.hypot(length,height);
            box(...pos(offset,yy,.007),beam,.135,.097,dark,a,k%2?angle:-angle);
            box(...pos(offset,yy,.061),beam,.083,.04,trim,a,k%2?angle:-angle);
          }else if(!crate&&style===3&&(k+i+n)%3===0){
            // Actual pipes and collars cast a silhouette off the service bay.
            const pipeX=offset-span*.32;
            tubeDetail(...pos(pipeX,yy,.066),.136,rise-.19,.136,steel,a);
            tubeDetail(...pos(pipeX+.18,yy,.066),.11,rise-.19,.11,trim,a);
            for(const sign of [-1,1]){
              box(...pos(pipeX+.088,yy+rise*.31*sign,.06),.427,.097,.204,keyline,a);
              box(...pos(pipeX+.088,yy+rise*.31*sign,.17),.346,.04,.032,warn,a);
            }
          }
          if(!crate&&span>1.25&&j===sections-1){
            const y=h-.20;
            box(...pos(offset,y,.012),span*.79,.17,.125,keyline,a);
            const strip=span*.36;
            for(const dir of [-1,1])lamp(...pos(offset+dir*span*.189,y,.079),strip,.037,.014,style===2?warn:(n%4===0?light:0xfaf5ed),a);
          }
        }
        // Deep ribbed joints and metallic corner braces.
        if(k>0){
          const at=offset-span/2;
          rib(...pos(at,h/2,.009),.122,h-.09,.141,dark,a);
          box(...pos(at,h/2,.081),.054,h-.30,.035,metalTone,a);
          if(!crate){
            for(let y of [.42,h-.52])box(...pos(at,y,.055),.235,.34,.11,steel,a);
          }
        }
      }
      box(...pos(0,.18,.008),W-.12,.145,.126,steel,a);
      box(...pos(0,h-.065,.012),W-.108,.123,.147,trim,a);
      if(tall){
        const y=.19+rise;
        rib(...pos(0,y,.034),W-.12,.185,.22,keyline,a);
        box(...pos(0,y-.10,.098),W-.145,.076,.15,metalTone,a);
        box(...pos(0,y+.112,.098),W-.145,.076,.15,metalTone,a);
        for(let r of [-1,1]){
          const q=(W*.5-.42)*r;
          box(...pos(q,y-.41,.069),.148,.81,.15,steel,a,-r*.76);
        }
      }
      // This can be traversed with the jetpack. Light the actual platform edges.
      if(course){
        lamp(...pos(0,h-.068,.099),W-.20,.073,.017,0x62fff1,a);
        lamp(...pos(0,h+.013,-.10),W-.20,.016,.105,0x62fff1,a);
      }
      for(let side of [-1,1]){
        const ax=(W/2-.112)*side;
        rib(...pos(ax,h*.5,.005),.183,h-.03,.193,dark,a);
        box(...pos(ax,h*.5,.108),.12,h-.32,.031,trim,a);
        if(!crate){
          for(const y of [.28,h-.29]){
            box(...pos(ax,y,.041),.274,.51,.198,steel,a);
            box(...pos(ax,y,.143),.148,.122,.023,side===1?warn:trim,a);
          }
          if(side===1){
            const y=Math.min(1.48,h*.44);
            box(...pos(ax,y,.136),.116,.505,.075,keyline,a);
            lamp(...pos(ax,y,.176),.045,.378,.018,light,a);
          }
          if(W>=3.4){
            box(...pos(ax-side*.255,.49,.082),.127,.87,.19,dark,a,-side*.68);
            box(...pos(ax-side*.255,.49,.18),.081,.87,.021,trim,a,-side*.68);
          }
        }else{
          box(...pos(ax,h*.5,.121),.075,h*.45,.064,warn,a);
        }
      }
    }
  });
  // Raised perimeter with glowing guide rails and arched support bays.
  for(let side=0;side<4;side++) {
    const a=side*pi/2,dx=Math.round(Math.sin(a)),dz=Math.round(Math.cos(a));
    const pos=(offset,y,out)=>[offset*dz+(S+out)*dx,y,-offset*dx+(S+out)*dz];
    const count=Math.ceil(S/2.2);
    box(...pos(0,-.32,.45),S*2+1,1.47,1.0,dark,a);
    box(...pos(0,-21,21),S*3,13,51,keyline,a);
    box(...pos(0,.41,.20),S*2,.065,.54,trim,a);
    lamp(...pos(0,.32,-.064),S*2,.045,.032,light,a);
    for(let y of [.64,.94])box(...pos(0,y,.085),S*2,.048,.08,steel,a);
    for(let i=0;i<=count;i++){
      const along=-S+i*2*S/count;
      box(...pos(along,.66,.1),.16,.83,.22,steel,a);
      lamp(...pos(along,1.07,.1),.16,.04,.17,0xffbd61,a);
      if((i+side)%4!==1)continue;
      box(...pos(along,1.48,1.04),.9,3.76,1.32,steel,a);
      box(...pos(along,1.93,.27),.52,2.84,.32,accent,a);
      box(...pos(along,3.4,.82),1.19,.42,1.82,dark,a);
      lamp(...pos(along,3.36,-.112),1.06,.116,.034,0xe7fbff,a);
      box(...pos(along,3.06,.21),.84,.59,.43,hull,a);
    }
    // Outlying refinery towers, solar assemblies and sectional connection beams.
    for(let i=0;i<6;i++){
      const along=(i-2.5)*S*.5+rand()*S*.20;
      const dist=6+rand()*18;
      const height=2+rand()**2*15;
      const W=2.3+rand()*4.5;
      const color=rand()<.4?accent:steel;
      const tower=(y,shift=0,out=0)=>pos(along+shift,y,dist+out);
      // Beyond the movement boundary, larger facilities carry the local
      // silhouette: domed pressurized labs, ore stacks or orbital antennae.
      if(i===2||i===4){
        const q=(y,x=0,z=0)=>pos(along+10+x,y,dist+15+z);
        const H=id===2?18:10+6*rand();
        if(id===1||id===5){
          for(let shift of [-5,0,5]){
            const h=H+6+shift*.77;
            pipe(...q((h-22)/2,shift),3.9,h+22,3.9,steel);
            part(cap,metal,...q(h+2.5,shift),3.93,5,3.93,accent);
            pipe(...q(h+6,shift),2.68,2,2.68,keyline);
            for(let t of [0,4,8])pipe(...q(h-t,shift),4.28,.44,4.28,trim);
            for(let t of [3,8,16])lamp(...q(h-t+.7,shift,-2),1.5,.19,.23,warn,a);
            lamp(...q(h+7.4,shift),.21,.8,.21,0xff4a32);
          }
        }else if(id===2||id===6){
          pipe(...q((H-22)*.5),2,H+22,2,steel);
          for(let r=0;r<25;r++){
            const ang=(r/25)*2*pi;
            box(...q(H+8*Math.cos(ang),8*Math.sin(ang)),2.05,.68,.91,steel,a,-ang);
            lamp(...q(H+7.62*Math.cos(ang),7.62*Math.sin(ang),-.29),1.83,.102,.17,light,a,-ang);
          }
          for(let theta of [0,pi*.5])box(...q(H),15.8,.21,.31,trim,a,theta);
          part(dome,glass,...q(H),3.7,3.2,3.7,0xd1b7ff,a,0,-pi/2);
        }else{
          pipe(...q((H-22)/2),16,H+22,16,dark);
          part(dome,metal,...q(H),16,15.8,16,hull,a);
          for(let k=0;k<7;k++){
            const y=H-k*1.83;
            pipe(...q(y),16.5,.24,16.5,k%2?accent:steel);
            for(let m=-3;m<=3;m++){
              const dx=m*1.85;
              const z=-Math.sqrt(64-dx*dx);
              if((m+k)%4!==0)lamp(...q(y-.81,dx,z),1.22,.24,.65,k%2?light:0xffdda5,a,-.025);
            }
          }
          pipe(...q(H+8.3),2.3,1.25,2.3,steel);
          pipe(...q(H+11.1),.16,5,.16,steel);
          lamp(...q(H+13.71),.27,.47,.27,0xff5030);
        }
      }
      if(i%3===1) {
        pipe(...tower((height-22)/2),W,height+22,W,steel,a);
        for(let r=0;r<4;r++)pipe(...tower(height-1-r*2.55),W*1.12,.47,W*1.12,dark,a);
        pipe(...tower(height-.76),W*1.14,.14,W*1.14,light,a);
        pipe(...tower(height+.26),W*.8,.52,W*.8,color,a);
      }else {
        box(...tower((height-22)/2),W,height+22,W,dark,a);
        for(let level=1;level<=3;level++){
          part(flat,faces[level===2?3:0],...tower(height-3.9-level*3,0,-W*.5-.018),W-.06,2.95,1,trim,a+pi);
        }
        box(...tower(height-2),W*.93,3.24,W+.03,color,a);
        for(let row=0;row<6;row++){
          for(let col=0;col<4;col++)if((row+col)%3!==0)lamp(...tower(height-.72-row*.79,(col-1.5)*W*.208,-W*.507),W*.143,.28,.075,row%2?0xffd69a:0xcee6ed,a);
        }
        for(let k=0;k<3;k++){
          box(...tower(height-.15-k*2),W+.34,.47,W+.32,trim,a);
          lamp(...tower(height-.48-k*2,0,-W*.51),W*.86,.095,.09,light,a);
        }
        for(let shift of [-.36,.36]){
          box(...tower(height-3,W*shift,-W*.53),.35,7,.56,steel,a);
          box(...tower(height-10,W*shift,-W*.53),.29,9,.42,trim,a);
          pipe(...tower(height+1.25,W*shift),.14,2.8,.14,steel);
          lamp(...tower(height+2.7,W*shift),.15,.17,.15,0xff4422);
        }
      }
      if(i===0||i===5||id===1&&i===2){
        const Y=height+7;
        pipe(...tower(height+3),.55,7,.55,dark);
        box(...tower(Y),13,.42,.44,hull,a);
        for(let k of [-1,1]){
          box(...tower(Y,4.2*k),6.4,3.9,.22,0x162d55,a,0,-.34);
          for(let m=-2;m<=2;m++)box(...tower(Y,4.2*k+1.47*m,-.07),.07,3.96,.24,steel,a,0,-.34);
          for(let m of [-1,0,1])box(...tower(Y+1.82*m,4.2*k,-.66*m-.13),6.46,.08,.12,trim,a,0,-.34);
        }
      }
    }
    // A row of turbine towers distinguishes the tidal docks.
    if(id===4){
      for(let k=-1;k<=1;k++){
        const at=(y,x=0,z=0)=>pos(k*S*.69+x,y,17+z)
        const h=k===0?28:19
        pipe(...at(h/2),2.8,h,2.8,steel)
        for(let blade=0;blade<3;blade++){
          const phi=blade*2*pi/3+.22
          box(...at(h+4.5*Math.sin(phi),4.5*Math.cos(phi),-1.5),9.7,1.2,.8,hull,a,phi)
          lamp(...at(h+8.6*Math.sin(phi),8.6*Math.cos(phi),-2),1.2,.93,.1,light,a,phi)
        }
        box(...at(h,0,-1.5),3.3,3.3,3.6,accent,a)
      }
    }
    // Long trussed docking gantries seen beyond the map boundaries.
    const y=(side%2?7:1)+id*.72;
    for(let h of [y,y+2.5])box(...pos(0,h,31),3*S,.41,.73,steel,a);
    for(let k=0;k<S;k++){
      box(...pos((k-S*.5)*3,y+1.25,31),.22,3.95,.39,steel,a,k%2?.89:-.89);
      if(k%3===0)lamp(...pos((k-S*.5)*3,y+2.78,31),1.84,.09,.18,light,a);
    }
  }
  // Distant terrain with crystalline peaks on ice, craggy rock elsewhere.
  ridgeline(scene,id,S);
  const rock=new T.IcosahedronGeometry(.5,2);
  const verts=rock.attributes.position;
  for(let i=0;i<verts.count;i++){
    const v=new V().fromBufferAttribute(verts,i);
    v.multiplyScalar(1+Math.sin(v.dot(new V(31,43,19)))*.18);
    verts.setXYZ(i,v.x,v.y,v.z);
  }
  rock.computeVertexNormals();
  for(let i=0;i<(id===1?65:27);i++){
    const a=rand()*2*pi,r=S+73+rand()*51;
    const scale=.43+rand()**3*7;
    part(rock,metal,r*Math.sin(a),9+rand()*58,r*Math.cos(a),scale,scale*.83,scale*1.2,0x66646b,a,rand()*pi);
  }
  finish();
}

export function lighting(scene,id,view=false) {
  const hemi=new T.HemisphereLight([0xcde1ff,0xd8e4ff,0xe7deff,0xdfebff,0xabeaff,0xf5dcca,0xbbcaff][id],0x646776,view?.85:.80);
  const key=new T.DirectionalLight([0xffebd1,0xffc799,0xffe1cd,0xffefdc,0xbdeefc,0xffc193,0xa3bdff][id],view?2.6:id===1?4.15:id===6?2.1:3.6);
  const direction=id===1?new V(-.46,.51,1):id>3?new V(.92,id===5?.35:.7,-.6):new V(-.86,.55,.54);
  if(id===3){direction.x*=-1;direction.z*=-1}
  key.position.copy(direction).normalize().multiplyScalar(122);
  const rim=new T.DirectionalLight([0x85c7ff,0x91c9ff,0xb5c1ff,0x8db8ff,0x5cdfff,0x95b7df,0xffb369][id],view?1.3:.68);
  rim.position.copy(key.position).negate();rim.position.y=28;
  if(!view) {
    key.castShadow=true;
    key.shadow.mapSize.set(2048,2048);
    const ext=(scene.userData.halfSize||50)*1.46;
    Object.assign(key.shadow.camera,{left:-ext,right:ext,top:ext,bottom:-ext,near:2,far:215});
    key.shadow.normalBias=.035;key.shadow.bias=-.00011;
  } else {
    key.position.set(1,1.35,-.25);
    rim.position.set(-1,.55,-.87);
  }
  scene.add(key,rim,hemi);
  return key;
}
