import { dir, eye, WEAPONS, occlusion, raySuit, stepGrenade } from './shared.js';

export const eyes = p=>({x:p.x,y:p.y+eye(p),z:p.z});
const step = (o,d,t)=>({x:o.x+d.x*t,y:o.y+d.y*t,z:o.z+d.z*t});

export function reload(match,p) {
  if (p.slot === 2 || p.reload) return;
  const gun = WEAPONS[p.loadout[p.slot]];
  if (p.ammo >= gun.mag) return;
  p.reload = gun.reload;
  match.emit('reload',{id:p.id,duration:gun.reload});
}

function spread(gun,p) {
  const cone = p.ads && gun.type === 'sniper' ? 0 :
    gun.spread * (p.ads && gun.pellets === 1 ? .32 : 1);
  const amount = Math.sqrt(Math.random()) * cone;
  const angle = Math.random()*Math.PI*2;
  return dir(p.yaw+Math.cos(angle)*amount,p.pitch+Math.sin(angle)*amount);
}

export function trigger(match,p) {
  const s = p.server, weapon = p.loadout[p.slot], gun = WEAPONS[weapon];
  if (p.reload || s.delay > 0 || (!gun.auto && s.held && !s.tap && !p.bot)) return;
  if (p.ammo === 0) { reload(match,p); return; }
  s.delay = gun.delay;
  if (p.slot !== 2) p.ammo = --s.ammo[p.slot];
  const o = eyes(p);
  const impacts = new Map();
  let point, hit = null, anyCrit = false;
  for (let i=0; i<gun.pellets; i++) {
    const d = spread(gun,p);
    let t = Math.min(gun.range, occlusion(match.level.boxes,o,d), d.y < 0 ? -o.y/d.y : Infinity);
    let target = null, crit = false;
    for (const q of match.players) {
      if (q.hp<=0 || !match.enemy(p,q)) continue;
      const {nearest,head} = raySuit(o,d,p.slot===2?q:match.targetAt(p,q),p.slot === 2 ? .28 : 0);
      if (nearest < t) { t = nearest; crit = head; target = q; }
    }
    if (target) {
      const isCrit = crit && p.slot !== 2;
      const amount = isCrit ? Math.round(gun.damage*1.65) : gun.damage;
      const prev = impacts.get(target) || {amount:0,crit:false};
      impacts.set(target,{amount:prev.amount+amount,crit:prev.crit||isCrit});
      hit = target.id;
      if (isCrit) anyCrit = true;
    }
    if (!point || target) point = step(o,d,t);
  }
  const shotMeta = s.shotIds?.length ? s.shotIds.shift() : null;
  const shotId = shotMeta ? shotMeta.id : null;
  const procMs = shotMeta ? Math.max(0,Math.round(performance.now()-shotMeta.at)) : null;
  match.emit('shot',{id:p.id,weapon,...point,hit,crit:anyCrit,seq:p.seq,shotId,procMs});
  for (const [target,{amount,crit:headshot}] of impacts) damage(match,p,target,weapon,amount,headshot);
  if (!p.ammo) reload(match,p);
}

function damage(match,source,target,weapon,amount,crit=false) {
  if (target.hp <= 0 || (match.training && !target.bot)) return;
  target.hp = Math.max(0,target.hp-amount);
  if (source !== target && !target.bot) match.emit('hit',{id:target.id,x:source.x,z:source.z});
  if (target.hp) return;
  target.deaths++;
  target.progress = target.reload = 0;
  target.ads = false;
  if (!match.tactical) target.respawn = match.training ? 1.2 : 2.5;
  if (source !== target) {
    source.kills++;
    if (match.tdm) match.score[source.team]++;
  }
  match.emit('kill',{id:source.id,victim:target.id,weapon,crit});
}

export function throwCharge(match,p,type,num=null) {
  if (!p[type]) return;
  p[type] = false;
  if (match.training) p.server[type] = 8;
  const d = dir(p.yaw,p.pitch);
  const o = eyes(p);
  match.grenades.push({
    ...o, type, source:p, owner:p.id, num, time:type === 'flash' ? 1.25 : 1.8,
    vx:15*d.x, vy:15*d.y+4.5, vz:15*d.z
  });
}
export function flyCharge(match,g,dt) {
  const {level} = match;
  stepGrenade(g,level,dt);
  g.time -= dt;
  if (g.time > 0) return true;
  const {type,x,y,z,source} = g;
  match.emit(type,{x,y,z});
  for (const q of match.players) {
    if (q.hp<=0 || (q !== source && !match.enemy(source,q))) continue;
    const o = eyes(q);
    const v = {x:x-o.x,y:y-o.y,z:z-o.z};
    const dist = Math.hypot(v.x,v.y,v.z);
    if (occlusion(level.boxes,o,v)<1) continue;
    if (type === 'flash' && dist < 14) {
      const d = dir(q.yaw,q.pitch);
      const facing = (v.x*d.x+v.z*d.z+v.y*d.y)/Math.max(.001,dist);
      const duration = (.4+2.7*(1-dist/14)) * (facing>.15 ? 1 : .45);
      q.server.blind = duration;
      match.emit('blind',{id:q.id,duration});
    } else if (type === 'grenade' && dist < 7) {
      damage(match,source,q,-1,Math.round(145*(1-dist/7)));
    }
  }
  return false;
}
