import { emptyBench } from '../circuit/bench.ts';
import {packSession,unpackSession} from './packSession.ts';
import {archiveVersion,loadVersion} from './projectHistory.ts';
import type { BoardId } from '../boards/boards.ts';
import { createProject, maxProjectBytes, parseProject, type Project } from './projects.ts';

const sessionKey = 'pinflow.session.1';
const previousKey = 'pinflow.session.1.previous';

export function blankProject(board: BoardId = 'uno') {
  return {
    ...createProject('Untitled', board, {
      blocks: { languageVersion: 0, blocks: [
        { type: 'pf_setup', x: 40, y: 40 },
        { type: 'pf_loop', x: 40, y: 180 },
      ] },
    }),
    circuit: emptyBench(),
    view: 'circuit' as const,
  };
}

type SessionProject = Project & Required<Pick<Project, 'circuit' | 'view'>>;

export function readSession(record:string){
  const json=unpackSession(record);
  const project=parseProject(json);
  if(!project.circuit||!project.view){
    throw new Error('Unsupported session');
  }
  return {
    project:{...project,circuit:project.circuit,view:project.view},
    dirty:'dirty' in project&&project.dirty===true,
  };
}

export function previousSession(){
  try{
    const json=localStorage.getItem(previousKey);
    return json?readSession(json):undefined;
  }catch{return undefined;}
}

// Focus changes and closing the window also autosave. Don't let those
// rotate the last distinct recovery copy out of storage.
function design(json:string){
  const {dirty,view,metadata,...content}=JSON.parse(unpackSession(json));
  return JSON.stringify(content);
}
let validated:string|undefined;
function commit(json:string,computed?:{old:string|null;raw?:string;distinct:boolean}) {
  const old=localStorage.getItem(sessionKey);
  if(old===json&&validated===json)return false;
  const distinct=computed&&old===computed.old?computed.distinct:undefined;
  readSession(computed?.raw??json);
  if(old&&old!==json){
    try{
      if(old!==validated)readSession(old);
      if(distinct??(design(old)!==design(json)))localStorage.setItem(previousKey,old);
    }catch{/* A damaged old record or limited quota must not block a valid save. */}
  }
  try{
    localStorage.setItem(sessionKey,json);
  }catch(error){
    if(!(error instanceof DOMException)||error.name!=='QuotaExceededError')throw error;
    // A bad current record may leave the backup as the only good copy.
    // Put it back if the replacement still cannot fit.
    const previous=localStorage.getItem(previousKey);
    if(!previous)throw error;
    localStorage.removeItem(previousKey);
    try{
      localStorage.setItem(sessionKey,json);
    }catch(retryError){
      localStorage.setItem(previousKey,previous);
      throw retryError;
    }
  }
  validated=json;
  return distinct??true;
}

const historyKey='pinflow.session.archive';
let sequence=0,worker:Worker|undefined;
export function saveSession(project:SessionProject,dirty:boolean){
  sequence++;
  const raw=JSON.stringify({...project,dirty});
  if(new TextEncoder().encode(raw).length>maxProjectBytes)throw Error('This project exceeds the 8 MB autosave limit.');
  commit(packSession(raw));
  localStorage.removeItem(historyKey);
}
export function saveBackground(project:SessionProject,dirty:boolean,done:(error?:unknown)=>void){
  const seq=++sequence;
  const fallback=()=>{
    if(seq!==sequence)return;
    worker?.terminate();worker=undefined;
    try{saveSession(project,dirty);done();}catch(error){done(error);}
  };
  try{
    worker??=new Worker(new URL('./autosave.worker.ts',import.meta.url),{type:'module'});
    const old=localStorage.getItem(sessionKey);
    worker.onerror=fallback;
    worker.onmessage=async({data})=>{
      if(seq!==sequence||data.seq!==seq)return;
      try{
        const packed:string=data.packed;
        let distinct;
        try{
          distinct=commit(packed,{old,raw:data.raw,distinct:data.distinct});
          localStorage.removeItem(historyKey);
        }catch(e){
          if(!(e instanceof DOMException)||e.name!=='QuotaExceededError')throw e;
          const id=await archiveVersion(project,packed);
          if(seq===sequence)localStorage.setItem(historyKey,String(id));
          done();return;
        }
        if(distinct)void archiveVersion(project,packed).catch(()=>done(Error('Autosaved locally. Version history unavailable.')));
        done();
      }catch(error){done(error);}
    };
    worker.postMessage({seq,old,project:{...project,dirty}});
  }catch{fallback();}
}
let archived:ReturnType<typeof readSession>|undefined;
let archiveFailed=false;
export async function prepareSession(){
  archived=undefined;
  archiveFailed=false;
  try{
    const id=localStorage.getItem(historyKey);
    if(id)archived=readSession(await loadVersion(Number(id)));
  }catch{archiveFailed=true;}
}

export function startSession(): { project: SessionProject; dirty: boolean; warning?: string } {
  if(archived)return archived;
  try {
    const json = localStorage.getItem(sessionKey);
    if(json){
      const local=readSession(json);
      return archiveFailed?{...local,dirty:true,warning:'Latest archived autosave could not be opened. Recovered a local copy. Check version history before saving.'}:local;
    }
    const previous=previousSession();
    if(previous)return {...previous,dirty:true,warning:'Latest autosave was missing. Restored the previous version. Save a new copy.'};
  } catch {
    const previous=previousSession();
    if(previous)return {...previous,dirty:true,warning:'Latest autosave was unreadable. Restored the previous version. Save a new copy.'};
    return { project: blankProject(), dirty: false, warning: 'Could not restore the last project. Open a saved file or start a new project.' };
  }
  return { project: blankProject(), dirty: false, ...(archiveFailed?{warning:'Archived autosave unavailable. Check project history before editing.'}:{}) };
}
