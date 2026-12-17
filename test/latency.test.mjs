import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket, { WebSocketServer } from 'ws';
import { MAPS, WEAPONS, predictShot } from '../shared.js';
import { Match } from '../match.mjs';

test('predictShot matches hitscan wall occlusion and enemy suit geometry', () => {
  const game = new Match('tdm', 0, [[{name:'A',user:'a',id:'u1',loadout:[0,6,8]}], [{name:'B',user:'b',id:'u2',loadout:[0,6,8]}]]);
  game.command('u1', {t:'lock', hero:0});
  game.command('u2', {t:'lock', hero:1});
  game.tick(0.02);
  if (game.phase === 'buy') game.tick(game.left + 0.01);
  const a = game.players[0], b = game.players[5];
  Object.assign(a, {x:5, z:-6, yaw:Math.PI, pitch:0});
  Object.assign(b, {x:5, z:6});
  const hit = predictShot(a, 0, MAPS[0], game.players, 'tdm');
  assert.equal(hit.hitTarget, true);
  assert.ok(Math.abs(hit.x - 5) < 0.05 && hit.z > 5.4 && hit.z < 6.0);
  const sg = predictShot(a, 2, MAPS[0], game.players, 'tdm');
  assert.equal(sg.pellets.length, WEAPONS[2].pellets);
});

test('unique shotIds reconcile accurately across 100, 300, 500 and 800 ms RTT with auto fire and multiple players',
    {timeout: 45000}, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'starfall-lat-'));
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: {...process.env, STARFALL_DATA: dir, PORT: '0'}, windowsHide: true
  });
  t.after(() => {
    child.kill();
    rmSync(dir, {recursive: true, force: true});
  });
  const ready = String((await once(child.stdout, 'data'))[0]);
  const targetPort = /localhost:(\d+)/.exec(ready)[1];

  let rttMs = 100;
  const proxyHttp = createServer();
  const wss = new WebSocketServer({server: proxyHttp});
  t.after(() => { wss.close(); proxyHttp.close(); });
  wss.on('connection', client => {
    const upstream = new WebSocket('ws://127.0.0.1:' + targetPort);
    const pendingUp = [];
    let open = false;
    upstream.on('open', () => {
      open = true;
      for (const msg of pendingUp.splice(0)) setTimeout(() => upstream.readyState === 1 && upstream.send(msg), rttMs / 2);
    });
    client.on('message', (data, binary) => {
      const str = binary ? data : data.toString();
      if (!open) pendingUp.push(str);
      else setTimeout(() => upstream.readyState === 1 && upstream.send(str), rttMs / 2);
    });
    upstream.on('message', (data, binary) => {
      const str = binary ? data : data.toString();
      setTimeout(() => client.readyState === 1 && client.send(str), rttMs / 2);
    });
    client.on('close', () => upstream.terminate());
    upstream.on('close', () => client.terminate());
  });
  await new Promise(r => proxyHttp.listen(0, '127.0.0.1', r));
  const proxyPort = proxyHttp.address().port;

  const connect = async (name, user) => {
    const ws = new WebSocket('ws://127.0.0.1:' + proxyPort);
    t.after(() => ws.terminate());
    const inbox = [];
    ws.on('message', raw => inbox.push(JSON.parse(raw.toString())));
    await once(ws, 'open');
    const send = m => ws.send(JSON.stringify(m));
    const read = async (type, fn = () => true) => {
      const end = Date.now() + 24000;
      while (Date.now() < end) {
        const idx = inbox.findIndex(m => m.t === type && fn(m));
        if (idx >= 0) return inbox.splice(idx, 1)[0];
        await new Promise(r => setTimeout(r, 5));
      }
      throw new Error('Timeout waiting for ' + type);
    };
    send({t:'register', name, user});
    const prof = await read('profile');
    const lob = await read('lobby');
    return {ws, send, read, inbox, id: prof.me.id, code: lob.code};
  };

  const suffix = String(Date.now()).slice(-8);
  const p1 = await connect('Alpha', 'a_' + suffix);
  const p2 = await connect('Bravo', 'b_' + suffix);
  p2.send({t:'join', code: p1.code});
  await p1.read('lobby', m => m.members.length === 2);
  p1.send({t:'queue', mode:'tdm'});
  await p1.read('lobby', m => m.queue?.mode === 'tdm');
  p1.send({t:'fill'});
  await Promise.all([p1.read('state', m => m.phase === 'select'), p2.read('state', m => m.phase === 'select')]);
  p1.send({t:'lock', hero:0});
  p2.send({t:'lock', hero:1});
  await Promise.all([p1.read('state', m => m.phase === 'buy'), p2.read('state', m => m.phase === 'buy')]);
  // Equip Quasar (slot 0, weapon 3, auto=true) on p1 for automatic firing test
  p1.send({t:'loadout', loadout:[3, 6, 8]});
  await p1.read('profile', m => m.me.loadout[0] === 3);
  await Promise.all([p1.read('state', m => m.phase === 'live'), p2.read('state', m => m.phase === 'live')]);

  let seq1 = 1, seq2 = 1, shotId = 100;
  for (const targetRtt of [100, 300, 500, 800]) {
    rttMs = targetRtt;
    p1.inbox.length = 0; p2.inbox.length = 0;
    const id1 = ++shotId, id2 = ++shotId;
    const t0 = performance.now();
    // Both players fire simultaneously under simulated RTT
    p1.send({t:'input', seq: ++seq1, yaw: Math.PI, pitch: 0, fire: true, shots: [id1]});
    p2.send({t:'input', seq: ++seq2, yaw: Math.PI, pitch: 0, fire: true, shots: [id2]});
    const [e1, e2] = await Promise.all([
      p1.read('event', m => m.type === 'shot' && m.id === p1.id && m.shotId === id1),
      p1.read('event', m => m.type === 'shot' && m.id === p2.id && m.shotId === id2)
    ]);
    const confirmMs = performance.now() - t0;
    assert.equal(e1.shotId, id1);
    assert.equal(e2.shotId, id2);
    assert.ok(Number.isFinite(e1.procMs) && e1.procMs >= 0 && e1.procMs < 150, 'server procMs reasonable: ' + e1.procMs);
    assert.ok(confirmMs >= targetRtt * 0.85, `confirmMs (${confirmMs.toFixed(1)}) reflects ${targetRtt} ms RTT`);
    // Release triggers
    p1.send({t:'input', seq: ++seq1, yaw: Math.PI, pitch: 0, fire: false});
    p2.send({t:'input', seq: ++seq2, yaw: Math.PI, pitch: 0, fire: false});
    await new Promise(r => setTimeout(r, 140));
  }

  // Test automatic weapon burst under 800 ms RTT
  rttMs = 800;
  p1.inbox.length = 0;
  const burstIds = [++shotId, ++shotId, ++shotId];
  p1.send({t:'input', seq: ++seq1, yaw: Math.PI, pitch: 0, fire: true, shots: burstIds});
  await new Promise(r => setTimeout(r, 260));
  p1.send({t:'input', seq: ++seq1, yaw: Math.PI, pitch: 0, fire: false});
  const got = [];
  for (const bid of burstIds) {
    const ev = await p1.read('event', m => m.type === 'shot' && m.id === p1.id && m.shotId === bid);
    got.push(ev.shotId);
  }
  assert.deepEqual(got, burstIds);
});
