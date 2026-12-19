import type {CardWrite} from './sdSpi.ts';
// The circuit stores a stable volume ID. Binary payloads stay out of project
// JSON and the renderer, even when the circuit is moved or saved repeatedly.
export const cardCapacity=4_000_000_000;
export type CardFile={card:string;name:string;size:number;modified:number};
export type CardChange={add:File[]}|{remove:string}|{save:CardWrite};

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
  let used=entries.reduce((total,f)=>total+f.size,0);
  const names=new Set(entries.map(f=>f.name.toLowerCase()));
  return files.map(f=>{
    used+=f.size;
    if(used>cardCapacity)throw new Error('Not enough space on this card.');
    const dot=f.name.lastIndexOf('.');
    const [base,ext]=dot>0?[f.name.slice(0,dot),f.name.slice(dot)]:[f.name,''];
    let name=f.name,n=1;
    while(names.has(name.toLowerCase()))name=base+' ('+(n++)+')'+ext;
    names.add(name.toLowerCase());
    return name;
  });
}

export async function cardDirectory(card:string,change?:CardChange):Promise<CardFile[]>{
  const db=await openStorage();
  try{
    return await new Promise<CardFile[]>((resolve,reject)=>{
      // Serialize capacity checks and writes across all preview windows.
      const tx=db.transaction(['entries','contents'],change?'readwrite':'readonly');
      const entries=tx.objectStore('entries'),contents=tx.objectStore('contents');
      const req=entries.index('volume').getAll(card);
      let rows:CardFile[]=[];
      tx.oncomplete=()=>resolve(rows.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})));
      tx.onabort=()=>reject(tx.error??new Error('Card operation cancelled.'));
      req.onsuccess=()=>{
        rows=req.result;
        try{
          if(change&&'remove' in change){
            entries.delete([card,change.remove]);
            contents.delete([card,change.remove]);
            rows=rows.filter(f=>f.name!==change.remove);
          }else if(change&&'save' in change){
            const {name,blob,previous,modified}=change.save;
            const prior=rows.find(f=>f.name.toLowerCase()===name.toLowerCase());
            if(card!==change.save.card||prior?.modified!==previous||prior&&prior.name!==name)
              throw Error('SD card changed outside the sketch. Restart the simulation before writing again.');
            if(rows.reduce((sum,f)=>sum+f.size,0)-(prior?.size??0)+blob.size>cardCapacity)
              throw Error('Not enough space on this card.');
            const row={card,name,modified,size:blob.size};
            entries.put(row);
            contents.put(blob,[card,name]);
            rows=rows.filter(f=>f!==prior);
            rows.push(row);
          }else if(change){
            const names=planUpload(rows,change.add);
            change.add.forEach((file,i)=>{
              const name=names[i];
              const row={card,name,size:file.size,modified:file.lastModified};
              entries.add(row);
              contents.add(file.slice(),[card,name]);
              rows.push(row);
            });
          }
        }catch(error){tx.abort();reject(error);}
      };
    });
  }finally{db.close();}
}

export async function readCardFile(file:CardFile):Promise<Blob>{
  const db=await openStorage();
  try{
    return await new Promise<Blob>((resolve,reject)=>{
      const request=db.transaction('contents').objectStore('contents').get([file.card,file.name]);
      request.onsuccess=()=>request.result instanceof Blob?resolve(request.result):reject(new Error('File unavailable.'));
      request.onerror=()=>reject(request.error);
    });
  }finally{db.close();}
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
export function persistCard(file:CardWrite){
  const card=file.card;
  const job=(saves.get(card)??Promise.resolve()).then(async()=>{
    await cardDirectory(card,{save:file});
    window.dispatchEvent(new CustomEvent('pinflow-card-write',{detail:card}));
  }).finally(()=>{if(saves.get(card)===job)saves.delete(card);});
  saves.set(card,job);
  return job;
}
export function pendingCardWrites(card:string){return saves.get(card);}
