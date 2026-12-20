import {dfFrame,type PlayerEvent,type PlayerLink} from '../../audio/dfSerial.ts';

// Each QEMU UART supplies bytes and its actual RX/TX assignment at 9600 8N1.
// Clear partial frames on rewiring, power loss or media changes.
export class EspPlayer {
  private ports=new Map<number,{link:PlayerLink; bytes:number[]}>();
  private board:string;
  private send:(data:string)=>void;
  constructor(board:string,send:(data:string)=>void){this.board=board;this.send=send;}
  update(routes:PlayerLink[]){
    for(const [port,{link}] of this.ports){
      if(!routes.some(r=>r.board===this.board&&r.key===link.key&&r.card===link.card&&
        r.rx===link.rx&&r.tx===link.tx&&r.mediaMask===link.mediaMask))this.ports.delete(port);
    }
  }
  reply(key:string,arg:number,cmd=0x3d){
    for(const [port,{link}] of this.ports)if(link.key===key){
      const data=dfFrame(cmd,arg).map(b=>b.toString(16).padStart(2,'0')).join('');
      this.send(`uart ${port} ${link.rx} ${link.tx} ${data}\n`);
    }
  }
  receive(line:string,routes:PlayerLink[]):PlayerEvent|undefined{
    const match=/^uart ([12]) (\d+) (\d+) ([a-f0-9]{2})$/.exec(line);
    if(!match)return;
    const port=Number(match[1]);
    const links=routes.filter(r=>r.board===this.board&&r.rx===Number(match[2])&&r.tx===Number(match[3]));
    if(links.length!==1){this.ports.delete(port);return;}
    const link=links[0];
    let state=this.ports.get(port);
    if(!state||state.link.key!==link.key||state.link.rx!==link.rx||state.link.tx!==link.tx){
      state={link,bytes:[]};this.ports.set(port,state);
    }
    const packet=state.bytes;
    packet.push(parseInt(match[4],16));
    while(packet.length&&packet[0]!==126)packet.shift();
    if(packet.length!==10)return;
    const cmd=packet[3],arg=packet[5]*256+packet[6];
    if(dfFrame(cmd,arg,packet[4]).some((n,i)=>n!==packet[i])){packet.shift();return;}
    if(packet[4])this.reply(link.key,0,0x41);
    packet.length=0;
    if(cmd===12||cmd===0x3f)this.reply(link.key,link.mediaMask??2,0x3f);
    return {key:link.key,cmd,arg};
  }
}
