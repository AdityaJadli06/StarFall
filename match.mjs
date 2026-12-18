import { MAPS, HEROES, WEAPONS, CALLOUTS, move } from './shared.js';
import { Navigation, distance } from './navigation.mjs';
import { botInput } from './pilots.mjs';
import { trigger, throwCharge, flyCharge, reload } from './combat.mjs';

const graphs = new Map();
const botNames = ['Hubble','Halo','Aurora','Rigel','Ion','Nova','Vesta','Quasar','Astro','Lumen'];
const clamp = (n,bound)=>Number.isFinite(n) ? Math.max(-bound,Math.min(bound,n)) : 0;
const idle = (p)=>({
  f:0,r:0,yaw:p.yaw,pitch:p.pitch,run:false,sneak:false,jump:false,dash:false,ads:false,fire:false,use:false
});
function seat(account,team,index) {
  const i = team*5+index;
  const id = account?.id || 'bot'+i;
  const p = {
    id, name:account?.name || botNames[i], user:account?.user || id, team, bot:!account,
    hero:null, kills:0, deaths:0, seq:0
  };
  // All timers, controls and private profile pointers live outside the public snapshot.
  Object.defineProperty(p,'server',{value:{account,index}});
  return p;
}
function issue(p) {
  const index = p.server.index;
  p.loadout = p.server.account?.loadout.slice() || [[0,1,3,0,4][index],6,8];
  p.server.ammo = p.loadout.map(n=>WEAPONS[n].mag);
  p.slot = 0;
  p.ammo = p.server.ammo[0];
  p.reload = 0;
}
function spawn(p,pos) {
  issue(p);
  p.life=(p.life||0)+1;
  p.action=0;
  Object.assign(p,{
    hp:100, x:pos.x, y:0, z:pos.z, vy:0, yaw:p.team===0 ? Math.PI : 0, pitch:0,
    heal:true, grenade:true, flash:true, respawn:0, progress:0,
    jet:100, dash:0, grounded:true, sneak:false, ads:false
  });
  Object.assign(p.server,{
    input:idle(p), stale:0, delay:0, blind:0, tap:false, held:false, shotIds:[], lastCallout:-2000,
    think:Math.random()*.15, engagement:null, focus:0, waypoint:null, stuck:0,
    lastX:p.x, lastZ:p.z, travel:0, hop:0, grenade:0, flash:0
  });
}

export class Match {
  constructor(mode,map,teams,broadcast=()=>{},first14=false,custom=null) {
    this.mode = mode;
    this.map = map;
    this.level = MAPS[map];
    if (!graphs.has(map)) graphs.set(map,new Navigation(this.level));
    this.graph = graphs.get(map);
    this.broadcast = broadcast;
    this.custom = mode === 'custom' ? {
      rules: ['tactical','tdm','dm'].includes(custom?.rules) ? custom.rules : 'tactical',
      bots: custom?.bots !== false,
      goal: Number.isInteger(custom?.goal) && custom.goal > 0 ? custom.goal : 0
    } : null;
    this.rules = this.custom ? this.custom.rules : (mode === 'ranked' || mode === 'unranked' ? 'tactical' : mode);
    this.tactical = this.rules === 'tactical';
    this.tdm = this.rules === 'tdm';
    this.dm = this.rules === 'dm';
    this.training = mode === 'training';
    this.phase = 'select';
    this.left = 35;
    this.players = [];
    this.score = [0,0];
    this.round = 1;
    this.attack = 0;
    this.ot = 0;
    this.streak = null;
    this.ballots = new Map();
    this.bomb = null;
    this.grenades = [];
    this.goal = this.custom?.goal || (this.tactical ? 15 : this.tdm ? 60 : this.dm ? 30 : 0);
    this.half = Math.max(1, (this.goal || 15) - 1);
    this.winner = null;
    this.reason = '';
    this.elapsed = 0;
    this.tickId=0;
    Object.defineProperty(this,'history',{value:[]});
    for (let team=0; team<2; team++) {
      const count = (this.training && !team) || (this.custom && !this.custom.bots) ? teams[team].length : 5;
      for (let i=0; i<count; i++) {
        const p = seat(teams[team][i],team,i);
        spawn(p,this.level.spawns[team][i]);
        this.players.push(p);
      }
    }
  }

  state() {
    const {phase,mode,rules,map,players,left,score,round,attack,bomb,ot,winner,reason,goal} = this;
    return {
      t:'state',phase,mode,rules,map,players,left:Math.max(0,left),score,round,attack,bomb,ot,winner,reason,goal,
      grenades:this.grenades.map(({x,y,z,type,owner,num})=>({x,y,z,type,owner,num})),
      votes:[...this.ballots.values()].filter(Boolean).length,tick:this.tickId,hz:this.hz??60
    };
  }
  emit(type,data) { this.broadcast({t:'event',type,...data}); }
  enemy(a,b) { return a.id !== b.id && (a.team !== b.team || this.dm); }

  replace(id) {
    const p = this.players.find(q=>q.id === id);
    if (!p) return;
    this.ballots.delete(id);
    if (this.training) {
      this.players.splice(this.players.indexOf(p),1);
      return;
    }
    p.bot = true;
    p.name = botNames[p.team*5+p.server.index];
    p.user = 'bot'+(p.team*5+p.server.index);
    p.server.account = null;
    p.server.input = idle(p);
  }
  equip(id) {
    const p = this.players.find(q=>q.id === id);
    if (p && (this.phase==='buy'||this.training&&this.phase==='live')) issue(p);
  }

  command(id,msg,rtt=0) {
    const p = this.players.find(q=>q.id === id && !q.bot);
    if (!p) return;
    const s = p.server;
    if (msg.t === 'lock' && this.phase === 'select' && p.hero === null) {
      if (!Number.isInteger(msg.hero) || !HEROES[msg.hero]) return 'Invalid astronaut.';
      if (this.players.some(q=>q.team === p.team && q.hero === msg.hero)) return 'That astronaut is already locked in.';
      p.hero = msg.hero;
    }
    if (msg.t === 'vote' && this.phase === 'vote' && typeof msg.yes === 'boolean') {
      this.ballots.set(id,msg.yes);
    }
    if (msg.t === 'callout' && Number.isInteger(msg.code) && CALLOUTS[msg.code]) {
      const now = performance.now();
      if (now - s.lastCallout >= 1200) {
        s.lastCallout = now;
        this.emit('callout', {id:p.id, team:p.team, name:p.name, code:msg.code, text:CALLOUTS[msg.code]});
      }
      return;
    }
    if (p.hp <= 0 || !['live','buy'].includes(this.phase)) return;
    if (msg.t === 'input') {
      const rx = performance.now();
      if(Number.isSafeInteger(msg.seq)){
        if(msg.seq<=p.seq)return
        p.seq=msg.seq
      }
      if (Array.isArray(msg.shots)) {
        for (const sid of msg.shots.slice(0,8)) {
          if (Number.isSafeInteger(sid) && sid > 0 && s.shotIds.length < 12) s.shotIds.push({id:sid,at:rx});
        }
      }
      s.rewind=Math.min(250,Math.max(0,Number.isFinite(rtt)?rtt/2:0)+75)
      const fire = !!msg.fire;
      if ((fire && !s.input.fire || msg.shots?.length && !s.input.fire) && this.phase === 'live') s.tap = true;
      s.input = {
        f:clamp(msg.f,1), r:clamp(msg.r,1), yaw:clamp(msg.yaw,1e6), pitch:clamp(msg.pitch,1.55),
        run:!!msg.run, sneak:!!msg.sneak, jump:!!msg.jump, dash:!!msg.dash || s.input.dash,
        ads:!!msg.ads, fire, use:!!msg.use
      };
      s.stale = 0;
    } else if (msg.t === 'act') {
      const num = Number.isSafeInteger(msg.num) ? msg.num : null;
      if(num !== null){
        if(num<=p.action)return
        p.action=num
      }
      const a = msg.action;
      if (['0','1','2'].includes(a) && p.slot !== Number(a)) {
        p.slot = Number(a);
        p.ammo = s.ammo[p.slot];
        p.reload = 0;
        s.delay = Math.max(s.delay,.18);
        s.shotIds.length = 0;
      }
      if (this.phase !== 'live') return;
      if (a === 'reload') { s.shotIds.length = 0; reload(this,p); }
      else if (a === 'heal') this.heal(p);
      else if (a === 'grenade' || a === 'flash') throwCharge(this,p,a,num);
    }
  }
  heal(p) {
    if (p.heal && p.hp > 0 && p.hp < 100) {
      p.heal = false;
      p.hp = Math.min(100,p.hp+50);
      this.emit('heal',{id:p.id});
    }
  }
  begin() {
    this.history.length=0;
    for (const p of this.players) if (p.hero === null) {
      const available = HEROES.map((_,i)=>i).filter(i=>!this.players.some(q=>q.team === p.team && q.hero === i));
      p.hero = available[Math.floor(Math.random()*available.length)];
    }
    this.phase = this.training ? 'live' : 'buy';
    this.left = this.training ? 0 : this.round===1 ? 18 : 12;
    this.bomb = null;
    this.grenades = [];
    this.winner = null;
    this.reason = '';
    this.ballots.clear();
    this.attack = this.round <= this.half ? 0 : this.round <= this.half*2 ? 1 : (this.round-this.half*2-1)%2;
    this.ot = Math.max(0,Math.ceil((this.round-this.half*2)/2));
    this.elapsed = 0;
    for (const p of this.players) {
      spawn(p,this.level.spawns[p.team][p.server.index]);
      if (this.dm) this.redeploy(p);
    }
  }
  redeploy(p) {
    let point = this.level.spawns[p.team][p.server.index];
    if (!this.training) {
      const options = this.dm
        ? [...this.level.spawns.flat(),...this.graph.corners]
        : this.level.spawns[p.team];
      const alive = this.players.filter(q=>q.hp>0 && q !== p);
      let best = -Infinity;
      for (const candidate of options) {
        const nearest = Math.min(...alive.map(q=>distance(q,candidate)));
        const score = nearest + Math.random()*2;
        if (score > best) { best = score; point = candidate; }
      }
    }
    spawn(p,point);
    if (this.dm) p.server.input.yaw = p.yaw = Math.atan2(p.x,p.z);
  }
  end(winner,reason) {
    this.phase = 'end';
    this.left = 10;
    this.winner = winner;
    this.reason = reason;
  }
  award(winner,reason) {
    this.score[winner]++;
    this.winner = winner;
    this.reason = reason;
    this.phase = 'round';
    this.left = 4;
    if (!this.ot && this.score[winner] >= this.goal) this.end(winner,reason);
    if (this.ot) {
      if (this.streak === winner) this.end(winner,'Two consecutive overtime wins');
      this.streak = winner;
    }
  }
  finishArcade() {
    const dm = this.dm;
    const board = dm ? this.players.map(p=>p.kills) : this.score;
    const top = Math.max(...board);
    if (top < this.goal && this.left > 0) return;
    const tie = board.filter(n=>n===top).length !== 1;
    const winner = dm ? this.players[board.indexOf(top)].id : board.indexOf(top);
    this.end(tie ? null : winner, tie ? 'Draw' : top >= this.goal ? 'Score limit reached' : 'Time expired');
  }
  interact(p,dt) {
    const attacking = p.team === this.attack;
    const target = this.bomb || this.level.sites[1-this.attack];
    if (!p.server.input.use || p.server.input.fire || !p.grounded ||
        attacking === !!this.bomb || distance(p,target)>3.5 || Math.abs(p.y-(target.y||0))>1) {
      p.progress = 0;
      return;
    }
    p.progress += dt/(attacking ? 2.5 : 4);
    if (p.progress < 1) return;
    p.progress = 0;
    if (attacking) {
      this.bomb = {x:p.x,y:p.y,z:p.z,left:35};
      this.left = 35;
      this.emit('plant',{id:p.id});
    } else {
      this.emit('defuse',{id:p.id});
      this.award(p.team,'Nuke defused');
    }
  }
  objective() {
    const alive = team=>this.players.some(p=>p.hp > 0 && p.team === team);
    const defense = 1-this.attack;
    if (!alive(defense)) this.award(this.attack,'Defenders eliminated');
    else if (this.bomb && this.left <= 0) this.award(this.attack,'Nuke detonated');
    else if (!this.bomb && !alive(this.attack)) this.award(defense,'Attackers eliminated');
    else if (!this.bomb && this.left <= 0) this.award(defense,'Site secured');
  }

  // Only the server selects which old pose to test. World collisions, health
  // and immunity stay current. Never rewind across respawns or rounds.
  targetAt(shooter,target){
    if(shooter.bot||!shooter.server.rewind)return target
    const back=Math.round(shooter.server.rewind*.06)
    const frame=this.history[Math.max(0,this.history.length-1-back)]
    const old=frame?.get(target.id)
    return old?.life===target.life?old:target
  }
  tick(dt) {
    this.tickId++
    if (!(this.training && this.phase === 'live')) this.left = Math.max(0,this.left-dt);
    if (this.phase === 'end') return;
    if (this.phase === 'select') {
      if (!this.left || this.players.every(p=>p.bot || p.hero !== null)) this.begin();
      return;
    }
    if (this.phase === 'round') {
      if (!this.left) {
        if (this.ot >= 2 && (this.round - this.half * 2) % 2 === 0) {
          this.phase = 'vote';
          this.left = 12;
          this.winner = null;
          this.reason = 'Call a draw?';
        } else { this.round++; this.begin(); }
      }
      return;
    }
    if (this.phase === 'vote') {
      const eligible = this.players.filter(p=>!p.bot);
      if (eligible.every(p=>this.ballots.get(p.id) === true)) this.end(null,'Draw by agreement');
      else if (!this.left || eligible.every(p=>this.ballots.has(p.id))) {
        this.round++;
        this.begin();
      }
      return;
    }
    if (this.phase === 'buy') {
      for (const p of this.players) {
        p.yaw = p.server.input.yaw;
        p.pitch = p.server.input.pitch;
        p.server.delay = Math.max(0,p.server.delay-dt);
      }
      if (!this.left) {
        this.phase = 'live';
        this.left = this.tactical ? 95 : 480;
      }
      return;
    }
    this.elapsed += dt;
    const frame=new Map()
    for(const {id,x,y,z,hp,sneak,life} of this.players)if(hp)frame.set(id,{x,y,z,sneak,life})
    this.history.push(frame)
    if(this.history.length>16)this.history.shift()
    if (this.bomb) this.bomb.left = this.left;
    for (const p of this.players) {
      const s = p.server;
      if (!p.hp) {
        s.shotIds.length = 0;
        if (!this.tactical && (p.respawn -= dt) <= 0) this.redeploy(p);
        continue;
      }
      s.blind = Math.max(0,s.blind-dt);
      s.delay = Math.max(0,s.delay-dt);
      if (this.training) {
        if (!p.grenade && (s.grenade -= dt) <= 0) p.grenade = true;
        if (!p.flash && (s.flash -= dt) <= 0) p.flash = true;
      }
      if (p.reload > 0) {
        p.reload = Math.max(0,p.reload-dt);
        if (!p.reload) p.ammo = s.ammo[p.slot] = WEAPONS[p.loadout[p.slot]].mag;
      }
      if (p.bot) botInput(this,p,dt);
      else if ((s.stale += dt) > .4) s.input = idle(p);
      p.ads = s.input.ads && p.slot !== 2 && !p.reload;
      move(p,s.input,this.level,dt);
      s.input.dash = false;
      if (this.tactical) this.interact(p,dt);
      if (this.phase !== 'live') return;
      if (!p.progress && (s.input.fire || s.tap)) trigger(this,p);
      if (!s.input.fire && !s.tap && s.delay <= 0 && s.shotIds.length) s.shotIds.length = 0;
      s.tap = false;
      s.held = s.input.fire;
    }
    this.grenades = this.grenades.filter(g=>flyCharge(this,g,dt));
    if (this.tactical) this.objective();
    else if (!this.training) this.finishArcade();
  }
}
