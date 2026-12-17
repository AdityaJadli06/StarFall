import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {request} from 'node:http'
import {WebSocket,WebSocketServer} from 'ws'
import {makeGate} from '../online.mjs'
import {predictPosition} from '../shared.js'

test('delayed snapshot replays only recent unacknowledged movement and a dash once',()=>{
  const flat={size:50,boxes:[]}
  const p={x:0,y:0,z:0,vy:0,grounded:true,jet:100,seq:8}
  const input={yaw:0,pitch:0,f:1,run:true}
  const history=[
    {at:0,input:{...input,seq:8,dash:true}},
    {at:200,input:{...input,seq:9,dash:true}},
    {at:300,input:{...input,seq:10,jump:true}}
  ]
  const v=predictPosition(p,history,flat,400)
  assert.ok(Math.abs(v.z+4.1+.2*8.3)<.0001)
  assert.ok(v.y>0 && v.jet<100)
  assert.equal(p.z,0)
  assert.deepEqual(predictPosition(p,history,flat,1000),p)
  assert.deepEqual(predictPosition({...p,seq:10},history,flat,400),{...p,seq:10})
  const wall={size:50,boxes:[{x:0,z:-2,w:8,d:1,h:3}]}
  assert.ok(predictPosition(p,history,wall,400).z>=-1.16)
})

// Exercise the same host and origin headers that reach the local gateway
// after HTTPS termination. No external services or accounts required.
test('invitations protect HTTP assets, private files and the live game channel',async t=>{
  const wss=new WebSocketServer({noServer:true})
  const gate=makeGate((req,socket,head)=>wss.handleUpgrade(req,socket,head,ws=>ws.send('joined')))
  const origin='https://arena.example'
  gate.setOrigin(origin)
  gate.server.listen(0,'127.0.0.1')
  await once(gate.server,'listening')
  t.after(()=>{
    for(const ws of wss.clients)ws.terminate()
    wss.close()
    gate.close()
  })
  const port=gate.server.address().port
  const headers={Host:'arena.example',Origin:origin}
  const ticket=new URLSearchParams(new URL(gate.link(origin)).hash.slice(1)).get('ticket')
  assert.ok(ticket?.length>=32)
  assert.notEqual(makeGate(()=>{}).link(origin),gate.link(origin))
  function http(path,extra={},method='GET'){
    return new Promise((resolve,reject)=>{
      const req=request({hostname:'127.0.0.1',port,path,method,headers:{...headers,...extra}},res=>{
        res.on('end',()=>resolve(res))
        res.resume()
      })
      req.on('error',reject)
      req.end()
    })
  }
  assert.equal((await http('/join')).statusCode,200)
  assert.equal((await http('/join',{Host:'wrong.example'})).statusCode,403)
  assert.equal((await http('/')).statusCode,403)
  const access=(key,more)=>http('/access',{'X-Flight-Ticket':key,...more},'POST')
  assert.equal((await access('bad')).statusCode,403)
  assert.equal((await access(ticket,{Origin:'https://wrong.example'})).statusCode,403)
  const response=await access(ticket)
  assert.equal(response.statusCode,204)
  const session=response.headers['set-cookie'][0]
  assert.match(session,/Secure; HttpOnly; SameSite=Strict/)
  const auth={Cookie:session.split(';')[0]}
  assert.equal((await http('/shared.js',auth)).statusCode,200)
  for(const path of ['/data/accounts.json','/relay.pub','/server.mjs','/online.mjs'])
    assert.equal((await http(path,auth)).statusCode,404)
  const socket=extra=>new WebSocket('ws://127.0.0.1:'+port+'/',{headers:{...headers,...extra},handshakeTimeout:2000})
  for(const bad of [{},{...auth,Origin:'https://wrong.example'},{Cookie:'x=invalid'}]){
    await assert.rejects(once(socket(bad),'open'),/403/)
  }
  const peer=socket(auth)
  assert.equal(String((await once(peer,'message'))[0]),'joined')
  peer.close()
  await once(peer,'close')
})
