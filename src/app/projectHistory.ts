import type {Project} from './projects.ts';

type Version={id:number;name:string;board:string;saved:number;contents:string};
export type VersionLabel=Omit<Version,'contents'>;
const keep=16;
let db:Promise<IDBDatabase>|undefined;
function connect(){
  return db??=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('pinflow.history',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('versions',{keyPath:'id',autoIncrement:true});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
export async function archiveVersion(project:Project,contents:string){
  const database=await connect();
  return new Promise<number>((resolve,reject)=>{
    const tx=database.transaction('versions','readwrite'),store=tx.objectStore('versions');
    const add=store.add({name:project.name,board:project.board,saved:Date.now(),contents});
    const keys=store.getAllKeys();
    keys.onsuccess=()=>{for(const key of keys.result.slice(0,-keep))store.delete(key);};
    tx.oncomplete=()=>resolve(Number(add.result));
    tx.onabort=()=>reject(tx.error);
  });
}
export async function versions(){
  const database=await connect();
  return new Promise<VersionLabel[]>((resolve,reject)=>{
    const request=database.transaction('versions').objectStore('versions').openCursor(null,'prev');
    const rows:VersionLabel[]=[];
    request.onsuccess=()=>{
      const cursor=request.result;
      if(!cursor)return resolve(rows);
      const {id,name,board,saved}=cursor.value as Version;
      rows.push({id,name,board,saved});cursor.continue();
    };
    request.onerror=()=>reject(request.error);
  });
}
export async function loadVersion(id:number){
  const database=await connect();
  return new Promise<string>((resolve,reject)=>{
    const request=database.transaction('versions').objectStore('versions').get(id);
    request.onsuccess=()=>request.result?resolve(request.result.contents):reject(Error('Version no longer available.'));
    request.onerror=()=>reject(request.error);
  });
}
