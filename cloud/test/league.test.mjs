import test from 'node:test'
import assert from 'node:assert/strict'
import {advance,view,emptyWorld} from '../league.mjs'
import {chooseMap,ROTATION} from '../../shared.js'
function setup(){
 const rows=Array.from({length:3},(_,i)=>({id:'pilot'+i,sid:crypto.randomUUID(),name:'Player '+i,username:'pilot'+i,rating:1000,gear:'[0,6,8]',packet:'[]'}))
 let world=emptyWorld(),clock=1000
 const cmd=(i,...items)=>{let n=world.people[rows[i].id]?.ack||0;rows[i].packet=JSON.stringify(items.map(msg=>({n:++n,msg})))}
 const tick=(dt=80)=>{
    const changed=advance(world,rows,clock+=dt)
    world=JSON.parse(JSON.stringify(world))
    return changed
 }
 const read=i=>JSON.parse(JSON.stringify(view(world,rows[i].id,0,clock)))
 tick()
 return {rows,cmd,tick,read}
}
test('rotation contains six unique non-training arenas and fixed Luna',()=>{
 assert.deepEqual(ROTATION,[0,1,2,4,5,6])
 for(const mode of ['dm','tdm','ranked','unranked'])for(let i=0;i<6;i++)assert.equal(chooseMap(mode,()=>i/6+.001),ROTATION[i])
 assert.equal(chooseMap('training'),3)
})
test('cloud simulation rehydrates two parties, deduplicates and enforces locks',()=>{
 const {rows,cmd,tick,read}=setup()
 cmd(0,{t:'loadout',loadout:[1,7,8]});tick();assert.match(read(0).error.message,/locked/)
 cmd(1,{t:'join',code:read(0).state.code});tick()
 cmd(0,{t:'queue',mode:'ranked',map:3});cmd(2,{t:'queue',mode:'ranked',map:0});tick()
 cmd(0,{t:'fill'});tick();const before=read(0).state
 assert.notEqual(before.map,3)
 assert.equal(before.players.filter(p=>!p.bot).length,3)
 for(let i=0;i<3;i++)cmd(i,{t:'lock',hero:i})
 tick()
 assert.equal(read(2).state.phase,'buy')
 cmd(1,{t:'loadout',loadout:[5,7,9]})
 assert.equal(tick().length,1)
 assert.equal(tick().length,0)
 for(let i=0;i<37;i++)tick(500)
 assert.equal(read(0).state.phase,'live')
 cmd(1,{t:'loadout',loadout:[1,7,9]});tick()
 assert.equal(read(1).me.loadout[0],5)
 cmd(0,{t:'act',action:'grenade'});tick()
 assert.equal(read(0).state.grenades.length,1)
 for(let i=0;i<23;i++)tick(100)
 assert.ok(read(2).events.find(x=>x.data.type==='grenade'))
 const data=JSON.stringify(read(0))
 assert.ok(!data.includes('engagement')&&!data.includes(rows[0].sid))
 rows.shift();tick()
 assert.equal(read(0).state.players.filter(p=>!p.bot).length,2)
})
test('free practice is shared, self-hosting is unnecessary and leaving returns to lobby',()=>{
 const {cmd,tick,read}=setup()
 cmd(0,{t:'queue',mode:'training'});tick();cmd(0,{t:'lock',hero:4});tick()
 assert.equal(read(0).state.map,3)
 assert.equal(read(0).state.phase,'live')
 cmd(0,{t:'loadout',loadout:[5,6,8]});tick()
 assert.equal(read(0).state.players[0].loadout[0],5)
 cmd(0,{t:'leave'});tick()
 assert.equal(read(0).state.t,'lobby')
})
test('a brief key press survives a slow cloud frame and stops on release',()=>{
 const {cmd,rows,tick,read}=setup()
 cmd(1,{t:'queue',mode:'training'});tick();cmd(1,{t:'lock',hero:1});tick()
 const before=read(1).state.players[0].z
 rows[1].packet=JSON.stringify([
  {n:3,msg:{t:'input',yaw:Math.PI,f:1,seq:1},age:360},
  {n:4,msg:{t:'input',yaw:Math.PI,f:0,seq:2},age:160}
 ])
 tick(500)
 const moved=read(1).state.players[0].z-before
 assert.ok(moved>1&&moved<1.2)
 tick(200)
 assert.equal(read(1).state.players[0].z-before,moved)
})
