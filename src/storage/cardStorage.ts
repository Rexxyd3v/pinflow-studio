import type {CardWrite} from './sdSpi.ts';
// The circuit stores a stable volume ID. Binary payloads stay out of project
// JSON and the renderer, even when the circuit is moved or saved repeatedly.
export const cardCapacity=4_000_000_000;
export const sectors=cardCapacity/512,cluster=64,fat=1024,dataStart=32+fat*2;
export const clusterBytes=cluster*512;
export const formattedCapacity=Math.floor((sectors-dataStart)/cluster)*clusterBytes;
export type CardFile={crc32?:number;directory?:boolean;card:string;name:string;size:number;modified:number};
export type CardChange={add:File[]}|{remove:string}|{save:CardWrite};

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
export async function checksum(blob:Blob){
  const reader=blob.stream().getReader();
  let crc=0xffffffff;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      for(let i=0;i<value.length;i++)crc=(crc>>>8)^crcTable[(crc^value[i])&255];
    }
    return (crc^0xffffffff)>>>0;
  }finally{reader.releaseLock();}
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
  const uploads=change&&'add' in change?change.add.map(f=>({name:f.webkitRelativePath||f.name,size:f.size})):[];
  const checks:number[]=[];
  if(change&&'add' in change){
    planUpload(await cardDirectory(card),uploads);
    for(const file of change.add)checks.push(await checksum(file));
  }else if(change&&'save' in change&&!change.save.deleted){
    checkSpace([{name:change.save.name,size:change.save.blob.size}]);
    checks.push(await checksum(change.save.blob));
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
      const req=entries.index('volume').getAll(card);
      let rows:CardFile[]=[];
      tx.oncomplete=()=>{cleanup();resolve(rows.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})))};
      tx.onabort=()=>{cleanup();reject(tx.error??new Error('Card operation cancelled.'))};
      req.onsuccess=()=>{
        rows=req.result;
        try{
          if(change&&'remove' in change){
            if(rows.some(row=>row.name.startsWith(change.remove+'/')))throw Error('Remove files inside this folder first.');
            entries.delete([card,change.remove]);
            contents.delete([card,change.remove]);contents.delete([card,change.remove,"mirror"]);
            rows=rows.filter(f=>f.name!==change.remove);
          }else if(change&&'save' in change){
            const {name,blob,previous,modified}=change.save;
            const prior=rows.find(f=>f.name.toLowerCase()===name.toLowerCase());
            if(card!==change.save.card||prior?.modified!==previous||prior&&prior.name!==name)
              throw Error('SD card changed outside the sketch. Restart the simulation before writing again.');
            if(change.save.deleted){
              entries.delete([card,name]);contents.delete([card,name]);contents.delete([card,name,"mirror"]);
              rows=rows.filter(f=>f!==prior);
              return;
            }
            const row={card,name,modified,size:blob.size,directory:change.save.directory,crc32:checks[0]};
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

export async function readCardFile(file:CardFile):Promise<Blob>{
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
  const rows:string[][]=[];
  let row:string[]=[],field='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){field+='"';i++;}
      else quoted=!quoted;
    }else if(!quoted&&c===separator){row.push(field);field='';}
    else if(!quoted&&(c==='\r'||c==='\n')){
      if(c==='\r'&&text[i+1]==='\n')i++;
      row.push(field);rows.push(row);row=[];field='';
    }else field+=c;
  }
  if(field||row.length)rows.push([...row,field]);
  return rows;
}

// Finish already-issued writes even if Stop terminates the AVR worker.
const saves=new Map<string,Promise<void>>();
export function persistCard(file:CardWrite,signal?:AbortSignal){
  const card=file.card;
  const job=(saves.get(card)??Promise.resolve()).then(async()=>{
    await cardDirectory(card,{save:file},signal);
    window.dispatchEvent(new CustomEvent('pinflow-card-write',{detail:card}));
  }).finally(()=>{if(saves.get(card)===job)saves.delete(card);});
  saves.set(card,job);
  return job;
}
export function pendingCardWrites(card:string){return saves.get(card);}
