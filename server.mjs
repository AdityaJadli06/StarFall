import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { randomInt } from 'node:crypto';
import { execFile } from 'node:child_process';
import { WebSocketServer } from 'ws';
import { assets, Accounts } from './host.mjs';
import { Match } from './match.mjs';
import { Online } from './online.mjs';
import { chooseMap, canEquip, WEAPONS, MAPS } from './shared.js';

const registry = new Accounts();
const profiles = new Map();
const parties = new Map();
const matches = new Set();
const modes = ['ranked','unranked','dm','tdm','training','custom'];
const customDefaults = ()=>({active:false,rules:'tactical',map:-1,bots:true,goal:15});
const sanitizeCustom = (c={})=>({
  active:!!c.active,
  rules:['tactical','tdm','dm'].includes(c.rules)?c.rules:'tactical',
  map:Number.isInteger(c.map)&&MAPS[c.map]?c.map:-1,
  bots:c.bots!==false,
  goal:Number.isInteger(c.goal)&&c.goal>=1&&c.goal<=100?c.goal:(c.rules==='tdm'?60:c.rules==='dm'?30:15)
});
const host = createServer(assets);
const sockets = new WebSocketServer({
  noServer:true, maxPayload:4096,
  perMessageDeflate:{threshold:800,clientNoContextTakeover:true,serverNoContextTakeover:true,
    zlibDeflateOptions:{level:2,memLevel:5}}
});
const online = new Online((req,socket,head,track)=>{
  sockets.handleUpgrade(req,socket,head,ws=>{
    ws.guest=true; track(ws); sockets.emit('connection',ws,req);
  });
},status=>{
  for(const ws of sockets.clients)if(ws.isHost)send(ws,{t:'online',...status});
});
host.on('upgrade',(req,socket,head)=>{
  const {origin,host:authority}=req.headers;
  const port=host.address().port;
  if(req.url!=='/'||(origin&&origin!=='http://'+authority&&origin!=='https://'+authority)){
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;
  }
  const isHost=socket.remoteAddress==='127.0.0.1' &&
    (authority==='localhost:'+port||authority==='127.0.0.1:'+port) && origin==='http://'+authority;
  sockets.handleUpgrade(req,socket,head,ws=>{
    ws.isHost=isHost;
    sockets.emit('connection',ws,req);
  });
});

function send(ws, msg) {
  if (ws?.readyState === 1 && ws.bufferedAmount < 524288) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
}
function reject(ws,message,code) { send(ws,{t:'error',message,code}); }
function publicProfile({id,name,user,rating,loadout,wins=0,kills=0,deaths=0}) { return {id,name,user,rating,loadout,wins,kills,deaths}; }
function sendProfile(p) {
  send(p.ws,{t:'profile',token:p.token,me:publicProfile(p.account)});
}
function leaderboardList() {
  return [...registry.byName.values()]
    .sort((a,b)=>b.rating-a.rating||(b.wins||0)-(a.wins||0)||(b.kills||0)-(a.kills||0))
    .slice(0,20)
    .map(({id,name,user,rating,wins=0,kills=0,deaths=0})=>({id,name,user,rating,wins,kills,deaths}));
}
function lobby(party) {
  if (party.inGame || !party.members.length) return;
  const {code,members,queue,custom} = party;
  const msg = JSON.stringify({
    t:'lobby',code,leader:members[0].account.id,
    members:members.map(p=>({...publicProfile(p.account),team:p.team||0})),
    custom,
    queue:queue ? {
      mode:queue.mode,first14:queue.first14,left:Math.max(0,(queue.until-Date.now())/1000)
    } : null
  });
  for (const p of members) send(p.ws,msg);
}
function attach(p,party) {
  if (!party) {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code;
    do { code = Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join(''); }
    while (parties.has(code));
    party = {code,members:[],queue:null,inGame:false,custom:customDefaults()};
    parties.set(code,party);
  }
  p.party = party;
  const c0=party.members.filter(m=>!m.team).length, c1=party.members.length-c0;
  p.team = party.custom?.active && c1<c0 ? 1 : 0;
  party.members.push(p);
  lobby(party);
}
function detach(p) {
  const {party,room} = p;
  if (room) {
    room.match.replace(p.account.id);
    room.people.delete(p);
    if (room.match.mode === 'ranked' && !room.settled) {
      p.account.rating = Math.max(0,p.account.rating-20);
      persist();
      sendProfile(p);
    }
    if (!room.people.size) matches.delete(room);
    p.room = null;
  }
  party.members.splice(party.members.indexOf(p),1);
  if (!party.members.length) parties.delete(party.code);
  else {
    party.queue = null;
    lobby(party);
  }
}

function persist() {
  try { registry.save(); }
  catch (err) { console.error('Could not save profiles:',err.message); }
}

function connect(ws, data) {
  let token = data.token;
  let account;
  if (data.t === 'register') {
    const name = typeof data.name === 'string' ? data.name.normalize('NFC').trim() : '';
    const user = typeof data.user === 'string' ? data.user.trim() : '';
    if (!/^[\p{L}\p{M}\p{N} ._-]{1,24}$/u.test(name)) return reject(ws,'Use 1–24 letters, numbers, spaces, dots, dashes or underscores for your game name.');
    if (!/^[a-zA-Z0-9_]{3,18}$/.test(user)) return reject(ws,'Use 3–18 letters, numbers or underscores for your username.');
    const registration = registry.register(name,user);
    if (!registration) return reject(ws,'That username is taken. Choose another one.','taken');
    ({account,token} = registration);
  } else if (data.t === 'resume') {
    account = registry.restore(token);
    if (!account) return reject(ws,'Session expired','session');
  } else return reject(ws,'Create your profile to play.');
  let p = profiles.get(account.id);
  if (!p) {
    p = {account,token,room:null,party:null};
    profiles.set(account.id,p);
  }
  const old = p.ws;
  p.ws = ws;
  ws.player = p;
  if (old) old.close(4001,'Session opened in another tab');
  sendProfile(p);
  if (!p.party) attach(p);
  else if (p.room) send(ws,p.room.match.state());
  else lobby(p.party);
}

const rating = a => a.members.reduce((sum,p)=>sum+p.account.rating,0)/a.members.length;
function launch(first) {
  const {mode,first14,custom} = first.queue;
  const map = mode==='custom' && custom?.map>=0 ? custom.map : chooseMap(mode==='custom'?(custom.rules==='tactical'?'unranked':custom.rules):mode);
  const candidates = (mode === 'training' || mode === 'custom') ? [] : [...parties.values()].filter(q =>
    q !== first && q.queue?.mode === mode && q.queue.first14 === first14 &&
    (mode !== 'ranked' || Math.abs(rating(q)-rating(first)) <= 250));
  candidates.sort((a,b)=>b.members.length-a.members.length || a.queue.until-b.queue.until);
  const teams = mode==='custom'
    ? [first.members.filter(m=>!m.team), first.members.filter(m=>m.team===1)]
    : [[...first.members],[]];
  const grouped = [first];
  for (const q of candidates) {
    const i = teams[0].length < teams[1].length ? 0 : 1;
    if (teams[i].length + q.members.length <= 5) {
      teams[i].push(...q.members);
      grouped.push(q);
    }
  }
  const room = {people:new Set(teams.flat()),settled:false};
  const broadcast = msg => {
    const wire = JSON.stringify(msg);
    for (const p of room.people) send(p.ws,wire);
  };
  room.match = new Match(mode,map,teams.map(team=>team.map(p=>p.account)),broadcast,first14,custom);
  room.broadcast = broadcast;
  for (const q of grouped) {
    q.inGame = true;
    q.queue = null;
    for (const p of q.members) p.room = room;
  }
  matches.add(room);
  room.broadcast(room.match.state());
}
function settle(room) {
  room.settled = true;
  const {mode,winner,players} = room.match;
  if (mode === 'training') return;
  for (const p of room.people) {
    const mate = players.find(u=>u.id === p.account.id);
    if (!mate) continue;
    if (mode !== 'custom') {
      p.account.kills = (p.account.kills||0) + mate.kills;
      p.account.deaths = (p.account.deaths||0) + mate.deaths;
      const won = mode === 'dm' ? winner === mate.id : winner === mate.team;
      if (won) p.account.wins = (p.account.wins||0) + 1;
      if (mode === 'ranked' && winner !== null) {
        p.account.rating = Math.max(0, p.account.rating + (mate.team === winner ? 20 : -20));
      }
      sendProfile(p);
    }
  }
  if (mode !== 'custom') persist();
}
function disband(room) {
  matches.delete(room);
  const grouped = new Set();
  for (const p of room.people) {
    p.room = null;
    p.party.inGame = false;
    grouped.add(p.party);
  }
  for (const q of grouped) lobby(q);
}

function handle(ws, data) {
  if (!data || typeof data.t !== 'string') return;
  if (data.t === 'ping') return send(ws, {t:'pong',time:data.time});
  const p = ws.player;
  if (!p) return connect(ws,data);
  if (p.ws !== ws) return;
  const {room,party,account} = p;
  if (data.t === 'online') {
    if(!ws.isHost)return reject(ws,'Only the host computer can manage online invites.');
    if(data.action==='start')online.start();
    else if(data.action==='stop')online.stop();
    return;
  }
  if (data.t === 'leaderboard') return send(ws, {t:'leaderboard', top:leaderboardList()});
  if (data.t === 'leave') {
    detach(p);
    attach(p);
    return;
  }
  if (data.t === 'loadout') {
    if (!canEquip(room?.match)) return reject(ws,'The loadout is locked until preparation.');
    const l = data.loadout;
    if (!Array.isArray(l) || l.length !== 3 ||
        l.some((n,i)=>!Number.isInteger(n) || WEAPONS[n]?.slot !== i)) return reject(ws,'Invalid loadout.');
    if (account.loadout.some((n,i)=>l[i]!==n)) {
      account.loadout = [...l];
      persist();
      sendProfile(p);
      if (room) room.match.equip(account.id);
      else lobby(party);
    }
    return;
  }
  if (room) {
    const err = room.match.command(account.id,data,ws.rtt);
    if (err) reject(ws,err);
    return;
  }
  if (data.t === 'join') {
    const other = typeof data.code === 'string' && parties.get(data.code.trim().toUpperCase());
    if (!other) return reject(ws,'No lobby with that code on this server.');
    if (other === party) return reject(ws,'Already in that lobby.');
    const limit = other.custom?.active ? 10 : 5;
    if (other.members.length >= limit) return reject(ws, limit===10?'That custom lobby already has ten players.':'That lobby already has five players.');
    if (other.inGame || other.queue || party.queue) return reject(ws,'Lobby is busy.');
    detach(p);
    attach(p,other);
    return;
  }
  if (data.t === 'team') {
    if (!party.custom?.active || party.queue) return;
    const target = p.team ? 0 : 1;
    if (party.members.filter(m=>m.team===target).length >= 5) return reject(ws,'That team already has five players.');
    p.team = target;
    lobby(party);
    return;
  }
  if (data.t === 'custom') {
    if (party.members[0] !== p) return reject(ws,'Only the party leader can configure custom matches.');
    if (party.queue) return;
    party.custom = sanitizeCustom(data);
    if (!party.custom.active && party.members.length > 5) {
      party.custom.active = true;
      return reject(ws,'Custom mode stays active while more than 5 players are in the party.');
    }
    if (party.custom.active) {
      const c0 = party.members.filter(m=>!m.team).length;
      if (c0 > 5) party.members.slice(5).forEach(m=>{m.team=1;});
    } else party.members.forEach(m=>{m.team=0;});
    lobby(party);
    return;
  }
  if (['queue','fill','cancel'].includes(data.t) && party.members[0] !== p) return reject(ws,'Only the party leader can manage matchmaking.');
  if (data.t === 'queue' && !party.queue) {
    const {mode} = data;
    if (!modes.includes(mode)) return reject(ws,'Invalid mode.');
    if (party.members.some(q=>!q.ws)) return reject(ws,'Waiting for a party member to reconnect.');
    if (mode === 'custom') {
      const custom = sanitizeCustom({...party.custom, ...(data.custom||{}), active:true});
      party.custom = custom;
      const t0 = party.members.filter(m=>!m.team).length, t1 = party.members.length - t0;
      if (!custom.bots && custom.rules !== 'dm' && (!t0 || !t1)) return reject(ws,'Place at least one pilot on each team or enable bots.');
      if (!custom.bots && custom.rules === 'dm' && party.members.length < 2) return reject(ws,'Add another pilot or enable bots for Deathmatch.');
      party.queue = {mode,first14:false,custom,until:Date.now()};
      launch(party);
      return;
    }
    if (party.members.length > 5) return reject(ws,'Standard modes allow up to five players in a party.');
    const first14 = (mode==='unranked' || mode==='ranked') && data.first14 === true;
    party.queue = {mode,first14,until:Date.now()+6000};
    if (mode === 'training') launch(party);
    else lobby(party);
  } else if (data.t === 'fill' && party.queue) launch(party);
  else if (data.t === 'cancel' && party.queue) {
    party.queue = null;
    lobby(party);
  }
}

sockets.on('connection', ws => {
  if(ws.isHost)send(ws,{t:'online',...online.status});
  if(ws.guest)send(ws,{t:'guest'});
  ws.alive = true;
  ws.on('pong',raw=>{ws.alive=true;if(ws.sentAt&&String(raw)===String(ws.sentAt))ws.rtt=Date.now()-ws.sentAt});
  ws.sentAt=Date.now();ws.ping(String(ws.sentAt));
  ws.on('error',()=>ws.terminate());
  let reset = 0, budget;
  ws.on('message',(raw,binary) => {
    if (binary) return;
    if (Date.now() >= reset) { reset = Date.now()+1000; budget = 200; }
    if (--budget < 0) return;
    let data;
    try { data = JSON.parse(raw.toString()); }
    catch { return; }
    if (ws.guest && data?.t==='register' && !ws.player) {
      if(Date.now()<(ws.nextSignup||0))return reject(ws,'Wait a moment before retrying.');
      ws.nextSignup=Date.now()+1200;
    }
    try { handle(ws,data); }
    catch (err) {
      console.error(err);
      reject(ws,'Could not complete that action.');
    }
  });
  ws.on('close',()=>{
    const p = ws.player;
    if (!p || p.ws !== ws) return;
    p.ws = null;
    p.expires = Date.now()+25000;
    if (p.party.queue) {
      p.party.queue = null;
      lobby(p.party);
    }
  });
});

const heartbeat=setInterval(()=>{
  for (const ws of sockets.clients) {
    if (!ws.alive) ws.terminate();
    else { ws.alive = false; ws.sentAt=Date.now();ws.ping(String(ws.sentAt)); }
  }
},15000);
const maintenance=setInterval(()=>{
  const now = Date.now();
  for (const [id,p] of profiles) if (!p.ws && p.expires < now) {
    detach(p);
    profiles.delete(id);
  }
  for (const q of parties.values()) if (q.queue) {
    if (q.queue.until <= now) launch(q);
    else lobby(q);
  }
},250);

// Fixed simulation time step, snapshots at 20 Hz. Cap catch-up after a long host sleep.
let last = performance.now(), accumulator = 0, frame = 0,measured=last,measuredFrame=0,rate=60;
const simulation=setInterval(()=>{
  const now = performance.now();
  if(now-measured>=1000){rate=Math.round((frame-measuredFrame)*1000/(now-measured));measuredFrame=frame;measured=now}
  accumulator += Math.min(.2,(now-last)/1000);
  last = now;
  while (accumulator >= 1/60) {
    accumulator -= 1/60;
    frame++;
    for (const room of matches) {
      const game = room.match;
      game.hz=rate;
      game.tick(1/60);
      if (game.phase === 'end') {
        if (!room.settled) settle(room);
        if (game.left <= 0) {
          disband(room);
          continue;
        }
      }
      if (frame % 3 === 0) room.broadcast(game.state());
    }
  }
},8);

function openGame(port) {
  if (process.platform !== 'win32' || !process.argv.includes('--open')) return;
  const url = 'http://localhost:'+port+'/';
  execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true},err=>{
    if (err) console.log('Open '+url+' in your browser.');
  });
}
host.on('error',async err=>{
  if(err.code==='EADDRINUSE' && process.argv.includes('--open')){
    const port=Number(process.env.PORT||3180);
    try{
      const existing=await fetch('http://127.0.0.1:'+port+'/health',{signal:AbortSignal.timeout(1500)});
      if((await existing.json()).game==='starfall'){
        console.log('Opening the running Starfall server.');
        openGame(port);
        clearInterval(simulation);
        clearInterval(heartbeat);
        clearInterval(maintenance);
        return;
      }
    }catch{}
  }
  console.error(err.code === 'EADDRINUSE' ?
    'Port already busy. Open the running Starfall server or change PORT.' : err.message);
  process.exitCode = 1;
  process.exit(1);
});
host.listen(Number(process.env.PORT || 3180),'0.0.0.0',()=>{
  const port = host.address().port;
  console.log('Starfall ready at http://localhost:'+port);
  for (const iface of Object.values(networkInterfaces()).flat()) {
    if (!iface.internal && iface.family === 'IPv4') console.log('LAN   http://'+iface.address+':'+port);
  }
  console.log('Keep this window open to host. Press Ctrl+C to stop.');
  console.log('For internet play, select Online invite in your lobby.');
  openGame(port);
});
process.on('exit',()=>online.stop());
for(const signal of ['SIGINT','SIGTERM','SIGHUP'])process.on(signal,()=>process.exit(0));
