import {parseProject, serializeProject, type Project} from './projects.ts';
import {cardDirectory,checksum,pendingCardWrites,readCardFile,restoreVolumes,verifyCardFile,type CardFile} from '../storage/cardStorage.ts';

// Fixed-size prefix, UTF-8 manifest, then raw file bytes. Blob slices avoid
// expanding MP3s/photos into JSON or putting media in localStorage autosave.
const signature='PFSDB001';
const maxManifest=16*1024*1024;
const invalid=()=>new Error('Invalid or incomplete PinFlow archive.');
function volumes(project:Project){
  return Object.values(project.circuit?.parts??{}).flatMap(p=>p.cardId?[p.cardId]:p.usbDrive?[p.usbDrive]:[]);
}

export async function packProject(project:Parameters<typeof serializeProject>[0]){
  const json=serializeProject(project);
  const entries:CardFile[]=[],data:Blob[]=[];
  for(const card of volumes(project)){
    await pendingCardWrites(card);
    const rows=await cardDirectory(card);
    for(const row of rows){
      const file=row.directory?new Blob():await readCardFile(row);
      entries.push({...row,crc32:row.crc32??await checksum(file)});
      data.push(file);
    }
    if(JSON.stringify(await cardDirectory(card))!==JSON.stringify(rows))
      throw Error('Storage changed during export. Pause writes and try again.');
  }
  const manifest=new Blob([JSON.stringify({project:json,entries})]);
  if(manifest.size>maxManifest)throw Error('Too many file entries for a portable project.');
  const header=new DataView(new ArrayBuffer(8));
  header.setUint32(0,manifest.size,true);
  header.setUint32(4,await checksum(manifest),true);
  return new Blob([signature,header,manifest,...data],{type:'application/octet-stream'});
}

export async function unpackProject(blob:Blob){
  if(blob.size<16||await blob.slice(0,8).text()!==signature)throw invalid();
  const header=new DataView(await blob.slice(8,16).arrayBuffer());
  const length=header.getUint32(0,true);
  if(length>maxManifest||length+16>blob.size)throw invalid();
  const manifest=blob.slice(16,16+length);
  if(header.getUint32(4,true)!==await checksum(manifest))throw invalid();
  const doc=JSON.parse(await manifest.text());
  if(typeof doc?.project!=='string'||!Array.isArray(doc.entries))throw invalid();
  const project=parseProject(doc.project);
  const ids=new Map(volumes(project).map(id=>[id,crypto.randomUUID()]));
  const files:{row:CardFile;data:Blob}[]=[];
  let offset=16+length;
  for(const item of doc.entries){
    const card=ids.get(item?.card);
    if(!card||typeof item.name!=='string'||item.name.length>4096||/[\\\x00-\x1f]/.test(item.name)||
       item.name.split('/').some((s:string)=>!s||s==='.'||s==='..')||
       !Number.isSafeInteger(item.size)||item.size<0||item.size>blob.size-offset||
       (item.directory!==undefined&&typeof item.directory!=='boolean')||
       !Number.isSafeInteger(item.modified)||!Number.isInteger(item.crc32))throw invalid();
    const {name,size,modified,directory,crc32}=item;
    const row={card,name,size,modified,directory,crc32};
    const data=blob.slice(offset,offset+size);
    await verifyCardFile(row,data);
    files.push({row,data});
    offset+=size;
  }
  if(offset!==blob.size)throw invalid();
  for(const part of Object.values(project.circuit?.parts??{})){
    if(part.cardId)part.cardId=ids.get(part.cardId)!;
    if(part.usbDrive)part.usbDrive=ids.get(part.usbDrive)!;
  }
  await restoreVolumes(files);
  return project;
}
