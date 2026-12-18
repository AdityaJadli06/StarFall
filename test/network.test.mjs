import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

async function start(t,dir) {
  const child = spawn(process.execPath,['server.mjs'],{
    cwd:fileURLToPath(new URL('../',import.meta.url)),
    env:{...process.env,STARFALL_DATA:dir,PORT:'0'},windowsHide:true
  });
  child.stderr.on('data',chunk=>console.error(String(chunk)));
  const stop=async()=>{
    if (child.exitCode!==null || child.signalCode!==null) return;
    const ended=once(child,'exit');
    child.kill();
    await ended;
  };
  t.after(stop);
  const ready = String((await once(child.stdout,'data'))[0]);
  const port = /localhost:(\d+)/.exec(ready)[1];
  const url = '127.0.0.1:'+port;
  const connect=async()=>{
    const socket = new WebSocket('ws://'+url);
    t.after(()=>socket.terminate());
    const inbox=[];
    socket.on('message',raw=>inbox.push(JSON.parse(raw.toString())));
    await once(socket,'open');
    const send=data=>socket.send(JSON.stringify(data));
    const read=async(t,check=()=>true)=>{
      const end=Date.now()+24500;
      while(Date.now()<end) {
        const pos=inbox.findIndex(m=>m.t===t && check(m));
        if (pos>=0) return inbox.splice(pos,1)[0];
        await new Promise(r=>setTimeout(r,10));
      }
      throw new Error('Missing '+t+' in '+inbox.slice(-3).map(m=>m.t+' '+(m.message||m.phase||'')));
    };
    return {socket,send,read};
  };
  return {stop,connect,http:path=>fetch('http://'+url+path)};
}

test('live sockets handle login, party limit, queues, lock, match, resume and persistence',
    {timeout:35000},async t=>{
  const dir = mkdtempSync(join(process.env.STARFALL_TEST_DIR || tmpdir(),'starfall-test-'));
  try {
    const server=await start(t,dir);
    assert.equal((await server.http('/health')).status,200);
    assert.equal((await server.http('/shared.js')).status,200);
    assert.equal((await server.http('/vendor/three.module.js')).status,200);
    assert.equal((await server.http('/server.mjs')).status,404);
    const crew=[];
    for (let i=0;i<6;i++) {
      const c=await server.connect();
      if (i===1) {
        c.send({t:'register',name:'Duplicate',user:'PILOT0'});
        assert.equal((await c.read('error')).code,'taken');
      }
      c.send({t:'register',name:'Player '+i,user:'pilot'+i});
      c.profile=await c.read('profile');
      c.party=await c.read('lobby');
      if (i>0) {
        c.send({t:'join',code:crew[0].party.code.toLowerCase()});
        if (i<5) {
          const party=await c.read('lobby');
          assert.equal(party.members.length,i+1);
          assert.equal(party.leader,crew[0].profile.me.id);
        } else assert.match((await c.read('error')).message,/five/);
      }
      crew.push(c);
    }
    const [first,second,,, ,opponent]=crew;
    const {token,me}=first.profile;
    assert.ok(!readFileSync(join(dir,'accounts.json'),'utf8').includes(token));
    assert.equal((await server.http('/data/accounts.json')).status,404);
    first.send({t:'loadout',loadout:[9,8,7]});
    assert.match((await first.read('error')).message,/loadout/);
    first.send({t:'loadout',loadout:[5,7,9]});
    assert.match((await first.read('error')).message,/locked/);
    second.send({t:'queue',mode:'ranked',map:1});
    assert.match((await second.read('error')).message,/leader/);
    first.send({t:'queue',mode:'tdm',map:0});
    await first.read('lobby',m=>m.queue?.mode==='tdm');
    first.send({t:'cancel'});
    await first.read('lobby',m=>m.queue===null);
    const other = await server.connect();
    other.send({t:'register',name:'Extra player',user:'extra'});
    await other.read('profile');
    other.send({t:'queue',mode:'unranked',map:1,first14:true});
    const queued=await other.read('lobby',m=>m.queue?.mode==='unranked');
    assert.equal(queued.queue.first14,false);
    for (const c of [first,opponent]) {
      c.send({t:'queue',mode:'ranked',map:1});
      await c.read('lobby',m=>m.queue?.mode==='ranked');
    }
    first.send({t:'fill'});
    const select=await first.read('state');
    assert.equal(select.phase,'select');
    assert.equal(select.players.length,10);
    assert.equal(select.players.filter(p=>p.bot).length,4);
    assert.equal(select.goal,15);
    other.send({t:'fill'});
    const standard=await other.read('state');
    assert.equal(standard.goal,15);
    assert.equal(standard.players.filter(p=>!p.bot).length,1);
    const party=select.players.filter(p=>p.team===0);
    assert.ok(crew.slice(0,5).every(c=>party.some(p=>p.id===c.profile.me.id)));
    for (let i=0;i<crew.length;i++) crew[i].send({t:'lock',hero:i%5});
    await first.read('state',m=>m.phase==='buy');
    first.send({t:'loadout',loadout:[5,7,9]});
    assert.deepEqual((await first.read('profile')).me.loadout,[5,7,9]);
    first.socket.terminate();
    const rejoined=await server.connect();
    rejoined.send({t:'resume',token});
    assert.equal((await rejoined.read('profile')).me.id,me.id);
    const resumed=await rejoined.read('state');
    assert.equal(resumed.phase,'buy');
    assert.equal(resumed.players.filter(p=>!p.bot).length,6);
    rejoined.send({t:'leave'});
    assert.equal((await rejoined.read('profile')).me.rating,980);
    assert.equal((await rejoined.read('lobby')).members.length,1);
    rejoined.send({t:'queue',mode:'training',map:3});
    await rejoined.read('state',m=>m.phase==='select');
    rejoined.send({t:'lock',hero:5});
    await rejoined.read('state',m=>m.phase==='live');
    rejoined.send({t:'input',seq:808,f:1,yaw:Math.PI,jump:true});
    const frame=await rejoined.read('state',m=>m.players[0].seq===808);
    assert.ok(frame.players[0].jet<100);
    await server.stop();
    const restored=await start(t,dir);
    const client=await restored.connect();
    client.send({t:'resume',token});
    const profile=await client.read('profile');
    assert.equal(profile.me.id,me.id);
    assert.equal(profile.me.rating,980);
    assert.deepEqual(profile.me.loadout,[5,7,9]);
    await restored.stop();
  } finally {
    rmSync(join(dir,'accounts.json'),{force:true});
    rmSync(join(dir,'accounts.json.tmp'),{force:true});
    rmdirSync(dir);
  }
});

test('two full parties launch a ten-person match with shared events and no bots',
    {timeout:35000},async t=>{
  const dir = mkdtempSync(join(process.env.STARFALL_TEST_DIR || tmpdir(),'starfall-test-'));
  try {
    const server=await start(t,dir);
    const clients=await Promise.all(Array.from({length:10},async(_,i)=>{
      const c=await server.connect();
      c.send({t:'register',name:'Crew '+i,user:'crew_'+i});
      c.profile=await c.read('profile');
      c.party=await c.read('lobby');
      return c;
    }));
    for (const leader of [0,5]) {
      const code=clients[leader].party.code;
      await Promise.all(clients.slice(leader+1,leader+5).map(async c=>{
        c.send({t:'join',code});
        await c.read('lobby',m=>m.code===code);
      }));
      await clients[leader].read('lobby',m=>m.members.length===5);
      clients[leader].send({t:'queue',mode:'tdm',map:2});
      await clients[leader].read('lobby',m=>m.queue?.mode==='tdm');
    }
    clients[0].send({t:'fill'});
    await Promise.all(clients.map(async(c,i)=>{
      const game=await c.read('state',m=>m.phase==='select');
      assert.equal(game.players.length,10);
      assert.ok(game.players.every(p=>!p.bot));
      assert.equal(game.players.find(p=>p.id===c.profile.me.id).team,Math.floor(i/5));
      c.send({t:'lock',hero:i%5});
    }));
    await Promise.all(clients.map(c=>c.read('state',m=>m.phase==='live')));
    clients[0].send({t:'loadout',loadout:[5,7,9]});
    assert.match((await clients[0].read('error')).message,/locked/);
    clients[0].send({t:'input',seq:1,yaw:Math.PI,pitch:0,fire:true});
    await Promise.all(clients.map(async c=>{
      const shot=await c.read('event',m=>m.type==='shot');
      assert.equal(shot.id,clients[0].profile.me.id);
      assert.equal(shot.weapon,0);
    }));
    clients[0].send({t:'input',seq:2,yaw:Math.PI,pitch:0,fire:false});
    clients[1].send({t:'leave'});
    await clients[1].read('lobby',m=>m.members.length===1);
    const state=await clients[9].read('state',m=>m.players.some(p=>p.bot));
    assert.equal(state.players.filter(p=>p.bot).length,1);
    await server.stop();
  } finally {
    rmSync(join(dir,'accounts.json'),{force:true});
    rmSync(join(dir,'accounts.json.tmp'),{force:true});
    rmdirSync(dir);
  }
});
