// Binary sockets belong to the circuit, never to the host computer's network.
type Net={prefix:string};
export type SocketDevice={key:string;hostname:string;ip:string;addresses:string[];network?:Net;ap?:Net;send:(text:string)=>boolean};
type Endpoint={device:SocketDevice;id:string;port:number};
type Binding=Endpoint&{group:string;address:string};
type Listener=Endpoint&{backlog:number;pending:number};
type Connection={a:Endpoint;b:Endpoint;network:Net;accepted:boolean;listener:Listener;ab:number;ba:number};
export type SocketBridge=(input:{action:string;token:string;host?:string;port?:number;tls?:boolean;verify?:boolean;ca?:string;bytes?:number[]})=>Promise<{connected:boolean;bytes:number[];written:number;address?:string}>;
type External={device:SocketDevice;id:string;token:string;buffer:number;timer?:ReturnType<typeof setTimeout>;port:number};
const port=(text:string)=>/^\d+$/.test(text)&&+text>0&&+text<=65535;
const id=(text:string)=>/^-?\d{1,9}$/.test(text)&&+text!==0;
const binary=(text:string)=>text.length<=2944&&text.length%2===0&&/^(?:[\da-f]{2})*$/i.test(text);
const multicast=(text:string)=>{const bytes=text.split('.');return bytes.length===4&&bytes.every(n=>/^\d{1,3}$/.test(n)&&+n<=255)&&+bytes[0]>=224&&+bytes[0]<=239;};
const owns=(d:SocketDevice,n:Net)=>d.network===n||d.ap===n;
const address=(d:SocketDevice,n:Net)=>d.ap===n?n.prefix+'1':d.ip;
const networks=(d:SocketDevice)=>[d.network,d.ap].filter((n):n is Net=>!!n);
export class RadioSockets {
  private udp=new Map<string,Binding>();
  private servers=new Map<string,Listener>();
  private connections=new Set<Connection>();
  private next=0;
  private external=new Map<string,External>();
  private bridge?:SocketBridge;
  private permitted:(d:SocketDevice)=>boolean;
  private devices:()=>IterableIterator<SocketDevice>;
  constructor(devices:()=>IterableIterator<SocketDevice>,bridge?:SocketBridge,permitted:((d:SocketDevice)=>boolean)=()=>false){this.devices=devices;this.bridge=bridge;this.permitted=permitted;}
  private dropExternal(key:string){
    const state=this.external.get(key);if(!state)return;
    this.external.delete(key);clearTimeout(state.timer);
    void this.bridge?.({action:'close',token:state.token}).catch(()=>{});
    state.device.send('tcpClosed|'+state.id);
  }
  private async poll(key:string){
    const state=this.external.get(key);if(!state||!this.bridge)return;
    if(state.buffer<14000){
      try{
        const reply=await this.bridge({action:'poll',token:state.token});
        if(this.external.get(key)!==state)return;
        if(reply.bytes.length){
          const hex=reply.bytes.map(n=>n.toString(16).padStart(2,'0')).join('');
          if(!state.device.send('tcpData|'+state.id+'|'+hex)){this.dropExternal(key);return;}
          state.buffer+=reply.bytes.length;
        }
        if(!reply.connected){this.dropExternal(key);return;}
      }catch{this.dropExternal(key);return;}
    }
    state.timer=setTimeout(()=>void this.poll(key),30);
  }
  private key(d:SocketDevice,socket:string){return d.key+'/'+socket;}
  private resolve(d:SocketDevice,host:string){
    if(typeof host!=='string'||!host)return;
    for(const target of this.devices())for(const net of networks(d)){
      if(!owns(target,net))continue;
      const ip=address(target,net);
      if(host===ip||host.toLowerCase()===target.hostname.toLowerCase()||host.toLowerCase()===target.hostname.toLowerCase()+'.local')return {target,net,ip};
    }
  }
  private freePort(d:SocketDevice){
    for(let p=49152;p<=65535;p++)if(![...this.udp.values(),...this.servers.values(),...this.connections].some(v=>
      'a' in v?(v.a.device===d&&v.a.port===p)||(v.b.device===d&&v.b.port===p):v.device===d&&v.port===p))return p;
    return 0;
  }
  private close(c:Connection){
    this.connections.delete(c);
    if(!c.accepted)c.listener.pending--;
    c.a.device.send('tcpClosed|'+c.a.id);c.b.device.send('tcpClosed|'+c.b.id);
  }
  sweep(){
    const live=new Set(this.devices());
    // Losing association closes streams, but wildcard servers and UDP
    // endpoints still belong to the sketch when it regains an address.
    for(const [key,b] of this.udp)if(!live.has(b.device)||
      (b.address && b.address!=='0.0.0.0' && !b.device.addresses.includes(b.address)))this.udp.delete(key);
    for(const [key,s] of this.servers)if(!live.has(s.device))this.servers.delete(key);
    for(const c of [...this.connections])if(!live.has(c.a.device)||!live.has(c.b.device)||!owns(c.a.device,c.network)||!owns(c.b.device,c.network))this.close(c);
    for(const [key,s] of this.external)if(!live.has(s.device)||!this.permitted(s.device))this.dropExternal(key);
  }
  receive(d:SocketDevice,op:string,text:string){
    const [socket,...args]=text.split('|');
    const key=this.key(d,socket);
    if(!['dns','udpBind','udpStop','udpSend','tcpListen','tcpStopServer','tcpConnect','tcpAcceptAck','tcpSend','tcpConsumed','tcpStop'].includes(op))return false;
    if(!id(socket))return true;
    switch(op){
      case 'dns':{
        const result=this.resolve(d,args[0]);
        if(result)d.send('dnsResult|'+socket+'|'+result.ip);
        else if(this.bridge&&this.permitted(d))void this.bridge({action:'dns',token:crypto.randomUUID(),host:args[0]}).then(r=>d.send('dnsResult|'+socket+'|'+(r.address||'0.0.0.0'))).catch(()=>d.send('dnsResult|'+socket+'|0.0.0.0'));
        else d.send('dnsResult|'+socket+'|0.0.0.0');break;
      }
      case 'udpBind':{
        this.udp.delete(key);
        const [p,local='',group='']=args;
        const n=p==='0'?this.freePort(d):+p;
        const busy=[...this.udp.values()].some(b=>b.device===d&&b.port===n&&b.id!==socket);
        const valid=networks(d).length&&port(String(n))&&(!local||local==='0.0.0.0'||d.addresses.includes(local))&&
          (!group||multicast(group));
        if(valid&&!busy&&this.udp.size<128)this.udp.set(key,{device:d,id:socket,port:n,group,address:local});
        d.send('udpBound|'+socket+'|'+(valid&&!busy&&this.udp.has(key)?n:0));break;
      }
      case 'udpStop':this.udp.delete(key);break;
      case 'udpSend':{
        const [host,p,hex='']=args;
        const b=this.udp.get(key);
        if(!b||!networks(d).length||!port(p)||!binary(hex)){d.send('udpSent|'+socket+'|0');break;}
        const route=this.resolve(d,host);
        for(const dest of this.udp.values()){
          if(dest.port!==+p)continue;
          const net=networks(d).find(n=>owns(dest.device,n)&&(
            (route?.net===n&&route.target===dest.device)||host==='255.255.255.255'||host===n.prefix+'255'||dest.group===host));
          if(!net)continue;
          if(dest.address&&dest.address!=='0.0.0.0'&&dest.address!==address(dest.device,net))continue;
          dest.device.send(['udpData',dest.id,address(d,net),b.port,hex].join('|'));
        }
        // UDP send success is not a delivery acknowledgement.
        d.send('udpSent|'+socket+'|1');break;
      }
      case 'tcpListen':{
        this.servers.delete(key);
        const [p,backlog='4']=args;
        const busy=[...this.servers.values()].some(s=>s.device===d&&s.port===+p&&s.id!==socket);
        const ok=port(p)&&networks(d).length&&!busy&&this.servers.size<128;
        if(ok)this.servers.set(key,{device:d,id:socket,port:+p,backlog:Math.max(1,Math.min(16,+backlog||4)),pending:0});
        d.send('tcpListening|'+socket+'|'+Number(!!ok));break;
      }
      case 'tcpStopServer':this.servers.delete(key);break;
      case 'tcpConnect':{
        const [host,p]=args,route=this.resolve(d,host);
        if(!route&&this.bridge&&this.permitted(d)&&port(p)&&!this.external.has(key)){
          const state:External={device:d,id:socket,token:crypto.randomUUID(),buffer:0,port:this.freePort(d)};
          this.external.set(key,state);
          const ca=args[4]?new TextDecoder().decode(Uint8Array.from(args[4].match(/../g)??[],n=>parseInt(n,16))):'';
          void this.bridge({action:'open',token:state.token,host,port:+p,tls:args[2]==='1',verify:args[3]!=='0',ca}).then(reply=>{
            if(this.external.get(key)!==state){void this.bridge?.({action:'close',token:state.token});return;}
            if(!reply.connected)throw new Error('Connection failed');
            if(!d.send(['tcpConnected',socket,1,reply.address||host,p,state.port].join('|'))){this.dropExternal(key);return;}
            void this.poll(key);
          }).catch(()=>{if(this.external.get(key)===state){this.dropExternal(key);d.send('tcpConnected|'+socket+'|0');}});
          break;
        }
        const server=route&&[...this.servers.values()].find(s=>s.device===route.target&&s.port===+p);
        const used=[...this.connections].some(c=>[c.a,c.b].some(e=>e.device===d&&e.id===socket));
        if(!route||args[2]==='1'||!port(p)||!server||server.pending>=server.backlog||used||this.connections.size>=128){d.send('tcpConnected|'+socket+'|0');break;}
        const local=this.freePort(d),incoming=String(-(++this.next));
        const c:Connection={a:{device:d,id:socket,port:local},b:{device:route.target,id:incoming,port:+p},network:route.net,accepted:false,listener:server,ab:0,ba:0};
        if(!local||!server.device.send(['tcpAccept',server.id,incoming,address(d,route.net),local,p].join('|'))){d.send('tcpConnected|'+socket+'|0');break;}
        server.pending++;this.connections.add(c);
        if(!d.send(['tcpConnected',socket,1,route.ip,p,local].join('|')))this.close(c);
        break;
      }
      case 'tcpAcceptAck':{
        for(const c of this.connections)if(c.b.device===d&&c.b.id===socket&&!c.accepted){c.accepted=true;c.listener.pending--;}
        break;
      }
      case 'tcpStop':
        this.dropExternal(key);
        for(const c of [...this.connections])if([c.a,c.b].some(e=>e.device===d&&e.id===socket))this.close(c);
        break;
      case 'tcpConsumed':{
        const n=+args[0];
        if(!Number.isSafeInteger(n)||n<0)break;
        const external=this.external.get(key);if(external)external.buffer=Math.max(0,external.buffer-n);
        for(const c of this.connections){
          if(c.a.device===d&&c.a.id===socket)c.ba=Math.max(0,c.ba-n);
          if(c.b.device===d&&c.b.id===socket)c.ab=Math.max(0,c.ab-n);
        }
        break;
      }
      case 'tcpSend':{
        const hex=args[0]??'';
        const external=this.external.get(key);
        if(external&&this.bridge&&binary(hex)){
          void this.bridge({action:'write',token:external.token,bytes:(hex.match(/../g)??[]).map(n=>parseInt(n,16))}).then(reply=>{
            if(this.external.get(key)===external)d.send('tcpAck|'+socket+'|'+reply.written);
          }).catch(()=>this.dropExternal(key));break;
        }
        const c=[...this.connections].find(c=>[c.a,c.b].some(e=>e.device===d&&e.id===socket));
        let size=0;
        if(c&&binary(hex)){
          const forward=c.a.device===d&&c.a.id===socket,peer=forward?c.b:c.a,buffer=forward?'ab':'ba';
          if(c[buffer]+hex.length/2<=16384&&peer.device.send('tcpData|'+peer.id+'|'+hex)){
            size=hex.length/2;c[buffer]+=size;
          }
        }
        d.send('tcpAck|'+socket+'|'+size);break;
      }
    }
    return true;
  }
}
