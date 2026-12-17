import { eye } from './shared.js';
import { distance, occlusion } from './navigation.mjs';
import { eyes, reload } from './combat.mjs';

const random = ()=>Math.random()*2-1;
const bearing = (a,b)=>Math.atan2(a.x-b.x,a.z-b.z);
const visible = (match,p,q)=>{
  const o = eyes(p);
  const v = {x:q.x-o.x,y:q.y+eye(q)-.08-o.y,z:q.z-o.z};
  return occlusion(match.level.boxes,o,v) >= 1;
};

function goal(match,p,nearest) {
  const s = p.server;
  const time = match.elapsed;
  const index = s.index;
  if (match.training) {
    const [center,z,amplitude]=match.level.tracks[index];
    const phase=time*(.72+.08*index)+index*2;
    return {x:center+Math.sin(phase)*amplitude,z};
  }
  if (!match.tactical) return nearest;
  const attack = match.attack === p.team;
  const site = match.level.sites[1-match.attack];
  const sign = match.attack === 0 ? 1 : -1;
  if (match.bomb) {
    if (attack && nearest) return nearest;
    return match.bomb;
  }
  if (attack) {
    if (time < 21 && !s.travel) {
      const lane = match.level.crossings[(index+match.round)%5];
      const point = {x:lane*sign,z:0};
      if (distance(p,point)>1 && p.z*sign<1) return point;
      s.travel = 1;
    }
    return site;
  }
  if ((time > 33 || (index===4 && time>12)) && nearest) return nearest;
  // One roving guard watches the outer lane until the objective changes hands.
  const [x,z]=match.level.posts[index];
  return {x:x*sign,z:z*sign};
}

function aimBot(match,p,dt) {
  const s = p.server;
  const candidates = match.players.filter(q=>q.hp>0 && match.enemy(p,q));
  candidates.sort((a,b)=>distance(a,p)-distance(b,p));
  const target = s.blind > 0 || match.training ? null : candidates.find(q=>visible(match,p,q));
  if (target !== s.engagement) { s.engagement = target; s.focus = 0; }
  s.focus += dt;

  let destination = goal(match,p,candidates[0]);
  if (!destination) destination = p;
  const objective = match.tactical && (
    (!match.bomb && p.team === match.attack) || (match.bomb && p.team !== match.attack)
  ) && distance(p,match.bomb || match.level.sites[1-match.attack])<3.1;
  const runner = (match.round + s.index)%3 === 0;
  const use = !!objective && (runner || !target || p.progress>0 || match.left<7 ||
    (p.team===match.attack && match.players.some(q=>p!==q && q.team===p.team && q.hp>0 && distance(q,p)<7)));
  let jump = false;
  // Refresh a route when reaching a corner, the destination moves or the pilot
  // gets pinned against a wall. A short jet hop handles unavoidable close turns.
  if (!use && distance(p,destination)>1.1 && Math.hypot(p.x-s.lastX,p.z-s.lastZ)<.15) s.stuck += dt;
  else s.stuck = 0;
  if (s.stuck > .45 && p.jet > 25) {
    s.hop = .45;
    s.stuck = 0;
  }
  if (s.hop > 0) { jump = true; s.hop -= dt; }
  s.lastX = p.x;
  s.lastZ = p.z;
  const reuse = s.waypoint && s.goal && distance(s.goal,destination)<1.5;
  if (!reuse) s.goal = {x:destination.x,z:destination.z};
  const waypoint = s.waypoint = match.graph.next(p,destination,reuse?s.waypoint:null);
  const moving = !use && distance(p,destination)>.45;
  const route = bearing(p,waypoint);
  let yaw = moving ? route : p.yaw, pitch = 0, fire = false, ads = false;
  if (match.training) yaw = 0;
  if (target && !use) {
    const range = Math.max(.2,distance(p,target));
    const variation = match.mode === 'ranked' ? .045 : .062;
    const delta = target.y + eye(target) - .43 - (p.y+eye(p));
    yaw = bearing(p,target) + random()*variation;
    pitch = Math.atan2(delta,range) + random()*variation;
    const reaction = match.mode === 'ranked' ? .4 : .55;
    fire = s.focus > reaction && Math.random()<.55 && Math.abs(Math.sin(match.elapsed*1.6+s.index))>.3;
    ads = range > 9;
  }
  const stride = moving ? (match.training ? Math.min(1,distance(p,destination)/1.8) : 1) : 0;
  let f = stride * Math.cos(yaw-route);
  let r = stride * Math.sin(yaw-route);
  if (target && !use && !objective && distance(p,target)<(runner ? 4 : 9)) {
    f = -.18;
    r = .72*Math.sin(match.elapsed*2+s.index);
  }
  if (match.tactical && !match.bomb && p.team===match.attack && !runner && match.left>15) {
    const pace = target ? .58 : .67;
    f *= pace;
    r *= pace;
  }
  if (p.hp < 46 && !use && !match.training) match.heal(p);
  if (!target && p.ammo < 8) reload(match,p);
  s.control = {
    f,r,yaw,pitch,run:!target && !match.training && (!match.tactical || !!match.bomb || match.left<14),sneak:false,jump,
    dash:false,ads,fire,use
  };
}

export function botInput(match,p,dt) {
  const s = p.server;
  s.think -= dt;
  if(!s.waypoint)s.control=null;
  if (s.think<=0) {
    s.think = .1 + Math.random()*.05;
    aimBot(match,p,s.think);
  }
  const c=s.control;
  if(!c)return;
  // The decision clock is slower than the movement clock. Rotate toward
  // a new heading at a bounded rate and preserve the intended walk vector.
  const delta=c.yaw-p.yaw;
  const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
  const yaw=p.yaw+Math.max(-5*dt,Math.min(5*dt,turn));
  const pitch=p.pitch+Math.max(-3*dt,Math.min(3*dt,c.pitch-p.pitch));
  const cos=Math.cos(yaw-c.yaw),sin=Math.sin(yaw-c.yaw);
  s.input={...c,yaw,pitch,f:c.f*cos-c.r*sin,r:c.r*cos+c.f*sin,
    fire:c.fire && s.blind<=0 && Math.abs(turn)<.14};
}
