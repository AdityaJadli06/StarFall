import {MAPS,HEROES,canEquip,ROTATION} from '/shared.js'
import {$,icon,ib,mini,btn,portrait,modes,defaults,config,save,toast,reticle,settings,arsenal} from './ui.js'
import * as sound from './audio.js'
import {Game} from './game.js'
import {CloudSocket} from './cloud.js'
import {decode} from './wire.js'
import {rangeMenu} from './range.js'
let drillLevel=1,drillSeconds=30
const cloud=document.documentElement.hasAttribute('data-cloud')
const cloudUrl='https://starfall-orbit-7x2.keenhoneydew128.chatgpt.site/'
const page=$('#page'),modal=$('#modal'),nav=$('#nav')
let sharing=null,guest=location.protocol==='https:',retrySince=0
const partyHint=new URLSearchParams(location.hash.slice(1)).get('party')||sessionStorage.sfParty||''
let requestedParty=/^[A-Z2-9]{6}$/.test(partyHint)?partyHint:''
if(cloud&&location.hash)history.replaceState(null,'','/')
const linkForParty=()=>sharing?.link?sharing.link+'&party='+lobby.code:''
function statusLabel(){
 $('#status').textContent=cloud?'Cloud online':guest?'Online guest':sharing?.phase==='ready'?'Hosting online':sharing?'Local host':'Server online'
}
let ws,me,lobby,state,game,ping=0,mode='unranked',screen='',panel='',pref='controls',slot=0,binding='',slide=0,choice=0,selectionKey='',first14=false,topPilots=[],tutorialPending=false
let customCfg={active:false,rules:'tactical',map:-1,bots:true,goal:15}
const send=o=>{if(ws?.readyState===1)ws.send(JSON.stringify(o))}
const active=()=>state&&state.phase!=='select'
const mine=()=>state.players.find(p=>p.id===me.id)
const isLead=()=>lobby.leader===me.id
const err=e=>toast(e?.message||e)
window.addEventListener('pointerdown',()=>{sound.unlock();musicUI()},{once:true})
document.addEventListener('fullscreenchange',fullUI)
function fullUI(){$('[data-do=full]').innerHTML=icon(document.fullscreenElement?'minimize':'maximize')}
function musicUI(){
 const on=!config.muted&&navigator.userActivation.hasBeenActive
 $('#music').innerHTML=`<div class="album ${on?'running':''}"><i></i><i></i><i></i><i></i></div><div><div class="mono">${on?'Now playing':'Menu music'}</div><strong>Orbital Drift</strong></div>${icon(config.muted?'volume-x':'volume-2')}`
}
function slides(change=false){
 if(change){
   const s=$('#scene');s.style.backgroundImage='url('+['orbit','europa','io'][slide]+'.png)'
   s.classList.remove('changed');void s.offsetHeight;s.classList.add('changed')
 }
 $('#slides').innerHTML=`<div class="loc">${['Low Earth Orbit','Europa Station','Io Outpost'][slide]}<div class="bars">${[0,1,2].map(n=>`<i class="${slide===n?'on':''}"></i>`).join('')}</div></div>${ib('prev','chevron-left','Previous scene')}${ib('next','chevron-right','Next scene')}`
}
function setScreen(s){
 screen=s;document.body.dataset.screen=s
 if(s==='match')page.replaceChildren()
 $('#shell').hidden=s==='match';$('#scene').hidden=s==='match';$('#play').hidden=s!=='match'
 nav.innerHTML=s==='lobby'?`<button class="active" data-do="play">${icon('play')}Play</button><button data-do="pilots">${icon('users')}Pilots</button><button data-do="leaderboard">${icon('trophy')}Leaderboard</button><button data-do="tutorial">${icon('circle-help')}Tutorial</button>`:''
}
function register(){
 setScreen('profile')
 page.innerHTML=`<form id="register" autocomplete="off">
 <div class="over">${requestedParty?'Invited to party · '+requestedParty:'Pilot registration'}</div>
 <h1>Create profile<em></em></h1>
 <label>Game name<span class="field">${icon('user')}<input id="name" name="name" placeholder="Enter your game name" required maxlength="24" spellcheck="false"></span></label>
 <label>Unique username<span class="field">${icon('at-sign')}<input id="user" name="user" placeholder="Choose a username" required minlength="3" maxlength="18" pattern="[a-zA-Z0-9_]{3,18}" spellcheck="false"></span></label>
 <small class="help">3–18 letters, numbers or underscores</small>
 <button class="btn" type="submit" ${ws?.readyState===1?'':'disabled'}>${requestedParty?'Join party':'Enter lobby'} ${icon('arrow-right')}</button>
 <button type="button" class="restore" data-do="import">${icon('user')} Returning pilot? Load pilot file</button>
 <input type="file" id="passfile" accept=".starfall" hidden></form>`
}
function connect(){
 ws=cloud?new CloudSocket():new WebSocket(location.origin.replace(/^http/,'ws'))
 const socket=ws
 const timeout=setTimeout(()=>{if(socket===ws&&ws.readyState===0)ws.close()},10000)
 ws.onopen=()=>{
   clearTimeout(timeout)
   if(!cloud||!localStorage.sfToken)retrySince=0
   document.body.classList.add('online');statusLabel()
   if($('#register'))$('#register button[type=submit]').disabled=false
   if(localStorage.sfToken) send({t:'resume',token:localStorage.sfToken})
   else if(screen!=='profile')register()
   pingHost()
 }
 ws.onclose=e=>{
   clearTimeout(timeout)
   if(ws!==socket)return
   const enter=$('#register button[type=submit]')
   if(enter)enter.disabled=true
   document.body.classList.remove('online');$('#status').textContent='Reconnecting'
   if(!retrySince)retrySince=Date.now()
   if(e.code===4004||Date.now()-retrySince>=20000){
     disposeGame();state=lobby=null;setScreen('profile')
     $('#status').textContent='Offline'
     page.innerHTML=`<section style="max-width:440px"><h2>${e.code===4004?'Hosting ended':'Connection lost'}</h2><p style="margin:18px 0">${cloud?'Check your connection and retry. Your pilot is saved.':'Play online or restart Play Starfall.cmd to use this local server.'}</p>${btn('restore','Retry','rotate-ccw')}${cloud?'':'<br><a class="mini" href="'+cloudUrl+'">Play online</a>'}${me?'<br>'+mini('backup','Save pilot file','user'):''}</section>`
   }else if(e.code===4001){
     disposeGame();state=lobby=null;setScreen('profile')
     $('#status').textContent='Session moved'
     page.innerHTML=`<section><h2>Session moved</h2><p>This pilot is active in another window.</p><br>${btn('restore','Play here','arrow-right')}</section>`
   }else{
     if(game)game.release()
     toast('Connection interrupted. Reconnecting…')
     setTimeout(connect,1350)
   }
 }
 ws.onmessage=e=>{if(socket===ws)message(decode(JSON.parse(e.data)))}
}
const pingHost=()=>send({t:'ping',time:Date.now()})
setInterval(pingHost,1500)
function message(m){
 switch(m.t){
   case 'guest':guest=true;statusLabel();break
   case 'online':{
     sharing=m;statusLabel()
     if(screen==='lobby')renderLobby()
     if(panel==='invite')showPanel('invite')
     if(m.phase==='error'&&panel!=='invite')toast(m.message)
     break
   }
   case 'pong':ping=Math.max(0,Date.now()-m.time);break
   case 'error':
     if(m.code==='session'){localStorage.removeItem('sfToken');disposeGame();state=lobby=me=null;register()}
     if(m.code==='taken')$('#user')?.focus()
     toast(m.message);break
   case 'profile':
     if(!me&&!navigator.connection?.saveData){
       const warm=()=>import('./world.js').catch(()=>{})
       if(window.requestIdleCallback)requestIdleCallback(warm,{timeout:1800})
       else setTimeout(warm,700)
     }
     retrySince=0
     localStorage.sfToken=m.token;me=m.me
     if(panel==='loadout')showPanel('loadout')
     break
   case 'leaderboard':
     topPilots=m.top||[]
     if(panel==='leaderboard')showPanel('leaderboard')
     break
   case 'lobby':{
     const prev=lobby,changed=prev?.code!==m.code
     if(state){disposeGame();state=null;choice=0;selectionKey='';close(false)}
     lobby=m
     if(m.custom){
       customCfg={...customCfg,...m.custom}
       if(m.custom.active)mode='custom'
       else if(mode==='custom'&&!isLead())mode='unranked'
     }
     if(requestedParty){
       if(m.code!==requestedParty&&m.members.length===1&&!m.queue)send({t:'join',code:requestedParty})
       requestedParty='';sessionStorage.removeItem('sfParty')
     }
     if(panel==='join'&&changed)close(false)
     if(panel==='invite'&&changed)invitation()
     if(m.queue&&prev?.queue&&screen==='lobby'){
       const q=$('#queueLeft');if(q)q.textContent=Math.ceil(m.queue.left)+'s';break
     }
     if(m.queue){mode=m.queue.mode;first14=!!m.queue.first14}
     renderLobby()
     if(!localStorage.sfTutorialDone&&!m.queue&&!panel){
       localStorage.sfTutorialDone='seen'
       showPanel('tutorial')
     }
     break
   }
   case 'state':{
     const previous=state;state=m
     if(panel==='loadout'){
       if(!canEquip(m)){close();toast('Round started · loadout locked')}
       else if($('#buyClock'))$('#buyClock').textContent=Math.ceil(m.left)+'s'
     }
     if(!previous||previous.phase!==state.phase){
       if(state.phase==='select'||!previous||previous.phase==='select'||['vote','end'].includes(state.phase))close(false)
       if(state.phase==='select'){
         choice=mine().hero??0;selectionKey='';setScreen('select');sound.chime()
         import('./world.js').catch(err)
         if(tutorialPending)send({t:'lock',hero:choice})
       }else if(!game){
         setScreen('match');sound.volume(true)
         game=new Game(me.id,send,showPanel)
         if(tutorialPending){tutorialPending=false;game.startTutorial()}
       }
     }
     if(state.phase==='select')renderSelection()
     else game.update(state,ping)
     break
   }
   case 'event':game?.event(m);break
 }
}
function disposeGame(){
 game?.dispose();game=null;sound.volume(false)
 if(panel)close(false)
}
function renderLobby(){
 const lead=isLead(),{queue,members,code}=lobby
 const isCustom=mode==='custom'||!!lobby.custom?.active
 const cap=isCustom?10:5
 setScreen('lobby')
 const who=members.map(p=>`<div class="member ${isCustom?(p.team?'enemy':'ally'):''}" title="${p.name} @${p.user}${isCustom?' · Team '+(p.team?'B':'A'):''}">${icon(p.id===lobby.leader?'crown':'user')}<span>${p.name}</span></div>`).join('')
 const cfg=lobby.custom?.active?lobby.custom:customCfg
 const goalsFor=cfg.rules==='tdm'?[20,40,60]:cfg.rules==='dm'?[15,30]:[5,10,15]
 const mapImg=isCustom&&cfg.map>=0?cfg.map:mode==='training'?3:1
 const customHtml=isCustom?`<div class="customBox">
   <label>Ruleset<select data-custom="rules" ${!lead||queue?'disabled':''}>
     ${[['tactical','Tactical (Bomb)'],['tdm','Team Deathmatch'],['dm','Deathmatch']].map(([k,l])=>`<option value="${k}" ${cfg.rules===k?'selected':''}>${l}</option>`).join('')}
   </select></label>
   <label>Arena<select data-custom="map" ${!lead||queue?'disabled':''}>
     <option value="-1" ${cfg.map<0?'selected':''}>Random arena</option>
     ${MAPS.map((m,i)=>`<option value="${i}" ${cfg.map===i?'selected':''}>${m.name}</option>`).join('')}
   </select></label>
   <label>Score target<select data-custom="goal" ${!lead||queue?'disabled':''}>
     ${goalsFor.map(g=>`<option value="${g}" ${cfg.goal===g?'selected':''}>First to ${g}</option>`).join('')}
   </select></label>
   <label>Bot fill<button type="button" data-do="custombots" class="${cfg.bots?'on':''}" ${!lead||queue?'disabled':''}><span>${cfg.bots?'Fill with bots':'Humans only'}</span>${icon(cfg.bots?'check':'x')}</button></label>
 </div>`:''
 page.innerHTML=`<section class="lobby">
 <div class="row between"><button class="row identity" data-do="passport" title="Pilot profile and backup">${portrait(7)}<div><h3>${me.name}</h3><small>@${me.user}</small></div>${icon('chevron-right')}</button><span class="rating row">${icon('medal')}${me.rating} RP</span></div>
 <div class="row between party"><span class="label">Party · ${members.length}/${cap}</span>
 <button class="row invite" data-do="copy" title="Copy party code">${code} ${icon('copy')}</button>
 ${isCustom?mini('team','Switch team','users',!!queue):''}
 ${cloud?mini('invite','Invite friends','globe'):sharing?`<button class="mini hostlink ${sharing.phase==='ready'?'live':''}" data-do="invite">${icon('globe')} ${sharing.phase==='ready'?'Invite link':'Online invite'}</button>`:guest?mini('passport','Save pilot','user'):''}
 ${members.length>1?mini('leave','Leave party','log-out',!!queue):mini('join','Join party','users',!!queue)}</div>
 <div class="slots ${isCustom?'custom':''}">${who}${Array.from({length:Math.max(0,cap-members.length)},()=>`<button class="empty" data-do="invite" title="Invite a player">${icon('plus')}</button>`).join('')}</div>
 <div class="row between"><h3>Mode</h3><span class="mono dim">${modes[mode][2]}</span></div>
 <div class="modes">${Object.entries(modes).map(([k,[title,i]])=>`<button data-do="mode/${k}" ${!lead||queue?'disabled':''} class="${mode===k?'selected':''}" title="${title}">${icon(i)}${k==='dm'||k==='tdm'?k:title}</button>`).join('')}</div>
 <small class="desc">${lead?(mode==='tdm'?'Team Deathmatch · ':mode==='dm'?'Deathmatch · ':'')+modes[mode][3].replace(' First to 15 wins, with overtime at 14–14.',''):'Your party leader will choose the mode and start matchmaking.'}</small>
 ${customHtml}
 ${(mode==='ranked'||mode==='unranked')&&(lead||queue)?`<button class="rules row between" data-do="rules" ${queue?'disabled':''}><span class="mono">Win condition</span><strong>${first14?'First to 14 · No overtime':'First to 15 · Overtime at 14–14'} ${icon('rotate-ccw')}</strong></button>`:''}
 ${isCustom?'':`<div class="map rotation" style="--map:url(maps/${mapImg}.jpg)"><div><div class="mono">${mode==='training'?'Practice facility · Luna':'Random arena · '+ROTATION.length+' maps'}</div><h3>${mode==='training'?'Luna Range':'Revealed at lock-in'}</h3></div>${icon(mode==='training'?'target':'globe')}</div>`}
 ${queue?`<div class="queue row between"><div><h3>Searching · <span id="queueLeft">${Math.ceil(queue.left)}s</span></h3><small>Open slots fill with bots</small></div>${lead?mini('fill','Start now','skip-forward')+mini('cancel','Cancel'):''}</div>`:btn('queue',lead?(mode==='training'?'Start training':isCustom?'Start custom match':'Find match'):'Waiting for leader','arrow-right',!lead)}
 </section>`
}
function squad(h){
 return state.players.filter(q=>q.team===h.team).map(p=>`<div class="teammate row">${portrait(p.hero??7)}<div><strong>${p.name}</strong><div class="mono ${p.hero!==null?'pos':'dim'}">${p.hero!==null?HEROES[p.hero].name:p.bot?'Bot':'Choosing'}</div></div>${p.hero!==null?icon('lock'):''}</div>`).join('')
}
function crewList(locked=[],off=false){
 let h=HEROES[choice]
 return `<div class="cast" style="--hero:${h.color}">
 <div class="bio row">${portrait(choice,'big')}<div><div class="over">${h.country}</div><h2>${h.name}</h2><div class="mono dim">${h.role}</div>
 <div class="line row">${ib('speak','volume-2','Play dialogue')}<div><strong lang="${h.lang}">${h.line}</strong>${h.lang==='en-US'?'':`<br><small>${h.translation}</small>`}</div></div></div></div>
 <div class="roster">${HEROES.map((p,i)=>`<button data-do="hero/${i}" aria-label="${p.name}" class="${choice===i?'picked':''}" ${off||locked.includes(i)?'disabled':''}>${portrait(i)}<span>${p.name}</span>${locked.includes(i)?icon('lock'):''}</button>`).join('')}</div></div>`
}
function renderSelection(force=false){
 const p=mine(),locked=state.players.filter(q=>q.team===p.team&&q.hero!==null).map(q=>q.hero)
 const k=state.players.map(q=>q.name+q.hero).join('|')
 if(force||selectionKey!==k){
   selectionKey=k
   if(p.hero!==null)choice=p.hero
   else if(locked.includes(choice))choice=HEROES.findIndex((_,i)=>!locked.includes(i))
   page.innerHTML=`<section class="select">
     <div class="row between"><div><div class="over">Match found · ${MAPS[state.map].name} / ${modes[state.mode][0]}</div>
     <h1>Choose your pilot<em></em></h1></div><div class="count row">${icon('timer')}<span id="count"></span></div></div>
     <div class="row selection"><div>${crewList(locked,p.hero!==null)}</div>
     <div class="squad"><h3>${state.mode==='dm'?'Launch group':'Your squad'}</h3>${squad(p)}</div></div>
     <div class="row selbuttons">${mini('quit','Leave','log-out')}${btn('lock',p.hero===null?'Lock in '+HEROES[choice].name:'Waiting for pilots','lock',p.hero!==null)}</div>
   </section>`
 }
 $('#count').textContent=Math.ceil(state.left)
}
function dialog(name,html,small=false){
 modal.hidden=false
 modal.innerHTML=`<div class="dialog ${small?'small':''}" role="dialog" aria-modal="true" aria-label="${name}"><div class="dhead"><h2>${name}<em></em></h2>${ib('close','x','Close')}</div><div class="dbody">${html}</div></div>`
}
function invitation(){
 const group=`<div class="row between passrow"><div><div class="mono dim">Party code</div><h3>${lobby.code}</h3></div>${mini('copy','Copy code','copy')}</div>`
 if(cloud)return dialog('Invite friends',`<div class="over pos">Cloud multiplayer</div>
   <p>Friends can play anytime, even when you are offline. Bookmark this link or share it with your team.</p>
   <label>Permanent game link<input readonly class="linkbox" value="${location.origin}/" aria-label="Permanent game link"></label>
   ${btn('copygame','Copy game link','copy')}
   <small>To play together now, use the party code or send the party invite below. A party holds up to five players.</small>
   ${group}${mini('copyparty','Copy party invite','users')}`,true)
 if(!sharing)return dialog('Invite pilots',`<p>${guest?'Ask the host to send a new player the internet link.':'On the same Wi-Fi, friends can open the LAN address shown on the host computer.'} Players already connected to this server can select Join party and enter your code.</p>${group}`,true)
 const info=`<small>Keep the server window open. Links last up to 60 minutes and may show the host’s public IP. Anyone with the complete link can join. Share it privately.</small>`
 let body
 if(sharing.phase==='ready'){
   const minutes=Math.max(0,Math.ceil((sharing.expires-Date.now())/60000))
   body=`<div class="over pos">Connection verified · ~${minutes} min left</div>
    <p>Send the full link to friends. On Pinggy, choose <b>Enter site</b> in a desktop browser. If the page stays there, refresh once with Ctrl+R.</p>
    <label>Party invitation<input class="linkbox" readonly value="${linkForParty()}" aria-label="Party invitation" id="onlineLink"></label>
    ${btn('copylink','Copy invite link','copy')}
    <div class="row between alternates">${mini('serverlink','Server only','globe')}${mini('endhost','Stop hosting','x')}</div>
    ${info}<br><small>Use Server only for a separate party or opposing team.</small>`
 }else if(['opening','checking'].includes(sharing.phase)){
   body=`<div class="over">${sharing.phase==='opening'?'Connecting to relay':'Checking game connection'}</div>
    <div class="connecting"><i></i></div><p>Verifying the live game channel. This can take up to a minute.</p>${mini('endhost','Cancel','x')}`
 }else{
   body=`<p>Host a match for friends on other networks. A temporary link through Pinggy opens the game in their browsers.</p>
   ${sharing.message?`<p class="accent">${sharing.message}</p>`:''}${info}
   ${btn('host',sharing.phase==='error'?'Retry connection':'Create invite link','globe')}`
 }
 dialog('Online invite',body+group,true)
}
function showPanel(a){
 if(a==='loadout'&&!canEquip(state))return
 if(game)game.release()
 panel=a;binding=''
 if(a==='settings')dialog('Settings',settings(pref))
 if(a==='drills'&&state?.mode==='training')dialog('Aim drills',rangeMenu(drillLevel,drillSeconds))
 if(a==='summary'&&game?.drill)dialog('Drill complete',game.drill.results(),true)
 if(a==='loadout'){
   const note=state.mode==='training'?'Training · Change your equipment anytime.':`<b class="accent" id="buyClock">${Math.ceil(state.left)}s</b> left to choose. Your loadout locks when the round begins.`
   dialog('Loadout',arsenal(slot,me.loadout,note))
 }
 if(a==='pilots')dialog('Pilot roster',crewList())
 if(a==='tutorial')dialog('Pilot briefing · Tutorial',`
   <div class="over">Welcome to Starfall</div>
   <p>New to orbital combat? Play a fast 60-second interactive tutorial in Luna Range, or skip straight to the lobby.</p>
   <div class="tutGrid">
     <div><strong>${icon('move')} Move &amp; Jetpack</strong><small>W A S D to move, Shift to sprint, Q to dash, Space to fly.</small></div>
     <div><strong>${icon('crosshair')} Aim &amp; Fire</strong><small>LMB to fire, RMB to aim, R to reload, 1/2/3 to swap gear.</small></div>
     <div><strong>${icon('bomb')} Gadgets &amp; Comms</strong><small>G Grenade, F Flash, H Heal (+50), V + 1–5 Team callout.</small></div>
     <div><strong>${icon('target')} Objectives</strong><small>Plant/defuse the nuke in Unranked/Ranked, or customize in Custom.</small></div>
   </div>
   <div class="row">${mini('skiptutorial','Skip tutorial','skip-forward')}${btn('starttutorial','Start guided tutorial','play')}</div>
 `)
 if(a==='leaderboard'){
   const rows=topPilots.length?topPilots.map((u,i)=>`<div class="tr ${u.id===me.id?'self':''}"><span>#${i+1}</span><span>${u.name} <small class="dim">@${u.user}</small></span><b>${u.rating}</b><b>${u.wins||0}</b><b>${u.kills||0}/${u.deaths||0}</b></div>`).join(''):'<p class="dim">Play a match to appear on the leaderboard.</p>'
   dialog('Top pilots',`<div class="lb"><div class="tr head"><span>#</span><span>Pilot</span><span>RP</span><span>W</span><span>K/D</span></div>${rows}</div>`)
 }

 if(a==='invite')invitation()
 if(a==='passport')dialog('Pilot profile',`<div class="row passrow">${portrait(7)}<div><h3>${me.name}</h3><small>@${me.user} · ${me.rating} RP · ${me.wins||0} W · ${me.kills||0} K / ${me.deaths||0} D</small></div></div>
 <p>Save your pilot file to keep access on a new device. Select <strong>Load pilot file</strong> to recover your username, rating and loadout on this server.</p>
 <small>Keep the file private. It grants access to your pilot. Only load it through an invitation from the same trusted host.</small>${btn('backup','Save pilot file','user')}`,true)
 if(a==='endhost')dialog('Stop hosting?',`<p>This closes the internet link and disconnects online guests. Local play stays available.</p>${mini('invite','Keep hosting')}${btn('stop','Stop hosting','x')}`,true)
 if(a==='join'){
   dialog('Join party',`<form id="join"><label>Party code<span class="field">${icon('users')}<input id="code" placeholder="Six-character code" minlength="6" maxlength="6" autocomplete="off" required></span></label><button class="btn" type="submit">Join party ${icon('arrow-right')}</button></form>`,true)
   $('#code').focus()
 }
 if(a==='pause')dialog('Match menu',`<p>${modes[state.mode][0]} · ${MAPS[state.map].name}<br>The match continues while this menu is open.</p><div class="stack">${game?.tutorial?mini('skiptutorial','Skip tutorial','skip-forward'):''}${state.mode==='training'?mini('drills','Aim drills','target'):''}${canEquip(state)?mini('loadout','Loadout','crosshair'):''}${mini('settings','Settings','settings')}${mini('quit','Leave match','log-out')}</div>${btn('close','Resume','play')}`,true)
 if(a==='quit')dialog('Leave match?',`<p>Return to a solo lobby.${state.mode==='ranked'?' Leaving a ranked match costs 20 rating points.':''}</p>${mini('close','Stay in match')}${btn('leave','Leave match','log-out')}`,true)
 if(a==='reset')dialog('Reset settings?',`<p>Restore all controls, graphics, audio and crosshair settings to their defaults.</p>${btn('confirmreset','Reset settings')}`,true)
}
function close(resume=true){
 if(panel==='summary'&&resume&&game?.drill?.done)game.course(null)
 modal.hidden=true;modal.innerHTML='';panel=binding=''
 if(resume&&game&&['buy','live','round'].includes(state.phase))game.capture()
}
function prefSave(){
 save();musicUI();sound.volume()
 if($('.preview'))$('.preview').innerHTML=reticle()
 game?.refresh()
}
function rebind(key){
 const other=Object.keys(config.keys).find(k=>config.keys[k]===key)
 if(other)config.keys[other]=config.keys[binding]
 config.keys[binding]=key
 binding='';prefSave();showPanel('settings')
}
document.addEventListener('input',e=>{
 const el=e.target,k=el.dataset.pref
 if(!k)return
 config[k]=el.type==='range'?Number(el.value):el.value
 if(el.type==='range')el.nextElementSibling.textContent=el.value
 prefSave()
})
document.addEventListener('change',async e=>{
 if(e.target.dataset.custom){
   const k=e.target.dataset.custom,val=e.target.value
   customCfg={...customCfg,[k]:k==='rules'?val:Number(val),active:true}
   if(k==='rules')customCfg.goal=val==='tdm'?60:val==='dm'?30:15
   send({t:'custom',...customCfg})
   return
 }
 if(e.target.id!=='passfile')return
 const f=e.target.files[0]
 if(!f)return
 e.target.value=''
 try{
   if(f.size>512)throw Error()
   const {pilot}=JSON.parse(await f.text())
   if(typeof pilot!=='string'||!/^[0-9a-f]{64}$/.test(pilot))throw Error()
   if(ws.readyState!==1)return toast('Waiting for server connection')
   send({t:'resume',token:pilot})
 }catch{toast('Choose a valid Starfall pilot file.')}
})
document.addEventListener('keydown',e=>{
 if(binding){
   e.preventDefault();e.stopImmediatePropagation()
   if(e.code==='Escape')showPanel('settings')
   else rebind(e.code)
 }else if(e.code==='Escape'){
   if(panel)close()
   else if(game&&!document.pointerLockElement&&['live','buy','round'].includes(state.phase))showPanel('pause')
 }
},true)
document.addEventListener('mousedown',e=>{
 if(binding){e.preventDefault();e.stopImmediatePropagation();rebind('Mouse'+e.button)}
},true)
document.addEventListener('contextmenu',e=>{if(game||panel)e.preventDefault()})
document.addEventListener('submit',e=>{
 e.preventDefault();sound.unlock();sound.click()
 if(ws.readyState!==1)return toast('Waiting for server connection')
 if(e.target.id==='register')send({t:'register',name:$('#name').value,user:$('#user').value})
 if(e.target.id==='join')send({t:'join',code:$('#code').value})
})
document.addEventListener('click',async e=>{
 if(e.target===modal)return close()
 const b=e.target.closest('[data-do]')
 if(!b||b.disabled)return
 const [a,v]=b.dataset.do.split('/')
 sound.unlock();sound.click()
 if(a==='full'){
   try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('Fullscreen unavailable')}
 }
 if(a==='prev'||a==='next'){slide=(slide+(a==='next'?1:2))%3;slides(true)}
 if(a==='music'){config.muted=!config.muted;prefSave()}
 if(a==='restore')location.reload()
 if(a==='copygame'||a==='copyparty'){
   const link=location.origin+'/'+(a==='copyparty'?'#party='+lobby.code:'')
   try{await navigator.clipboard.writeText(link);toast(a==='copygame'?'Game link copied':'Party invite copied')}
   catch{window.prompt('Copy the full link',link)}
 }
 if(a==='play')renderLobby()
 if(a==='level'||a==='length'){
   if(a==='level')drillLevel=+v
   else drillSeconds=+v
   showPanel('drills')
 }
 if((a==='course'||a==='free')&&state?.mode==='training'){
   game.course(a==='free'?null:+v,drillLevel,drillSeconds)
   close()
 }
 if(a==='close')close()
 if(['settings','loadout','pilots','drills','join','invite','pause','quit','reset','passport','endhost','tutorial'].includes(a))showPanel(a)
 if(a==='skiptutorial'){
   localStorage.sfTutorialDone='1'
   tutorialPending=false
   if(game?.tutorial){game.skipTutorial();close();return}
   close(false)
   toast('Tutorial skipped. You can replay it anytime from the top bar.')
 }
 if(a==='starttutorial'){
   localStorage.sfTutorialDone='1'
   if(game&&state?.mode==='training'){game.startTutorial();close();return}
   tutorialPending=true
   close(false)
   send({t:'queue',mode:'training'})
 }
 if(a==='leaderboard'){send({t:'leaderboard'});showPanel('leaderboard')}
 if(a==='import')$('#passfile').click()
 if(a==='backup'){
   const url=URL.createObjectURL(new Blob([JSON.stringify({pilot:localStorage.sfToken})],{type:'application/octet-stream'}))
   const el=document.createElement('a')
   el.href=url;el.download=me.user+'.starfall';el.click()
   setTimeout(()=>URL.revokeObjectURL(url),5000)
 }
 if(a==='host')send({t:'online',action:'start'})
 if(a==='stop'){send({t:'online',action:'stop'});close(false)}
 if(a==='copylink'||a==='serverlink'){
   const invite=a==='copylink'?linkForParty():sharing.link
   try{await navigator.clipboard.writeText(invite);toast(a==='copylink'?'Party invitation copied':'Server link copied')}
   catch{window.prompt('Copy the full invite link',invite)}
 }
 if(a==='confirmreset'){Object.assign(config,structuredClone(defaults));prefSave();showPanel('settings')}
 if(a==='pref'){pref=v;showPanel('settings')}
 if(a==='bind'){binding=v;b.textContent='…';b.classList.add('active')}
 if(a==='toggle'){config[v]=!config[v];prefSave();showPanel('settings')}
 if(a==='copy'){
   try{await navigator.clipboard.writeText(lobby.code);toast('Party code copied')}
   catch{window.prompt('Copy your party code',lobby.code)}
 }
 if(a==='mode'){
   mode=v
   if(v==='custom'){customCfg={...customCfg,active:true};send({t:'custom',...customCfg})}
   else if(lobby.custom?.active){customCfg={...customCfg,active:false};send({t:'custom',...customCfg})}
   renderLobby()
 }
 if(a==='team')send({t:'team'})
 if(a==='custombots'){customCfg={...customCfg,bots:!customCfg.bots,active:true};send({t:'custom',...customCfg})}
 if(a==='rules'){first14=!first14;renderLobby()}
 if(a==='queue')send({t:'queue',mode,first14,custom:mode==='custom'?customCfg:undefined})
 if(['cancel','fill','leave'].includes(a)){if(a==='leave')close(false);send({t:a})}
 if(a==='hero'){
   choice=+v
   if(panel==='pilots')showPanel('pilots');else renderSelection(true)
 }
 if(a==='speak')sound.speak(HEROES[choice],true)
 if(a==='lock'){send({t:'lock',hero:choice});sound.speak(HEROES[choice])}
 if(a==='slot'){slot=+v;showPanel('loadout')}
 if(a==='equip'&&canEquip(state)){const loadout=me.loadout.slice();loadout[slot]=+v;send({t:'loadout',loadout})}
 if(a==='vote'){send({t:'vote',yes:v==='yes'});game.ballot=v}
 if(a==='capture')game?.capture()
})
fullUI();musicUI();slides()
$('[data-do=settings]').innerHTML=icon('settings')
if(!localStorage.sfToken)register()
connect()
