import {icons} from './icons.js'
import {MAPS,WEAPONS,HEROES} from '/shared.js'
export const $=s=>document.querySelector(s)
export function icon(k){return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[k]||''}</svg>`}
export const ib=(a,k,name)=>`<button type="button" data-do="${a}" title="${name}" aria-label="${name}" class="icon">${icon(k)}</button>`
export const btn=(a,label,i,disabled=false,cls='btn')=>`<button type="button" class="${cls}" ${disabled?'disabled':''} data-do="${a}">${label}${i?icon(i):''}</button>`
export const mini=(a,l,i,d=false)=>btn(a,l,i,d,'mini')
export const portrait=(i,cls='')=>`<div class="portrait ${cls}" style="background-position:${(i%4)*100/3}% ${i<4?0:100}%;--hero:${HEROES[i]?.color||'#fff'}"></div>`
export const modes={
 unranked:['Unranked','shield','5v5','Plant or defuse the nuke. Swap sides after 14 rounds. First to 15 wins, with overtime at 14–14.'],
 ranked:['Ranked','trophy','5v5','Same objective rules as Unranked. Gain 20 rating for a win or lose 20 for a loss or early exit.'],
 tdm:['Team Deathmatch','swords','5v5','Respawn alongside your team. Reach 60 eliminations or lead after eight minutes.'],
 dm:['Deathmatch','skull','Free for all','Every pilot for themselves. Reach 30 eliminations or lead after eight minutes.'],
 training:['Training','target','1–5 pilots','Practice movement and test your loadout against respawning targets on Luna. No time limit.'],
 custom:['Custom','sliders-horizontal','1–10 pilots','Configure rules, arena, score limit, teams, and bots. Invite up to 10 friends and swap sides.']
}
export const defaults={quality:'medium',shadows:true,fov:76,bob:true,stats:false,flashDim:false,master:75,music:30,effects:70,voice:75,ui:55,muted:false,color:'#65ffbd',size:7,gap:4,width:2,dot:true,sens:1,adsSens:.68,invert:false,
 keys:{forward:'KeyW',back:'KeyS',left:'KeyA',right:'KeyD',jump:'Space',run:'ShiftLeft',sneak:'KeyC',dash:'KeyQ',fire:'Mouse0',ads:'Mouse2',reload:'KeyR',use:'KeyE',heal:'KeyH',grenade:'KeyG',flash:'KeyF',primary:'Digit1',secondary:'Digit2',melee:'Digit3',loadout:'KeyB',board:'Tab',callout:'KeyV'}}
export const labels={forward:'Forward',back:'Back',left:'Left',right:'Right',jump:'Jump / jetpack',run:'Sprint',sneak:'Sneak',dash:'Dash',fire:'Fire',ads:'Aim',reload:'Reload',use:'Plant / defuse',heal:'Heal',grenade:'Grenade',flash:'Flash',primary:'Primary',secondary:'Sidearm',melee:'Knife',loadout:'Loadout',board:'Scoreboard',callout:'Team callout'}
defaults.keys.drills='KeyT'
labels.drills='Aim drills'
let prefs={}
try{prefs=JSON.parse(localStorage.sfPrefs||'{}')}catch{localStorage.removeItem('sfPrefs')}
export const config=Object.assign(structuredClone(defaults),prefs)
config.keys={...defaults.keys,...config.keys}
export function save(){localStorage.sfPrefs=JSON.stringify(config)}
export const keyName=k=>({Mouse0:'LMB',Mouse2:'RMB',Mouse1:'MMB',ShiftLeft:'Shift',ControlLeft:'Ctrl',AltLeft:'Alt'}[config.keys[k]]||config.keys[k].replace(/Key|Digit|Arrow/,''))
let timeout
export function toast(msg){
 const t=$('#toast');t.hidden=false;t.textContent=msg;clearTimeout(timeout);timeout=setTimeout(()=>t.hidden=true,3300)
}
export function reticle(){
 const {size,gap,width,dot,color}=config
 return `<svg class="reticle" viewBox="-28 -28 56 56" style="height:56px;width:56px;color:${color}"><path d="M${gap} 0h${size} M-${gap} 0h-${size} M0 ${gap}v${size} M0 -${gap}v-${size}" stroke="currentColor" stroke-width="${width}"/>${dot?'<circle r="1.3" fill="currentColor"/>':''}</svg>`
}
function opt(k,l,min=0,max=100,step=1){
 const v=config[k]
 const input=typeof v==='boolean'?`<button data-do="toggle/${k}" class="mini ${v?'active':''}">${v?'On':'Off'}</button>`:
 k==='quality'?`<select aria-label="${l}" data-pref="quality">${['low','medium','high'].map(x=>`<option ${v===x?'selected':''}>${x}</option>`).join('')}</select>`:
 k==='color'?`<input aria-label="${l}" type="color" data-pref="color" value="${v}">`:
 `<div class="row"><input aria-label="${l}" type="range" min="${min}" max="${max}" step="${step}" data-pref="${k}" value="${v}"><span class="mono">${v}</span></div>`
 return `<div class="opt">${l}${input}</div>`
}
export const tabs=(items,key,action)=>`<div class="tabs">${items.map(([k,name,i])=>`<button data-do="${action}/${k}" class="${key==k?'active':''}">${icon(i)} ${name}</button>`).join('')}</div>`
export function settings(k){
 const opts=(...items)=>`<div class="opts">${items.map(i=>opt(...i)).join('')}</div>`
 return tabs([['controls','Controls','keyboard'],['audio','Audio','volume-2'],['graphics','Graphics','monitor'],['crosshair','Crosshair','crosshair']],k,'pref')+({
 controls:opts(['sens','Sensitivity',.1,4,.05],['adsSens','Aim multiplier',.1,1.5,.01],['invert','Invert vertical look'])+`<small>Select a binding, then press a key or mouse button. Esc cancels.</small>
 <div class="bindings">${Object.entries(labels).map(([k,v])=>`<div class="opt">${v}${mini('bind/'+k,keyName(k))}</div>`).join('')}</div>`,
 audio:opts(['master','Master volume'],['effects','Combat effects'],['voice','Pilot dialogue'],['music','Menu music'],['ui','Interface sounds'],['muted','Mute menu music'])+'<p>Spoken dialogue uses the voices available in your browser. Subtitles always show the original line and its translation.</p>',
 graphics:opts(['quality','Render quality'],['fov','Field of view',55,100],['shadows','Shadows'],['bob','Movement bob'],['stats','Network diagnostics'],['flashDim','Dim flash effects'])+'<p>Lower the render quality or disable shadows to improve frame rate.</p>',
 crosshair:`<div class="preview">${reticle()}</div>`+opts(['size','Length',1,16],['width','Thickness',1,6],['gap','Gap',1,10],['color','Color'],['dot','Center dot'])
 }[k])+`<div class="row between">${mini('reset','Reset all settings','rotate-ccw')}<small>Changes save automatically</small></div>`
}
export function arsenal(slot,loadout,note){
 const items=WEAPONS.map((w,i)=>({...w,i})).filter(w=>w.slot===slot)
 const bar=(label,pct,val)=>`<div class="wstat"><span>${label}</span><i><b style="width:${pct}%"></b></i><small>${val}</small></div>`
 return tabs(loadout.map((i,s)=>[s,['Primary','Sidearm','Knife'][s]+' · '+WEAPONS[i].name,['crosshair','focus','zap'][s]]),slot,'slot')+
 `<p>${note}</p><div class="arsenal">${items.map(w=>{
   const dmg=w.pellets>1?w.damage+'×'+w.pellets:w.damage
   const dmgPct=Math.min(100,Math.round(w.damage*(w.pellets>1?4:1)/105*100))
   const rpm=Math.round(60/w.delay),rpmPct=Math.min(100,Math.round(rpm/870*100))
   const rngPct=Math.min(100,Math.round(w.range/110*100))
   return `<button data-do="equip/${w.i}" class="gear ${w.i===loadout[slot]?'picked':''}">
 <div class="row between"><div class="mono">${w.type==='machinegun'?'Machine gun':w.type}</div>${w.i===loadout[slot]?icon('check'):''}</div>
 <img alt="" src="gear/${w.i}.webp"><div class="row between"><h3>${w.name}</h3><span class="mono">${w.slot===2?'Melee':(w.auto?'Auto':'Single')+' / '+w.mag}</span></div>
 <div class="wstats">${bar('DMG',dmgPct,dmg)}${bar('RATE',rpmPct,rpm)}${bar('RNG',rngPct,w.range+'m')}</div></button>`}).join('')}</div>
 <div class="gadgets row">${icon('bomb')} Grenade ${icon('sun')} Flash ${icon('syringe')} Heal +50 ${icon('rocket')} Jetpack</div>`
}
