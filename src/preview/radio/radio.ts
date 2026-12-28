import {RadioSockets,type SocketBridge} from './radioSockets.ts';

/** The regular compile/upload path always receives the original sketch. */
export function simulationSource(source:string){
  return source.replace(/^([ \t]*#[ \t]*include[ \t]*)[<"](?:WiFi|WiFiUdp|WiFiUDP|WiFiClient|WiFiClientSecure|WiFiServer|WiFiMulti|NetworkClient|NetworkClientSecure|NetworkServer|NetworkUdp|NetworkUDP|WebServer|HTTPClient|BluetoothSerial|BLEDevice|BLEServer|BLECharacteristic|BLEUtils|BLE2902|BLEClient|BLEScan|BLEAdvertisedDevice|BLERemoteService|BLERemoteCharacteristic|BLEAddress|BLEUUID|esp_now)\.h[>"]/gm,'$1"PinFlowRadio.h"');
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
type Characteristic={uuid:string;service:string;flags:number;subscribed:boolean;value:string;bytes?:Uint8Array};
export class RadioDevice {
  key:string;label:string;
  queue:string[]=[];
  // Bound to the running device, never inherited by a new session at this IP.
  previewJpeg?:()=>string|undefined|Promise<string|undefined>;
  // Only promote a multipart response whose first JPEG matches the live sensor.
  openStream?:(image:string)=>(()=>string|undefined)|undefined;
  wake?:()=>void;
  ap?:Network; join?:Pick<Network,'name'|'password'>;
  network?:Network; ip='';ports=new Set<number>();
  classic='';master=false;peer='';terminal='';
  ble='';advertising=false;connected=false;
  blePeer='';
  chars=new Map<string,Characteristic>();
  notifications='';
  hostname:string;
  staticIP='';autoReconnect=true;configDns='';
  mac:string;channel=1;nowEnabled=false;
  constructor(key:string,label:string){
    this.key=key;this.label=label;this.hostname=key;
    let hash=2166136261;for(const c of key)hash=Math.imul(hash^c.charCodeAt(0),16777619);
    this.mac='0200'+(hash>>>0).toString(16).padStart(8,'0');
  }
  get addresses(){return [this.ap?this.ap.prefix+'1':'',this.ip].filter(Boolean);}
  send(text:string){
    const data=packet(text);
    if(!data||this.queue.length>=32)return false;
    this.queue.push('radio '+data+'\n');
    return true;
  }
}

type Metadata={disposition?:string;headers?:Record<string,string>;multipart?:boolean;continuation?:number};
export type ResponseData={status:number;type:string;body:string}&Metadata;
export type OutboundHttp=(url:string,method:string,body:string,headers:Record<string,string>,tls?:{verify:boolean;ca:string})=>Promise<ResponseData>;
type PartialResponse={total:number;received:number;data:ResponseData};
type Job={partial?:PartialResponse;binary?:{total:number;bytes:Uint8Array;offset:number;status:number;type:string};target:RadioDevice;source?:RadioDevice;network:Network;finish:(result:ResponseData)=>void}&Metadata;
const error=(status:number,body:string)=>({status,type:'text/plain',body});
const phone='@phone';
/** One transport per circuit. Virtual DNS/sockets never access host networking. */
export class RadioNetwork {
  devices=new Map<string,RadioDevice>();
  private sockets:RadioSockets;
  private lan:Network={name:'PinFlow',password:'',prefix:'192.168.20.'};
  private client?:Network;
  private manual=false;
  wifiEnabled=true;
  bluetoothEnabled=true;
  private outbound?:OutboundHttp;
  constructor(outbound?:OutboundHttp,bridge?:SocketBridge){
    this.outbound=outbound;this.sockets=new RadioSockets(()=>this.devices.values(),bridge,d=>this.internet(d as RadioDevice));
  }
  private internet(d:RadioDevice,seen=new Set<RadioDevice>()):boolean{
    if(d.network===this.lan)return true;
    if(!d.network||seen.has(d))return false;
    seen.add(d);
    return [...this.devices.values()].some(router=>router.ap===d.network&&this.internet(router,seen));
  }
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
      gateway:net.prefix+'1',clientIP:net===this.client?net.prefix+(net===this.lan?'2':'254'):''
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
  private bleJobs=new Map<string,{source:RadioDevice;id:string}>();
  add(key:string,label:string){
    this.remove(key);
    this.devices.set(key,new RadioDevice(key,label));
  }
  remove(key:string){
    const d=this.devices.get(key);
    if(!d)return;
    this.unlink(d);
    this.bleDisconnect(d);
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
        let index=net===this.lan?10:2;
        while(devices.some(board=>board.ip===net.prefix+index))index++;
        const desired=d.staticIP||net.prefix+index;
        if((net===this.lan||+desired.split('.')[3]<254)&&desired.startsWith(net.prefix)&&!devices.some(board=>board!==d&&board.ip===desired))d.ip=desired;
      }
      if(!net&&!d.autoReconnect&&d.ip==='')d.join=undefined;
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
    this.sockets.sweep();
  }
  urls(){
    return [...this.devices.values()].flatMap(d=>d.addresses.filter(ip=>this.joined(ip)).flatMap(ip=>[...d.ports].map(port=>
      ({label:d.label,url:'http://'+ip+(port===80?'':':'+port)+'/'}))));
  }
  async request(address:string,method='GET',body='',source?:RadioDevice,headers:Record<string,string>={},tls?:{verify:boolean;ca:string},previous?:number):Promise<ResponseData>{
    let url:URL;
    try{url=new URL(address);}catch{return error(400,'Enter a virtual HTTP address');}
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||!/^[A-Z]{3,12}$/.test(method))return error(400,'Invalid HTTP request');
    const d=[...this.devices.values()].find(d=>d.addresses.includes(url.hostname));
    if(!d&&source&&this.outbound&&this.internet(source)){
      try{return await (tls?this.outbound(url.href,method,body,headers,tls):this.outbound(url.href,method,body,headers));}catch(e){return error(-1,String(e));}
    }
    if(url.protocol!=='http:'||!['POST','GET'].includes(method))return error(400,'Virtual WebServer currently accepts HTTP GET/POST');
    const net=d?.ip===url.hostname?d.network:d?.ap;
    if(!d||!net||(source&&source.network!==net&&source.ap!==net))return error(503,'No route to this simulated board');
    if(!source&&net!==this.client)return error(403,'Connect to the virtual Wi-Fi network first');
    const port=Number(url.port||80);
    if(!d.ports.has(port))return error(503,'No server listening on this port');
    const id=++this.next;
    const verb=previous&&!source&&method==='GET'?'NEXT:'+previous:method;
    if(this.jobs.size>=32||!d.send(['http',port,id,verb,(url.pathname+url.search).replaceAll('|','%7C'),body].join('|')))
      return error(413,'Simulation queue full or request exceeds 4 KiB');
    return new Promise(resolve=>{
      const timer=setTimeout(()=>this.jobs.get(id)?.finish(error(504,'Timeout. Check server.handleClient() in loop().')),6000);
      if(!source&&d.wake)queueMicrotask(d.wake);
      this.jobs.set(id,{target:d,source,network:net,finish:result=>{
        const job=this.jobs.get(id);
        clearTimeout(timer);this.jobs.delete(id);
        if(job?.headers)result.headers=job.headers;
        if(job && result.status>=200 && result.status<300){
          if(job.disposition)result.disposition=job.disposition;
          if(job.multipart && result.type==='image/jpeg'){
            result.multipart=true;
            result.continuation=id;
          }
        }
        resolve(result);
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
    if(d.blePeer)return;
    if(this.bluetoothEnabled&&(d.connected||d.advertising)&&d.send('bleLink|'+Number(!d.connected))){
      d.connected=!d.connected;
      for(const c of d.chars.values())c.subscribed=false;
    }
  }
  private bleDisconnect(d:RadioDevice){
    const peer=this.devices.get(d.blePeer);
    if(peer){peer.blePeer='';peer.connected=false;peer.send('bleLink|0');peer.send('bleCentralDisconnected');for(const c of peer.chars.values())c.subscribed=false;}
    d.blePeer='';d.connected=false;
    for(const [key,job] of this.bleJobs)if(job.source===d||key.startsWith(d.key+'/')){job.source.send('bleResult|'+job.id+'|0|');this.bleJobs.delete(key);}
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
    if(this.sockets.receive(d,op,text))return;
    switch(op){
      case 'bleScan':{
        for(const p of this.devices.values())if(p!==d&&p.ble&&p.advertising){
          const name=Array.from(encoder.encode(p.ble),n=>n.toString(16).padStart(2,'0')).join('');
          const services=[...new Set([...p.chars.values()].map(c=>c.service))].join(',');
          d.send('bleScanItem|'+p.mac+'|'+name+'|'+services);
        }d.send('bleScanDone');break;
      }
      case 'bleConnect':{
        const [id,mac]=fields(text,1);
        const peer=[...this.devices.values()].find(p=>p!==d&&p.mac===mac&&p.advertising&&!p.connected&&p.chars.size<=24);
        if(!peer||d.blePeer){d.send('bleCentralConnected|'+id+'|0');break;}
        d.blePeer=peer.key;peer.blePeer=d.key;d.connected=peer.connected=true;peer.send('bleLink|1');
        for(const [key,c] of peer.chars)d.send(['bleRemote',id,key,c.service,c.uuid,c.flags].join('|'));
        d.send('bleCentralConnected|'+id+'|1');break;
      }
      case 'bleDisconnect':this.bleDisconnect(d);break;
      case 'bleRead':case 'bleWrite':{
        const [id,char,value]=fields(text,2),peer=this.devices.get(d.blePeer),c=peer?.chars.get(char);
        if(!peer||!c||(op==='bleRead'?!(c.flags&1):!(c.flags&10))||value.length>1024||value.length%2||!/^(?:[\da-f]{2})*$/i.test(value)){
          d.send('bleResult|'+id+'|0|');break;
        }
        const key=peer.key+'/'+(op==='bleRead'?'read/'+char:'write/'+id);
        if(this.bleJobs.has(key)){d.send('bleResult|'+id+'|0|');break;}
        this.bleJobs.set(key,{source:d,id});
        const sent=peer.send(op==='bleRead'?'read|'+char:'centralWrite|'+id+'|'+char+'|'+value);
        if(!sent){this.bleJobs.delete(key);d.send('bleResult|'+id+'|0|');}
        break;
      }
      case 'bleWriteAck':{
        const job=this.bleJobs.get(d.key+'/write/'+text);
        if(job){job.source.send('bleResult|'+job.id+'|1|');this.bleJobs.delete(d.key+'/write/'+text);}break;
      }
      case 'bleSubscribe':{
        const [id,enabled]=fields(text,1),peer=this.devices.get(d.blePeer),c=peer?.chars.get(id);
        if(c&&(c.flags&4))c.subscribed=enabled==='1';break;
      }
      case 'radioInfo':d.send('radioInfo|'+d.mac+'|'+d.channel);break;
      case 'nowEnable':d.nowEnabled=text==='1';break;
      case 'nowSend':{
        const [mac,data]=fields(text,1);
        if(!d.nowEnabled||!/^([\da-f]{2}){6}$/i.test(mac)||data.length>2940||data.length%2||!/^(?:[\da-f]{2})*$/i.test(data))break;
        const broadcast=mac.toLowerCase()==='ffffffffffff';let delivered=broadcast;
        for(const target of this.devices.values())if(target!==d&&target.nowEnabled&&target.channel===d.channel&&(broadcast||target.mac===mac.toLowerCase())){
          delivered=target.send('nowRecv|'+d.mac+'|'+data)||delivered;
        }
        d.send('nowSent|'+mac+'|'+Number(delivered));break;
      }
      case 'ipConfig':{
        const [ip,gateway,mask,dns]=fields(text,3);
        const validIP=(s:string)=>s.split('.').length===4&&s.split('.').every(n=>/^\d{1,3}$/.test(n)&&+n<=255);
        const prefix=ip.slice(0,ip.lastIndexOf('.')+1);
        const valid=ip==='0.0.0.0'||(validIP(ip)&&validIP(gateway)&&mask==='255.255.255.0'&&gateway.startsWith(prefix)&&
          +ip.split('.')[3]>=(prefix===this.lan.prefix?3:2)&&+ip.split('.')[3]<(prefix===this.lan.prefix?255:254)&&(!dns||validIP(dns))&&![...this.devices.values()].some(p=>p!==d&&p.ip===ip));
        if(valid){d.staticIP=ip==='0.0.0.0'?'':ip;d.configDns=dns;if(d.join)this.associate(d);}
        d.send('ipConfig|'+Number(valid));break;
      }
      case 'autoReconnect':d.autoReconnect=text!=='0';break;
      case 'hostname':{
        if(/^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(text)&&
          ![...this.devices.values()].some(p=>p!==d&&p.hostname.toLowerCase()===text.toLowerCase()))d.hostname=text;
        d.send('hostname|'+d.hostname);break;
      }
      case 'scan':{
        const nets=[this.lan,...[...this.devices.values()].flatMap(p=>p.ap?[p.ap]:[])];
        const encode=(s:string)=>s.replaceAll('%','%25').replaceAll('|','%7C');
        for(const net of nets)d.send('scanItem|'+encode(net.name)+'|'+Number(!!net.password));
        d.send('scanDone');break;
      }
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
      case 'headers':case 'multipart':{
        const job=this.jobs.get(+a);
        if(!job||job.target!==d)break;
        if(op==='multipart')job.multipart=true;
        else {
          // Other transport and security headers remain controlled by WebView2.
          for(const line of b.split('\r\n')){
            const colon=line.indexOf(':');
            if(colon<1)continue;
            const key=line.slice(0,colon).toLowerCase(),value=line.slice(colon+1).trim();
            if(!/^[\x20-\x7e]{1,1024}$/.test(value))continue;
            if(key==='content-disposition')job.disposition=value;
            else if(/^(?:etag|last-modified|content-language|retry-after|allow|content-range|accept-ranges|x-[a-z0-9-]{1,64})$/.test(key)
              &&!['x-content-type-options','x-frame-options','x-xss-protection'].includes(key))
              (job.headers??={})[key]=value;
          }
        }
        break;
      }
      case 'binary':{
          const [id,offset,total,status,type,hex]=fields(text,5);
          const job=this.jobs.get(+id);
          if(!job||job.target!==d)break;
          const size=+total;
          if(!Number.isSafeInteger(size)||size<1||size>512*1024||!(/^(?:[a-f0-9]{2})+$/i).test(hex)||hex.length>3000||
            !/^[\w.+-]+\/[\w.+-]+$/.test(type)){job.finish(error(502,'Invalid binary response'));break;}
          const part=job.binary??={total:size,bytes:new Uint8Array(size),offset:0,status:+status,type};
          if(part.total!==size||part.offset!==+offset||part.status!==+status||part.type!==type||
            part.offset+hex.length/2>size){job.finish(error(502,'Invalid binary fragment'));break;}
          for(let i=0;i<hex.length;i+=2)part.bytes[part.offset++]=parseInt(hex.slice(i,i+2),16);
          if(part.offset===size){
            let raw='';
            for(let i=0;i<size;i+=8192)raw+=String.fromCharCode(...part.bytes.subarray(i,i+8192));
            job.finish({status:part.status,type:part.type,body:'data:'+part.type+';base64,'+btoa(raw)});
          }
          break;
        }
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
      case 'fetch2':case 'fetch3':{
        const parts=fields(text,op==='fetch3'?5:4);
        const [id,method,url,rawHeaders]=parts;
        const rawBody=parts[op==='fetch3'?5:4];
        const decodeHex=(hex:string)=>decoder.decode(Uint8Array.from(hex.match(/../g)??[],n=>parseInt(n,16)));
        let headers:Record<string,string>={};
        let tls:{verify:boolean;ca:string}|undefined;
        try{headers=JSON.parse(decodeHex(rawHeaders));if(op==='fetch3')tls=JSON.parse(decodeHex(parts[4]));}catch{d.send('result|'+id+'|-1|Invalid HTTP headers');break;}
        void this.request(url,method,decodeHex(rawBody),d,headers,tls).then(async result=>{
          if(this.devices.get(key)!==d)return;
          const bytes=encoder.encode(result.body);
          const deliver=async(message:string)=>{
            const start=Date.now();
            while(this.devices.get(key)===d&&Date.now()-start<5000){if(d.send(message))return true;await new Promise(r=>setTimeout(r,10));}
            return false;
          };
          if(bytes.length>128*1024){d.send('result|'+id+'|-1|Response exceeds 128 KiB');return;}
          if(!await deliver('resultBegin|'+id+'|'+result.status+'|'+bytes.length))return;
          for(let offset=0;offset<bytes.length;offset+=1400){
            const hex=Array.from(bytes.subarray(offset,offset+1400),n=>n.toString(16).padStart(2,'0')).join('');
            if(!await deliver('resultChunk|'+id+'|'+offset+'|'+hex))return;
          }
          await deliver('resultEnd|'+id);
        });break;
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
      case 'dataHex':
        if(text.length>2048||text.length%2||!/^(?:[\da-f]{2})*$/i.test(text))break;
        if(d.peer===phone)d.terminal=(d.terminal+decoder.decode(Uint8Array.from(text.match(/../g)??[],x=>parseInt(x,16)))).slice(-8192);
        else if(d.peer)this.devices.get(d.peer)?.send('dataHex|'+text);
        break;
      case 'ble':this.bleDisconnect(d);d.ble=text;d.advertising=d.connected=false;d.chars.clear();break;
      case 'advertise':d.advertising=true;break;
      case 'hide':d.advertising=false;break;
      case 'char':{
        const [id,service,uuid,flags]=fields(text,4);
        if(d.chars.size<128)d.chars.set(id,{service,uuid,flags:+flags,subscribed:false,value:''});
        break;
      }
      case 'notify':case 'value':case 'notifyHex':case 'valueHex':{
        const c=d.chars.get(a);
        if(!d.connected||!c)break;
        const encoded=op.endsWith('Hex');
        if(encoded&&(b.length%2||!/^(?:[\da-f]{2})*$/i.test(b)))break;
        const bytes=encoded?Uint8Array.from(b.match(/../g)??[],x=>parseInt(x,16)):encoder.encode(b);
        const value=decoder.decode(bytes);
        if((op==='value'||op==='valueHex')&&(c.flags&1)){
          c.value=value;c.bytes=bytes;
          d.notifications=(d.notifications+'Read · '+c.uuid+'  '+value+'\n').slice(-8192);
          const job=this.bleJobs.get(d.key+'/read/'+a);
          if(job){job.source.send('bleResult|'+job.id+'|1|'+Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join(''));this.bleJobs.delete(d.key+'/read/'+a);}
        }
        if((op==='notify'||op==='notifyHex')&&(c.flags&4)&&c.subscribed){
          c.value=value;c.bytes=bytes;
          d.notifications=(d.notifications+'RX · '+c.uuid+'  '+value+'\n').slice(-8192);
          const peer=this.devices.get(d.blePeer);
          peer?.send('bleNotify|'+a+'|'+Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join(''));
        }
        break;
      }
    }
  }
}
