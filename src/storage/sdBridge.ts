import {cardDirectory,readCardFile} from './cardStorage.ts';
import type {solveDC} from '../electronics/dc.ts';

type Circuit=Pick<ReturnType<typeof solveDC>,'storageCards'>;
const ok=new Uint8Array();
export function radioReply(data:Uint8Array|null){
  const bytes=[83,68,33,data?1:0,...data??[]];
  return 'radio '+bytes.map(n=>n.toString(16).padStart(2,'0')).join('')+'\n';
}
export function radioQuery(line:string){
  if(!line.startsWith('radio 73647265717c'))return;
  return new TextDecoder().decode(Uint8Array.from(line.slice(18).match(/../g)??[],b=>parseInt(b,16)));
}

export class SdBridge{
  private mounted?:string;
  private cs=-1;
  private disposed=false;
  private key:string;
  private chunk:number;
  private report:(s:string)=>void;
  constructor(board:string,esp:boolean,report:(s:string)=>void){
    this.key=board;this.chunk=esp?1024:64;this.report=report;
  }
  dispose(){this.disposed=true;}
  check(c:Circuit){
    if(this.mounted&&this.mounted!==c.storageCards.get(this.key+':'+this.cs)){this.mounted=undefined;}
  }
  async request(q:string,c:Circuit):Promise<Uint8Array|null>{
    const [pin,op,n,...rest]=q.split('|');
    const cs=Number(pin),offset=Number(n);
    if(this.disposed||!Number.isInteger(cs)||!Number.isInteger(offset)||offset<0)return null;
    const card=c.storageCards.get(this.key+':'+cs);
    if(op==='B'){
      this.cs=cs;this.mounted=card;
      if(!card)this.report('SD.begin failed. Check card, 5V, GND, CS and SPI pins.');
      return card?ok:null;
    }
    if(!card||card!==this.mounted||cs!==this.cs)return null;
    try{
      const entries=await cardDirectory(card);
      if(op==='L'){
        const name=entries[offset]?.name;
        if(!name)return null;
        const data=new TextEncoder().encode(name);
        return data.length<=this.chunk?data:null;
      }
      const name=rest.join('|').replace(/^\//,'').toLowerCase();
      const file=entries.find(f=>f.name.toLowerCase()===name);
      if(!file)return null;
      if(op==='S'){
        const bytes=new Uint8Array(4);
        new DataView(bytes.buffer).setUint32(0,file.size,true);
        return bytes;
      }
      const blob=await readCardFile(file);
      if(this.disposed||this.mounted!==card)return null;
      if(op==='R')return new Uint8Array(await blob.slice(offset,offset+this.chunk).arrayBuffer());
      return null;
    }catch(e){
      if(!this.disposed)this.report(String(e));
      return null;
    }
  }
}
