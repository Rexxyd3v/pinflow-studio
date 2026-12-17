/** The regular compile/upload path always receives the original sketch. */
export function simulationSource(source:string){
  return source.replace(/^([ \t]*#[ \t]*include[ \t]*)[<"](?:WiFi|WebServer|HTTPClient|BluetoothSerial|BLEDevice|BLEServer|BLECharacteristic|BLEUtils|BLE2902)\.h[>"]/gm,'$1"PinFlowRadio.h"');
}

const encoder=new TextEncoder(),decoder=new TextDecoder();
export function packet(text:string){
  const bytes=encoder.encode(text);
  if(bytes.length>4096)return '';
  return Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
}
function fields(text:string,count:number){
  const parts=[];
  while(count--){
    const i=text.indexOf('|');
    if(i<0){parts.push(text);text='';}
    else {parts.push(text.slice(0,i));text=text.slice(i+1);}
  }
  return [...parts,text];
}
type Network={name:string;password:string;prefix:string};
type Characteristic={uuid:string;service:string;flags:number;subscribed:boolean;value:string};
export class RadioDevice {
  key:string;label:string;
  queue:string[]=[];
  ap?:Network; join?:Pick<Network,'name'|'password'>;
  network?:Network; ip='';ports=new Set<number>();
  classic='';master=false;peer='';terminal='';
  ble='';advertising=false;connected=false;
  chars=new Map<string,Characteristic>();
  notifications='';
  constructor(key:string,label:string){this.key=key;this.label=label;}
  get addresses(){return [this.ap?this.ap.prefix+'1':'',this.ip].filter(Boolean);}
  send(text:string){
    const data=packet(text);
    if(!data||this.queue.length>=32)return false;
    this.queue.push('radio '+data+'\n');
    return true;
  }
}

export type ResponseData={status:number;type:string;body:string};
type PartialResponse={total:number;received:number;data:ResponseData};
type Job={partial?:PartialResponse;target:RadioDevice;source?:RadioDevice;network:Network;finish:(result:ResponseData)=>void};
const error=(status:number,body:string)=>({status,type:'text/plain',body});
const phone='@phone';
/** One transport per circuit. No DNS, sockets, host radio or external network access. */
export class RadioNetwork {
  devices=new Map<string,RadioDevice>();
  private lan:Network={name:'PinFlow',password:'',prefix:'192.168.20.'};
  private client?:Network;
  private manual=false;
  wifiEnabled=true;
  bluetoothEnabled=true;
  setWifiEnabled(enabled:boolean){
    this.wifiEnabled=enabled;
    if(!enabled)this.disconnectWifi();
  }
  setBluetoothEnabled(enabled:boolean){
    if(!enabled){
      for(const d of this.devices.values()){
        if(d.peer===phone)this.unlink(d);
        if(d.connected)this.bleLink(d);
      }
    }
    this.bluetoothEnabled=enabled;
  }
  private networks(){
    const boards=[...this.devices.values()];
    return [...(boards.some(d=>d.network===this.lan)?[this.lan]:[]),...boards.flatMap(d=>d.ap?[d.ap]:[])];
  }
  private networkAt(host:string){
    for(const d of this.devices.values()){
      if(d.ap&&d.ap.prefix+'1'===host)return d.ap;
      if(d.ip&&d.ip===host)return d.network;
    }
  }
  get wifiNetworks(){
    return (this.wifiEnabled?this.networks():[]).map(net=>({
      name:net.name,secured:!!net.password,connected:net===this.client,
      gateway:net.prefix+'1',clientIP:net===this.client?net.prefix+'2':''
    }));
  }
  wifiNetworkFor(host:string){
    const network=this.networkAt(host);
    return network&&this.wifiNetworks.find(n=>n.name===network.name);
  }
  joined(host:string){return !!this.client&&this.client===this.networkAt(host);}
  connectWifi(name:string,password:string){
    const net=this.networks().find(n=>n.name===name);
    if(!this.wifiEnabled||!net||net.password!==password)return false;
    if(this.client!==net)this.disconnectWifi();
    this.client=net;
    return true;
  }
  disconnectWifi(){
    this.client=undefined;
    this.manual=true;
    for(const job of this.jobs.values())if(!job.source)job.finish(error(503,'Wi-Fi disconnected'));
  }
  private jobs=new Map<number,Job>();
  private next=0;
  add(key:string,label:string){
    this.remove(key);
    this.devices.set(key,new RadioDevice(key,label));
  }
  remove(key:string){
    const d=this.devices.get(key);
    if(!d)return;
    this.unlink(d);
    this.devices.delete(key);
    this.associate();
  }
  take(key:string){return this.devices.get(key)?.queue.shift()??'';}
  private associate(force?:RadioDevice){
    const devices=[...this.devices.values()];
    const nets=[this.lan,...devices.flatMap(d=>d.ap?[d.ap]:[])];
    for(const d of devices){
      const net=nets.find(n=>n!==d.ap&&n.name===d.join?.name&&n.password===d.join.password);
      if(d.network===net && force!==d)continue;
      d.network=net;
      d.ip='';
      if(net){
        let index=10;
        while(devices.some(board=>board.ip===net.prefix+index))index++;
        d.ip=net.prefix+index;
      }
      d.send('station|'+(d.ip||'0'));
    }
    const available=this.networks();
    if(this.client&&!available.includes(this.client))this.disconnectWifi();
    if(!devices.length)this.manual=false;
    // Preserve the one-click experience of existing open-network projects.
    if(this.wifiEnabled&&!this.manual&&!this.client&&available.length===1&&!available[0].password)this.client=available[0];
    for(const job of this.jobs.values()){
      if([job.target,job.source].some(d=>d&&(this.devices.get(d.key)!==d||
        (d.ap!==job.network&&d.network!==job.network))))job.finish(error(503,'Disconnected'));
    }
  }
  urls(){
    return [...this.devices.values()].flatMap(d=>d.addresses.filter(ip=>this.joined(ip)).flatMap(ip=>[...d.ports].map(port=>
      ({label:d.label,url:'http://'+ip+(port===80?'':':'+port)+'/'}))));
  }
  async request(address:string,method='GET',body='',source?:RadioDevice):Promise<ResponseData>{
    let url:URL;
    try{url=new URL(address);}catch{return error(400,'Enter a virtual HTTP address');}
    if(url.protocol!=='http:'||url.username||url.password||!['POST','GET'].includes(method))return error(400,'Only simulated HTTP GET and POST are available');
    const d=[...this.devices.values()].find(d=>d.addresses.includes(url.hostname));
    const net=d?.ip===url.hostname?d.network:d?.ap;
    if(!d||!net||(source&&source.network!==net&&source.ap!==net))return error(503,'No route to this simulated board');
    if(!source&&net!==this.client)return error(403,'Connect to the virtual Wi-Fi network first');
    const port=Number(url.port||80);
    if(!d.ports.has(port))return error(503,'No server listening on this port');
    const id=++this.next;
    if(this.jobs.size>=32||!d.send(['http',port,id,method,(url.pathname+url.search).replaceAll('|','%7C'),body].join('|')))
      return error(413,'Simulation queue full or request exceeds 4 KiB');
    return new Promise(resolve=>{
      const timer=setTimeout(()=>this.jobs.get(id)?.finish(error(504,'Timeout. Check server.handleClient() in loop().')),6000);
      this.jobs.set(id,{target:d,source,network:net,finish:result=>{
        clearTimeout(timer);this.jobs.delete(id);resolve(result);
      }});
    });
  }
  private unlink(d:RadioDevice){
    const peer=this.devices.get(d.peer);
    if(peer){peer.peer='';peer.send('link|0');}
    if(d.peer)d.send('link|0');
    d.peer='';
  }
  classicLink(d:RadioDevice){
    if(!this.bluetoothEnabled)return;
    if(d.peer===phone){this.unlink(d);return;}
    if(!d.peer&&d.classic&&!d.master&&d.send('link|1'))d.peer=phone;
  }
  write(d:RadioDevice,text:string){
    if(d.peer!==phone||!d.send('data|'+text))return false;
    d.terminal=(d.terminal+'› '+text).slice(-8192);
    return true;
  }
  bleLink(d:RadioDevice){
    if(this.bluetoothEnabled&&(d.connected||d.advertising)&&d.send('bleLink|'+Number(!d.connected))){
      d.connected=!d.connected;
      for(const c of d.chars.values())c.subscribed=false;
    }
  }
  access(d:RadioDevice,id:string,value?:string){
    const c=d.chars.get(id);
    if(!this.bluetoothEnabled||!d.connected||!c)return false;
    if(value===undefined)return !!(c.flags&1)&&d.send('read|'+id);
    if(!(c.flags&10)||!d.send('write|'+id+'|'+value))return false;
    d.notifications=(d.notifications+'TX · '+c.uuid+'  '+value+'\n').slice(-8192);
    return true;
  }
  receive(key:string,hex:string){
    const d=this.devices.get(key);
    if(!d||hex.length>8192||hex.length%2||!/^[\da-f]+$/i.test(hex))return;
    const [op,text]=fields(decoder.decode(Uint8Array.from(hex.match(/../g)!,x=>parseInt(x,16))),1);
    const [a,b]=fields(text,1);
    switch(op){
      case 'ap':case 'join':{
        const name=a.replaceAll('%7C','|').replaceAll('%25','%');
        if(op==='join'){d.join={name,password:b};this.associate(d);break;}
        const used=new Set([...this.devices.values()].map(dev=>dev.ap?.prefix));
        let subnet=4;
        while(subnet===20||used.has('192.168.'+subnet+'.'))subnet++;
        if(!name||name==='PinFlow'||encoder.encode(name).length>32||(b&&(encoder.encode(b).length<8||encoder.encode(b).length>63))||[...this.devices.values()].some(p=>p!==d&&p.ap?.name===name)){
          d.send('ap|0');break;
        }
        d.ap={name,password:b,prefix:d.ap?.prefix??'192.168.'+subnet+'.'};
        d.send('ap|'+d.ap.prefix+'1');this.associate();break;
      }
      case 'apOff':d.ap=undefined;this.associate();break;
      case 'leave':d.join=undefined;this.associate();break;
      case 'listen':if(Number.isInteger(+text)&&+text>0&&+text<=65535)d.ports.add(+text);break;
      case 'close':d.ports.delete(+text);break;
      case 'chunk':{
        const [id,offset,total,status,type,body]=fields(text,5);
        const job=this.jobs.get(+id);
        if(!job||job.target!==d)break;
        const part=job.partial??={total:+total,received:0,data:{status:+status,type,body:''}};
        const size=encoder.encode(body).length;
        if(!Number.isSafeInteger(part.total)||part.total>128*1024||part.total!==+total||
          part.received!==+offset||!size||part.received+size>part.total||
          part.data.status!==+status||part.data.type!==type){
          job.finish(error(502,'Invalid simulation response fragment'));
          break;
        }
        part.received+=size;
        part.data.body+=body;
        if(part.received===part.total)job.finish(part.data);
        break;
      }
      case 'reply':{
        const [id,status,type,body]=fields(text,3);
        const job=this.jobs.get(+id);
        if(job?.target===d)job.finish({status:+status,type,body});
        break;
      }
      case 'fetch':{
        const [id,method,url,body]=fields(text,3);
        void this.request(url,method,body,d).then(r=>{
          if(this.devices.get(key)!==d)return;
          const prefix='result|'+id+'|';
          if(!d.send(prefix+(r.status>=500?-1:r.status)+'|'+r.body))
            d.send(prefix+'-1|Response exceeds the board HTTPClient buffer');
        });
        break;
      }
      case 'spp':this.unlink(d);d.master=a==='1';d.classic=b;break;
      case 'sppOff':this.unlink(d);d.classic='';break;
      case 'unlink':this.unlink(d);break;
      case 'connect':{
        const peer=[...this.devices.values()].find(p=>p!==d&&p.classic===text&&text&&!p.master&&!p.peer);
        if(!d.master||!peer||d.peer){d.send('link|0');break;}
        d.peer=peer.key;peer.peer=d.key;peer.send('link|1');d.send('link|1');break;
      }
      case 'data':
        if(d.peer===phone)d.terminal=(d.terminal+text).slice(-8192);
        else if(d.peer)this.devices.get(d.peer)?.send('data|'+text);
        break;
      case 'ble':d.ble=text;d.advertising=d.connected=false;d.chars.clear();break;
      case 'advertise':d.advertising=true;break;
      case 'hide':d.advertising=false;break;
      case 'char':{
        const [id,service,uuid,flags]=fields(text,4);
        if(d.chars.size<128)d.chars.set(id,{service,uuid,flags:+flags,subscribed:false,value:''});
        break;
      }
      case 'notify':case 'value':{
        const c=d.chars.get(a);
        if(!d.connected||!c)break;
        if(op==='value'&&(c.flags&1)){
          c.value=b;
          d.notifications=(d.notifications+'Read · '+c.uuid+'  '+b+'\n').slice(-8192);
        }
        if(op==='notify'&&(c.flags&4)&&c.subscribed){
          c.value=b;
          d.notifications=(d.notifications+'RX · '+c.uuid+'  '+b+'\n').slice(-8192);
        }
        break;
      }
    }
  }
}
