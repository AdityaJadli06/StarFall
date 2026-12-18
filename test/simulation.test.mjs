import test from 'node:test';
import assert from 'node:assert/strict';
import { Match } from '../match.mjs';
import { MAPS, WEAPONS, move } from '../shared.js';
import { trigger, flyCharge } from '../combat.mjs';

const ada = {name:'Ada',user:'ada',id:'u1',loadout:[0,6,8]};
const eli = {name:'Eli',user:'eli',id:'u2',loadout:[0,6,8]};
function match(mode='unranked',map=0,emit) {
  const game = new Match(mode,map,[[ada],[eli]],emit);
  game.command('u1',{t:'lock',hero:1});
  game.command('u2',{t:'lock',hero:1});
  game.tick(.02);
  if (game.phase === 'buy') game.tick(game.left+.01);
  return game;
}
function advance(game,win) {
  game.award(win,'Test');
  if (game.phase === 'round') game.tick(4.01);
  if (game.phase === 'buy') game.tick(game.left+.01);
}
function tied() {
  const game = match('ranked');
  for (let i=0;i<14;i++) {
    assert.equal(game.attack,0);
    advance(game,0);
  }
  for (let i=0;i<14;i++) {
    assert.equal(game.attack,1);
    advance(game,1);
  }
  assert.deepEqual(game.score,[14,14]);
  assert.equal(game.round,29);
  assert.equal(game.ot,1);
  return game;
}

test('one astronaut per team, opposite teams may mirror; hidden server fields stay private',()=>{
  const game = new Match('unranked',1,[[ada,eli],[]]);
  game.command('u1',{t:'lock',hero:0});
  assert.match(game.command('u2',{t:'lock',hero:0}),/locked/);
  game.tick(35);
  assert.equal(game.phase,'buy');
  for (const t of [0,1]) {
    const pilots = game.players.filter(p=>p.team===t);
    assert.equal(new Set(pilots.map(p=>p.hero)).size,5);
  }
  assert.ok(!JSON.stringify(game.state()).includes('account'));
});
test('regulation is first to 15, with a side swap after 14 rounds',()=>{
  const game = match();
  for (let i=0;i<14;i++) advance(game,0);
  assert.equal(game.attack,1);
  assert.equal(game.round,15);
  advance(game,0);
  assert.equal(game.phase,'end');
  assert.equal(game.winner,0);
});
test('ranked and unranked always use first to 15; only custom supports alternate goals',()=>{
  for (const mode of ['ranked','unranked']) {
    const game = new Match(mode,2,[[ada],[eli]],undefined,true);
    game.begin();
    assert.equal(game.state().goal,15);
  }
  const custom = new Match('custom',2,[[ada],[eli]],undefined,false,{rules:'tactical',bots:false,goal:14});
  custom.begin();
  assert.equal(custom.state().goal,14);
  for (let i=0;i<26;i++) advance(custom,i%2);
  assert.equal(custom.round,27);
  assert.equal(custom.phase,'live');
  advance(custom,1);
  assert.equal(custom.phase,'end');
  assert.equal(custom.ot,0);
  assert.equal(custom.winner,1);
});
test('training replenishes flash and grenade independently after eight seconds',()=>{
  const game = match('training',3);
  const p = game.players[0];
  const wait = seconds=>{ for (let i=0;i<seconds*60;i++) game.tick(1/60); };
  game.command(p.id,{t:'act',action:'flash'});
  wait(2);
  game.command(p.id,{t:'act',action:'grenade'});
  wait(5);
  assert.ok(!p.flash && !p.grenade);
  wait(2);
  assert.ok(p.flash && !p.grenade);
  wait(2);
  assert.ok(p.flash && p.grenade);
});
test('14–14 enters overtime, skips draw vote after OT 1, then opens draw vote after OT 2+',()=>{
  const game = tied();
  // OT 1 split pair does not ask to draw
  assert.equal(game.ot,1);
  advance(game,0);
  assert.equal(game.attack,1);
  advance(game,1);
  assert.equal(game.phase,'buy');
  game.tick(game.left+.01);
  // From OT 2 onwards, each split pair opens a draw vote
  for (let i=2;i<=4;i++) {
    assert.equal(game.ot,i);
    advance(game,0);
    assert.equal(game.attack,1);
    advance(game,1);
    assert.equal(game.phase,'vote');
    game.command('u1',{t:'vote',yes:true});
    game.command('u1',{t:'vote',yes:true});
    assert.equal(game.state().votes,1);
    game.command('u2',{t:'vote',yes:i===4});
    game.tick(.1);
    if (game.phase === 'buy') game.tick(game.left+.01);
  }
  assert.equal(game.phase,'end');
  assert.equal(game.winner,null);
});
test('two consecutive overtime wins, including those straddling a draw vote',()=>{
  for (const split of [false,true]) {
    const game = tied();
    if (split) {
      // Finish OT 1 split, then split OT 2 to reach the draw vote before winning two straight
      advance(game,1); advance(game,0);
      game.tick(game.left+.01);
      advance(game,1);
    }
    advance(game,0);
    if (split) game.tick(12.01);
    advance(game,0);
    assert.equal(game.phase,'end');
    assert.equal(game.winner,0);
  }
});
test('nuke interaction radius, interrupt, timer, last attacker eliminated and defuse',()=>{
  const game = match();
  const [a,d] = [game.players[0],game.players[5]];
  a.server.input.use = true;
  game.interact(a,3);
  assert.equal(game.bomb,null);
  Object.assign(a,game.level.sites[1]);
  game.interact(a,1);
  assert.ok(a.progress>0);
  a.server.input.use = false;
  game.interact(a,1);
  assert.equal(a.progress,0);
  a.server.input.use = true;
  game.interact(a,2.51);
  assert.equal(game.bomb.left,35);
  game.players.filter(p=>!p.team).forEach(p=>p.hp=0);
  game.objective();
  assert.equal(game.phase,'live');
  Object.assign(d,game.level.sites[1]);
  d.server.input.use = true;
  game.interact(d,4);
  assert.equal(game.winner,1);
  assert.equal(game.reason,'Nuke defused');
});
test('objective timeout changes winner after planting',()=>{
  for (const planted of [false,true]) {
    const game = match();
    if (planted) game.bomb={x:0,y:0,z:19,left:0};
    game.left = 0;
    game.objective();
    assert.equal(game.winner,planted ? 0 : 1);
  }
});
test('each pilot has one injection per round, slot-specific ammo and gear charges',()=>{
  const game = match();
  const p = game.players[0], act = action=>game.command(p.id,{t:'act',action});
  p.hp=21;
  act('heal'); act('heal');
  assert.equal(p.hp,71);
  act('grenade'); act('grenade'); act('flash');
  assert.equal(game.grenades.length,2);
  trigger(game,p);
  assert.equal(p.ammo,29);
  act('1');
  assert.equal(p.ammo,WEAPONS[6].mag);
  act('0');
  assert.equal(p.ammo,29);
  act('reload');
  assert.ok(p.reload>0);
  act('2');
  assert.equal(p.reload,0);
  advance(game,1);
  assert.ok(p.heal && p.flash && p.grenade);
  assert.equal(p.hp,100);
  assert.equal(p.ammo,30);
});
test('server collision, hits, kill events and score assignment',()=>{
  const events=[];
  const game=match('tdm',0,m=>events.push(m));
  const a=game.players[0], b=game.players[5];
  Object.assign(a,{x:0,z:-6,yaw:Math.PI,ads:true,loadout:[5,6,8]});
  Object.assign(b,{x:0,z:6});
  trigger(game,a);
  assert.equal(b.hp,100);
  a.server.delay=0;
  a.x=b.x=5;
  trigger(game,a);
  assert.equal(b.hp,0);
  assert.equal(a.kills,1);
  assert.equal(game.score[0],1);
  assert.equal(events.filter(e=>e.type==='kill').length,1);
  assert.equal(events.filter(e=>e.type==='shot' && e.hit===b.id).length,1);
  b.respawn=.01;
  game.tick(.02);
  assert.equal(b.hp,100);
});
test('grenades have sight checks and emit flash events',()=>{
  const events=[];
  const game=match('unranked',0,m=>events.push(m));
  const a=game.players[0], b=game.players[5];
  Object.assign(b,{x:0,z:3});
  const blast=(type,z)=>flyCharge(game,{type,x:0,y:1,z,vx:0,vy:0,vz:0,source:a,time:0},.01);
  blast('grenade',-3);
  assert.equal(b.hp,100);
  blast('flash',4);
  assert.ok(events.some(e=>e.type==='blind' && e.id===b.id));
  blast('grenade',4);
  assert.equal(b.hp,0);
});
test('all competitive maps have routes from spawns to opposite bases',()=>{
  for (const i of [0,1,2,4,5,6]) {
    const game = match('unranked',i);
    for (const t of [0,1]) for (const start of game.level.spawns[t]) {
      const goal = game.level.sites[1-t];
      let point = start;
      for (let k=0;k<20 && point!==goal;k++) {
        const next=game.graph.next(point,goal);
        assert.ok(game.graph.clear(point,next),'clear route on '+game.level.name);
        point=next;
      }
      assert.equal(point,goal,'path terminates on '+game.level.name);
    }
  }
});
test('DM and TDM select correct winners; training targets move without attacking',()=>{
  const dm=match('dm',1);
  assert.ok(dm.enemy(dm.players[0],dm.players[1]));
  dm.players[0].kills=30;
  dm.finishArcade();
  assert.equal(dm.winner,'u1');
  const tdm=match('tdm',2);
  tdm.score=[59,60];
  tdm.finishArcade();
  assert.equal(tdm.winner,1);
  const train=new Match('training',3,[[ada],[]]);
  train.command('u1',{t:'lock',hero:0});
  for (let i=0;i<480;i++) train.tick(1/60);
  assert.equal(train.phase,'live');
  assert.equal(train.players[0].hp,100);
  assert.ok(train.players.some(p=>p.bot && p.z < 8));
});
test('jetpack fuel, dash cooldown and recharge on landing',()=>{
  const p=match().players[0];
  const input={yaw:Math.PI,pitch:0,jump:true,dash:true,f:1};
  const step=()=>move(p,input,MAPS[0],1/60);
  step();
  assert.ok(p.dash>2);
  input.dash=false;
  for (let i=0;i<240;i++) step();
  assert.equal(p.jet,0);
  input.jump=false;
  for (let i=0;i<360;i++) step();
  assert.equal(p.jet,100);
  assert.ok(p.grounded);
});
