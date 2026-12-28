import { emptyBench, hasLegacyEsp } from '../circuit/bench.ts';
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

function readSession(json:string){
  const project=parseProject(json);
  if(!project.circuit||!project.view||project.board==='esp8266'||hasLegacyEsp(project.circuit)){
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
  const {dirty,view,metadata,...content}=JSON.parse(json);
  return JSON.stringify(content);
}
let validated:string|undefined;
export function saveSession(project: SessionProject, dirty: boolean) {
  const json = JSON.stringify({ ...project, dirty });
  if (new TextEncoder().encode(json).length > maxProjectBytes) {
    throw new Error('This project exceeds the 2 MB autosave limit.');
  }
  const old=localStorage.getItem(sessionKey);
  if(old===json&&validated===json)return;
  readSession(json);
  if(old&&old!==json){
    try{
      if(old!==validated)readSession(old);
      if(design(old)!==design(json))localStorage.setItem(previousKey,old);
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
}

export function startSession(): { project: SessionProject; dirty: boolean; warning?: string } {
  try {
    const json = localStorage.getItem(sessionKey);
    if(json)return readSession(json);
    const previous=previousSession();
    if(previous)return {...previous,dirty:true,warning:'Latest autosave was missing. Restored the previous version. Save a new copy.'};
  } catch {
    const previous=previousSession();
    if(previous)return {...previous,dirty:true,warning:'Latest autosave was unreadable. Restored the previous version. Save a new copy.'};
    return { project: blankProject(), dirty: false, warning: 'Could not restore the last project. Open a saved file or start a new project.' };
  }
  return { project: blankProject(), dirty: false };
}
