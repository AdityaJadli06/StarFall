// Internet guests enter through a separate, loopback-only HTTP listener.
// It has no host privileges, even though the local SSH client connects to it.
import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { spawn,execFileSync } from 'node:child_process'
import { mkdtempSync,rmSync,rmdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { assets } from './host.mjs'

const base = fileURLToPath(new URL('./',import.meta.url))
function openSSH(tool){
 return process.platform==='win32'?join(process.env.SystemRoot||'C:\\Windows','System32','OpenSSH',tool+'.exe'):tool
}
// A disposable identity for Pinggy's anonymous SSH transport. Never read
// keys or settings from the player's SSH directory.
function disposableIdentity(run){
 const dir=mkdtempSync(join(base,'.relay-'))
 const file=join(dir,'session')
 run.clean=()=>{
   try{
     rmSync(file,{force:true})
     rmSync(file+'.pub',{force:true})
     rmdirSync(dir)
     run.clean=null
   }catch{}
 }
 execFileSync(openSSH('ssh-keygen'),['-t','ed25519','-q','-C','starfall','-N','','-f',file],{windowsHide:true,stdio:'ignore',timeout:5000})
 return file
}
const randomKey=()=>randomBytes(24).toString('base64url')
const matches=(s,key)=>typeof s==='string' && Buffer.byteLength(s)===key.length && timingSafeEqual(Buffer.from(s),Buffer.from(key))
const cookieName='__Host-sfvisit'
const invitePage=`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Join STARFALL</title>
<style>body{background:#060c14;color:#dbe8ff;display:grid;place-content:center;min-height:95vh;font:18px/1.6 system-ui;padding:0 6vw;margin:0}h1{font:italic 900 36px system-ui;letter-spacing:.1em;color:#ff7143;margin:0}p{max-width:480px}</style>
<h1>STARFALL</h1><p>Checking your flight invitation…</p>
<script>
(async()=>{
 const say=s=>document.querySelector('p').textContent=s
 const info=new URLSearchParams(location.hash.slice(1)), token=info.get('ticket'), party=info.get('party')||''
 history.replaceState(null,'',location.pathname)
 if(!token)return say('Ask the host for a complete online invite link, including the part after #.')
 try{
   let r=await fetch('/access',{method:'POST',headers:{'X-Flight-Ticket':token},cache:'no-store'})
   if(!r.ok)return say('This invitation is no longer valid. Ask the host for a new link.')
   if(/^[A-Z2-9]{6}$/.test(party))sessionStorage.sfParty=party
   location.replace('/')
 }catch{say('Connection interrupted. Reopen the invitation or ask the host to check the game window.')}
})()
</script></html>`

export function makeGate(onUpgrade){
 const ticket=randomKey(),cookie=randomKey()
 let origin=''
 const authorized=req=>(req.headers.cookie||'').split(';').some(c=>matches(c.trim(),cookieName+'='+cookie))
 const validHost=req=>origin!=='' && req.headers.host===new URL(origin).host
 const server=createServer((req,res)=>{
   if(process.env.SF_DEBUG)console.log('gate',req.method,req.url,validHost(req),req.headers.origin===origin,authorized(req))
   res.setHeader('Referrer-Policy','no-referrer')
   res.setHeader('Cache-Control','private, no-store')
   res.setHeader('X-Frame-Options','DENY')
   res.setHeader('X-Content-Type-Options','nosniff')
   const deny=()=>{res.writeHead(403,{'Content-Type':'text/plain; charset=UTF-8'});res.end('Open the full STARFALL invitation link from the host. Cookies must be enabled.')}
   if(!validHost(req))return deny()
   if(req.url==='/join'&&req.method==='GET'){
     res.writeHead(200,{'Content-Type':'text/html; charset=UTF-8'})
     return res.end(invitePage)
   }
   if(req.url==='/access'&&req.method==='POST'){
     if(req.headers.origin!==origin||!matches(req.headers['x-flight-ticket'],ticket))return deny()
     res.writeHead(204,{'Set-Cookie':cookieName+'='+cookie+'; Path=/; Secure; HttpOnly; SameSite=Strict'})
     return res.end()
   }
   if(!authorized(req))return deny()
   assets(req,res)
 })
 server.maxConnections=120
 server.headersTimeout=12000
 server.requestTimeout=20000
 server.on('upgrade',(req,socket,head)=>{
   if(process.env.SF_DEBUG)console.log('upgrade',req.url,validHost(req),req.headers.origin===origin,authorized(req))
   if(!validHost(req)||!authorized(req)||req.headers.origin!==origin||req.url!=='/'){
     socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
     return
   }
   onUpgrade(req,socket,head)
 })
 return {
   server,
   setOrigin(url){origin=url},
   link(url){return url+'/join#ticket='+ticket},
   close(){origin='';server.close();server.closeAllConnections()}
 }
}

// Verify the same HTTPS exchange and authenticated WebSocket path as a guest.
// The UI never offers an invite just because SSH printed a domain.
async function checkLink(url,gate){
 const extra={signal:AbortSignal.timeout(9500),redirect:'error',cache:'no-store'}
 const key=gate.link(url).split('ticket=')[1]
 const res=await fetch(url+'/access',{...extra,method:'POST',headers:{Origin:url,'X-Flight-Ticket':key}})
 if(res.status!==204)throw new Error('The invitation gateway did not answer. '+res.status)
 const cookie=res.headers.get('set-cookie')?.split(';')[0]
 if(!cookie?.startsWith(cookieName+'='))throw new Error('No guest session issued.')
 return new Promise((resolve,reject)=>{
   const sock=new WebSocket(url.replace('https:','wss:')+'/',{origin:url,headers:{Cookie:cookie},handshakeTimeout:8500})
   const timeout=setTimeout(()=>{sock.terminate();reject(new Error('The game channel timed out.'))},10500)
   sock.on('error',reject)
   sock.once('open',()=>sock.send('{"t":"ping","time":7}'))
   sock.on('message',raw=>{
     if(String(raw)==='{"t":"guest"}')return
     if(String(raw)==='{"t":"pong","time":7}')resolve()
     else reject(new Error('Unexpected game response.'))
     sock.close()
   })
   sock.once('close',()=>{clearTimeout(timeout);reject(new Error('The game channel closed.'))})
 })
}

export class Online {
 constructor(upgrade,changed){
   this.upgrade=upgrade;this.changed=changed;this.status={phase:'off'}
 }
 report(phase,details={}){
   this.status={phase,...details}
   this.changed(this.status)
 }
 start(){
   if(this.current)return
   const run=this.current={peers:new Set()}
   this.report('opening')
   const gate=run.gate=makeGate((req,socket,head)=>{
     if(this.current!==run||run.peers.size>=20){socket.destroy();return}
     this.upgrade(req,socket,head,ws=>{
       run.peers.add(ws)
       ws.once('close',()=>run.peers.delete(ws))
     })
   })
   const fail=msg=>{if(this.current===run)this.stop(msg)}
   gate.server.on('error',()=>fail('Could not start the invitation gateway. Retry hosting.'))
   gate.server.listen(0,'127.0.0.1',()=>{
     if(this.current!==run){gate.close();return}
     const port=gate.server.address().port
     let identity
     try{identity=disposableIdentity(run)}catch{return fail('OpenSSH Client could not create a temporary session. Check Windows Optional Features and retry.')}
     // No user configuration, personal keys, SSH agent or password prompt.
     const opts=['UserKnownHostsFile=relay.pub','GlobalKnownHostsFile=none','StrictHostKeyChecking=yes',
       'HostKeyAlgorithms=rsa-sha2-512,rsa-sha2-256','IdentityAgent=none','IdentitiesOnly=yes',
       'BatchMode=yes','ConnectTimeout=12','ExitOnForwardFailure=yes','ServerAliveInterval=12','ServerAliveCountMax=3']
     const child=run.child=spawn(openSSH('ssh'),['-F','none','-T','-p','443','-i',identity,...opts.flatMap(o=>['-o',o]),
       '-R','0:127.0.0.1:'+port,'qr@free.pinggy.io'],{cwd:base,windowsHide:true,stdio:['pipe','pipe','pipe']})
     child.on('error',e=>fail(e.code==='ENOENT'?'OpenSSH Client is missing on the host computer. Install it in Windows Optional Features.':'The game could not start OpenSSH.'))
     child.on('exit',()=>fail('Relay disconnected. Check your connection and start a fresh invite.'))
     run.timeout=setTimeout(()=>fail('The internet relay did not respond. Check the connection or retry.'),55000)
     let output=''
     function onOutput(chunk){
       output=(output+String(chunk)).slice(-12000)
       const match=output.match(/https:\/\/[a-z0-9-]+\.run\.pinggy-free\.link(?=\s|\/|$)/i)
       if(!match)return
       output=''
       if(run.url!==match[0])onAddress(match[0])
     }
     const onAddress=url=>{
       if(this.current!==run)return
       run.clean?.()
       run.url=url;gate.setOrigin(url)
       this.report('checking')
       const verify=async i=>{
         if(this.current!==run||run.url!==url)return
         try{
           await checkLink(url,gate)
           if(this.current!==run||run.url!==url)return
           clearTimeout(run.timeout)
           this.report('ready',{link:gate.link(url),expires:Date.now()+59*60000})
         }catch(e){
           if(process.env.SF_DEBUG)console.log('relay',e.message,e.cause?.code)
           if(this.current!==run||run.url!==url)return
           if(i<4)run.retry=setTimeout(()=>verify(i+1),2300)
           else fail('The relay could not carry the live game. Retry or check your connection.')
         }
       }
       run.retry=setTimeout(()=>verify(0),1100)
     }
     child.stderr.on('data',onOutput)
     child.stdout.on('data',onOutput)
   })
 }
 stop(message){
   const run=this.current
   this.current=null
   if(run){
     clearTimeout(run.timeout);clearTimeout(run.retry)
     for(const ws of run.peers){ws.close(4004,'Hosting ended');setTimeout(()=>ws.terminate(),900).unref()}
     run.gate.close()
     run.child?.kill()
     run.clean?.()
   }
   if(message)this.report('error',{message})
   else this.report('off')
 }
}
