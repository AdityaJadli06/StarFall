// Fractal profiles joined in a continuous ring outside the play space.
// Shared index buffers keep all the distant ridges in a single draw.
import * as T from '/vendor/three.module.js';
import {random} from './cosmos.js';
function noise2D(seed){
  const rand=random(seed),field=Float32Array.from({length:65536},()=>rand());
  const at=(x,y)=>field[(x&255)+((y&255)<<8)];
  return (x,y)=>{
    const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
    const sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy);
    return (at(ix,iy)*(1-sx)+at(ix+1,iy)*sx)*(1-sy)+(at(ix,iy+1)*(1-sx)+at(ix+1,iy+1)*sx)*sy;
  };
}

export function ridgeline(scene,id,S){
  const noise=noise2D(112+id*32),n=340,rings=22;
  const verts=[],col=[],uv=[],idx=[];
  const tints=[
   [0x17283b,0xe8f6ff],[0x291817,0xa35b3d],[0x241e2d,0x927c91],[0x252a31,0xbebcbd],
   [0x02212e,0xa2eeee],[0x421d18,0xce754a],[0x0f1028,0x5f6798]
  ][id];
  const dark=new T.Color(tints[0]),stone=new T.Color(tints[1]),color=new T.Color();
  const height=[34,28,17,21,44,31,24][id];
  for(let r=0;r<rings;r++)for(let i=0;i<=n;i++){
    const t=r/(rings-1),u=i/n;
    const a=u*Math.PI*2,dist=S+33+t*81;
    const x=dist*Math.cos(a),z=dist*Math.sin(a);
    const shape=noise(x*.022,z*.022);
    let frequency=.033,amplitude=.38,v=0;
    for(let k=0;k<5;k++){
      const crag=1-Math.abs(noise(x*frequency,z*frequency)*2-1);
      v+=amplitude*crag*crag;
      frequency*=2.17;
      amplitude*=.51;
    }
    const ramp=Math.sin(Math.PI*t)**.96;
    const h=-19+ramp*(20+height*(.55*shape+v-.18));
    verts.push(x,h,z);
    const frost=T.MathUtils.smoothstep(h+9*v,height*.22,height*.94);
    color.copy(dark).lerp(stone,Math.min(1,.05+.25*v+.78*frost)).multiplyScalar(.60+noise(x*1.16,z*1.16)*.58);
    col.push(color.r,color.g,color.b);
    uv.push(u*14,t*3+h*.022);
    if(r<rings-1&&i<n){
      const k=r*(n+1)+i;
      idx.push(k,k+1,k+n+1,k+1,k+n+2,k+n+1);
    }
  }
  const g=new T.BufferGeometry();
  for(const [k,a,dim] of [['position',verts,3],['color',col,3],['uv',uv,2]])
    g.setAttribute(k,new T.Float32BufferAttribute(a,dim));
  g.setIndex(idx);g.computeVertexNormals();
  const side=384;
  const texels=new Uint8Array(side*side*4);
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const a=noise(i/64,j/64),b=noise(i/22+5*a,j/11),c=noise(i/4,j/4+b);
    const base=100+68*(1-Math.abs(2*b-1))+c*57+noise(i,j)*30;
    const pos=(j*side+i)*4;
    texels[pos]=texels[pos+1]=texels[pos+2]=base;texels[pos+3]=255;
  }
  const map=new T.DataTexture(texels,side,side);
  map.wrapT=map.wrapS=T.MirroredRepeatWrapping;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  const mat=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.85,bumpMap:map,bumpScale:.16});
  scene.add(new T.Mesh(g,mat));
}
