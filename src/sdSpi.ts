import {cardDirectory,readCardFile} from './cardStorage.ts';

// Sparse SDHC FAT32 volume. Reads come from local blobs until the firmware
// changes a sector. File.close()/flush() syncs the FAT directory over SPI.
const cluster=64,fat=1024,dataStart=32+fat*2,sectors=7812500;
export type CardWrite={card:string;name:string;blob:Blob;previous?:number;modified:number};
type Entry={blob?:Blob;modified?:number;name:string;size:number;read:(start:number)=>Uint8Array};
export function fatVolume(entries:Entry[],commit?:(file:Omit<CardWrite,"card">)=>void){
  const used=new Set<string>();
  const end=0x0fffffff;
  const table=new Uint32Array(fat*128);
  table.set([0xffffff8,0xfffffff]);
  const root=new Uint8Array(Math.ceil((entries.length+1)/1024)*32768);
  let next=2;
  function allocate(size:number){
    if(!size)return 0;
    const first=next;
    next+=Math.ceil(size/32768);
    if(dataStart+(next-2)*cluster>sectors)throw Error('Card full after FAT allocation');
    for(let n=first;n<next;n++)table[n]=n===next-1?end:n+1;
    return first;
  }
  allocate(root.length);
  const files=entries.map((file,i)=>{
    const start=allocate(file.size),dir=new DataView(root.buffer,i*32,32);
    const clean=(s:string)=>s.toUpperCase().replace(/[^A-Z0-9_~!#$%&'()@^{}+-]/g,'_');
    const dot=file.name.lastIndexOf('.');
    const base=clean(dot>0?file.name.slice(0,dot):file.name)||'_';
    const ext=clean(dot>0?file.name.slice(dot+1):'').slice(0,3).padEnd(3);
    let name=base.slice(0,8).padEnd(8)+ext;
    for(let n=1;used.has(name);n++){
      const suffix='~'+n;
      name=(base.slice(0,8-suffix.length)+suffix).padEnd(8)+ext;
    }
    used.add(name);
    root.set(new TextEncoder().encode(name),i*32);
    dir.setUint8(11,0x20);
    dir.setUint16(20,start>>>16,true);dir.setUint16(26,start,true);
    dir.setUint32(28,file.size,true);
    return {file,alias:name,first:dataStart+(start-2)*cluster};
  });
  const dirty=new Map<number,Uint8Array<ArrayBuffer>>();
  function read(sector:number){
    const changed=dirty.get(sector);
    if(changed)return changed.slice();
    const buf=new Uint8Array(512);
    if(sector===0||sector===6){
      const v=new DataView(buf.buffer);
      buf.set([235,88,144]);buf.set(new TextEncoder().encode('PINFLOW '),3);
      v.setUint16(11,512,true);buf[13]=cluster;buf[14]=32;buf[16]=2;buf[21]=248;
      v.setUint32(32,sectors,true);v.setUint32(36,fat,true);buf[44]=2;buf[48]=1;buf[50]=6;
      buf[64]=128;buf[66]=41;buf.set(new TextEncoder().encode('PIFLOW SD  FAT32   '),71);
      buf[510]=85;buf[511]=170;
    }else if(sector>=32&&sector<dataStart){
      buf.set(new Uint8Array(table.buffer,((sector-32)%fat)*512,512));
    }else if(sector>=dataStart){
      const offset=(sector-dataStart)*512;
      if(offset<root.length)buf.set(root.subarray(offset,offset+512));
      else for(const {first,file} of files){
        const pos=(sector-first)*512;
        if(pos>=0&&pos<file.size){buf.set(file.read(pos));break;}
      }
    }
    return buf;
  };
  const names=new Map(files.map(f=>[f.alias,f.file.name]));
  const versions=new Map(entries.map(f=>[f.name,f.modified]));
  const lastCluster=1+Math.floor((sectors-dataStart)/cluster);
  function directorySector(sector:number){
    const target=2+Math.floor((sector-dataStart)/cluster);
    const seen=new Set<number>();
    for(let n=2;n>=2&&n<=lastCluster&&!seen.has(n);n=table[n]){
      if(n===target)return true;
      seen.add(n);
    }
    return false;
  }
  const pending=new Set<number>();
  function publish(row:Uint8Array,changed:boolean){
    if(!commit||!row[0]||row[0]===229||row[11]&0x18)return;
    const alias=String.fromCharCode(...row.subarray(0,11));
    const name=names.get(alias)??[alias.slice(0,8).trimEnd(),alias.slice(8).trimEnd()].filter(Boolean).join('.');
    if(!names.has(alias)&&(!/^[A-Za-z0-9_~!#$%&'()@^{}+-]{1,8}(\.[A-Za-z0-9_~!#$%&'()@^{}+-]{1,3})?$/.test(name)||
      entries.some(f=>f.name.toUpperCase()===name.toUpperCase())))return;
    const v=new DataView(row.buffer,row.byteOffset,32);
    let n=v.getUint16(20,true)*65536+v.getUint16(26,true);
    const size=v.getUint32(28,true);
    const chain:number[]=[],seen=new Set<number>();
    while(chain.length*32768<size){
      if(n<3||n>lastCluster||seen.has(n))return;
      seen.add(n);
      chain.push(dataStart+(n-2)*cluster);
      n=table[n];
    }
    if(!changed&&![...pending].some(s=>seen.has(2+Math.floor((s-dataStart)/cluster))))return;
    // Preserve untouched spans of an uploaded file without reading it into RAM.
    const parts:BlobPart[]=[];
    const source=files.find(f=>f.alias===alias);
    let original=0,span=0;
    const flush=()=>{if(span)parts.push(source!.file.blob!.slice(original,original+span));span=0;};
    for(let pos=0;pos<size;pos+=512){
      const sector=chain[Math.floor(pos/32768)]+(pos/512)%cluster;
      const len=Math.min(512,size-pos);
      const buf=dirty.get(sector);
      if(buf){flush();parts.push(buf.subarray(0,len));pending.delete(sector);continue;}
      if(!source)return;
      const start=(sector-source.first)*512;
      if(start<0||start+len>source.file.size)return;
      if(!source.file.blob){parts.push(read(sector).slice(0,len));continue;}
      if(original+span!==start){flush();original=start;}
      span+=len;
    }
    flush();
    const previous=versions.get(name);
    const modified=Math.max(Date.now(),(previous??0)+1);
    commit({name,blob:new Blob(parts),previous,modified});
    versions.set(name,modified);
    names.set(alias,name);
  }
  function write(sector:number,bytes:Uint8Array<ArrayBuffer>){
    if(sector<32||sector>=sectors||bytes.length!==512)return false;
    if(sector<dataStart){
      new Uint8Array(table.buffer,((sector-32)%fat)*512,512).set(bytes);
    }else if(directorySector(sector)){
      const old=read(sector);
      dirty.set(sector,bytes);
      for(let i=0;i<512;i+=32){
        const row=bytes.subarray(i,i+32);
        publish(row,row.some((b,j)=>b!==old[i+j]));
      }
    }else{
      dirty.set(sector,bytes);
      pending.add(sector);
    }
    return true;
  }
  return Object.assign(read,{write});
}

type Medium=((sector:number)=>Uint8Array)&{write?:(sector:number,data:Uint8Array<ArrayBuffer>)=>boolean};
export function sdSpi(read:Medium){
  let target=-1,received=-1;
  let block=new Uint8Array(512);
  let idle=1;
  const packet:number[]=[],out:number[]=[];
  return (byte:number)=>{
    if(out.length)return out.pop()!;
    if(target>=0){
      if(received<0){
        if(byte===254)received=0;
        else if(byte!==255)target=-1;
      }else{
        if(received<512)block[received]=byte;
        if(++received===514){
          const accepted=read.write?.(target,block);
          target=received=-1;
          out.push(255,0,accepted?5:13);
        }
      }
      return 255;
    }
    if(!packet.length&&(byte&192)!==64)return 255;
    packet.push(byte);
    if(packet.length===6){
      const [cmd,a,b,c,d]=packet.splice(0);
      const arg=(a<<24|b<<16|c<<8|d)>>>0;
      switch(cmd&63){
        case 0: idle=1;out.push(1);break;
        case 8: out.push(170,1,0,0,idle);break;
        case 55: out.push(idle);break;
        case 41: idle=0;out.push(0);break;
        case 58: out.push(0,128,255,192,idle);break;
        case 13: out.push(0,idle);break;
        case 24:
          if(idle||arg>=sectors||!read.write)out.push(32|idle);
          else {target=arg;block=new Uint8Array(512);out.push(0);}
          break;
        case 16: out.push(idle);break;
        case 17:
          if(idle||arg>=sectors)out.push(32|idle);
          else out.push(255,255,...read(arg).reverse(),254,0);
          break;
        default: out.push(4|idle);
      }
    }
    return 255;
  };
}
export async function openCard(id:string,save:(file:CardWrite)=>void){
  const rows=await cardDirectory(id);
  const reader=new (globalThis as unknown as {FileReaderSync:new()=>{readAsArrayBuffer(blob:Blob):ArrayBuffer}}).FileReaderSync();
  const files=await Promise.all(rows.map(async f=>{
    const blob=await readCardFile(f);
    return {...f,blob,read:(start:number)=>new Uint8Array(reader.readAsArrayBuffer(blob.slice(start,start+512)))};
  }));
  return sdSpi(fatVolume(files,file=>save({...file,card:id})));
}
