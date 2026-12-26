import {cardDirectory,readCardFile,persistCard,pendingCardWrites,planUpload,checksum,writeChunk,sameRevision,type CardFile} from './cardStorage.ts';
import type {solveDC} from '../electronics/dc.ts';

type Circuit=Pick<ReturnType<typeof solveDC>,'storageCards'>;
const ok=new Uint8Array();
function fileSize(size:number){
  const bytes=new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0,size,true);
  return bytes;
}
const hex=Array.from({length:256},(_,i)=>i.toString(16).padStart(2,'0'));
export function radioReply(data:Uint8Array|null){
  if(!data)return 'radio 53442100\n';
  let line='radio 53442101';
  for(let i=0;i<data.length;i++)line+=hex[data[i]];
  return line+'\n';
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
  private mount=new AbortController();
  private cached?:{file:CardFile;blob:Blob};
  private async read(file:CardFile,signal:AbortSignal){
    if(this.cached&&sameRevision(this.cached.file,file))return this.cached.blob;
    const blob=await readCardFile(file);
    if(!signal.aborted)this.cached={file,blob};
    return blob;
  }
  dispose(){this.disposed=true;this.cached=undefined;this.mount.abort();}
  check(c:Circuit){
    if(this.mounted&&this.mounted!==c.storageCards.get(this.key+':'+this.cs)){
      this.mounted=undefined;this.cached=undefined;this.mount.abort();
    }
  }
  async request(q:string,c:Circuit):Promise<Uint8Array|null>{
    const [pin,op,n,...rest]=q.split('|');
    const cs=Number(pin),offset=Number(n);
    if(this.disposed||!Number.isInteger(cs)||!Number.isInteger(offset)||offset<0)return null;
    const card=c.storageCards.get(this.key+':'+cs);
    if(op==='B'){
      this.mount.abort();this.cached=undefined;this.mount=new AbortController();
      this.cs=cs;this.mounted=card;
      if(!card)this.report('SD.begin failed. Check card, 5V, GND, CS and SPI pins.');
      return card?ok:null;
    }
    if(!card||card!==this.mounted||cs!==this.cs)return null;
    const {signal}=this.mount;
    try{
      await pendingCardWrites(card);
      const entries=await cardDirectory(card);
      if(signal.aborted)return null;
      if(op==='L'){
        const name=entries[offset]?.name;
        if(!name)return null;
        const data=new TextEncoder().encode(name);
        return data.length<=this.chunk?data:null;
      }
      const writing=op==='W'||op==='P';
      const hex=writing?rest.shift():'';
      const path=rest.join('|').replace(/^\//,'');
      const file=entries.find(f=>f.name.toLowerCase()===path.toLowerCase());
      if(file?.directory)return null;
      if(op==='S')return file?fileSize(file.size):null;
      if(op==='C'||op==='A'||writing){
        if(!path||/[\\:*?"<>|\x00-\x1f]/.test(path)||path.split('/').some(p=>!p||p==='.'||p==='..'||p.length>255))return null;
        if(!file&&(writing||planUpload(entries,[{name:path,size:0}])[0]!==path))return null;
        const previous=file?.modified;
        const modified=Math.max(Date.now(),(previous??0)+1);
        let blob=new Blob();
        if(file&&op!=='C'){
          const old=await this.read(file,signal);
          if(signal.aborted)return null;
          if(op==='A')return fileSize(old.size);
          if(!hex||hex.length>2*this.chunk||hex.length%2||!/^[a-f0-9]+$/i.test(hex))return null;
          const start=op==='P'?old.size:offset;
          if(start>old.size)return null;
          const bytes=Uint8Array.from(hex.match(/../g)!,s=>parseInt(s,16));
          blob=await writeChunk(old,start,bytes);
        }
        const appendFrom=writing&&file&&(op==='P'||offset===file.size)?file.size:undefined;
        await persistCard({card,name:file?.name??path,blob,previous,modified,appendFrom},signal);
        if(!signal.aborted)this.cached={file:{card,name:file?.name??path,size:blob.size,modified,crc32:await checksum(blob)},blob};
        return fileSize(blob.size);
      }
      if(!file)return null;
      const blob=await this.read(file,signal);
      if(signal.aborted)return null;
      if(op==='R')return new Uint8Array(await blob.slice(offset,offset+this.chunk).arrayBuffer());
      return null;
    }catch(e){
      if(!signal.aborted)this.report(String(e));
      return null;
    }
  }
}
