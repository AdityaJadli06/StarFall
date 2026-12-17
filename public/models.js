import * as THREE from '/vendor/three.module.js';
import {HEROES, WEAPONS} from '/shared.js';

// Each articulated part is one indexed mesh. Its trims, plates and inset lights
// share a shader, with roughness, metalness and emission stored per vertex.
const V = (x=0,y=0,z=0)=> new THREE.Vector3(x,y,z);
const Q = (x=0,y=0,z=0)=> new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z));
const unit = V(1,1,1), up = V(0,1,0), pi = Math.PI, sides=[-1,1];
const clamp = THREE.MathUtils.clamp;
const surface=(hex, roughness=.42, metalness=.33, light=0)=>[new THREE.Color(hex),roughness,metalness,light];
const glow=(hex,power=2)=>surface(hex,.22,.1,power);
const rubber=surface(0x232422,.65,.06), seam=surface(0x0f1318,.69,.08),
  cloth=surface(0x373936,.88,.01), graphite=surface(0x41464c,.43,.65),
  alloy=surface(0x777d80,.36,.78), silver=surface(0xbec2c2,.32,.83),
  chalk=surface(0xd3cfc3,.5,.28), bone=surface(0xb4b5ac,.49,.35),
  red=surface(0xcf4e1d,.47,.34), amber=surface(0xd79436,.53,.3), cyan=glow(0x75d3e9,1.3),
  hot=glow(0xff5914), white=glow(0xf4faff), gold=surface(0xd99336,.19,.8),
  suit=surface(0xbcb9ad,.88,.05), seamTape=surface(0x747569,.84,.04),
  webbing=surface(0x494a42,.9,.03), oyster=surface(0x8c8c7d,.86,.04),
  steel=surface(0x535651,.42,.7), oxide=surface(0x7b674d,.43,.64),
  ceramic=surface(0x606260,.49,.42), blackcoat=surface(0x343632,.49,.48);

// A single repeatable detail tile and stencil sheet are shared by all pilots.
// Scratches follow object space, so turning a wrist never slides its texture.
let detailTile,markingSheet;
function textures(){
  if(detailTile)return;
  let seed=1221;
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
  const w=512, pixels=new Uint8Array(w*w*4);
  const value=Array.from({length:128*128},rnd);
  const noise=(x,y,n)=>{
    const i=x|0,j=y|0,a=x-i,b=y-j;
    const v=(u,r)=>value[(u&(n-1))+128*(r&(n-1))];
    return (v(i,j)*(1-a)+v(i+1,j)*a)*(1-b)+(v(i,j+1)*(1-a)+v(i+1,j+1)*a)*b;
  };
  for(let y=0;y<w;y++)for(let x=0;x<w;x++){
    const i=(x+y*w)*4;
    const dirt=.42*noise(x/64,y/64,8)+.28*noise(x/16,y/16,32)+.18*noise(x/4,y/4,128)+.12*rnd();
    const weave=.54*Math.cos(x*pi*.5)+.46*Math.cos(y*pi*.5+((x>>2)&1)*pi);
    pixels[i]=clamp(128+(dirt-.5)*475,0,255);
    pixels[i+1]=.75*255*rnd()+.25*255*value[(x&127)+128*(y>>5)];
    pixels[i+2]=clamp(128+weave*100+47*(rnd()-.5),0,255);
    pixels[i+3]=rnd()>.995?rnd()*256:0;
  }
  for(let k=0;k<770;k++){
    const x=w*rnd(),y=w*rnd(),a=pi*rnd(),len=2+38*rnd()**4;
    const c=rnd()**.75;
    for(let i=0;i<len;i++){
      const u=(x+i*Math.cos(a))&511,v=(y+i*Math.sin(a))&511;
      pixels[4*(u+w*v)+3]=Math.sin(i/len*pi)*255*c*(.5+.5*rnd());
    }
  }
  detailTile=new THREE.DataTexture(pixels,w,w);
  detailTile.wrapS=detailTile.wrapT=THREE.RepeatWrapping;
  detailTile.minFilter=THREE.LinearMipMapLinearFilter;
  detailTile.magFilter=THREE.LinearFilter;detailTile.generateMipmaps=true;
  detailTile.needsUpdate=true;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='white';
  const text=(line,s,x,y,max)=>{ctx.font='900 '+s+'px Arial, sans-serif';ctx.fillText(line,x,y,max)};
  for(let k=0;k<16;k++){
    const x=(k%2)*512,y=Math.floor(k/2)*128;
    ctx.save();ctx.translate(x,y);
    if(k===0||k===1){
      text(k?'SF / 03':'ORBITAL',64,8,65,306);
      text(k?'FLIGHT SYSTEMS':'STARFALL  INDUSTRIES',28,8,104,300);
      for(let n=0;n<46;n++)if(rnd()>.28)ctx.fillRect(332+n*3.6,20,rnd()*3.9+1,82);
    }else if(k===2){
      for(let n=0;n<13;n++){ctx.beginPath();ctx.moveTo(n*39+2,109);ctx.lineTo(n*39+30,19);
        ctx.lineTo(n*39+49,19);ctx.lineTo(n*39+21,109);ctx.fill()}
    }else if(k===3){
      text('∆',123,6,107,118);text('CAUTION',52,131,62,360);text('THERMAL  SURFACE',36,131,107,360);
    }else if(k===4){
      text('EVA',90,5,99,200);text('O₂  07',55,230,67,270);text('LIFE SUPPORT',30,233,103,268);
    }else if(k===5){
      for(let n=0;n<39;n++)ctx.fillRect(11+n*12.8,17,5,n%5===0?92:n%2?38:62);
    }else if(k===6){
      text('SF   /   ORBITAL',59,8,66,487);
      text('A S T R A L   D I V I S I O N',32,9,109,487);
    }else if(k===7){
      text('SF',107,32,105,157);
      for(let n=0;n<3;n++){ctx.beginPath();ctx.moveTo(200+n*57,103);ctx.lineTo(247+n*57,27);ctx.lineTo(287+n*57,27);ctx.lineTo(240+n*57,103);ctx.fill()}
    }else{
      text('0'+(k-7),89,7,95,112);
      text(HEROES[k-8]?.name.toUpperCase()||'STARFALL',81,141,94,354);
    }
    ctx.restore();
  }
  markingSheet=new THREE.CanvasTexture(canvas);
  markingSheet.anisotropy=4;
}

function shellMaterial(){
  textures();
  const material=new THREE.MeshStandardMaterial({vertexColors:true});
  material.onBeforeCompile=shader=>{
    shader.uniforms.details={value:detailTile};
    shader.uniforms.stamp={value:markingSheet};
    const vary='varying vec4 vFinish; varying vec3 vObject; varying vec3 vLocal; varying vec2 vLabel;\n';
    shader.vertexShader='attribute vec4 finish;\n'+vary+
      shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n vFinish=finish; vObject=position; vLocal=normal; vLabel=uv;');
    shader.fragmentShader='uniform sampler2D details; uniform sampler2D stamp;\n'+vary+
      shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        if(vFinish.w<-1. && texture2D(stamp,vLabel).a<.4) discard;
        vec3 axes=abs(vLocal);
        axes*=axes;axes*=axes;axes/=max(dot(axes,vec3(1.)),.001);
        vec3 uvw=vObject*4.1;
        vec4 grain=texture2D(details,uvw.zy)*axes.x+texture2D(details,uvw.xz)*axes.y+texture2D(details,uvw.xy)*axes.z;
        float weave=step(.75,vFinish.x);
        float edge=max(vFinish.w,0.);
        float grit=grain.r-.5;
        float fibre=mix(grain.g,grain.b,weave)-.5;
        float scuff=clamp((grain.a*.93+edge*(.36+grit))*(1.-weave),0.,1.);
        roughnessFactor=clamp(vFinish.x+.22*grit+.13*fibre-.12*scuff,.08,.98);
        metalnessFactor=clamp(vFinish.y+.13*scuff,0.,1.);
        diffuseColor.rgb*=1.+.37*grit+mix(.16,.54,weave)*fibre;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.44,.433,.40),scuff*.8);
        totalEmissiveRadiance=diffuseColor.rgb*vFinish.z;`)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        if(vFinish.y<.90){
          float h=fibre*(.08+weave*.23)+grit*.17+scuff*.34;
          normal=normalize(normal+vec3(-dFdx(h),-dFdy(h),0.));
        }`)
      .replace('#include <opaque_fragment>',`
        if (vFinish.y>.9) {
          vec3 ray=reflect(-normalize(vViewPosition),normal);
          float horizon=ray.y+.10*ray.x+.24*ray.x*ray.x-.06;
          float sun=exp(-abs(ray.x+.46)*8.);
          float halo=exp(-abs(horizon)*8.);
          vec3 tint=vColor.rgb;
          float fresnel=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),2.8);
          vec2 frame=abs(fract(vec2(ray.x*8.,ray.y*10.)+.5)-.5);
          float station=step(.23,frame.x)*step(.36,frame.y)*step(horizon,-.12);
          outgoingLight=outgoingLight*.32+tint*.026+vec3(.4,.6,.8)*fresnel*.7;
          outgoingLight+=tint*(halo*(.4+2.2*sun)+.27*max(0.,horizon)+station*.23);
          outgoingLight+=vec3(1.,.8,.47)*exp(-abs(horizon)*58.)*(.47+sun*7.);
          outgoingLight+=vec3(1.,.85,.68)*pow(max(0.,dot(ray,normalize(vec3(-.44,.48,.74)))),135.)*6.;
        }
        #include <opaque_fragment>`);
  };
  return material;
}

const block=new THREE.BoxGeometry(), ball=new THREE.SphereGeometry(1,18,12),
  pad=new THREE.SphereGeometry(1,9,6);
const rollers=new Map();
function cylinder(sides,taper){
  const key=sides+':'+taper;
  if(!rollers.has(key)) rollers.set(key,new THREE.CylinderGeometry(taper,1,1,sides));
  return rollers.get(key);
}

// Flat chamfers preserve the hard edges and catch a narrow highlight.
function armor(w,h,d,edge){
  const dims=[w/2,h/2,d/2], positions=[],indices=[];
  const r=Math.min(edge,...dims.map(s=>s*.93));
  function face(points){
    const first=positions.length/3;
    const [p,a,b]=points.map(v=>V(...v));
    if(a.sub(p).cross(b.sub(p)).dot(p)<0) points.reverse();
    for(const v of points) positions.push(...v);
    for(let j=2;j<points.length;j++) indices.push(first,first+j-1,first+j);
  }
  for(let i=0;i<3;i++){
    const j=(i+1)%3,k=(i+2)%3;
    for(const sign of sides){
      face([[1,1],[-1,1],[-1,-1],[1,-1]].map(([u,v])=>{
        const p=[]; p[i]=sign*dims[i];p[j]=u*(dims[j]-r);p[k]=v*(dims[k]-r);
        return p;
      }));
      for(const a of sides) face([[1,0],[-1,0],[-1,1],[1,1]].map(([b,c])=>{
        const p=[];p[i]=sign*(dims[i]-c*r);p[j]=a*(dims[j]-(1-c)*r);p[k]=b*(dims[k]-r);
        return p;
      }));
    }
  }
  for(const x of sides) for(const y of sides) for(const z of sides){
    face([0,1,2].map(i=>[x,y,z].map((v,j)=>v*(dims[j]-(i===j?0:r)))));
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setIndex(indices);g.computeVertexNormals();g.userData.bevel=true;
  return g;
}

class Batch{
  p=[]; n=[]; c=[]; f=[]; i=[];u=[];
  frame=new THREE.Matrix4();
  at(pos,rotation,fn,scale=unit){
    const old=this.frame;
    this.frame=old.clone().multiply(new THREE.Matrix4().compose(V(...pos),Q(...rotation),scale));
    fn();
    this.frame=old;
  }
  add(g,pos,q,scale,[color,r,m,l]){
    const mat=this.frame.clone().multiply(new THREE.Matrix4().compose(pos,q,scale));
    const nm=new THREE.Matrix3().getNormalMatrix(mat);
    const {position,normal}=g.attributes, offset=this.p.length/3, v=V();
    for(let k=0;k<position.count;k++){
      v.fromBufferAttribute(position,k).applyMatrix4(mat);this.p.push(v.x,v.y,v.z);
      v.fromBufferAttribute(normal,k);
      const edge=g.userData.bevel&&Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))<.99;
      v.applyNormalMatrix(nm);this.n.push(v.x,v.y,v.z);
      const shade=g.userData.shade?.[k]??1;
      this.c.push(color.r*shade,color.g*shade,color.b*shade);
      this.f.push(r,m,l,g.userData.marking?-2:edge?.94:0);
      if(g.userData.marking)this.u.push(g.attributes.uv.getX(k),g.attributes.uv.getY(k));
      else this.u.push(0,0);
    }
    if(g.index) for(const k of g.index.array)this.i.push(k+offset);
    else for(let k=0;k<position.count;k++)this.i.push(k+offset);
  }
  box(x,y,z,w,h,d,paint,bevel=0,rx=0,ry=0,rz=0){
    this.add(bevel?armor(w,h,d,bevel):block,V(x,y,z),Q(rx,ry,rz),bevel?unit:V(w,h,d),paint);
  }
  ell(x,y,z,a,b,c,paint){
    this.add(ball,V(x,y,z),Q(),V(a,b,c),paint);
  }
  pad(x,y,z,a,b,c,paint){
    this.add(pad,V(x,y,z),Q(),V(a,b,c),paint);
  }
  rod(start,end,r,paint,taper=1,segments=12){
    const a=V(...start),b=V(...end),axis=b.clone().sub(a);
    const length=axis.length();
    this.add(cylinder(segments,taper),a.lerp(b,.5),
      new THREE.Quaternion().setFromUnitVectors(up,axis.normalize()),V(r,length,r),paint);
  }
  mark(index,x,y,z,w,h,paint=chalk,rx=0,ry=0,rz=0){
    const plane=new THREE.PlaneGeometry(w,h),uv=plane.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(index%2+uv.getX(i))*.5,1-(Math.floor(index/2)+1-uv.getY(i))/8);
    plane.userData.marking=true;
    this.add(plane,V(x,y,z),Q(rx,ry,rz),unit,paint);
  }
  tube(y,z,r,len,paint,taper=1,faces=12,x=0){
    this.rod([x,y,z+len/2],[x,y,z-len/2],r,paint,taper,faces);
  }
  // Silhouette drawn in axial and vertical coordinates, extruded across X.
  panel(x,width,points,paint,b=.0015){
    const s=new THREE.Shape(points.map(([z,y])=>new THREE.Vector2(-z,y)));
    const g=new THREE.ExtrudeGeometry(s,{depth:width,bevelEnabled:b>0,bevelSegments:1,bevelThickness:b,bevelSize:b});
    this.add(g,V(x-width*.5,0,0),Q(0,pi/2),unit,paint);
  }
  ring(x,y,z,r,t,paint,segments=16){
    this.add(new THREE.TorusGeometry(r,t,6,segments),V(x,y,z),Q(),unit,paint);
  }
  mesh(material,shadow=false){
    const g=new THREE.BufferGeometry();
    for(const [name,list,size] of [['position',this.p,3],['normal',this.n,3],['color',this.c,3],['finish',this.f,4],['uv',this.u,2]])
      g.setAttribute(name,new THREE.Float32BufferAttribute(list,size));
    g.setIndex(this.i);
    const obj=new THREE.Mesh(g,material);
    obj.castShadow=shadow;
    return obj;
  }
}

function release(){
  this.removeFromParent();
  const materials=new Set();
  this.traverse(o=>{
    o.geometry?.dispose();
    if(o.material)materials.add(o.material);
  });
  for(const m of materials)m.dispose();
}

// Tailoring is done in local coordinates around each articulated joint. A
// pressure layer has its own oval cross sections, creases and seam shading.
function loft(b,profile,paint,{n=16,wrinkle=0,phase=0,power=1,spacing=.072}={}){
  const p=[],shade=[],idx=[],geo=new THREE.BufferGeometry();
  const soften=t=>Math.sign(t)*Math.abs(t)**power;
  const start=profile[0][0],span=profile.at(-1)[0]-start;
  for(const [h,rx,rz=rx,cz=0,cx=0,ao=1] of profile){
    const v=(h-start)/span;
    for(let i=0;i<n;i++){
      const a=i*pi*2/n,x=soften(Math.cos(a)),z=soften(Math.sin(a));
      const t=h/spacing*2*pi+phase+.96*Math.sin(a*2+v*5)+.47*Math.sin(a*3+v*11);
      const fold=.87*Math.sin(t)+.34*Math.cos(2*t+.4)+.29*Math.sin(a*5+v*15);
      const groove=wrinkle*(.92-.22*Math.cos(a+v*13))*fold;
      const lift=wrinkle*span*.12*Math.sin(2*a+v*7)*Math.sin(v*pi);
      p.push(cx+rx*x*(1+groove),h+lift,cz+rz*z*(1+groove));
      shade.push(ao*clamp(1.+groove*2.6,.47,1.17));
    }
  }
  for(let j=1;j<profile.length;j++)for(let i=0;i<n;i++){
    const l=(j-1)*n+i,r=(j-1)*n+(i+1)%n;
    idx.push(l,l+n,r,r,l+n,r+n);
  }
  const last=(profile.length-1)*n;
  for(let i=1;i<n-1;i++)idx.push(0,i,i+1,last,last+i+1,last+i);
  geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  geo.setIndex(idx);geo.computeVertexNormals();geo.userData.shade=shade;
  b.add(geo,V(),Q(),unit,paint);
}
function flexible(b,start,end,r1,r2,paint,opts={}){
  const a=V(...start),dir=V(...end).sub(a),l=dir.length();
  const rot=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up,dir.normalize()));
  const profile=[],segments=opts.segments||Math.ceil(l*78);
  for(let i=0;i<=segments;i++){
    const t=i/segments,f=Math.sin(pi*t),r=THREE.MathUtils.lerp(r1,r2,t)*(1+f*.12);
    profile.push([l*t,r,r*.98,0,0,.79+f*.21]);
  }
  b.at(start,[rot.x,rot.y,rot.z],()=>loft(b,profile,paint,{n:13,wrinkle:.075,...opts}));
}
function cable(b,points,r,paint,n=10){
  const curve=new THREE.CatmullRomCurve3(points.map(p=>V(...p)));
  b.add(new THREE.TubeGeometry(curve,n,r,7,false),V(),Q(),unit,paint);
}
function suitAccent(i){
  const col=new THREE.Color(HEROES[i]?.color||0xff7e48);
  col.lerp(new THREE.Color(0x5b5549),.21).multiplyScalar(.79);
  return [col,.68,.17,0];
}

// Both the armory cards and first-person view use the same ten silhouettes.
// The shapes, palettes and motion are original to the game's power-cell theme.
const gear=[
  [.641,ceramic,red,cyan], [.596,graphite,oxide,hot], [.55,blackcoat,red,hot],
  [.445,steel,amber,cyan], [.70,oxide,bone,hot], [.862,graphite,oxide,cyan],
  [.246,blackcoat,red,cyan], [.307,graphite,oxide,hot], [.275,bone,red,cyan], [.216,graphite,gold,hot]
];

function optic(b,id,shell,trim,lamp){
  if(id===5){
    for(const z of [-.04,-.21])b.box(0,.071,z,.055,.057,.038,graphite,.006);
    b.tube(.109,-.114,.032,.274,graphite);
    for(const [z,r,len,mat,taper] of [[.034,.05,.072,rubber,1],[-.002,.05,.024,alloy,.7],
      [-.082,.047,.041,graphite,1],[-.225,.034,.068,bone,1.5],[-.287,.052,.065,graphite,1],
      [-.308,.053,.006,trim,1],[-.017,.038,.004,red,1]])b.tube(.109,z,r,len,mat,taper,24);
    for(const z of [.069,.058,.052,.046,.04]) b.ring(0,.109,z,.05,.002,alloy,24);
    b.tube(.109,.071,.043,.002,seam,1,32);
    b.tube(.109,.073,.035,.004,surface(0x0f2938,.09,.89),1,32);
    b.ring(0,.109,.076,.039,.0019,oxide,36);
    b.ring(0,.109,.075,.035,.0015,rubber,36);
    b.ell(0,.109,.074,.034,.034,.006,surface(0x235068,.064,.96));
    for(let j=0;j<54;j++)b.at([0,.109,.018],[0,0,j*pi/27],()=>{
      b.box(0,.05,0,.002,.003,.028,graphite);
    });
    b.rod([0,.13,-.084],[0,.177,-.084],.028,alloy,1,16);
    b.rod([0,.16,-.084],[0,.163,-.084],.029,rubber,1,16);
    return .109;
  }
  const pistol=id>=6, y=pistol?.069:.098, r=pistol?.017:.024;
  const z=pistol?-.056:id===1?-.164:-.10;
  if(id===1 || id===4){
    for(const k of [z+.055,z-.055])b.box(0,.066,k,.058,.046,.035,graphite,.006);
    for(let k=0;k<12;k++)b.at([0,y,z],[0,0,k*pi/6],()=>{
      b.box(0,.033,0,.02,.009,.164,graphite,.001);
    });
    for(const k of [z+.078,z-.078]){
      b.ring(0,y,k,.034,.007,alloy,12);
      b.ring(0,y,k+.002,.029,.003,rubber,12);
    }
    b.ring(0,y,z+.086,.028,.001,lamp,12);
  }else{
    b.box(0,y-r-.005,z,r*2.9,.026,.066,graphite,.004);
    for(const s of sides){
      b.box(s*(r+.005),y,z,.01,r*2.44,.031,graphite,.003);
      b.box(s*(r+.005),y+.006,z+.016,.005,.006,.002,lamp);
    }
    b.box(0,y+r,z,r*2.62,.01,.031,alloy,.003);
    for(const s of sides){
      b.box(s*(r+.004),y+r*.78,z,.011,.023,.041,blackcoat,.003,0,0,.63*s);
      b.box(s*(r+.006),y-.005,z,.018,r*1.41,.05,graphite,.003);
      b.box(s*(r+.006),y-.005,z+.026,.008,r*1.27,.002,steel,.001);
      b.rod([s*r,y-.009,z],[s*(r+.018),y-.009,z],.009,oxide,1,16);
      b.rod([s*(r+.018),y-.009,z],[s*(r+.021),y-.009,z],.006,alloy,1,8);
    }
    b.box(0,y+r+.001,z,r*1.58,.012,.044,blackcoat,.003);
    b.box(0,y+r+.007,z,r*1.13,.003,.022,steel,.001);
    b.mark(5,0,y-r-.003,z+.034,r*2.12,.006,bone);
  }
  return y;
}

function blade(b,id){
  const [length,shell,trim,lamp]=gear[id];
  b.tube(0,.045,.022,.17,rubber,1,8);
  for(let j=0;j<8;j++) b.tube(0,.125-j*.018,.024,.008,graphite,1,8);
  b.tube(0,.14,.026,.024,alloy,.83,8);
  b.box(0,0,-.033,.041,.104,.018,shell,.006,.13);
  b.box(0,0,-.044,.03,.067,.011,trim,.004,.13);
  for(const s of sides){
    b.rod([0,0,-.049],[s*.017,0,-.049],.008,steel,1,12);
    b.rod([s*.017,0,-.049],[s*.018,0,-.049],.004,oxide,1,6);
    b.mark(7,s*.0095,0,-.091,.041,.012,chalk,0,s*pi/2);
  }
  if(id===8){
    b.panel(0,.009,[[-.049,-.023],[-.195,-.023],[-length,.016],[-.127,.023],[-.105,.014],[-.05,.016]],alloy);
    b.panel(0,.012,[[-.058,-.024],[-.198,-.024],[-length,.016],[-.189,-.01],[-.061,-.013]],silver,.0005);
    for(const s of sides)b.panel(s*.006,.001,[[-.063,-.006],[-.18,-.004],[-.237,.009],[-.127,.008],[-.117,.002],[-.063,.003]],lamp,.0003);
  }else{
    b.panel(0,.012,[[-.04,-.032],[-.172,-.046],[-length,.028],[-.115,.012],[-.104,.022],[-.05,.026]],graphite);
    b.panel(0,.013,[[-.04,-.032],[-.172,-.046],[-length,.028],[-.165,-.029],[-.06,-.021]],gold);
    for(const s of sides){
      for(let j=0;j<4;j++)b.box(s*.008,0,-.064-.013*j,.002,.019,.005,trim,0,.32);
      b.panel(s*.008,.001,[[-.126,.003],[-.18,.003],[-.16,-.015],[-.126,-.011]],lamp,.0003);
    }
  }
}

export function createProp(id,mat=shellMaterial()){
  const b=new Batch(), [length,shell,trim,lamp]=gear[id], pistol=id>=6;
  if(id>=8){
    blade(b,id);
    return b.mesh(mat);
  }
  const long=id===5, drum=id===4, compact=id===3, dual=id===2, heavy=id===7;
  const width=pistol?.054:(drum?.098:.082), side=width*.5;
  const coreEnd=pistol?length-.037:compact?.306:long?.44:.38;
  const end=pistol?.047:compact?.08:.145;
  const h=pistol?.07:.096;
  // Recessed charcoal core, raised enamel shrouds and inlaid power conduits.
  b.box(0,0,(end-coreEnd)*.5,width,h,end+coreEnd,graphite,.011);
  b.box(0,-.095,.01,.048,.15,.066,rubber,.008,-.19);
  b.box(0,-.162,.024,.056,.02,.077,alloy,.004,-.1);
  for(const s of sides){
    b.box(s*.025,-.099,.01,.005,.083,.051,cloth,.002,-.19);
    for(let k=0;k<5;k++)b.box(s*.028,-.078-k*.011,.011,.002,.004,.038,seam,0,-.1);
  }
  b.box(0,-.08,-.055,.02,.011,.085,graphite,.004);
  b.box(0,-.054,-.098,.02,.062,.014,graphite,.004,-.37);
  if(!pistol){
    const tail=compact?.217:long?.398:.317;
    b.panel(0,.058,[[.058,-.019],[.08,.027],[tail,.024],[tail+.018,-.094],
      [tail-.042,-.094],[tail-.083,-.026],[.12,-.055]],graphite,.004);
    b.box(0,-.034,tail+.009,.078,.141,.031,rubber,.006,-.112);
    b.box(0,.022,(tail+.092)*.5,.071,.03,tail-.091,alloy,.005);
    for(const s of sides){
      b.panel(s*.033,.005,[[.135,.031],[tail-.023,.031],[tail-.014,-.02],
        [tail-.046,-.02],[tail-.071,-.001],[.135,-.004]],shell);
      b.box(s*.038,.009,tail-.04,.002,.011,.03,trim);
    }
    if(drum){
      b.rod([-.113,-.094,-.194],[.113,-.094,-.194],.1,graphite,1,16);
      for(const s of sides){
        for(const [x,r,m] of [[.103,.102,alloy],[.112,.085,shell],[.118,.058,graphite],[.124,.043,amber],[.13,.032,rubber]])
          b.rod([s*x,-.094,-.194],[s*(x+.009),-.094,-.194],r,m,1,16);
        for(let j=0;j<8;j++)b.at([s*.116,-.094,-.194],[j*pi/4,0,0],()=>b.box(0,.073,0,.009,.014,.032,graphite,.002));
      }
    } else if(!dual){
      const z=id===1?.128:compact?-.147:-.152;
      b.at([0,-.04,z],[id===1?-.06:.21,0,0],()=>{
        b.box(0,-.064,0,.061,.136,.086,graphite,.009);
        b.box(0,-.13,0,.071,.018,.094,rubber,.004);
        b.box(0,-.018,0,.075,.052,.099,alloy,.005);
        for(const s of sides){
          b.box(s*.031,-.08,0,.003,.066,.047,seam);
          for(let j=0;j<4;j++) b.box(s*.033,-.056-j*.014,0,.002,.005,.031,j===0?lamp:alloy);
        }
      });
    }
  }
  // Every silhouette has its own fictional energy emitter.
  const stem=length-coreEnd, mount=coreEnd-.018;
  if(dual){
    for(const y of [.016,-.061]){
      b.tube(y,-mount-stem*.5,.037,stem+.045,alloy);
      b.tube(y,-length+.041,.042,.076,graphite);
      b.tube(y,-length+.017,.043,.009,red);
      b.tube(y,-length,.03,.004,seam);
    }
    b.box(0,-.053,-.323,.109,.098,.196,rubber,.012);
    for(let k=0;k<8;k++)b.box(0,-.057,-.241-k*.023,.116,.098,.013,alloy,.005);
  }else{
    const r=pistol?.021:drum?.036:compact?.024:.027;
    b.tube(0,-mount-stem/2,r*.76,stem+.024,graphite);
    b.tube(0,-mount-stem*.345,r*1.23,stem*.695,alloy,1,10);
    b.tube(0,-length+stem*.19,r*1.13,stem*.378,graphite,1,12);
    b.tube(0,-length+.002,r*.89,.004,seam);
    b.tube(0,-length-.0005,r*.58,.002,lamp);
    const n=long?8:pistol?1:5;
    for(let j=0;j<n;j++)b.tube(0,-mount-stem*(.085+.5*j/n),r*1.33,
      stem*.23/n,j===0||j===n-1?trim:rubber,1,10);
    if(!pistol){
      const ext=long?.14:compact?.036:.081;
      for(const s of sides){
        b.panel(s*(side-.018),.016,[[-mount,.039],[-mount-ext,.032],[-mount-ext-.021,-.023],[-mount,-.03]],shell);
        b.box(s*(side-.007),.004,-mount-ext/2,.005,.009,ext*.84,trim);
      }
      if(id===1) b.box(0,-.045,-.37,.054,.045,.219,graphite,.006);
      if(long) b.box(0,-.04,-.401,.06,.039,.283,rubber,.005);
      for(let j=0;j<3;j++)b.tube(0,-length+.013+j*.014,r*1.18,.007,j===0?silver:rubber,1,12);
    }
  }
  const top=h*.5;
  b.box(0,top,(end-coreEnd)*.5,width*.7,.013,end+coreEnd-.034,alloy,.003);
  b.box(0,top+.006,(end-coreEnd)*.5,width*.24,.004,end+coreEnd-.047,rubber);
  for(const s of sides){
    b.panel(s*side,.006,[[end-.018,top-.001],[-.081,top-.001],[-.058,top-.038],[-.044,-top+.011],[end-.02,-top+.014],[end-.001,.005]],shell);
    b.panel(s*side,.009,[[-.095,top],[-coreEnd+.021,top],[-coreEnd,.009],
      [-coreEnd+.014,-top+.009],[-.076,-top+.009],[-.068,-.006]],shell);
    b.box(s*(side+.007),0,-.077,.004,h*.85,.009,trim,0,-.33);
    b.box(s*(side+.01),0,-.077,.002,h*.6,.003,oxide,0,-.33);
    b.box(s*(side+.008),.009,-.012,.002,.014,.058,seam);
    b.box(s*(side+.01),.009,-.012,.002,.003,.029,lamp);
    b.box(s*(side+.008),-.011,-.011,.005,.018,.061,blackcoat,.002);
    b.mark(id%2,s*(side+.0109),-.011,-.011,.051,.014,bone,0,s*pi/2);
    b.box(s*(side+.006),top-.011,-.015,.004,.005,.054,steel,.001);
    b.box(s*(side+.008),top-.011,-.018,.002,.002,.02,oxide);
    for(const z of [-coreEnd+.019,-.101,.014]){
      b.rod([s*(side+.009),top-.015,z],[s*(side+.012),top-.015,z],.0055,blackcoat,1,14);
      b.rod([s*(side+.012),top-.015,z],[s*(side+.013),top-.015,z],.0034,alloy,1,8);
      b.rod([s*(side+.013),top-.015,z],[s*(side+.0136),top-.015,z],.0018,seam,1,6);
    }
    for(let j=0;j<(pistol?3:7);j++){
      b.box(s*(side+.009),.006,-coreEnd+.039+.017*j,.004,.029,.008,seam,.001,.38);
    }
    for(const z of [-coreEnd+.023,-.107,.018]){
      b.rod([s*side,top-.015,z],[s*(side+.01),top-.015,z],.004,alloy,1,8);
      b.rod([s*(side+.01),top-.015,z],[s*(side+.011),top-.015,z],.002,seam,1,6);
    }
    if(!pistol){
      // Recessed panels, identification plates and the amber warning stripe.
      b.box(s*(side+.009),-.008,-.157,.012,.051,.127,blackcoat,.005);
      b.box(s*(side+.015),-.009,-.157,.005,.041,.115,steel,.002);
      b.mark(3,s*(side+.018),-.008,-.161,.081,.028,chalk,0,s*pi/2);
      for(const z of [-.106,-.208]){
        b.rod([s*(side+.017),-.008,z],[s*(side+.019),-.008,z],.004,alloy,1,10);
        b.rod([s*(side+.019),-.008,z],[s*(side+.02),-.008,z],.002,seam,1,6);
      }
      for(let j=0;j<3;j++) b.box(s*(side+.009),.026,-.112-j*.016,.004,.014,.009,trim,0,-.33);
      b.mark(2,s*(side+.01),.029,-.198,.083,.012,oxide,0,s*pi/2);
      b.box(s*(side+.009),.035,.065,.005,.014,.083,blackcoat,.002);
      b.mark(6,s*(side+.012),.035,.066,.062,.013,chalk,0,s*pi/2);
      b.box(s*(side+.013),.003,.071,.007,.046,.07,blackcoat,.003);
      b.box(s*(side+.017),.003,.071,.003,.032,.057,graphite,.001);
      b.mark(7,s*(side+.019),.003,.071,.05,.023,bone,0,s*pi/2);
      for(let j=0;j<6;j++)b.box(s*(side+.009),-.002,.117-j*.004,.009,.047,.002,graphite,0,-.16);
      b.box(s*(side+.009),-.027,-.283,.004,.008,.14,graphite,.001);
      b.box(s*(side+.012),-.027,-.312,.002,.004,.065,lamp);
      b.box(s*(side+.007),0,.068,.003,.048,.058,graphite,.001);
      for(let j=0;j<3;j++)b.box(s*(side+.01),.009-j*.009,.068,.002,.004,.036,j===0?trim:alloy);
    }
    if(heavy){
      b.rod([0,-.021,-.114],[s*.041,-.021,-.114],.055,graphite,1,12);
      b.rod([s*.04,-.021,-.114],[s*.043,-.021,-.114],.042,amber,1,12);
      b.rod([s*.043,-.021,-.114],[s*.044,-.021,-.114],.033,alloy,1,12);
    }
  }
  for(let j=0;j<(pistol?4:8);j++) b.box(0,top+.007,-coreEnd+.023+j*.017,width*.76,.011,.009,graphite,.002);
  const rear=pistol?.034:.132;
  for(let j=0;j<(pistol?5:14);j++){
    const z=rear-.013*j;
    b.box(0,top+.011,z,width*.69,.009,.008,blackcoat,.002);
    b.box(0,top+.015,z,width*.31,.003,.006,graphite,.001);
    if(j%4===1)b.box(-width*.267,top+.016,z,width*.047,.001,.004,oxide);
  }
  if(!pistol){
    b.box(0,.044,.172,.084,.029,.084,blackcoat,.007,-.081);
    b.box(0,.056,.172,.068,.008,.064,rubber,.002,-.081);
    b.box(0,.059,.173,.055,.006,.045,graphite,.002,-.081);
    b.mark(1,0,.063,.175,.05,.022,chalk,-pi/2-.081);
    for(const s of sides){
      b.box(s*.038,.046,.17,.01,.024,.046,steel,.002,-.081);
      for(const z of [.146,.19])b.rod([s*.039,.045,z],[s*.045,.045,z],.005,alloy,1,10);
    }
    for(let j=0;j<9;j++)b.box(0,.037,.231+j*.014,.063,.007,.007,blackcoat,.002);
  }
  b.box(0,0,end,.79*width,h*.72,.012,rubber,.003);
  for(let j=0;j<3;j++)b.box((j-1)*width*.178,.003,end+.007,width*.119,.008,.003,lamp);
  b.box(0,-.015,end+.007,width*.48,.005,.002,alloy);
  const sightY=optic(b,id,shell,trim,lamp);
  const prop=b.mesh(mat);prop.userData.sightY=sightY;
  const lens=id===5?null:new THREE.Mesh(new THREE.PlaneGeometry(pistol?.032:.048,pistol?.029:.042),
    new THREE.MeshPhysicalMaterial({color:0x57818a,transparent:true,opacity:.145,roughness:.065,metalness:.6,
      clearcoat:.95,envMapIntensity:1.35,depthWrite:false}));
  if(lens){lens.position.set(0,sightY,pistol?-.056:id===1?-.164:-.1);prop.add(lens)}
  return prop;
}

// The forearm is framed relative to the palm so that the pressure cuff and
// articulated fingers stay with the prop while it is lifted or put away.
function hand(m,accent,side,style){
  const b=new Batch(), s=side, support=style==='brace', open=style==='open';
  const indicators=[];
  const wrist=[s*(support?.077:.043),support?-.016:-.006,.047];
  const elbow=[s*(support?.459:open?.21:.192),support?-.16:-.165,support?.485:.34];
  const axis=V(...elbow).sub(V(...wrist));
  const q=new THREE.Quaternion().setFromUnitVectors(V(0,0,1),axis.clone().normalize());
  const rot=new THREE.Euler().setFromQuaternion(q);
  b.at(wrist,[rot.x,rot.y,rot.z],()=>{
    b.tube(0,.004,.046,.08,rubber,1.07,16);
    b.tube(0,.068,.063,.061,graphite,1.02,16);
    for(const z of [.024,.032,.051,.071,.081,.088])
      b.ring(0,0,z,z<.04?.053:.063,.004,z===.071?accent:alloy);
    b.tube(0,.061,.063,.008,accent,1,16);
    flexible(b,[0,0,.086],[0,0,.471],.058,.093,oyster,{n:20,segments:43,wrinkle:.073,phase:s,spacing:.08});
    for(const z of [.109,.128,.22,.292])b.tube(0,z,z<.2?.074:.088,.017,webbing,1.025,24);
    b.tube(0,.251,.091,.031,accent,1.02,24);
    b.tube(0,.232,.09,.007,cloth,1.02,24);
    b.tube(0,.27,.093,.007,cloth,1.02,24);
    b.box(0,.074,.176,.119,.035,.143,webbing,.012,-.08);
    b.box(s*.065,0,.164,.032,.098,.137,steel,.011,0,s*.1);
    b.box(0,.086,.113,.102,.007,.011,accent,.002,-.08);
    b.box(0,.094,.23,.102,.007,.009,blackcoat,.002,-.08);
    b.mark(4,0,.096,.218,.069,.014,chalk,-pi/2-.08);
    cable(b,[[.066*s,.006,.081],[.079*s,.047,.107],[.076*s,.061,.173],[.084*s,.033,.232]],.006,graphite,16);
    for(let j=0;j<28;j++)b.at([0,0,.052],[0,0,pi*j/14],()=>{
      b.box(0,.064,0,.008,.004,.014,steel,.001);
    });
    for(const side of sides){
      b.box(.045*side,.09,.166,.009,.008,.081,alloy,.001,-.08);
      b.rod([.045*side,.088,.195],[.045*side,.098,.195],.005,graphite,1,8);
      b.rod([.045*side,.088,.139],[.045*side,.094,.139],.005,graphite,1,8);
    }
    b.box(0,.09,.172,.076,.012,.08,steel,.005);
    b.box(0,.097,.174,.062,.008,.054,rubber,.003);
    b.mark(5,0,.102,.16,.051,.007,bone,-pi/2);
    b.mark(1,0,.098,.139,.056,.01,chalk,-pi/2);
    for(let j=0;j<5;j++){
      const start=b.c.length/3;
      b.box(-.019+j*.009,.102,.18,.005,.002,.018,cyan);
      indicators.push([start,b.c.length/3]);
    }
    b.box(s*.08,0,.137,.012,.091,.023,accent,.004);
    b.box(s*.084,0,.181,.009,.048,.046,graphite,.003);
    for(const angle of [0,pi/2,pi,-pi/2]){
      b.at([0,0,0],[0,0,angle],()=>{
        b.box(0,.063,.057,.018,.006,.016,alloy,.002);
        b.box(0,.067,.057,.012,.002,.006,cyan);
      });
    }
  });
  if(support){
    b.ell(-.022,0,0,.06,.035,.069,rubber);
    b.box(-.053,.004,.004,.032,.053,.098,cloth,.012);
    for(let i=0;i<4;i++){
      const z=-.046+i*.027;
      b.rod([-.024,-.009,z],[.053,-.004,z],.015,rubber);
      b.rod([.05,-.008,z],[.057,.029,z],.014,cloth);
      b.box(-.034,-.011,z,.036,.033,.025,graphite,.005);
    }
    flexible(b,[-.053,.004,.039],[-.068,.071,.011],.025,.018,webbing,{segments:12,spacing:.026,wrinkle:.042});
    flexible(b,[-.068,.067,.011],[-.066,.089,-.047],.017,.015,cloth,{segments:10,spacing:.027,wrinkle:.045});
    b.ell(-.068,.067,.011,.019,.019,.019,cloth);
    b.ell(-.065,.086,-.042,.017,.019,.028,rubber);
    b.box(-.082,.042,.022,.012,.043,.028,graphite,.005,-.28);
    for(let i=0;i<4;i++) b.box(-.086,.028+i*.008,.026-i*.004,.009,.003,.028,blackcoat,.001,-.28);
    b.box(-.073,.003,.008,.014,.036,.073,webbing,.005);
    b.box(-.081,.003,-.013,.003,.025,.009,accent);
    b.mark(7,-.081,.003,.016,.036,.017,chalk,0,-pi/2);
  }else if(style==='blade'){
    b.ell(.024,-.02,.022,.052,.05,.069,cloth);
    for(let j=0;j<4;j++){
      const z=-.026+j*.025,y=-j*.013;
      b.rod([.03,y,z],[-.024,y-.022,z],.015,cloth);
      b.ell(-.024,y-.022,z,.015,.015,.015,cloth);
      b.rod([-.024,y-.022,z],[-.033,y+.014,z],.014,rubber);
      b.ell(-.033,y+.014,z,.014,.014,.014,rubber);
      b.rod([-.033,y+.013,z],[-.018,y+.034,z],.013,cloth);
      b.ell(-.018,y+.034,z,.013,.013,.013,cloth);
    }
    b.rod([.047,-.014,.024],[.041,.038,.011],.022,rubber);
    b.ell(.041,.038,.011,.022,.022,.022,rubber);
    b.rod([.041,.038,.011],[.013,.057,-.043],.02,cloth);
    b.ell(.013,.057,-.043,.02,.02,.02,cloth);
    b.box(.026,.066,-.016,.027,.01,.032,alloy,.004,.32,.4);
  }else{
    b.ell(s*.024,0,0,.033,.051,.049,rubber);
    b.box(s*.021,0,.012,.062,.088,.076,cloth,.018);
    for(let i=0;i<3;i++)b.box(s*.003,-.025+.026*i,.001,.018,.008,.067,graphite,.002);
    b.box(s*.048,.002,.006,.025,.081,.068,cloth,.01,.12);
    b.box(s*.061,.005,.011,.009,.057,.046,webbing,.004);
    b.box(s*.067,.005,.021,.004,.043,.009,accent);
    for(let i=0;i<4;i++){
      const y=.033-i*.022, z=-.049+.005*i;
      b.box(s*.044,y,-.027,.028,.023,.045,rubber,.007);
      b.box(s*.054,y,-.032,.013,.02,.027,graphite,.005);
      if(open){
        b.pad(s*.042,y,z,.013,.013,.013,cloth);
        b.pad(s*.011,y*1.28,z-.04,.012,.012,.012,cloth);
        b.pad(-s*.019,y*1.24,z-.046,.011,.011,.011,rubber);
        b.rod([s*.042,y,z],[s*.011,y*1.28,z-.04],.013,cloth,.92);
        b.rod([s*.027,y*1.12,z-.015],[s*.022,y*1.18,z-.021],.013,seam);
        b.rod([s*.011,y*1.28,z-.04],[-s*.019,y*1.24,z-.046],.012,rubber,.81);
      }else{
        b.rod([s*.044,y,z],[-s*.012,y,z-.005],.013,cloth);
        b.rod([-s*.011,y,z-.005],[-s*.03,y,z+.021],.012,rubber);
      }
    }
    b.rod([s*.025,.024,.038],[-s*.025,.044,.036],.019,cloth);
    b.ell(-s*.025,.044,.036,.019,.019,.019,cloth);
    b.ell(-s*.036,.038,.002,.016,.016,.016,rubber);
    b.rod([-s*.022,.044,.037],[-s*.036,.038,.002],.016,rubber);
  }
  const glove=b.mesh(m);
  // The wrist display mirrors the actual jetpack charge.
  let charge=-1;
  glove.setCharge=jet=>{
    const level=Math.ceil(jet/20);
    if(level===charge)return;
    const {color,finish}=glove.geometry.attributes;
    for(let i=0;i<5;i++){
      const [col,,,emission]=i<level?(level<=1?hot:cyan):graphite;
      for(let v=indicators[i][0];v<indicators[i][1];v++){
        color.setXYZ(v,col.r,col.g,col.b);
        finish.setZ(v,emission);
      }
    }
    color.needsUpdate=finish.needsUpdate=true;
    charge=level;
  };
  return glove;
}

function flare(material){
  const b=new Batch();
  for(let j=0;j<8;j++)b.at([0,0,0],[0,0,j*pi/4],()=>{
    const long=j%2===0;
    b.rod([0,0,0],[long?.125:.076,0,long?-.111:-.061],long?.021:.014,long?hot:gold,.02,5);
  });
  b.tube(0,-.086,.044,.171,glow(0xffe3b6,4),.02);
  b.ell(0,0,-.017,.048,.048,.062,glow(0xffbb5c,5));
  return b.mesh(material);
}

function stride(p,last,dt){
  const dx=p.x-(last.x??p.x),dz=p.z-(last.z??p.z);
  last.x=p.x;last.z=p.z;
  const speed=clamp(Math.hypot(dx,dz)/Math.max(.0001,dt),0,10);
  last.speed=THREE.MathUtils.damp(last.speed||0,speed,15,dt);
  last.step=(last.step||0)+Math.min(16,last.speed*2.22)*dt;
  return last;
}

export function createViewModel(){
  const rig=new THREE.Group(), item=new THREE.Group(), parts=new THREE.Group();
  rig.add(item); item.add(parts);
  const m=shellMaterial(), flash=flare(m);
  item.add(flash);
  const plus=new Batch();
  const green=glow(0x4affa8,2.7);
  plus.box(0,0,0,.034,.009,.003,green);
  plus.box(0,0,0,.009,.034,.003,green);
  plus.ring(0,0,0,.024,.0015,green);
  const med=plus.mesh(m);item.add(med);
  let current=-1,hero=-1,prop,left,time=0,age=0,lastYaw,lastPitch,swayX=0,swayY=0;
  let upSpeed=0,sink=0,sinkVelocity=0,runBlend=0,strideX=0,strideY=0;
  const gait={};
  function equip(id,h){
    const accent=suitAccent(h);
    for(const child of parts.children)child.traverse(o=>{
      o.geometry?.dispose();
      if(o.material&&o.material!==m)o.material.dispose();
    });
    parts.clear();
    prop=createProp(id,m);parts.add(prop);
    const small=id>=6,knife=id>=8;
    const right=hand(m,accent,1,knife?'blade':'grip');
    right.position.set(.008,-.095,.013);
    if(knife){
      prop.rotation.set(.39,.59,-.31);
      prop.position.set(-.011,-.087,-.021);
      right.rotation.set(0,.59,0);
    }
    parts.add(right);
    left=hand(m,accent,-1,knife?'open':'brace');parts.add(left);
    flash.position.set(0,0,-gear[id][0]);
    current=id;hero=h;age=0;
  }
  rig.update=(p,dt,{firing=99,healing=99,aim=0,bob=true}={})=>{
    const id=p.loadout?.[p.slot]??0, h=p.hero??0;
    if(id!==current||hero!==h)equip(id,h);
    const small=id>=6, knife=id>=8;
    const {speed,step}=stride(p,gait,dt);
    age+=dt;time+=dt;
    const heal=healing<.89?Math.sin(pi*healing/.89):0;
    const cycle=p.reload>0?1-clamp(p.reload/WEAPONS[id].reload,0,1):0;
    const ease=(lo,hi)=>THREE.MathUtils.smoothstep(cycle,lo,hi);
    const reload=ease(0,.18)*(1-ease(.75,1));
    const draw=ease(.16,.36)*(1-ease(.46,.6));
    const seat=Math.exp(-(((cycle-.594)/.04)**2));
    const latch=ease(.63,.72)*(1-ease(.82,.92));
    const lift=(1-clamp(age/.24,0,1))**2;
    const ads=knife?0:aim*(1-reload)*(1-heal);
    const weight=knife?.68:small?.83:id===4||id===5?1.27:1;
    runBlend=THREE.MathUtils.damp(runBlend,p.grounded===false?0:clamp((speed-5.8)/2.8,0,1),10/weight,dt);
    const run=runBlend*(1-ads);
    const velocity=p.vy??0;
    if(p.grounded&&upSpeed<-.85)sinkVelocity-=.055*Math.min(12,-upSpeed)*weight;
    upSpeed=velocity;
    for(let t=dt;t>0;t-=.012){
      const h=Math.min(t,.012);
      sinkVelocity+=(-180*sink-17*sinkVelocity)*h;
      sink+=sinkVelocity*h;
    }
    const landing=bob?(sink-.001*velocity)*(1-ads):0;
    const kick=knife?0:Math.exp(-firing*14)*Math.cos(firing*17)*[.95,1.27,1.8,.74,.98,1.85,.82,1.45][id];
    const cut=knife&&firing<.33?Math.sin(firing*pi/.33):0;
    const yaw=p.yaw??0,pitch=p.pitch??0;
    const dx=Math.sin(yaw-(lastYaw??yaw)),dy=pitch-(lastPitch??pitch);
    lastYaw=yaw;lastPitch=pitch;
    swayX=THREE.MathUtils.damp(swayX,clamp(dx*.24/Math.max(dt,.008),-1,1),10,dt);
    swayY=THREE.MathUtils.damp(swayY,clamp(dy*.24/Math.max(dt,.008),-1,1),10,dt);
    const bobScale=bob?(1-ads)*Math.min(speed/6,1)*(p.grounded===false?.08:1):0;
    strideX=THREE.MathUtils.damp(strideX,Math.sin(step+.32)*bobScale,19/weight,dt);
    strideY=THREE.MathUtils.damp(strideY,Math.cos(2*step)*bobScale,25/weight,dt);
    const breath=(1-ads)*(Math.sin(time*1.64)*.0029+Math.sin(time*3.31+.4)*.0006);
    const recoil=kick*(1-.8*ads);
    const baseX=small?.205:.224, baseY=knife?-.081:small?-.152:-.18;
    const baseZ=knife?-.393:small?-.431:-.433;
    item.position.set(
      baseX*(1-ads)+.019*strideX+swayX*.018*weight*(1-ads)-.068*reload-.274*cut+.03*heal,
      baseY*(1-ads)-(prop.userData.sightY||0)*ads+breath+landing-.012*strideY-swayY*.015*(1-ads)+.016*recoil-.19*lift-.056*run+.018*reload+.046*cut-.067*heal,
      baseZ*(1-ads)-.402*ads+kick*.048-.021*reload-.15*cut+.005*strideY-.022*seat+.025*latch);
    item.rotation.set(
      (small?.14:.087)*(1-ads)+recoil*.057-.27*lift+.13*reload-.085*run-.47*landing+.012*strideY,
      (small?.247:.232)*(1-ads)+swayX*.034*weight*(1-ads)+.32*reload+.45*cut+.2*run,
      .054*(1-ads)-.036*strideX-.62*reload-.48*cut-.31*run-.29*heal+.094*seat-.10*latch,'YXZ');
    const palmZ=id===4?-.361:id===3?-.221:-.261;
    // The support hand drops to the magazine well during a reload. Its forearm
    // counter-rotates against the weapon's roll and yaw so the sleeve stays
    // below the frame instead of swinging across the camera.
    left.position.set((knife?-.38:small?.022:0)-.06*reload-.071*heal-.056*draw,
      (knife?-.14:small?-.119:id===2?-.105:-.069)-.082*reload+.15*heal-.185*draw+.021*seat+.12*latch,
      (knife?-.119:small?-.015:palmZ)+(small?.024:.118)*reload+.053*heal+.04*draw+.06*latch);
    left.rotation.set(.22*reload,.08*heal-.3*reload,knife?.52:.66*reload);
    left.setCharge(p.jet??100);
    med.visible=heal>.03;
    if(med.visible){
      med.position.copy(left.position);med.position.x-=.087;med.position.y+=.067;
      med.scale.setScalar(.7+heal*.6);
    }
    flash.visible=!knife&&firing<.047;
    if(flash.visible){
      flash.scale.setScalar((.93-firing*13)*(1-.43*ads));
      flash.rotation.z=time*33;
    }
    item.visible=!(id===5&&ads>.85);
  };
  rig.dispose=release;
  return rig;
}

function helmet(id,accent,signal,mat){
  const b=new Batch(), kind=id%3;
  const shell=[chalk,bone,chalk,oxide,blackcoat,bone,ceramic][id];
  const visor=surface([0xdb761a,0x387da2,0xd8872d,0xc06c18,0x5b475a,0x387769,0xb86818][id],.106,.97,0);
  const seal=[[-.143,.086,.088],[-.126,.12,.122],[-.071,.142,.143],[.012,.147,.15],
    [.072,.133,.141],[.112,.102,.111],[.139,.061,.071],[.149,.021,.026]];
  loft(b,seal,shell,{n:22,power:.93});
  // Curved pressure glass under a sculpted gasket and rigid upper shield.
  b.ell(0,-.004,-.052,.142,.129,.139,rubber);
  const lens=[[-.102,.062,.073,-.105],[-.086,.093,.097,-.089],[-.052,.122,.127,-.071],
    [.007,.14,.146,-.063],[.05,.133,.14,-.063],[.088,.115,.115,-.073],[.114,.084,.09,-.063],[.12,.059,.062,-.063]];
  loft(b,lens,visor,{n:28,power:.86});
  cable(b,[[-.144,-.013,-.075],[-.117,.074,-.143],[-.059,.1,-.175],[0,.106,-.18],
    [.059,.1,-.175],[.117,.074,-.143],[.144,-.013,-.075]],.011,graphite,18);
  cable(b,[[-.134,-.06,-.1],[-.081,-.09,-.162],[0,-.109,-.182],
    [.081,-.09,-.162],[.134,-.06,-.1]],.012,blackcoat,12);
  b.box(0,-.114,-.156,.119,.045,.064,graphite,.012,.25);
  b.box(0,-.117,-.188,.069,.016,.01,steel,.003,.25);
  b.box(0,.116,-.141,.127,.039,.05,shell,.014,.38);
  b.box(0,.127,-.161,.075,.017,.017,graphite,.005,.38);
  b.box(0,.129,-.17,.046,.005,.004,signal);
  if(kind===1)b.box(0,.137,-.041,.053,.036,.165,accent,.011,.14);
  if(kind===0)b.box(0,.15,.001,.047,.015,.095,graphite,.005);
  for(const s of sides){
    const ear=(x,r,m,h=.014)=>b.rod([s*x,-.008,.002],[s*(x+h),-.008,.002],r,m,1,16);
    ear(.126,.067,graphite,.029);ear(.154,.055,accent);ear(.167,.043,shell,.009);ear(.175,.024,alloy,.003);
    ear(.178,.011,blackcoat,.004);
    b.box(s*.121,-.081,-.09,.031,.049,.15,shell,.012,-.53,s*.15);
    b.box(s*.137,.023,-.084,.023,.068,.027,graphite,.006,-.23);
    b.box(s*.149,.027,-.084,.006,.031,.017,signal,.002,-.23);
    b.box(s*.1,.099,-.013,.028,.03,.157,accent,.008,.16,0,-s*.62);
    b.box(s*.063,.027,.134,.048,.079,.033,shell,.009,0,s*.41);
  }
  return b.mesh(mat,true);
}

function pressureSuit(id,accent,signal,mat){
  const b=new Batch(), shell=[bone,bone,chalk,ceramic,steel,chalk,bone][id];
  // Narrow waist, deep sternum and a flared yoke. Heavy webbing lies over
  // the fabric but does not rotate with the articulated shoulder assembly.
  loft(b,[[-.087,.127,.099,.021,0,.68],[-.057,.175,.135,.022],[.012,.194,.151,.015],
    [.062,.183,.139],[.11,.164,.125],[.149,.173,.129],[.207,.162,.119],
    [.224,.175,.127],[.242,.166,.126],[.276,.182,.13],[.329,.196,.145,-.005],
    [.407,.208,.152,-.009],[.458,.213,.131],[.498,.182,.111],[.543,.119,.084]],suit,
    {n:20,power:.79,wrinkle:.039});
  loft(b,[[.026,.19,.152],[.039,.2,.156],[.106,.192,.146],[.117,.181,.133]],rubber,{power:.81});
  loft(b,[[-.084,.092,.114,.016,0,.64],[-.03,.176,.147,.023],[.016,.206,.151,.022],[.034,.203,.15,.017]],cloth,{power:.74});
  loft(b,[[.143,.161,.131],[.156,.184,.143],[.277,.19,.149],[.296,.192,.147]],webbing,{power:.76});
  loft(b,[[.254,.176,.15,-.007],[.284,.206,.152,-.01],[.413,.217,.155,-.015],
    [.459,.19,.145,-.011],[.49,.132,.125]],shell,{n:20,power:.77});
  b.box(0,.072,-.159,.109,.069,.028,alloy,.009);
  b.box(0,.072,-.176,.075,.038,.013,graphite,.004);
  b.box(0,.072,-.185,.035,.011,.004,oxide);
  // Chest interface and fabric name tape.
  b.box(0,.339,-.176,.19,.154,.071,graphite,.019);
  b.box(0,.342,-.211,.168,.13,.012,steel,.005);
  b.box(0,.371,-.218,.14,.036,.01,seam,.003);
  b.box(-.031,.371,-.224,.058,.006,.003,signal);
  for(let j=0;j<4;j++)b.box(-.055+j*.035,.314,-.221,.022,.031,.011,j===0?red:alloy,.003);
  b.box(0,.442,-.164,.167,.049,.022,webbing,.006);
  b.mark(8+id,0,.441,-.176,.147,.042,chalk,0,pi);
  b.rod([0,.49,0],[0,.557,0],.155,rubber,.84,20);
  b.rod([0,.512,0],[0,.538,0],.156,alloy,.97,20);
  b.rod([0,.539,0],[0,.555,0],.149,graphite,.98,20);
  // Backpack with rugged textile pads, latches, packs and hot-foil jackets.
  b.box(0,.322,.165,.318,.439,.124,graphite,.035);
  b.box(0,.331,.226,.233,.397,.079,shell,.021);
  b.box(0,.33,.267,.191,.318,.03,ceramic,.011);
  b.box(0,.434,.283,.153,.079,.016,graphite,.005);
  b.mark(4,0,.433,.292,.129,.046);
  b.box(0,.381,.287,.152,.011,.004,signal);
  for(let j=0;j<6;j++)b.box(0,.202+j*.025,.283,.143,.013,.013,blackcoat,.003,.14);
  for(const s of sides){
    cable(b,[[s*.127,.449,.191],[s*.149,.567,.114],[s*.165,.542,-.047],[s*.144,.489,-.104]],.024,graphite);
    cable(b,[[s*.148,.519,-.058],[s*.166,.449,-.126],[s*.159,.375,-.155],[s*.144,.263,-.169],
      [s*.107,.177,-.169]],.024,rubber);
    b.box(s*.14,.343,-.153,.053,.304,.032,webbing,.009,.09,0,-s*.115);
    b.box(s*.145,.371,-.172,.065,.061,.018,alloy,.005,.09,0,-s*.115);
    b.box(s*.145,.371,-.183,.049,.038,.009,rubber,.002,.09,0,-s*.115);
    b.box(s*.14,.3,-.179,.046,.026,.009,accent);
    b.box(s*.139,.08,-.135,.106,.136,.074,webbing,.018,0,s*.24);
    b.box(s*.138,.11,-.17,.101,.051,.026,oyster,.007,0,s*.24);
    b.box(s*.14,.074,-.181,.026,.059,.017,rubber,.004,0,s*.24);
    b.box(s*.139,.088,-.191,.024,.021,.008,alloy,.002,0,s*.24);
    b.rod([s*.155,.123,.217],[s*.155,.475,.217],.063,alloy,1,14);
    b.rod([s*.155,.212,.217],[s*.155,.444,.217],.066,shell,1,14);
    for(const y of [.244,.36,.396])b.rod([s*.155,y,.217],[s*.155,y+.027,.217],.069,y===.36?accent:graphite);
    b.rod([s*.155,.058,.217],[s*.155,.17,.217],.07,steel,.72);
    b.rod([s*.155,.071,.217],[s*.155,.079,.217],.071,signal);
    b.pad(s*.155,.473,.217,.063,.05,.063,graphite);
    b.box(s*.174,.51,.03,.062,.059,.194,shell,.021,0,0,-s*.24);
    b.box(s*.175,.534,.026,.042,.018,.145,accent,.007,0,0,-s*.24);
  }
  if(id===1||id===3||id===6)b.rod([-.149,.46,.223],[-.196,.707,.247],.005,rubber);
  return b.mesh(mat,true);
}

function sleeves(accent,signal,mat){
  const b=new Batch();
  for(const s of sides){
    const shoulder=[s*.209,-.013,0], elbow=[s*.275,s>0?-.224:-.228,s>0?-.135:-.187];
    const glove=s>0?[.113,-.11,-.341]:[.056,-.107,-.534];
    const cuff=s>0?[.163,-.141,-.292]:[-.029,-.146,-.455];
    flexible(b,shoulder,elbow,.093,.078,suit,{phase:s});
    b.ell(...shoulder,.097,.099,.103,suit);
    b.rod([s*.209,.012,.008],[s*.228,-.069,-.036],.098,bone,.98,16);
    b.rod([s*.221,-.039,-.021],[s*.23,-.074,-.043],.102,accent,1,16);
    b.box(s*.31,-.03,-.028,.024,.05,.072,graphite,.006,0,0,s*.238);
    b.box(s*.321,-.028,-.029,.005,.009,.053,signal,.002,0,0,s*.238);
    b.ell(...elbow,.083,.082,.081,seamTape);
    b.box(s*.316,elbow[1]-.02,elbow[2],.077,.107,.123,webbing,.031);
    flexible(b,elbow,cuff,.078,.059,suit,{phase:2.5*s});
    for(const t of [.16,.72,.84,.92]){
      const start=V(...elbow).lerp(V(...cuff),t).toArray();
      const end=V(...elbow).lerp(V(...cuff),t+.073).toArray();
      b.rod(start,end,.092-.025*t,t===.72?accent:t===.84?alloy:rubber,1,14);
    }
    b.rod(cuff,glove,.059,graphite,.8);
    b.pad(...cuff,.057,.059,.057,graphite);
    b.ell(...glove,.053,.058,.068,cloth);
    for(let j=0;j<4;j++){
      if(s>0)b.box(.092,glove[1]+.032-.021*j,glove[2]-.043,.079,.019,.034,rubber,.006);
      else b.box(.098,glove[1],glove[2]-.04+.023*j,.031,.081,.019,rubber,.008,-.08);
    }
    b.pad(glove[0]-.038,glove[1]+.041,glove[2]-.016,.021,.024,.047,webbing);
  }
  return b.mesh(mat,true);
}

function legPair(accent,mat){
  return sides.map(s=>{
    const a=new Batch(), b=new Batch();
    a.ell(0,0,0,.104,.115,.117,suit);
    flexible(a,[0,-.005,0],[0,-.416,0],.107,.079,suit,{n:16,wrinkle:.081,phase:s,spacing:.117});
    a.rod([0,-.174,0],[0,-.207,0],.111,webbing,.995,16);
    a.rod([0,-.264,0],[0,-.294,0],.101,blackcoat,.98,16);
    a.box(s*.091,-.177,-.022,.063,.195,.15,oyster,.021,.03,s*.19);
    a.box(s*.125,-.124,-.025,.016,.071,.146,seamTape,.007,.03,s*.19);
    a.box(s*.132,-.136,-.018,.009,.09,.022,graphite,.004,.03,s*.19);
    a.box(s*.137,-.179,-.017,.006,.029,.023,oxide,.002);
    b.ell(0,0,0,.087,.09,.09,cloth);
    b.box(0,0,-.067,.161,.175,.085,webbing,.032,.14);
    b.box(0,.003,-.103,.13,.133,.043,ceramic,.021,.14);
    b.box(0,.044,-.118,.087,.014,.011,accent,.002,.14);
    b.rod([0,-.074,0],[0,-.106,0],.094,graphite,.99,14);
    flexible(b,[0,-.056,0],[0,-.419,0],.084,.066,suit,{n:16,wrinkle:.071,phase:s,spacing:.076});
    b.box(0,-.197,-.068,.119,.17,.047,bone,.019,.09);
    b.box(0,-.199,-.092,.073,.117,.012,steel,.004,.09);
    b.rod([0,-.288,0],[0,-.318,0],.085,accent,.98,14);
    b.rod([0,-.341,0],[0,-.365,0],.081,graphite,.96,14);
    const boot=new Batch();
    boot.box(0,-.014,-.045,.165,.134,.298,rubber,.029);
    boot.box(0,-.003,-.115,.155,.093,.169,webbing,.026);
    boot.box(0,-.027,-.168,.166,.065,.078,graphite,.016);
    boot.box(0,-.061,-.055,.17,.036,.316,graphite,.009);
    for(let j=0;j<7;j++)boot.box(0,-.081,.064-j*.041,.17,.015,.026,rubber);
    boot.box(0,.049,0,.154,.126,.162,cloth,.028);
    for(let j=0;j<3;j++)boot.box(0,.086-j*.021,-.084-j*.011,.138,.011,.033,steel,.004,.29);
    const hip=a.mesh(mat,true),knee=b.mesh(mat,true),ankle=boot.mesh(mat,true);
    hip.add(knee);knee.add(ankle);
    hip.position.x=s*.1;knee.position.y=-.421;ankle.position.y=-.421;
    return {s,hip,knee,ankle};
  });
}

// The distant pilot has less surface detail than the close-up version.
function carried(id,mat){
  const [length,shell,trim,lamp]=gear[id],b=new Batch();
  if(id>=8)blade(b,id);
  else{
    const small=id>=6,end=small?.045:.181;
    const front=length*(small?.84:.67);
    b.box(0,0,(end-front)*.5,.072,.088,front+end,shell,.014);
    b.box(0,.046,(end-front)*.5,.048,.014,front+end-.03,blackcoat,.003);
    for(const s of sides){
      b.box(s*.038,0,-.035,.006,.05,.11,blackcoat,.002);
      b.box(s*.042,.006,-.058,.003,.008,.032,lamp);
      b.box(s*.041,.005,-.111,.004,.057,.013,trim,0,-.32);
      for(let j=0;j<5;j++)b.box(s*.038,.003,-front+.034+j*.019,.006,.034,.008,seam,0,.33);
    }
    b.box(0,-.08,0,.047,.129,.071,rubber,.006);
    if(!small){
      b.box(0,-.09,-.158,.074,.151,.092,graphite,.006,.11);
      b.box(0,.067,-.089,.053,.054,.115,rubber,.007);
      b.box(0,.006,-.275,.079,.079,.086,graphite,.006);
      b.box(0,.006,-.3,.081,.082,.013,trim,.002);
    }
    b.tube(0,-(length+front)*.5,.035,length-front,graphite);
    b.tube(0,-length+.029,.04,.024,trim);
    b.tube(0,-length,.034,.011,rubber);
    b.tube(0,-length-.005,.014,.003,lamp);
    if(id===5)b.tube(.124,-.083,.044,.329,graphite);
  }
  return b.mesh(mat,true);
}

export function createAstronaut(characterIndex,friendly){
  const m=shellMaterial(), id=characterIndex??0;
  const accent=suitAccent(id);
  const signal=friendly?cyan:glow(0xff3734,2.8);
  const actor=new THREE.Group(), pelvis=new THREE.Group(), torso=pressureSuit(id,accent,signal,m);
  actor.add(pelvis);pelvis.add(torso);
  const head=helmet(id,accent,signal,m), arms=sleeves(accent,signal,m);
  head.position.set(0,.697,-.024);arms.position.set(0,.472,0);
  torso.add(head,arms);
  const lower=legPair(accent,m);
  for(const leg of lower) pelvis.add(leg.hip);
  const jets=new Batch();
  for(const s of sides){
    jets.rod([s*.155,0,.217],[s*.176,-.411,.274],.054,cyan,.016);
    jets.rod([s*.155,0,.217],[s*.155,-.194,.275],.063,white,.01);
  }
  const boost=jets.mesh(m);boost.position.y=.073;torso.add(boost);
  const flash=flare(m);arms.add(flash);
  const gait={};
  let prop,current=-1,previousJet=100,ignite=0,bend=0,time=0,forward=0,sideways=0;
  actor.update=(p,dt,{firing=99,healing=99}={})=>{
    const slot=p.loadout?.[p.slot]??0;
    if(slot!==current){
      prop?.removeFromParent();
      prop?.geometry.dispose();
      prop=carried(slot,m);arms.add(prop);
      prop.position.set(.105,-.028,-.322);
      if(slot>=8)prop.position.y=-.077;
      flash.position.copy(prop.position);flash.position.z-=gear[slot][0];
      current=slot;
    }
    const dx=p.x-(gait.x??p.x),dz=p.z-(gait.z??p.z),yaw=p.yaw??0;
    const size=Math.max(.0001,Math.hypot(dx,dz));
    forward=THREE.MathUtils.damp(forward,-(dx*Math.sin(yaw)+dz*Math.cos(yaw))/size,15,dt);
    sideways=THREE.MathUtils.damp(sideways,(dx*Math.cos(yaw)-dz*Math.sin(yaw))/size,15,dt);
    const {speed,step}=stride(p,gait,dt),walk=clamp(speed/4.7,0,1),sprint=clamp((speed-5.6)/2.65,0,1);
    const air=p.grounded===false, kick=Math.exp(-firing*21);
    const heal=healing<.84?Math.sin(pi*healing/.84):0;
    const reload=p.reload>0?Math.sin(pi*clamp(p.reload/WEAPONS[slot].reload,0,1)):0;
    const slash=slot>=8&&firing<.32?Math.sin(pi*firing/.32):0;
    time+=dt;
    bend=THREE.MathUtils.damp(bend,p.sneak?1:0,24,dt);
    pelvis.position.y=.922-.423*bend+(air?0:(Math.cos(step*2)-1)*walk*.024+.003*Math.sin(time*2.2));
    pelvis.position.x=.023*Math.sin(step)*walk;
    torso.rotation.x=-.064*walk-.29*bend-.15*sprint;
    torso.rotation.z=.028*Math.cos(step)*walk-.064*sideways;
    torso.rotation.y=.083*Math.sin(step)*walk+.065*sideways;
    head.rotation.x=(p.pitch||0)*.78-torso.rotation.x;
    arms.rotation.set(clamp((p.pitch||0)*.85-torso.rotation.x,-1.15,1.2)+.083*kick+.23*heal+.17*reload-.17*sprint,
      .15*reload+.39*slash-torso.rotation.y,-.26*reload-.22*heal-.11*sprint);
    prop.position.z=-.322+.032*kick-.059*slash;
    flash.visible=slot<8&&firing<.064;
    flash.rotation.z=time*35;
    flash.scale.setScalar(1.23-firing*16);
    if(p.jet<previousJet)ignite=.18;
    previousJet=p.jet??100;
    boost.visible=air&&(ignite-=dt)>0;
    boost.scale.y=.9+.14*Math.sin(time*72);
    // Two-link leg solve keeps the boots close to floor height during sneak.
    for(const {s,hip,knee,ankle} of lower){
      const reach=s*Math.sin(step)*walk;
      const lift=air?(s===1?.238:.117):Math.max(0,Math.cos(step)*s)*walk*.157;
      const z=air?s*.126:.082*s+.27*reach*forward*(1-bend*.59);
      const y=pelvis.position.y-.09-lift;
      const hinge=Math.acos(clamp(Math.hypot(y,z)/.842,0,1));
      const hipPitch=hinge-Math.atan2(z,y);
      hip.rotation.x=hipPitch;
      hip.rotation.z=s*(.069+.178*bend)+.14*sideways*reach;
      ankle.rotation.z=-hip.rotation.z*.75;
      knee.rotation.x=-2*hinge;
      ankle.rotation.x=2*hinge-hipPitch-(air?.4:lift);
    }
  };
  actor.dispose=release;
  return actor;
}
