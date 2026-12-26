import {cardDirectory,readCardFile,cluster,clusterBytes,dataStart,fat,sectors,formattedCapacity,cardUsed,patchCrc} from './cardStorage.ts';

// Sparse SDHC FAT32 volume. Reads come from local blobs until the firmware
// changes a sector. File.close()/flush() syncs the FAT directory over SPI.

export type CardWrite={card:string;name:string;deleted?:boolean;directory?:boolean;blob:Blob;previous?:number;modified:number;volumeCrc?:number;appendFrom?:number};
type Entry={directory?:boolean;blob?:Blob;modified?:number;name:string;size:number;crc32?:number;read:(start:number)=>Uint8Array};
export function fatVolume(entries:Entry[],commit?:(file:Omit<CardWrite,"card">)=>void){

  if(cardUsed(entries)>formattedCapacity)throw Error("Card full after FAT allocation");
  const end=0x0fffffff;
  const table=new Uint32Array(fat*128);
  table.set([0xffffff8,0xfffffff]);

  let next=2;
  function allocate(size:number){
    if(!size)return 0;
    const first=next;
    next+=Math.ceil(size/clusterBytes);
    if(dataStart+(next-2)*cluster>sectors)throw Error('Card full after FAT allocation');
    for(let n=first;n<next;n++)table[n]=n===next-1?end:n+1;
    return first;
  }
  type Folder={children:Map<string,Folder|Entry>;parent?:Folder;path:string;start:number;data:Uint8Array};
  function folder(path:string,parent?:Folder):Folder{
    return {children:new Map(),parent,path,start:0,data:new Uint8Array()};
  }
  const root=folder('');
  const dirs=[root];
  for(const file of entries){
    const parts=file.name.split('/');
    let dir=root;
    const leaf=parts.pop()!;
    if(file.directory)parts.push(leaf);
    for(const segment of parts){
      let child=dir.children.get(segment);
      if(!child){
        child=folder(dir.path+segment+'/',dir);
        dirs.push(child);dir.children.set(segment,child);
      }
      if(!('children' in child))throw Error('File conflicts with a directory');
      dir=child;
    }
    if(!file.directory)dir.children.set(leaf,file);
  }
  const files:{file:Entry;first:number}[]=[];
  const paths=new Map<number,string>();
  const names=new Map<string,string>();
  for(const dir of dirs){
    dir.data=new Uint8Array(Math.ceil((dir.children.size+3)/1024)*clusterBytes);
    dir.start=allocate(dir.data.length);
    paths.set(dir.start,dir.path);
  }
  for(const dir of dirs){
    const used=new Set<string>();
    let offset=0;
    function row(alias:string,start:number,size:number,isDir:boolean){
      const view=new DataView(dir.data.buffer,offset,32);
      dir.data.set(new TextEncoder().encode(alias.padEnd(11)),offset);
      view.setUint8(11,isDir?16:32);
      view.setUint16(20,start>>>16,true);view.setUint16(26,start,true);
      view.setUint32(28,size,true);offset+=32;
    }
    if(dir.parent){row('.',dir.start,0,true);row('..',dir.parent===root?0:dir.parent.start,0,true);}
    for(const [leaf,file] of dir.children){
      const clean=(s:string)=>s.toUpperCase().replace(/[^A-Z0-9_~!#$%&'()@^{}+-]/g,'_');
      const dot=leaf.lastIndexOf('.');
      const base=clean(dot>0?leaf.slice(0,dot):leaf)||'_';
      const ext=clean(dot>0?leaf.slice(dot+1):'').slice(0,3).padEnd(3);
      let name=base.slice(0,8).padEnd(8)+ext;
      for(let n=1;used.has(name);n++){
        const suffix='~'+n;
        name=(base.slice(0,8-suffix.length)+suffix).padEnd(8)+ext;
      }
      used.add(name);
      names.set(dir.path+name,dir.path+leaf);
      if('children' in file)row(name,file.start,0,true);
      else{
        const start=allocate(file.size);
        row(name,start,file.size,false);
        files.push({file,first:dataStart+(start-2)*cluster});
      }
    }
  }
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
      const dir=dirs.find(d=>sector>=dataStart+(d.start-2)*cluster&&sector<dataStart+(d.start-2)*cluster+d.data.length/512);
      if(dir){
        const offset=(sector-dataStart-(dir.start-2)*cluster)*512;
        buf.set(dir.data.subarray(offset,offset+512));
      }
      else for(const {first,file} of files){
        const pos=(sector-first)*512;
        if(pos>=0&&pos<file.size){buf.set(file.read(pos));break;}
      }
    }
    return buf;
  };

  const versions=new Map(entries.map(f=>[f.name,f.modified]));
  const lastCluster=1+Math.floor((sectors-dataStart)/cluster);
  function directorySector(sector:number){
    const target=2+Math.floor((sector-dataStart)/cluster);
    const seen=new Set<number>();
    for(const [start,path] of paths)for(let n=start;n>=2&&n<=lastCluster&&!seen.has(n);n=table[n]){
      if(n===target)return path;
      seen.add(n);
    }
    return undefined;
  }
  const pending=new Set<number>();
  const synced=new Map<string,{size:number;blob?:Blob;crc32?:number}>();
  for(const {file} of files)synced.set(file.name,file);

  // SD.h can flush an in-place overwrite without updating the directory.
  // Publish only the existing byte range. New bytes need a synced file size.
  function writeData(sector:number,bytes:Uint8Array<ArrayBuffer>){
    const block=2+Math.floor((sector-dataStart)/cluster);
    const name=owners.get(block);
    const file=name&&synced.get(name);
    if(commit&&name&&file&&table[block]){
      const chain=chains.get(name)!;
      const start=chain.indexOf(block)*clusterBytes+((sector-dataStart)%cluster)*512;
      const length=Math.min(512,file.size-start);
      if(length>0){
        const old=read(sector);
        if(bytes.subarray(0,length).some((v,i)=>v!==old[i])){
          let original=file.blob;
          if(!original){
            const parts:BlobPart[]=[];
            for(let i=0;i<file.size;i+=512){
              const at=dataStart+(chain[Math.floor(i/clusterBytes)]-2)*cluster+(i/512)%cluster;
              parts.push(read(at).slice(0,Math.min(512,file.size-i)));
            }
            original=new Blob(parts);
          }
          const blob=new Blob([original.slice(0,start),bytes.slice(0,length),original.slice(start+length)]);
          const previous=versions.get(name);
          const modified=Math.max(Date.now(),(previous??0)+1);
          const crc32=file.crc32===undefined?undefined:patchCrc(file.crc32,old.subarray(0,length),bytes.subarray(0,length),file.size-start-length);
          commit({name,blob,previous,modified,volumeCrc:crc32});
          versions.set(name,modified);
          synced.set(name,{size:file.size,blob,crc32});
        }
        dirty.set(sector,bytes.slice());
        return true;
      }
    }
    dirty.set(sector,bytes.slice());
    pending.add(sector);
    return true;
  }
  function describe(path:string,row:Uint8Array){
    if(!row[0]||row[0]===229||row[0]===46||row[11]&8)return;
    const short=String.fromCharCode(...row.subarray(0,11));
    const leaf=[short.slice(0,8).trimEnd(),short.slice(8).trimEnd()].filter(Boolean).join('.');
    const alias=path+short;
    if(!names.has(alias)&&!/^[A-Za-z0-9_~!#$%&'()@^{}+-]{1,8}(\.[A-Za-z0-9_~!#$%&'()@^{}+-]{1,3})?$/.test(leaf))return;
    const v=new DataView(row.buffer,row.byteOffset,32);
    return {alias,name:names.get(alias)??path+leaf,directory:!!(row[11]&16),
      first:v.getUint16(20,true)*65536+v.getUint16(26,true),size:v.getUint32(28,true)};
  }
  // A directory sector is the publication boundary. Validate every record
  // before publishing any of them, including deletions and overwritten data.
  const owners=new Map<number,string>();
  const chains=new Map<string,number[]>();
  function own(name:string,chain:number[]){
    for(const n of chains.get(name)??[])owners.delete(n);
    if(chain.length)chains.set(name,chain);
    else chains.delete(name);
    for(const n of chain)owners.set(n,name);
  }
  for(const dir of dirs)own(dir.path.slice(0,-1),Array.from({length:dir.data.length/clusterBytes},(_,i)=>dir.start+i));
  for(const {file,first} of files)own(file.name,Array.from({length:Math.ceil(file.size/clusterBytes)},(_,i)=>2+(first-dataStart)/cluster+i));
  type Sync={apply:(()=>void)[];claimed:Set<number>;names:Set<string>};
  function stage(sync:Sync,path:string,row:Uint8Array,old:Uint8Array){
    const before=describe(path,old),after=describe(path,row);
    const changed=row.some((b,j)=>b!==old[j]);
    if(!after){
      if(!before)return !changed||!row[0]||row[0]===229||row[0]===46||!!(row[11]&8);
      if(row[0]!==229)return false;
      const {name,alias,first,directory}=before;
      sync.apply.push(()=>{
        if(directory)paths.delete(first);
        if(versions.has(name))commit?.({name,deleted:true,directory,previous:versions.get(name),modified:Date.now(),blob:new Blob()});
        own(name,[]);
        versions.delete(name);names.delete(alias);synced.delete(name);
      });
      return true;
    }
    const {alias,name,size,directory}=after;
    if(before?before.alias!==alias:names.has(alias)||versions.has(name))return false;
    if(before?.directory&&(!directory||before.first!==after.first))return false;
    if(directory&&before&&!before.directory&&before.size)return false;
    if(sync.names.has(name)||row[11]&192||directory&&size)return false;
    sync.names.add(name);
    const chain:number[]=[];
    let n=after.first;
    // SD.h briefly syncs a zero-length entry with a cluster during mkdir.
    if(n||size||directory){
      while(true){
        if(n<3||n>lastCluster||sync.claimed.has(n)||owners.has(n)&&owners.get(n)!==name)return false;
        sync.claimed.add(n);
        chain.push(n);
        n=table[n]&end;
        if(n>=0x0ffffff8)break;
      }
      if(!directory&&chain.length!==Math.max(1,Math.ceil(size/clusterBytes)))return false;
    }
    if(directory){
      const created=!paths.has(after.first)||!before?.directory;
      sync.apply.push(()=>{
        own(name,chain);
        names.set(alias,name);
        paths.set(after.first,name+'/');
        if(created&&commit){
          const previous=versions.get(name);
          const modified=Math.max(Date.now(),(previous??0)+1);
          commit({name,directory:true,previous,modified,blob:new Blob()});
          versions.set(name,modified);
        }
      });
      return true;
    }
    if(!changed&&!pending.size)return true;
    const touched:number[]=[];
    const fileClusters=new Set(chain);
    for(const sector of pending){
      if(fileClusters.has(2+Math.floor((sector-dataStart)/cluster)))touched.push(sector);
    }
    if(!changed&&!touched.length)return true;
    // Reuse the verified prefix only when FAT still maps it to the same sectors.
    const prior=synced.get(name);
    const prefix=prior?.size??0;
    const extending=size>=prefix&&(!prefix||chains.get(name)?.every((block,i)=>chain[i]===block));
    let crc32=extending?(prefix?prior?.crc32:0):undefined;
    if(crc32!==undefined){
      for(let pos=prefix;pos<size;){
        const sector=dataStart+(chain[Math.floor(pos/clusterBytes)]-2)*cluster+Math.floor(pos/512)%cluster;
        const end=Math.min(size-pos,512-pos%512);
        const data=dirty.get(sector);
        if(!data){crc32=undefined;break;}
        crc32=patchCrc(crc32,new Uint8Array(),data.subarray(pos%512,pos%512+end),0);
        pos+=end;
      }
    }
    // Preserve untouched spans of an uploaded file without reading it into RAM.
    const parts:BlobPart[]=[];
    const source=files.find(f=>f.file.name===name);
    let original=0,span=0;
    const flush=()=>{if(span)parts.push(source!.file.blob!.slice(original,original+span));span=0;};
    for(let pos=0;pos<size;pos+=512){
      const sector=dataStart+(chain[Math.floor(pos/clusterBytes)]-2)*cluster+(pos/512)%cluster;
      const len=Math.min(512,size-pos);
      const buf=dirty.get(sector);
      if(buf){flush();parts.push(buf.subarray(0,len));continue;}
      if(!source)return false;
      const start=(sector-source.first)*512;
      if(start<0||start+len>source.file.size)return false;
      if(!source.file.blob){parts.push(read(sector).slice(0,len));continue;}
      if(original+span!==start){flush();original=start;}
      span+=len;
    }
    flush();
    const previous=versions.get(name);
    const modified=Math.max(Date.now(),(previous??0)+1);
    const blob=new Blob(parts);
    sync.apply.push(()=>{
      own(name,chain);
      for(const sector of touched)pending.delete(sector);
      synced.set(name,{size,blob,crc32});
      commit?.({name,blob,previous,modified,volumeCrc:crc32,appendFrom:extending?prefix:undefined});
      versions.set(name,modified);
      names.set(alias,name);
    });
    return true;
  }
  function write(sector:number,bytes:Uint8Array<ArrayBuffer>){
    if(!Number.isInteger(sector)||sector<32||sector>=sectors||bytes.length!==512)return false;
    if(sector<dataStart){
      const offset=(sector-32)%fat;
      const view=new DataView(bytes.buffer,bytes.byteOffset,512);
      for(let i=0;i<128;i++){
        const n=offset*128+i,link=view.getUint32(i*4,true)&end;
        if(n<2&&link!==table[n])return false;
        if(n>=2&&link<0xffffff8&&(link===n||link>lastCluster||link===1||link===2||n===2&&!link))return false;
      }
      // Check changed links against the proposed sector before changing either
      // FAT mirror. A loop can otherwise hang a sketch during seek or append.
      const first=offset*128;
      const linkAt=(n:number)=>n>=first&&n<first+128?view.getUint32((n-first)*4,true)&end:table[n]&end;
      for(let n=first;n<first+128;n++){
        if(linkAt(n)===(table[n]&end))continue;
        const visited=new Set<number>();
        for(let k=n;k>=2&&k<=lastCluster;k=linkAt(k)){
          if(visited.has(k))return false;
          visited.add(k);
        }
      }
      new Uint8Array(table.buffer,offset*512,512).set(bytes);
    }else{
      const path=directorySector(sector);
      if(path===undefined)return writeData(sector,bytes);
      const old=read(sector);
      const sync:Sync={apply:[],claimed:new Set(),names:new Set()};
      for(let i=0;i<512;i+=32){
        if(!stage(sync,path,bytes.subarray(i,i+32),old.subarray(i,i+32)))return false;
      }
      dirty.set(sector,bytes.slice());
      for(const apply of sync.apply)apply();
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
  function deselect(){
    packet.length=out.length=0;
    target=received=-1;
  }
  function send(byte:number){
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
  }
  return Object.assign(send,{deselect});
}
export async function openCard(id:string,save:(file:CardWrite)=>void){
  const rows=await cardDirectory(id);
  const reader=new (globalThis as unknown as {FileReaderSync:new()=>{readAsArrayBuffer(blob:Blob):ArrayBuffer}}).FileReaderSync();
  const files=new Map<string,Entry>();
  function entry(name:string,blob:Blob,modified:number,directory?:boolean):Entry{
    return {name,size:blob.size,modified,directory,blob,
      read:start=>new Uint8Array(reader.readAsArrayBuffer(blob.slice(start,start+512)))};
  }
  for(const f of rows)files.set(f.name,{...entry(f.name,await readCardFile(f),f.modified,f.directory),crc32:f.crc32});
  // A board reset discards the volatile sector overlay but keeps completed
  // directory syncs, even while their IndexedDB transactions are in flight.
  function mount(){
    return sdSpi(fatVolume([...files.values()],file=>{
      if(file.deleted)files.delete(file.name);
      else files.set(file.name,{...entry(file.name,file.blob,file.modified,file.directory),crc32:file.volumeCrc});
      save({...file,card:id});
    }));
  }
  let image=mount();
  return Object.assign((byte:number)=>image(byte),{
    deselect:()=>image.deselect(),
    reset:()=>{image=mount();}
  });
}
