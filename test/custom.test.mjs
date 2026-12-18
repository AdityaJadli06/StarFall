import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { HEROES } from '../shared.js';
import { Match } from '../match.mjs';
import { trigger } from '../combat.mjs';

test('all pilots have accurate gender tags for voice selection', () => {
  const byName = Object.fromEntries(HEROES.map(h => [h.name, h.gender]));
  assert.deepEqual(byName, {
    Arjun: 'm', Rei: 'f', Nova: 'f', Caio: 'm', Tara: 'f', Luc: 'm', Vera: 'f'
  });
});

test('headshot emits crit flag on shot/kill and directional hit event on target', () => {
  const events = [];
  const game = new Match('custom', 0, [[{name:'A',user:'a',id:'u1',loadout:[5,6,8]}], [{name:'B',user:'b',id:'u2',loadout:[0,6,8]}]], e => events.push(e), false, {rules:'tdm', bots:false, goal:10});
  assert.equal(game.players.length, 2);
  game.command('u1', {t:'lock', hero:0});
  game.command('u2', {t:'lock', hero:1});
  game.tick(0.02);
  if (game.phase === 'buy') game.tick(game.left + 0.01);
  const a = game.players[0], b = game.players[1];
  Object.assign(a, {x:5, y:0, z:-6, yaw:Math.PI, pitch:0, ads:true});
  Object.assign(b, {x:5, y:0, z:6});
  trigger(game, a);
  const shot = events.find(e => e.type === 'shot');
  const hit = events.find(e => e.type === 'hit');
  const kill = events.find(e => e.type === 'kill');
  assert.equal(shot.crit, true);
  assert.equal(hit.id, 'u2');
  assert.equal(kill.crit, true);
});

test('custom match supports 1v1 human-only team switching, map selection, callouts, and leaderboard',
    {timeout: 25000}, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'starfall-custom-'));
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: {...process.env, STARFALL_DATA: dir, PORT: '0'}, windowsHide: true
  });
  t.after(() => {
    child.kill();
    rmSync(dir, {recursive: true, force: true});
  });
  const ready = String((await once(child.stdout, 'data'))[0]);
  const port = /localhost:(\d+)/.exec(ready)[1];

  const connect = async (name, user) => {
    const ws = new WebSocket('ws://127.0.0.1:' + port);
    t.after(() => ws.terminate());
    const inbox = [];
    ws.on('message', r => inbox.push(JSON.parse(r.toString())));
    await once(ws, 'open');
    const send = m => ws.send(JSON.stringify(m));
    const read = async (type, fn = () => true) => {
      const end = Date.now() + 8000;
      while (Date.now() < end) {
        const i = inbox.findIndex(m => m.t === type && fn(m));
        if (i >= 0) return inbox.splice(i, 1)[0];
        await new Promise(r => setTimeout(r, 5));
      }
      throw new Error('Timeout waiting for ' + type);
    };
    send({t:'register', name, user});
    const prof = await read('profile');
    const lob = await read('lobby');
    return {send, read, id: prof.me.id, code: lob.code};
  };

  const p1 = await connect('Host', 'h_' + String(Date.now()).slice(-7));
  const p2 = await connect('Guest', 'g_' + String(Date.now()).slice(-7));

  p1.send({t:'leaderboard'});
  const lb = await p1.read('leaderboard');
  assert.ok(Array.isArray(lb.top) && lb.top.length >= 2);

  p1.send({t:'custom', active:true, rules:'tdm', map:4, bots:false, goal:20});
  await p1.read('lobby', m => m.custom?.active === true && m.custom?.map === 4);

  p2.send({t:'join', code: p1.code});
  await p1.read('lobby', m => m.members.length === 2);
  // Ensure p1 and p2 are on opposite teams (auto-balanced or toggled)
  const lob = await p2.read('lobby', m => m.members.length === 2);
  if (lob.members[0].team === lob.members[1].team) {
    p2.send({t:'team'});
    const swapped = await p1.read('lobby', m => m.members[0].team !== m.members[1].team);
    assert.notEqual(swapped.members[0].team, swapped.members[1].team);
  }

  p1.send({t:'queue', mode:'custom', custom:{active:true, rules:'tdm', map:4, bots:false, goal:20}});
  const sel1 = await p1.read('state', m => m.phase === 'select');
  assert.equal(sel1.mode, 'custom');
  assert.equal(sel1.rules, 'tdm');
  assert.equal(sel1.map, 4);
  assert.equal(sel1.goal, 20);
  assert.equal(sel1.players.length, 2);
  assert.ok(sel1.players.every(p => !p.bot));

  p1.send({t:'lock', hero:0});
  p2.send({t:'lock', hero:1});
  await p1.read('state', m => m.phase === 'buy');

  p1.send({t:'callout', code:0});
  const call = await p1.read('event', m => m.type === 'callout');
  assert.equal(call.text, 'Need backup');
});
