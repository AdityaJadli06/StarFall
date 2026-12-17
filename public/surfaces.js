// Calibrate the four tiles of the hull atlas for use under moving light.
// No network textures. Loading the world module during lock-in warms the atlas.
import * as T from '/vendor/three.module.js';
import {random} from './cosmos.js';
const atlas=new Image();
atlas.src=new URL('./hull.png',import.meta.url).href;
export const surfaceReady=atlas.decode().catch(()=>{});
function texture(size){
  const el=document.createElement('canvas');
  el.height=el.width=size;
  const tex=new T.CanvasTexture(el);
  tex.anisotropy=4;tex.wrapT=tex.wrapS=T.RepeatWrapping;
  return tex;
}
function stencil(c,name,bay) {
  // Labels on the clean part of the maintenance and cargo panels.
  c.save();
  if(bay){
    c.fillStyle='#333b43da';c.fillRect(32,110,576,185);
    c.fillStyle='#ffd173';c.fillRect(42,133,10,128);
    c.beginPath();
    c.moveTo(567,143);c.lineTo(596,203);c.lineTo(567,263);c.lineTo(545,263);
    c.lineTo(574,203);c.lineTo(545,143);c.closePath();c.fill();
    c.fillStyle='#eeede7';c.font='900 97px Arial';
    c.fillText(name.toUpperCase(),72,221,443);
    c.font='bold 24px Arial';c.fillText('ORBITAL  /  LOGISTICS      08',78,262,428);
    c.fillStyle='#20242b77';c.fillRect(32,300,576,4);
  }else{
    c.fillStyle='#24283190';c.font='900 110px Arial';
    c.fillText('06',339,168,154);
    c.fillRect(345,188,136,5);
    c.font='bold 17px Arial';c.fillText('U  /  SERVICE',345,219);
  }
  c.restore();
}
function buildMaps(maps,tile,variant,name){
  const [map,norm,finish]=maps,w=map.image.width,h=w;
  const ctx=map.image.getContext('2d',{willReadFrequently:true}),rand=random(17+tile*21+variant);
  const sx=atlas.naturalWidth*.5, sy=atlas.naturalHeight*.5;
  if(sx)ctx.drawImage(atlas,(tile%2)*sx+1,(tile>>1)*sy+1,sx-2,sy-2,0,0,w,h);
  if(variant===1)stencil(ctx,name,true);
  if(variant===2)stencil(ctx,name,false);
  const source=ctx.getImageData(0,0,w,h), rgba=source.data;
  const rgbaNorm=ctx.createImageData(w,h), rgbaFinish=ctx.createImageData(w,h);
  const nm=rgbaNorm.data,fm=rgbaFinish.data;
  // Directional relief from neighboring luminance with a wider slope around
  // seams, plus an independent wear/roughness mask for metallic highlights.
  const heights=new Float32Array(w*h);
  for(let n=0;n<w*h;n++)heights[n]=(rgba[4*n]+2*rgba[4*n+1]+rgba[4*n+2])/1020;
  for(let y=0,n=0;y<h;y++){
    const dirt=tile===3?1:1-.33*(y/h)**6;
    const lo=y? -w:w*(h-1),hi=y<h-1?w:-w*(h-1);
    const farLo=y>2?-w*3:0,farHi=y<h-3?w*3:0;
    for(let x=0;x<w;x++,n++){
      const i=n*4,l=heights[n],edge=tile===3?1:Math.min(1,.68+Math.min(x,w-x,y,h-y)*.028);
      const gr=rand()-.5;
      const value=edge*dirt;
      rgba[i]=rgba[i]*value+gr*6;
      rgba[i+1]=rgba[i+1]*value+gr*6;
      rgba[i+2]=rgba[i+2]*value+gr*6;
      const l1=x?n-1:n+w-1,r1=x<w-1?n+1:n-w+1;
      const scale=tile===3?.69:1.03;
      const gx=scale*(heights[l1]-heights[r1]+(x>2&&x<w-3?(heights[n-3]-heights[n+3])*.39:0));
      const gy=scale*(heights[n+hi]-heights[n+lo]+.39*(heights[n+farHi]-heights[n+farLo]));
      const s=127/Math.sqrt(1+gx*gx+gy*gy);
      nm[i]=128+s*gx;nm[i+1]=128+s*gy;nm[i+2]=128+s;nm[i+3]=255;
      fm[i]=255;
      fm[i+1]=202-l*74+19*gr;
      fm[i+2]=160-l*133+18*gr;
      fm[i+3]=255;
    }
  }
  ctx.putImageData(source,0,0);
  norm.image.getContext('2d').putImageData(rgbaNorm,0,0);
  finish.image.getContext('2d').putImageData(rgbaFinish,0,0);
  for(const tex of maps)tex.needsUpdate=true;
}
export function plating(tile,variant=0,name='',repeat=1){
  const maps=[texture(640),texture(640),texture(640)];
  const [map,normalMap,roughnessMap]=maps;
  map.colorSpace=T.SRGBColorSpace;
  for(const tex of maps)tex.repeat.set(repeat,repeat);
  const mat=new T.MeshStandardMaterial({map,normalMap,roughnessMap,metalnessMap:roughnessMap,
    roughness:tile===3?.91:1,metalness:tile===3?.97:.86});
  mat.dithering=true;
  if(atlas.complete&&atlas.naturalWidth)buildMaps(maps,tile,variant,name);
  else{
    // If the remote host is still sending the atlas, show neutral panels.
    for(const [i,c] of ['#b6b7bb','#8080ff','#ff8433'].entries()){
      const ctx=maps[i].image.getContext('2d');ctx.fillStyle=c;ctx.fillRect(0,0,640,640);
    }
    let active=true;
    mat.addEventListener('dispose',()=>{active=false});
    surfaceReady.then(()=>{if(active&&atlas.naturalWidth)buildMaps(maps,tile,variant,name)});
  }
  return mat;
}

