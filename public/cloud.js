// Sign-in stays on the original origin. The one-use ticket, never the pilot
// token, is redeemed over the control socket. Inputs go straight to the arena.
const roomsHttp='https://starfall-rooms.starfall-orbit-7x2.workers.dev'
const base='wss://starfall-rooms.starfall-orbit-7x2.workers.dev'
const ticketUrl=location.origin==='https://starfall-orbit-7x2.keenhoneydew128.chatgpt.site'?'/api/ticket':roomsHttp+'/api/ticket'
export class CloudSocket{
 readyState=0
 constructor(){
   const ws=this.control=new WebSocket(base+'/lobby')
   ws.onopen=()=>{this.readyState=1;this.onopen?.()}
   ws.onmessage=e=>{
     if(this.readyState!==1)return
     const m=JSON.parse(e.data)
     if(m.t==='profile')m.token=this.token
     if(m.t==='route'){this.route(m);return}
     if(m.t==='lobby')this.clearRoom()
     this.emit(m)
   }
   ws.onclose=e=>this.close(e.code)
 }
 emit(m){this.onmessage?.({data:JSON.stringify(m)})}
 clearRoom(){
   const old=this.room
   this.room=null
   this.roomReady=false
   this.roomQueue=[]
   clearTimeout(this.timer)
   old?.close()
 }
 route({room,id,key}){
   this.clearRoom()
   const ws=this.room=new WebSocket(base+'/room/'+room)
   this.roomQueue=[]
   this.timer=setTimeout(()=>this.close(),12000)
   ws.onopen=()=>{
     if(this.room!==ws)return
     ws.send(JSON.stringify({t:'admit',id,key}))
   }
   ws.onmessage=e=>{
     if(this.room!==ws)return
     if(this.timer){
       clearTimeout(this.timer);this.timer=null
       this.roomReady=true
       ws.send(JSON.stringify({t:'ping',time:Date.now()}))
       if(this.roomQueue.length){
         for(const msg of this.roomQueue.splice(0))ws.send(msg)
       }
     }
     if(e.data.startsWith('{"t":"probe"')){
       ws.send(JSON.stringify({t:'echo',nonce:JSON.parse(e.data).nonce}));return
     }
     this.onmessage?.(e)
   }
   ws.onclose=e=>{
     if(this.room!==ws)return
     if(e.code===4003)this.control.send('{"t":"leave"}')
     else if(e.code!==1000)this.close(e.code)
   }
 }
 close(code=1006){
   if(this.readyState===3)return
   this.readyState=3
   this.clearRoom()
   this.control.close()
   this.onclose?.({code})
 }
 send(raw){
   const m=JSON.parse(raw)
   if(m.t==='register'||m.t==='resume'){this.login(m);return}
   const dest=this.room&&m.t!=='leave'?this.room:this.control
   if(dest===this.room&&!this.roomReady){
     if(this.roomQueue.length<32&&m.t!=='ping')this.roomQueue.push(raw)
     return
   }
   if(dest.readyState===1)dest.send(raw)
 }
 async login(data){
   if(this.busy||this.token)return
   this.busy=true
   try{
     const res=await fetch(ticketUrl,{method:'POST',headers:{'content-type':'application/json'},
       body:JSON.stringify(data),cache:'no-store',signal:AbortSignal.timeout(11000)})
     const m=await res.json()
     if(this.readyState!==1)return
     if(m.error){this.emit(m.error);return}
     if(!m.ticket||!m.token)throw Error('Sign-in unavailable')
     this.token=m.token
     localStorage.sfToken=m.token
     this.control.send(JSON.stringify({t:'claim',ticket:m.ticket}))
   }catch{this.close()}
   finally{this.busy=false}
 }
}
