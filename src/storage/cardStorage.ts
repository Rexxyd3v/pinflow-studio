import type {CardWrite} from './sdSpi.ts';
// The circuit stores a stable volume ID. Binary payloads stay out of project
// JSON and the renderer, even when the circuit is moved or saved repeatedly.
export const cardCapacity=4_000_000_000;
export const sectors=cardCapacity/512,cluster=64,fat=1024,dataStart=32+fat*2;
export const clusterBytes=cluster*512;
export const formattedCapacity=Math.floor((sectors-dataStart)/cluster)*clusterBytes;
export type CardFile={crc32?:number;directory?:boolean;card:string;name:string;size:number;modified:number;appendBase?:string};
const lineage=(file:CardFile)=>file.appendBase??[file.modified,file.size,file.crc32].join(':');
export function isAppend(before:CardFile,after:CardFile){
  return before.card===after.card&&before.name===after.name&&before.size<after.size&&
    before.crc32!==undefined&&after.crc32!==undefined&&after.appendBase===lineage(before);
}
export type Transfer={from:string;to:string;copy:boolean};
export type CardChange={add:File[];folder?:string}|{remove:string;expected?:CardFile}|{mkdir:string}|{save:CardWrite}|{transfer:Transfer};
export function sameRevision(a:CardFile,b:CardFile){
  return a.card===b.card&&a.name===b.name&&a.modified===b.modified&&a.size===b.size&&a.crc32===b.crc32;
}
export function validatePath(name:string){
  if(/[\\:*?"<>|\x00-\x1f]/.test(name)||name.split('/').some(p=>!p||p.length>255||/[ .]$/.test(p)))
    throw Error('Enter a valid card path, such as logs/data.csv.');
}
export function planTransfer(rows:CardFile[],{from,to,copy}:Transfer){
  validatePath(to);
  const src=from.toLowerCase(),dst=to.toLowerCase();
  const inside=(path:string,root:string)=>path===root||path.startsWith(root+'/');
  if(inside(dst,src)&&(copy||dst!==src||from===to))throw Error('Choose a different destination outside this folder.');
  const moving=rows.filter(r=>inside(r.name.toLowerCase(),src));
  if(!moving.length)throw Error('Source no longer exists.');
  const rest=copy?rows:rows.filter(r=>!inside(r.name.toLowerCase(),src));
  if(rest.some(r=>inside(r.name.toLowerCase(),dst)))throw Error('Destination already exists.');
  const pairs=moving.map(row=>({row,next:{...row,name:to+row.name.slice(from.length),modified:Math.max(Date.now(),row.modified+1)}}));
  const result=[...rest,...pairs.map(p=>p.next)];
  planUpload(result,[]);
  return {pairs,result};
}

type Allocation=Pick<CardFile,'name'|'size'|'directory'>;

// Include implicit folders, dot entries, and the same spare directory slot as fatVolume.
export function cardUsed(rows:Allocation[]){
  const folders=new Map<string,number>([['',0]]);
  let bytes=0;
  for(const row of rows){
    if(!Number.isSafeInteger(row.size)||row.size<0||row.directory&&row.size)throw Error('Invalid SD file size.');
    const parts=row.name.split('/');
    let parent='';
    for(let i=0;i<parts.length;i++){
      const path=parent+parts[i]+'/';
      if(i===parts.length-1&&!row.directory){
        bytes+=Math.ceil(row.size/clusterBytes)*clusterBytes;
        folders.set(parent,folders.get(parent)!+1);
      }else if(!folders.has(path)){
        folders.set(path,0);
        folders.set(parent,folders.get(parent)!+1);
      }
      parent=path;
    }
  }
  for(const count of folders.values())bytes+=Math.ceil((count+3)*32/clusterBytes)*clusterBytes;
  return bytes;
}

function checkSpace(rows:Allocation[]){
  if(cardUsed(rows)>formattedCapacity)throw Error('Not enough space on this card.');
}

const crcTable=Uint32Array.from({length:256},(_,i)=>{
  for(let bit=0;bit<8;bit++)i=(i>>>1)^((i&1)?0xedb88320:0);
  return i;
});
// Only retain checksums for the immutable Blob instances actually checked.
const verified=new WeakMap<Blob,number>();
function updateCrc(crc:number,value:Uint8Array){
  for(let i=0;i<value.length;i++)crc=(crc>>>8)^crcTable[(crc^value[i])&255];
  return crc;
}
export async function checksum(blob:Blob){
  const known=verified.get(blob);
  if(known!==undefined)return known;
  const reader=blob.stream().getReader();
  let crc=0xffffffff;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      crc=updateCrc(crc,value);
    }
    const value=(crc^0xffffffff)>>>0;
    verified.set(blob,value);
    return value;
  }finally{reader.releaseLock();}
}

// Apply a CRC difference to a suffix of unchanged bytes in O(log length).
function transform(matrix:Uint32Array,crc:number){
  let result=0;
  for(let i=0;crc;i++,crc>>>=1)if(crc&1)result^=matrix[i];
  return result;
}
const shifts=[Uint32Array.from({length:32},(_,i)=>updateCrc(1<<i,new Uint8Array(1)))];
function shiftCrc(crc:number,count:number){
  for(let bit=0;count;bit++,count=Math.floor(count/2)){
    const prev=shifts[bit-1];
    shifts[bit]??=prev.map(n=>transform(prev,n));
    if(count%2)crc=transform(shifts[bit],crc);
  }
  return crc;
}
export function patchCrc(previous:number,before:Uint8Array,bytes:Uint8Array,suffix:number){
  const delta=updateCrc(0,before)^updateCrc(0,bytes.subarray(0,before.length));
  const crc=previous^0xffffffff^shiftCrc(delta,suffix);
  return (updateCrc(crc,bytes.subarray(before.length))^0xffffffff)>>>0;
}
export async function writeChunk(old:Blob,start:number,bytes:Uint8Array<ArrayBuffer>){
  if(start<0||start>old.size||!Number.isSafeInteger(start))throw Error('Invalid write offset.');
  const end=Math.min(start+bytes.length,old.size);
  const blob=new Blob([old.slice(0,start),bytes,old.slice(end)]);
  const before=start<end?new Uint8Array(await old.slice(start,end).arrayBuffer()):new Uint8Array();
  verified.set(blob,patchCrc(await checksum(old),before,bytes,old.size-end));
  return blob;
}

export async function verifyCardFile(file:CardFile,blob:unknown){
  if(!(blob instanceof Blob)||blob.size!==file.size||
     file.crc32!==undefined&&await checksum(blob)!==file.crc32)
    throw Error('Corrupt microSD file '+file.name+'. Restore it from a backup.');
  return blob;
}

function openStorage():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('pinflow-microsd',1);
    request.onupgradeneeded=()=>{
      const db=request.result;
      db.createObjectStore('entries',{keyPath:['card','name']}).createIndex('volume','card');
      db.createObjectStore('contents');
    };
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>resolve(request.result);
  });
}

export type CardDraft={base:CardFile;blob:Blob;id:string};
const savingDrafts=new Map<string,number>();
// Drafts have a distinct key and never appear on the simulated FAT volume.
export async function cardDraft(file:CardFile,action?:CardDraft|string){
  const id=JSON.stringify([file.card,file.name]);
  const writing=typeof action==='object';
  if(writing)savingDrafts.set(id,(savingDrafts.get(id)??0)+1);
  let db:IDBDatabase|undefined;
  try{
    const storage=db=await openStorage();
    return await new Promise<CardDraft|undefined>((resolve,reject)=>{
      const tx=storage.transaction('contents',action?'readwrite':'readonly');
      const store=tx.objectStore('contents'),key=[file.card,file.name,'draft'];
      const req=store.get(key);
      req.onsuccess=()=>{
        if(typeof action==='string'){
          if(req.result?.id===action)store.delete(key);
        }else if(action)store.put(action,key);
      };
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error??Error('Draft storage unavailable.'));
    });
  }finally{
    db?.close();
    if(writing){
      const count=savingDrafts.get(id)!-1;
      if(count)savingDrafts.set(id,count);else savingDrafts.delete(id);
    }
  }
}

export function planUpload(entries:CardFile[],files:Pick<File,'name'|'size'>[]){
  const names=new Set(entries.map(f=>f.name.toLowerCase()));
  const folders=new Set<string>();
  function register(name:string){
    const parts=name.toLowerCase().split('/');
    if(parts.some(p=>!p||p==='.'||p==='..'))throw Error('Invalid card path.');
    parts.pop();
    let parent='';
    for(const part of parts){
      parent=parent?parent+'/'+part:part;
      folders.add(parent);
    }
  }
  for(const row of entries){
    register(row.name);
    if(row.directory)folders.add(row.name.toLowerCase());
  }
  for(const file of files)register(file.name);
  if(entries.some(f=>!f.directory&&folders.has(f.name.toLowerCase())))
    throw Error('A file already exists with the folder name.');
  for(const folder of folders)names.add(folder);
  const planned=files.map(f=>{
    const dot=f.name.lastIndexOf('.');
    const hasExtension=dot>f.name.lastIndexOf('/')+1;
    const [base,ext]=hasExtension?[f.name.slice(0,dot),f.name.slice(dot)]:[f.name,''];
    let name=f.name,n=1;
    while(names.has(name.toLowerCase()))name=base+' ('+(n++)+')'+ext;
    names.add(name.toLowerCase());
    return name;
  });
  checkSpace([...entries,...files.map((f,i)=>({name:planned[i],size:f.size}))]);
  return planned;
}

export async function cardDirectory(card:string,change?:CardChange,signal?:AbortSignal):Promise<CardFile[]>{
  // Blob streams cannot be awaited inside a live IndexedDB transaction.
  // Preflight large imports before scanning them, then recheck under the write lock.
  const uploads=change&&'add' in change?change.add.map(f=>({name:(change.folder?change.folder+'/':'')+(f.webkitRelativePath||f.name),size:f.size})):[];
  const checks:number[]=[];
  if(change&&'add' in change){
    uploads.forEach(f=>validatePath(f.name));
    planUpload(await cardDirectory(card),uploads);
    for(const file of change.add)checks.push(await checksum(file));
  }else if(change&&'save' in change&&!change.save.deleted){
    checkSpace([{name:change.save.name,size:change.save.blob.size}]);
    checks.push(change.save.volumeCrc??await checksum(change.save.blob));
  }
  const db=await openStorage();
  try{
    return await new Promise<CardFile[]>((resolve,reject)=>{
      // Serialize capacity checks and writes across all preview windows.
      signal?.throwIfAborted();
      const tx=db.transaction(['entries','contents'],change?'readwrite':'readonly');
      const cancel=()=>{try{tx.abort()}catch{/* Already committed. */}};
      signal?.addEventListener('abort',cancel,{once:true});
      const cleanup=()=>signal?.removeEventListener('abort',cancel);
      const entries=tx.objectStore('entries'),contents=tx.objectStore('contents');
      function protectDraft(name:string){
        const id=JSON.stringify([card,name]);
        const check=contents.getKey([card,name,'draft']);
        check.onsuccess=()=>{
          if(check.result!==undefined||savingDrafts.has(id)){
            reject(Error('Unsaved draft in '+name+'. Save or discard it before moving or deleting.'));
            tx.abort();
          }
        };
      }
      const req=entries.index('volume').getAll(card);
      let rows:CardFile[]=[];
      tx.oncomplete=()=>{
        cleanup();
        resolve(rows.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})));
        if(change&&typeof window!=='undefined')window.dispatchEvent(new CustomEvent('pinflow-card-write',{detail:card}));
      };
      tx.onabort=()=>{cleanup();reject(tx.error??new Error('Card operation cancelled.'))};
      req.onsuccess=()=>{
        rows=req.result;
        try{
          if(change&&'transfer' in change){
            const {pairs,result}=planTransfer(rows,change.transfer);
            rows=result;
            for(const {row,next} of pairs){
              if(!change.transfer.copy&&!row.directory)protectDraft(row.name);
              const key=[card,row.name],dest=[card,next.name];
              entries.add(next);
              for(const suffix of row.directory?[[]]:[[],['mirror']]){
                const read=contents.get([...key,...suffix]);
                read.onsuccess=()=>{
                  if(read.result instanceof Blob)contents.put(read.result,[...dest,...suffix]);
                  else if(!suffix.length&&!row.directory){tx.abort();reject(Error('Missing file data. Recover the file first.'));}
                  else if(row.directory)contents.put(new Blob(),dest);
                };
                if(!change.transfer.copy)contents.delete([...key,...suffix]);
              }
              if(!change.transfer.copy)entries.delete(key);
            }
          }else if(change&&'mkdir' in change){
            validatePath(change.mkdir);
            const parts=change.mkdir.split('/');
            let name='';
            for(const part of parts){
              name=name?name+'/'+part:part;
              const prior=rows.find(f=>f.name.toLowerCase()===name.toLowerCase());
              if(prior){
                if(!prior.directory)throw Error('A file already exists with the folder name.');
                name=prior.name;
                continue;
              }
              const row:CardFile={card,name,size:0,modified:Date.now(),directory:true,crc32:0};
              entries.add(row);
              contents.put(new Blob(),[card,name]);
              rows.push(row);
            }
            checkSpace(rows);
          }else if(change&&'remove' in change){
            const expected=change.expected;
            if(expected&&!rows.some(f=>f.name===change.remove&&sameRevision(f,expected)&&f.directory===expected.directory))
              throw Error('Card entry changed before deletion.');
            protectDraft(change.remove);
            if(rows.some(row=>row.name.toLowerCase().startsWith(change.remove.toLowerCase()+'/')))throw Error('Remove files inside this folder first.');
            entries.delete([card,change.remove]);
            contents.delete([card,change.remove]);contents.delete([card,change.remove,"mirror"]);
            rows=rows.filter(f=>f.name!==change.remove);
          }else if(change&&'save' in change){
            const {name,blob,previous,modified}=change.save;
            const prior=rows.find(f=>f.name.toLowerCase()===name.toLowerCase());
            if(card!==change.save.card||prior?.modified!==previous||prior&&prior.name!==name)
              throw Error('SD card changed outside the sketch. Restart the simulation before writing again.');
            if(change.save.deleted){
              protectDraft(name);
              entries.delete([card,name]);contents.delete([card,name]);contents.delete([card,name,"mirror"]);
              rows=rows.filter(f=>f!==prior);
              return;
            }
            const row:CardFile={card,name,modified,size:blob.size,directory:change.save.directory,crc32:checks[0]};
            if(prior&&change.save.appendFrom===prior.size&&prior.size<blob.size)row.appendBase=lineage(prior);
            if(!prior){
              validatePath(name);
              if(planUpload(rows,[row])[0]!==name)throw Error('A folder already exists with this name.');
            }
            checkSpace([...rows.filter(f=>f!==prior),row]);
            entries.put(row);
            contents.put(blob,[card,name]);
            if(!row.directory)contents.put(blob.slice(),[card,name,'mirror']);
            rows=rows.filter(f=>f!==prior);
            rows.push(row);
          }else if(change){
            const names=planUpload(rows,uploads);
            change.add.forEach((file,i)=>{
              const name=names[i];
              const row={card,name,size:file.size,modified:file.lastModified,crc32:checks[i]};
              entries.add(row);
              contents.add(file.slice(),[card,name]);
              contents.put(file.slice(),[card,name,'mirror']);
              rows.push(row);
            });
          }
        }catch(error){tx.abort();reject(error);}
      };
    });
  }finally{db.close();}
}

// Portable imports use new volume IDs. Commit every card and its recovery
// mirror together so a quota error cannot leave a partially restored card.
export async function restoreVolumes(files:{row:CardFile;data:Blob}[]){
  if(!files.length)return;
  const volumes=new Map<string,CardFile[]>();
  for(const {row} of files){
    if(!volumes.has(row.card))volumes.set(row.card,[]);
    volumes.get(row.card)!.push(row);
  }
  for(const rows of volumes.values()){
    if(new Set(rows.map(r=>r.name.toLowerCase())).size!==rows.length)throw Error('Duplicate microSD path.');
    planUpload(rows,[]);
  }
  const db=await openStorage();
  try{
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction(['entries','contents'],'readwrite');
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error??Error('Could not import microSD files.'));
      try{
        const entries=tx.objectStore('entries'),contents=tx.objectStore('contents');
        for(const {row,data} of files){
          entries.add(row);
          contents.add(data,[row.card,row.name]);
          if(!row.directory)contents.add(data.slice(),[row.card,row.name,'mirror']);
        }
      }catch(error){tx.abort();reject(error);}
    });
  }finally{db.close();}
}

export async function readCardFile(file:CardFile,prefix?:CardFile):Promise<Blob>{
  const db=await openStorage();
  try{
    const blob=await new Promise<unknown>((resolve,reject)=>{
      const tx=db.transaction(['entries','contents']);
      const key=[file.card,file.name];
      const row=tx.objectStore('entries').get(key);
      const data=tx.objectStore('contents').get(key);
      tx.onabort=()=>reject(tx.error);
      tx.oncomplete=()=>{
        if(!row.result||row.result.modified!==file.modified||row.result.crc32!==file.crc32)
          reject(Error('SD card changed. Reopen the file or restart the simulation.'));
        else resolve(data.result);
      };
    });
    if(prefix&&isAppend(prefix,file)&&blob instanceof Blob&&blob.size===file.size){
      const suffix=new Uint8Array(await blob.slice(prefix.size).arrayBuffer());
      if(patchCrc(prefix.crc32!,new Uint8Array(),suffix,0)!==file.crc32)
        throw Error('Corrupt microSD file '+file.name+'. Restore it from a backup.');
      // Only the tail was read. Full opens still verify every byte.
      return blob;
    }
    return verifyCardFile(file,blob);
  }finally{db.close();}
}

// Transactional redundancy for a lost/corrupt payload record. Never roll
// back a concurrent sketch write or resurrect a deliberately removed file.
export async function recoverCardFile(file:CardFile){
  await pendingCardWrites(file.card);
  if(file.directory||file.crc32===undefined)throw Error('No verified recovery copy. Restore from backup.');
  const db=await openStorage();
  const key=[file.card,file.name];
  try{
    const mirror=await new Promise<unknown>((resolve,reject)=>{
      const req=db.transaction('contents').objectStore('contents').get([...key,'mirror']);
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    const blob=await verifyCardFile(file,mirror);
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction(['entries','contents'],'readwrite');
      const req=tx.objectStore('entries').get(key);
      req.onsuccess=()=>{
        const row=req.result;
        if(!row||row.modified!==file.modified||row.size!==file.size||row.crc32!==file.crc32){
          tx.abort();return;
        }
        tx.objectStore('contents').put(blob,key);
      };
      tx.onabort=()=>reject(Error('Card changed. Reopen the file.'));
      tx.oncomplete=()=>resolve();
    });
  }finally{db.close();}
  await readCardFile(file);
  window.dispatchEvent(new CustomEvent('pinflow-card-write',{detail:file.card}));
}

export function csvRows(text:string,separator=','){
  return parseLog(text,separator).rows;
}
export type LogData={rows:string[][];tail:string;columns:number};
// A chunk may continue the last record, even inside a quoted multiline field.
export function parseLog(chunk:string,separator=',',previous?:LogData):LogData{
  const text=(previous?.tail??'')+chunk;
  let boundary=0;
  const rows:string[][]=[];
  let row:string[]=[],field='',quoted=false,start=0;
  function finish(i:number){
    row.push(field+text.slice(start,i));field='';start=i+1;
  }
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){
      field+=text.slice(start,i);
      if(quoted&&text[i+1]==='"'){field+='"';i++;}
      else quoted=!quoted;
      start=i+1;
    }else if(!quoted&&c===separator){finish(i);}
    else if(!quoted&&(c==='\r'||c==='\n')){
      finish(i);
      if(c==='\r'&&text[i+1]==='\n')i++;
      start=i+1;
      if(!(c==='\r'&&i===text.length-1&&text[i]==='\r'))boundary=start;
      rows.push(row);row=[];
    }
  }
  const prefix=previous?previous.rows.length-Number(!!previous.tail):0;
  if(quoted)throw Error('Unclosed quoted field in row '+(prefix+rows.length+1)+'.');
  if(start<text.length||field||row.length||text.endsWith('"')){finish(text.length);rows.push(row);}
  // Re-read a trailing CR if the next append starts with LF.
  const columns=rows.reduce((max,row)=>Math.max(max,row.length),previous?.columns??0);
  return {rows:previous?previous.rows.slice(0,prefix).concat(rows):rows,tail:text.slice(boundary),columns};
}

// Finish already-issued writes even if Stop terminates the AVR worker.
const saves=new Map<string,Promise<void>>();
export function persistCard(file:CardWrite,signal?:AbortSignal){
  const card=file.card;
  const job=(saves.get(card)??Promise.resolve()).then(async()=>{
    await cardDirectory(card,{save:file},signal);
  }).finally(()=>{if(saves.get(card)===job)saves.delete(card);});
  saves.set(card,job);
  return job;
}
export function pendingCardWrites(card:string){return saves.get(card);}
