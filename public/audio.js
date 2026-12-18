import {config,toast} from './ui.js'
import {takes} from './cues.js'
let library
const alternate=Array(10).fill(0)
function playTake(id,level,pan,range=0){
 if(!ctx||!library)return false
 const [offset,duration]=takes[2*id+(alternate[id]^=1)]
 const src=ctx.createBufferSource(),gain=ctx.createGain(),lr=ctx.createStereoPanner()
 const filter=ctx.createBiquadFilter()
 src.buffer=library
 const speed=[1.02,.92,.89,1.08,1.06,.82,1.07,.88,1,.98][id]*(.98+Math.random()*.04)
 src.playbackRate.value=speed
 filter.type='lowpass'
 filter.frequency.value=Math.max(1300,15600/(1+range*.083))
 gain.gain.value=level
 lr.pan.value=pan
 src.connect(filter).connect(gain).connect(lr).connect(mix.effects)
 src.start(ctx.currentTime,offset)
 src.stop(ctx.currentTime+duration/speed)
 return true
}
let ctx,noise,mix={},step=0,playing=false,next=0,inMatch=false
export function unlock(){
 if(!window.AudioContext)return
 if(!ctx){
   ctx=new AudioContext({latencyHint:'interactive'})
   fetch('./field.wav').then(r=>r.arrayBuffer()).then(b=>ctx.decodeAudioData(b)).then(b=>library=b).catch(()=>{})
   noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate)
   let a=noise.getChannelData(0)
   for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1
   const compressor=ctx.createDynamicsCompressor()
   compressor.connect(ctx.destination)
   for(const k of ['effects','music','ui']){mix[k]=ctx.createGain();mix[k].connect(compressor)}
   volume();setInterval(loop,120)
 }
 if(ctx.state==='suspended')ctx.resume().catch(()=>{})
}
export function volume(match=inMatch){
 inMatch=match
 if(!ctx)return
 playing=!match&&!config.muted
 for(const [k,node] of Object.entries(mix)){
   const v=k==='music'&&!playing?0:config[k]*config.master/10000
   node.gain.setTargetAtTime(v,ctx.currentTime,k==='music'?.15:.025)
 }
}
function tone(hz,end,duration,level,type='sine',bus='effects',delay=0,attack=.004,pan=0){
 if(!ctx||!mix[bus])return
 const start=ctx.currentTime+delay,g=ctx.createGain()
 const src=type==='noise'?ctx.createBufferSource():ctx.createOscillator()
 let pitch
 if(type==='noise'){
   src.buffer=noise;src.loop=true
   const filter=ctx.createBiquadFilter();filter.type='lowpass'
   src.connect(filter).connect(g);pitch=filter.frequency
 }else{
   src.type=type;src.connect(g);pitch=src.frequency
 }
 pitch.setValueAtTime(hz,start);pitch.exponentialRampToValueAtTime(end,start+duration)
 g.gain.setValueAtTime(.00001,start);g.gain.linearRampToValueAtTime(level,start+attack);g.gain.exponentialRampToValueAtTime(.00001,start+duration)
 if(pan){let st=ctx.createStereoPanner();st.pan.value=pan;g.connect(st).connect(mix[bus])}else g.connect(mix[bus])
 if(type==='noise')src.start(start,Math.random()*.9)
 else src.start(start)
 src.stop(start+duration+.02)
}
function loop(){
 if(!playing||ctx.state!=='running')return
 if(next<ctx.currentTime)next=ctx.currentTime+.01
 while(next<ctx.currentTime+.24){
   const at=next-ctx.currentTime,bar=Math.floor(step/16)%4,n=step%16
   const root=[73.42,58.27,87.31,65.41][bar]
   if(!n){
     for(const [i,m] of [1,2,3,4,bar===0?4.7568:5.04].entries())tone(root*m,root*m*1.001,8,.16/(i+1),'sine','music',at,.83)
     tone(root*2.003,root*2.003,9,.036,'triangle','music',at,1)
   }
   if(n%4===0)tone(92,39,1.6,.085,'sine','music',at,.045)
   let note=[4,0,6,8,0,9,0,6,12,0,9,8,0,6,0,0][n]
   if(note){
     tone(root*note,root*note*.999,2,.042,'sine','music',at,.04,.45*Math.sin(step))
     tone(root*note,root*note,1.7,.014,'sine','music',at+.45,.06,-.55)
   }
   step++;next+=.31
 }
}
export const click=()=>{tone(1400,690,.12,.13,'sine','ui');tone(340,118,.14,.07,'triangle','ui')}
export function chime(win=true){
 ;(win?[294,440,587]:[293,246,196]).forEach((n,i)=>tone(n,n,1.2,.15,'triangle','ui',i*.12,.04))
}
export function effect(e,own,dist=0,pan=0){
 const l=own?1:.63/(1+dist*.076)
 if(e.type==='shot'){
   const bass=[166,145,92,255,129,85,248,143,455,337][e.weapon]*(.96+.08*Math.random())
   if(e.weapon>=8){tone(3400,210,.38,.6*l,'noise','effects',0,.065,pan);return}
   if(playTake(e.weapon,1.1*l,pan,own?0:dist)){
     // A short, close mechanical return sits above the recorded outdoor tail.
     if(own){
       tone(3800,1250,.079,.12,'noise','effects',.048,.003,.32)
       tone(154,60,.142,.19,'sine','effects',.008,.002)
       if(e.hit)confirmHit()
     }
     return
   }
   const detail=own?1:1/(1+dist*.032)
   const tail=[.66,.78,1.1,.43,.64,1.35,.37,.74][e.weapon]
   tone(bass*1.6,46,.14+tail*.16,.6*l,'triangle','effects',0,.002,pan)
   tone(9300*detail,670,.12,.76*l,'noise','effects',0,.001,pan)
   tone(3000*detail,96,tail*.68,.61*l,'noise','effects',.006,.004,pan)
   tone(1300*detail,110,tail,.32*l,'noise','effects',.067,.015,-pan*.67)
   if(own)tone(5500,1600,.082,.16,'noise','effects',.046,.002,.34)
   if(own&&e.hit)tone(950,1900,.14,.19,'sine','effects',.035)
 }else if(e.type==='kill'&&own)tone(430,960,.39,.27)
 else if(e.type==='grenade'){tone(140,28,1.25,l,'sine');tone(4500,100,1.9,l*1.6,'noise')}
 else if(e.type==='flash'){tone(6300,2200,1.1,l,'noise');tone(2000,1760,1.2,.05)}
 else if(e.type==='reload'&&own){
   for(const [t,v] of [[.04,.23],[.19,.34],[.58,.48],[.64,.15],[.84,.32]]){
     const at=t*(e.duration||1.7)
     tone(6600,460,.14,v,'noise','effects',at,.003,.25)
     tone(850,110,.075,v*.5,'triangle','effects',at+.009,.002,.23)
   }
 }
 else if(e.type==='heal'&&own)tone(252,920,1,.16)
 else if(e.type==='plant'||e.type==='defuse')chime(e.type==='defuse')
}
let boot=1
export const confirmHit=(crit=false)=>{
 if(crit){
   tone(1680,2550,.11,.15,'sine','effects',0)
   tone(2200,3100,.13,.11,'triangle','effects',.02)
 }else tone(1150,1850,.12,.11,'sine','effects',.018)
}
export const calloutPing=()=>tone(780,1060,.08,.07,'triangle','ui')
export const foot=()=>{
 boot=-boot
 if(playTake(boot>0?8:9,.23,.15*boot))return
 const f=.9+.2*Math.random()
 tone(520*f,70,.19,.47,'noise','effects',0,.01,.12*boot)
 tone(118*f,46,.16,.15)
 tone(3200*f,480,.21,.09,'noise','effects',.021,.025,.21*boot)
}
export const thrust=()=>tone(1200,350,.4,.34,'noise','effects',0,.065)
export const tick=()=>tone(897,897,.15,.13)
const maleVoice=/\b(male|david|mark|guy|andrew|christopher|brian|eric|roger|steffan|ryan|george|daniel|alex|fred|rishi|madhur|hemant|prabhat|kalpit|keita|ichiro|naoki|otoya|antonio|fabio|julio|donato|nicolau|valerio|henri|paul|claude|alain|jerome|thomas|remy|dmitry|pavel|maksim|yuri)\b/i
const femaleVoice=/\b(female|zira|aria|jenny|ava|emma|michelle|ana|sara|samantha|victoria|karen|moira|tessa|lekha|swara|kalpana|heera|neerja|ananya|kavya|nanami|haruka|ayumi|sayaka|kyoko|aiko|mayu|shiori|francisca|maria|heloisa|thalita|brenda|donata|giovanna|leila|hortense|denise|julie|eloise|brigitte|amelie|celeste|charline|irina|svetlana|dariya|milena|katya)\b/i
const voiceGender=name=>maleVoice.test(name)?'m':femaleVoice.test(name)?'f':null
export function pickVoice(voices,lang,gender){
 const base=lang.split('-')[0]
 const pool=voices.filter(v=>v.lang===lang||v.lang?.split('-')[0]===base)
 if(!pool.length)return {voice:null,matched:false}
 let best=pool[0],bestScore=-999,bestMatched=false
 for(const v of pool){
   const g=voiceGender(v.name||'')
   let score=(v.lang===lang?10:0)+(/natural|online|google/i.test(v.name||'')?2:0)
   if(g===gender)score+=25
   else if(g&&g!==gender)score-=25
   if(score>bestScore){bestScore=score;best=v;bestMatched=g===gender}
 }
 return {voice:best,matched:bestMatched}
}
export function speak(h,preview=false){
 const captions=()=>{if(preview)toast('No matching voice is installed. Dialogue will appear as subtitles.')}
 if(!window.speechSynthesis)return captions()
 if(!config.voice||!config.master){if(preview)toast('Dialogue is muted in audio settings.');return}
 speechSynthesis.cancel()
 const deliver=()=>{
   const voices=speechSynthesis.getVoices()
   const {voice,matched}=pickVoice(voices,h.lang,h.gender)
   if(voices.length&&!voice)return captions()
   const u=new SpeechSynthesisUtterance(h.line)
   u.lang=h.lang;u.volume=config.master*config.voice/10000
   if(voice)u.voice=voice
   const g=voice?voiceGender(voice.name||''):null
   if(h.gender==='m'){
     u.pitch=matched?.94:g==='f'?.68:.74
     u.rate=.93
   }else{
     u.pitch=matched?1.05:g==='m'?1.28:1.08
     u.rate=.96
   }
   u.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))captions()}
   speechSynthesis.speak(u)
 }
 if(!speechSynthesis.getVoices().length){
   let done=false
   const once=()=>{if(done)return;done=true;speechSynthesis.removeEventListener?.('voiceschanged',once);deliver()}
   speechSynthesis.addEventListener?.('voiceschanged',once)
   setTimeout(once,200)
 }else deliver()
}
