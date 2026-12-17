// Deterministic celestial sky. Bake the expensive cloud + ring shading once per map.
import * as T from '/vendor/three.module.js';

export function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const shader = `
  varying vec3 ray;
  uniform sampler2D rng;
  uniform vec3 gasA, gasB, gasC, dust, starTint;
  uniform float burning, ring, lunar;
  float noise(vec2 p) {
    vec2 f=fract(p); f=f*f*(3.-2.*f);
    #if __VERSION__ >= 300
      return textureLod(rng, (floor(p)+f+.5)/256., 0.).r;
    #else
      return texture2D(rng, (floor(p)+f+.5)/256.).r;
    #endif
  }
  float fbm(vec2 p) {
    float a=.54;
    float v=0.;
    for(int i=0;i<5;i++){
      v += a*noise(p);
      p=mat2(1.82,-.99,.99,1.82)*p+14.;
      a*=.50;
    }
    return v;
  }
  vec3 planet(vec3 col, vec3 rd, vec3 center, float radius, float first) {
    vec3 axis = normalize(vec3(.26,.94,first>.5 ? -.22 : -.12));
    vec3 toLight = normalize(vec3(-.86,.55,.54));
    float z = dot(rd,center);
    if(z<=0.)return col;
    vec3 uv = rd*z-center;
    float rho = length(uv) / radius;
    float h = sqrt(max(1.-rho*rho,0.));
    float hitDist = z-radius*h;
    float ignition=first*burning;
    vec3 halo=mix(gasC,vec3(.52,.71,1.),1.-first);
    if(rho<3.0) {
      float rim = max(0.,rho-1.);
      col+=halo*(.075*exp(-rim*8.)+.35*exp(-rim*60.)+.47*exp(-rim*255.));
      col+=ignition*vec3(1.,.32,.02)*exp(-rim*5.);
    }
    if(rho<1.002) {
      vec3 n=normalize(uv/radius-rd*h);
      vec2 px=vec2(n.x+0.29*n.z,dot(n,axis));
      float light=dot(n,toLight);
      vec3 body;
      float a=fbm(px*6.);
      float b=fbm(px*32.);
      float c=fbm(px*220.);
      if(ignition>.1){
        float plume=fbm(28.*px+vec2(a,b)*3.);
        body = mix(vec3(.95,.11,.002),vec3(1.,.94,.55),clamp(1.55*a+b+.49*c+plume*.5-1.,0.,1.));
        body+=h*vec3(0.,.18,.09);
      }else if(first>.5){
        float lat = px.y + .032*a+.009*b + .025*fbm(px*10.+a*5.);
        float clouds=fbm(vec2(px.x*5.,lat*88.))+.19*(c-.45);
        float bands=fbm(vec2(px.x,lat*16.));
        body = mix(gasA,gasB,smoothstep(.24,.8,bands*1.3+clouds*.45-.38));
        body = mix(body,gasC,smoothstep(.4,.86,clouds)*.8);
      }else{
        float f=fbm(px*3.5)+.15*b;
        vec3 rock=mix(vec3(.055,.095,.18),vec3(.52,.56,.61),smoothstep(.42,.68,f))*(.25+b+c*.6);
        float coast=smoothstep(.581,.593,f+.08*b+.02*c);
        vec3 water=mix(vec3(.004,.035,.10),vec3(.02,.11,.23),smoothstep(.43,.60,f+.08*b));
        vec3 land=mix(vec3(.067,.131,.097),vec3(.42,.31,.19),smoothstep(.28,.85,b*.72+c*.28));
        vec3 sea=mix(water,land*(.37+c),coast);
        float cloud=fbm(5.*px+2.2*vec2(a,b*.31));
        cloud=smoothstep(.44,.81,.92*cloud+.53*(b-.45)+.34*c);
        vec3 cloudLayer=mix(sea,vec3(.80,.87,.94)*(.45+c),cloud);
        body=mix(rock,cloudLayer,lunar);
      }
      if(ignition<.1) {
        float edgeLight=smoothstep(-.30,.85,light);
        body*= (.025+edgeLight*1.25);
        body+= halo*pow(1.-h,2.5)*(.18+1.65*edgeLight);
        body+=vec3(.002,.005,.025);
      }
      col=mix(col,body,1.-smoothstep(.996,1.002,rho));
    }
    if(first>.5 && ring>.05){
      float t=dot(center,axis)/dot(rd,axis);
      vec3 rel=(t*rd-center)/radius;
      float d=length(rel);
      if(d>1.22 && d<2.2 && t>0. && (rho>1. || t<hitDist)){
        float stripes = noise(vec2(d*236.,2.))*.36+noise(vec2(d*28.,10.))*.6;
        stripes*=smoothstep(1.22,1.3,d)*(1.-smoothstep(2.,2.2,d));
        stripes*=smoothstep(.014,.024,abs(d-1.77));
        stripes*=smoothstep(.002,.011,abs(d-1.53));
        float shade=step(0.,dot(rel,toLight))+.14+smoothstep(.94,1.05,length(cross(rel,toLight)));
        col=mix(col,gasC*.58+vec3(.23,.17,.12),stripes*ring*min(1.,shade));
      }
    }
    return col;
  }
  void main() {
    vec3 rd=normalize(ray);
    // The training range always starts on the south platform, facing Earth.
    if(lunar>.5)rd.xz*=-1.;
    vec2 uv=vec2(rd.x+.07*rd.z, rd.y+.37*rd.z-.16*rd.x);
    float a=fbm(uv*3.);
    float b=fbm(uv*11.+a*3.);
    float c=fbm(uv*62.+4.*b);
    float f=abs(uv.y-.27+.65*(a-.48)+.17*(b-.42)+.02*(c-.45));
    vec3 col=vec3(.0025,.0055,.016) + dust*.020*max(0.,1.-abs(rd.y*3.));
    float gas=pow(max(.0,.55*a+.73*b+.48*c-.31),3.);
    col+=mix(dust,starTint,pow(b,3.)) * (.045*gas + exp(-f*6.)*(.022+.27*gas));
    col+=starTint*exp(-f*45.)*.22*gas;
    vec3 sun=normalize(vec3(-.86,.55,.54));
    float s=length(rd-sun);
    float glint=exp(-120.*abs(rd.y-sun.y))*exp(-5.*s);
    col+=starTint*(.13*exp(-s*6.)+.7*exp(-s*22.)+.36*glint);
    col+=vec3(.93,.88,.74)*(1.-smoothstep(.011,.018,s));
    col=planet(col,rd,normalize(vec3(-.46,.51,1.)), mix(.36,.22,burning),1.);
    col=planet(col,rd,normalize(vec3(.38,.47,-1.)),.315,0.);
    float haze=exp(-5.6*abs(rd.y))*(.28+.43*a+.55*b+.12*c);
    col+=mix(dust,starTint,.22+.41*burning)*haze*.28;
    gl_FragColor=vec4(col,1.);
  }
`;

export function cosmos(renderer, scene, id, low) {
  const rand=random(27+id);
  const noise = new T.DataTexture(Uint8Array.from({length:65536},()=>rand()*256),256,256,T.RedFormat);
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.magFilter=noise.minFilter=T.LinearFilter;
  noise.needsUpdate=true;
  const [gasA, gasB, gasC, dust, starTint] = [
    [0x173a76,0x378cd4,0xb1efff,0x4987f7,0xffdfa9],
    [0x4a1710,0xc9591a,0xffba66,0xe05324,0xffbd7b],
    [0x401b62,0xc259c6,0xffb8fa,0x9d60ed,0x72c7ff],
    [0x25385b,0x709fb8,0xb3edff,0x20668e,0xffe0aa],
    [0x002861,0x0faac1,0x9ffde8,0x1283a7,0x81f9ed],
    [0x6d2a23,0x9d5744,0xf6b678,0xb8683d,0xffd9bb],
    [0x282138,0x9a7040,0xf2cf8e,0x544288,0xb8ccff]
  ][id].map(v=>({value:new T.Color(v)}));
  const mat=new T.ShaderMaterial({
    vertexShader:'varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:shader, side:T.BackSide,
    uniforms:{gasA,gasB,gasC,dust,starTint,rng:{value:noise},burning:{value:+(id===1)},lunar:{value:+(id===3)},ring:{value:[.52,0,1,.16,.12,0,.98][id]}}
  });
  const rt=new T.WebGLCubeRenderTarget(low?384:768,{colorSpace:T.SRGBColorSpace,depthBuffer:false});
  const sky=new T.Scene();
  const box=new T.BoxGeometry(2,2,2);
  sky.add(new T.Mesh(box,mat));
  new T.CubeCamera(.1,5,rt).update(renderer,sky);
  scene.background=rt.texture;
  mat.dispose();noise.dispose();box.dispose();

  // Star points stay sharp when the player zooms in.
  const pos=[], colors=[], v=new T.Vector3();
  const primary=new T.Vector3(-.46,.51,1).normalize();
  const moon=new T.Vector3(.38,.47,-1).normalize();
  if(id===3){
    for (const center of [primary,moon])center.set(-center.x,center.y,-center.z);
  }
  for(let i=0;i<14000;i++) {
    const lon=rand()*2*Math.PI;
    v.set(Math.sin(lon),rand()*2-.24,Math.cos(lon)).normalize();
    if(v.dot(primary)>Math.sqrt(1-(id===1?.22:.36)**2)-.002 || v.dot(moon)>.947)continue;
    const intensity=.1+Math.pow(rand(),6)*.85;
    pos.push(v.x*430,v.y*430,v.z*430);
    colors.push(intensity*(.6+rand()*.38),intensity*(.76+rand()*.21),intensity);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const stars=new T.Points(g,new T.PointsMaterial({vertexColors:true,sizeAttenuation:false,size:1.1,
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,toneMapped:false}));
  stars.renderOrder=-10;
  scene.add(stars);
  // An artificial hangar environment gives the visor and suit metallic highlights.
  const dim=128, data=new Float32Array(dim*dim*2*4);
  for(let y=0;y<dim;y++) for(let x=0;x<2*dim;x++) {
    const h=y/dim, u=x/(2*dim);
    const light=h>.72&&h<.79&&Math.abs((u*6)%1-.5)<.24;
    const strip=h>.35&&h<.63&&Math.abs(u-.38)<.014;
    const ridge=.49+.022*Math.sin(47*u)+.054*Math.max(0,Math.sin(u*83));
    const port=h>ridge&&h<ridge+.022&&((u*41)%1)<.68;
    const deck=h<.44?.08+.06*Math.sin(36*u)**4+.09*Math.pow(1-h,3):.075;
    const level=light?2.36:strip?1.8:port?4.8:h<ridge?deck:h<.7?.245:.081;
    const warm=strip||port&&id===1;
    data.set([level*(warm?1.25:.79),level,level*(warm?.54:1.33),1],4*(x+y*dim*2));
  }
  const env=new T.DataTexture(data,dim*2,dim,T.RGBAFormat,T.FloatType);
  env.mapping=T.EquirectangularReflectionMapping;
  env.needsUpdate=true;
  scene.environment=env;
  return {stars,dispose(){env.dispose();rt.dispose();}};
}
